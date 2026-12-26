#!/usr/bin/env node
/**
 * Place verification and photo candidates, run on GitHub's machines (CI), where the open data
 * services are reachable. Nothing here is shown in the app until a reviewer accepts it in
 * tools/harvest/accepted.json.
 *
 *   node tools/harvest/harvest.mjs <out-dir> tools/harvest/request-*.json
 *
 * For every requested place:
 *  - Wikidata (batched): label, coordinates, image (P18), Commons category (P373), official
 *    website (P856), what it is (P31): proves the place exists, and where.
 *  - Wikimedia Commons: the item's own image, files in its category, files named after it, and
 *    files taken near it that name it. Licence, author and links come from Commons itself.
 *  - Openverse (Flickr and other open collections), only where Commons found fewer than 3.
 *  - OpenStreetMap (Overpass): the nearest public car park, trailhead or entrance, so the
 *    arrival point is a place a car can actually stop, not the middle of a park.
 * Only CC0, public domain, CC BY and CC BY-SA files are kept. 400 px thumbnails and one contact
 * sheet per 6 places are written for review; candidates.json holds the facts.
 *
 * Politeness: one request at a time, pauses between requests, Retry-After honoured, a cache in
 * <out-dir>/cache so a re-run doesn't repeat calls. A place that fails is reported, never guessed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';

const UA = 'RoadLessTravelled-CI/1.0 (place verification and openly licensed photos; https://github.com/Mystic-cyber-beep/Road-Less-Travelled)';
const OK_LICENCE = /^(cc0|cc0 1\.0|public domain|pd|pdm|cc by(-sa)?( \d(\.\d)?)?( [a-z]{2,3})?)$/i;
const BAD_TITLE = /\b(map|diagram|logo|plan|chart|svg|coat of arms|flag|sign(plate|board)?|bus|train|railcar|locomotive|tram|station|stamp|poster|scan|document|archives|postcard|portrait|fungus|fungi|insect|beetle|spider|moth|lichen|heterotextus|specimen|herbarium)\b/i;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const strip = (h) => String(h ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
const R = 6371000;
export const haversine = ([lo1, la1], [lo2, la2]) => {
  const t = (d) => (d * Math.PI) / 180;
  const a = Math.sin(t(la2 - la1) / 2) ** 2 + Math.cos(t(la1)) * Math.cos(t(la2)) * Math.sin(t(lo2 - lo1) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
};
/** Words that identify a place by name ("Morialta", "Falls"), without generic filler. */
export const nameTokens = (name) => String(name).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !['park', 'conservation', 'national', 'reserve', 'beach', 'road', 'lookout', 'the', 'and', 'falls', 'walk', 'trail', 'south', 'north', 'east', 'west', 'mount', 'lake'].includes(w));
export const licenceOk = (l) => OK_LICENCE.test(String(l ?? '').trim());

let OUT, CACHE, DEADLINE = Infinity;
/** answers by host and status, printed every 10 places: a refusal shows in the log, not as "0 candidates" */
const tally = {};
const count = (host, status) => { const k = `${host} ${status}`; tally[k] = (tally[k] ?? 0) + 1; };
const pause = { wikimedia: 1200, openverse: 4000, overpass: 2500 };
async function getJson(url, host, opts = {}) {
  const key = crypto.createHash('sha1').update(url + (opts.body ?? '')).digest('hex');
  const file = path.join(CACHE, key + '.json');
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  const tries = opts.tries ?? 5;
  for (let i = 0; i < tries; i++) {
    const res = await fetch(url, { signal: AbortSignal.timeout(opts.timeoutMs ?? 45_000), method: opts.body ? 'POST' : 'GET', body: opts.body, headers: { 'User-Agent': UA, ...(opts.body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) } }).catch((e) => ({ ok: false, status: 0, e }));
    await sleep(pause[host]);
    count(host, res.status);
    if (res.ok) {
      const j = await res.json().catch(() => null);
      if (j) { fs.writeFileSync(file, JSON.stringify(j)); return j; }
    }
    const wait = Number(res.headers?.get?.('retry-after')) || 0;
    // past the time limit, no more waiting: the place is saved with what it has and the run ends
    if (Date.now() > DEADLINE) return null;
    if (res.status === 429 || res.status >= 500 || res.status === 0) { await sleep(Math.min(60_000, Math.max(wait * 1000, 5000 * 2 ** i))); continue; }
    return null; // 4xx other than 429: a real answer (not found), don't retry
  }
  return null;
}
const wm = (base, params) => getJson(`${base}?${new URLSearchParams({ format: 'json', formatversion: '2', ...params })}`, 'wikimedia');
const WD = 'https://www.wikidata.org/w/api.php';
const COMMONS = 'https://commons.wikimedia.org/w/api.php';

async function wikidata(ids) {
  const out = {};
  for (let i = 0; i < ids.length; i += 50) {
    const j = await wm(WD, { action: 'wbgetentities', ids: ids.slice(i, i + 50).join('|'), props: 'labels|claims|sitelinks', languages: 'en' });
    for (const [id, e] of Object.entries(j?.entities ?? {})) {
      if (e.missing !== undefined) { out[id] = { missing: true }; continue; }
      const c = e.claims ?? {};
      const val = (p) => (c[p] ?? []).map((s) => s.mainsnak?.datavalue?.value).filter(Boolean);
      const coord = val('P625')[0];
      out[id] = {
        label: e.labels?.en?.value ?? null,
        lonlat: coord ? [coord.longitude, coord.latitude] : null,
        images: val('P18'),
        category: val('P373')[0] ?? null,
        website: val('P856')[0] ?? null,
        instanceOf: val('P31').map((v) => v.id),
        enwiki: e.sitelinks?.enwiki?.title ?? null,
      };
    }
  }
  return out;
}

/** Places sent without a Wikidata id: search by name, keep the nearest item within 15 km of the estimate. */
async function findItems(places) {
  const found = {};
  for (const p of places) {
    if (p.wikidata || !p.approx) continue;
    const j = await wm(WD, { action: 'wbsearchentities', search: p.name, language: 'en', type: 'item', limit: '7' });
    const ids = (j?.search ?? []).map((x) => x.id);
    if (!ids.length) continue;
    const items = await wikidata(ids);
    let best = null;
    for (const id of ids) {
      const it = items[id];
      if (!it?.lonlat) continue;
      const d = haversine(it.lonlat, p.approx);
      if (d <= 15000 && (!best || d < best.d)) best = { id, d };
    }
    if (best) found[p.id] = best.id;
  }
  return found;
}

async function imageInfo(titles) {
  const out = {};
  for (let i = 0; i < titles.length; i += 50) {
    const j = await wm(COMMONS, { action: 'query', titles: titles.slice(i, i + 50).join('|'), prop: 'imageinfo|coordinates', iiprop: 'url|size|mime|extmetadata', iiurlwidth: '960', iiextmetadatafilter: 'LicenseShortName|LicenseUrl|Artist|ImageDescription|DateTimeOriginal' });
    for (const p of j?.query?.pages ?? []) {
      const ii = p.imageinfo?.[0];
      if (!ii) continue;
      const m = ii.extmetadata ?? {};
      out[p.title] = {
        file: p.title, licence: strip(m.LicenseShortName?.value), licenceUrl: strip(m.LicenseUrl?.value) || null,
        author: strip(m.Artist?.value).slice(0, 120), caption: strip(m.ImageDescription?.value).slice(0, 200),
        taken: strip(m.DateTimeOriginal?.value).slice(0, 10) || null,
        width: ii.width, height: ii.height, mime: ii.mime, thumb: ii.thumburl, page: ii.descriptionurl,
        lonlat: p.coordinates?.[0] ? [p.coordinates[0].lon, p.coordinates[0].lat] : null,
      };
    }
  }
  return out;
}

async function commonsCandidates(place, item) {
  const found = new Map(); // title → how
  const add = (t, how) => { if (t && !found.has(t)) found.set(t.startsWith('File:') ? t : `File:${t}`, how); };
  for (const f of item?.images ?? []) add(f, 'item');
  if (item?.category) {
    const j = await wm(COMMONS, { action: 'query', list: 'categorymembers', cmtitle: `Category:${item.category}`, cmtype: 'file', cmlimit: '15' });
    for (const m of j?.query?.categorymembers ?? []) add(m.title, 'category');
  }
  const at = item?.lonlat ?? place.approx;
  const tokens = nameTokens(place.name);
  const j = await wm(COMMONS, { action: 'query', list: 'search', srnamespace: '6', srlimit: '10', srsearch: `"${place.name}" filetype:bitmap` });
  for (const s of j?.query?.search ?? []) add(s.title, 'named');
  if (at) {
    const g = await wm(COMMONS, { action: 'query', list: 'geosearch', gsnamespace: '6', gslimit: '40', gsradius: String(place.kinds?.some((k) => ['lake', 'island', 'pass', 'gorge'].includes(k)) ? 5000 : 1500), gscoord: `${at[1]}|${at[0]}` });
    for (const s of g?.query?.geosearch ?? []) if (tokens.some((t) => s.title.toLowerCase().includes(t))) add(s.title, 'nearby, named');
  }
  const titles = [...found.keys()].filter((t) => !BAD_TITLE.test(t) && /\.(jpe?g|png|webp)$/i.test(t));
  const info = await imageInfo(titles);
  return titles.map((t) => info[t] && { ...info[t], source: 'commons', how: found.get(t) }).filter((c) => c && licenceOk(c.licence) && c.width >= 800 && !/svg|gif|tiff/.test(c.mime));
}

const OV_LICENCE = { by: 'CC BY', 'by-sa': 'CC BY-SA', cc0: 'CC0', pdm: 'Public domain' };
async function openverseCandidates(place, area) {
  const q = new URLSearchParams({ q: `${place.name} ${area}`.trim(), license: 'by,by-sa,cc0,pdm', page_size: '8', mature: 'false' });
  const j = await getJson(`https://api.openverse.org/v1/images/?${q}`, 'openverse', { tries: 1 });
  const tokens = nameTokens(place.name);
  return (j?.results ?? [])
    .filter((r) => (r.width ?? 0) >= 800 || !r.width)
    .filter((r) => tokens.some((t) => `${r.title} ${(r.tags ?? []).map((x) => x.name).join(' ')}`.toLowerCase().includes(t)))
    .map((r) => ({
      source: `openverse:${r.source}`, how: 'search', file: `${r.source}:${r.id}`, licence: `${OV_LICENCE[r.license] ?? r.license.toUpperCase()}${r.license_version && !['cc0', 'pdm'].includes(r.license) ? ' ' + r.license_version : ''}`,
      licenceUrl: r.license_url, author: strip(r.creator).slice(0, 120), caption: strip(r.title).slice(0, 200), width: r.width, height: r.height,
      thumb: r.url, page: r.foreign_landing_url, lonlat: null, openverseId: r.id, attribution: r.attribution,
    }));
}

async function arrival(place, at) {
  if (!at) return null;
  const [lon, lat] = at;
  const tok = nameTokens(place.name).sort((a, b) => b.length - a.length)[0];
  const namedQ = tok ? `nwr(around:3000,${lat},${lon})["name"~"${tok.replace(/[^a-z0-9]/g, '.')}",i];` : '';
  const q = `[out:json][timeout:25];(nwr(around:1200,${lat},${lon})[amenity=parking][access!~"private|no|customers"];node(around:1500,${lat},${lon})[highway=trailhead];node(around:1500,${lat},${lon})[entrance];node(around:800,${lat},${lon})[tourism=viewpoint];${namedQ});out center 60;`;
  const j = await getJson('https://overpass-api.de/api/interpreter', 'overpass', { body: 'data=' + encodeURIComponent(q), tries: 2, timeoutMs: 40_000 });
  if (!j) return { checked: false };
  const pts = (j.elements ?? []).map((e) => {
    const p = e.type === 'node' ? [e.lon, e.lat] : e.center ? [e.center.lon, e.center.lat] : null;
    const t = e.tags ?? {};
    const isNamed = tok && String(t.name ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(tok);
    const kind = t.amenity === 'parking' ? 'parking' : t.highway === 'trailhead' ? 'trailhead' : t.tourism === 'viewpoint' ? 'viewpoint' : t.entrance ? 'entrance' : isNamed ? 'named' : 'other';
    return p && { kind, lonlat: p.map((v) => +v.toFixed(5)), name: t.name ?? null, distM: Math.round(haversine(at, p)), fee: t.fee ?? null, osm: `${e.type}/${e.id}` };
  }).filter(Boolean).sort((a, b) => a.distM - b.distM);
  const best = (k) => pts.find((p) => p.kind === k) ?? null;
  const named = pts.filter((p) => p.kind === 'named' || (tok && String(p.name ?? '').toLowerCase().includes(tok)));
  return { checked: true, osmNamed: named.slice(0, 3), parking: best('parking'), trailhead: best('trailhead'), entrance: best('entrance'), viewpoint: best('viewpoint'), counts: Object.fromEntries(['parking', 'trailhead', 'entrance', 'viewpoint'].map((k) => [k, pts.filter((p) => p.kind === k).length])) };
}

async function download(url, file) {
  // thumbnails are kept in the cache too, so a later round doesn't fetch them again
  const kept = path.join(CACHE, 'thumbs', crypto.createHash('sha1').update(url).digest('hex') + '.jpg');
  if (fs.existsSync(kept)) { fs.copyFileSync(kept, file); return true; }
  const ok = await fetchThumb(url, file);
  if (ok) { fs.mkdirSync(path.dirname(kept), { recursive: true }); fs.copyFileSync(file, kept); }
  return ok;
}

async function fetchThumb(url, file) {
  for (let i = 0; i < 3 && (i === 0 || Date.now() < DEADLINE); i++) {
    const res = await fetch(url, { signal: AbortSignal.timeout(45_000), headers: { 'User-Agent': UA } }).catch(() => null);
    await sleep(400);
    count('thumbs', res?.status ?? 0);
    if (res?.ok) { const buf = await res.arrayBuffer().catch(() => null); if (buf) { fs.writeFileSync(file, Buffer.from(buf)); return true; } }
    if (res && res.status !== 429 && res.status < 500) return false; // a real refusal (a wrong size is a 400): asking again won't help
    await sleep(3000 * (i + 1));
  }
  return false;
}

async function main() {
  const [out, ...reqs] = process.argv.slice(2);
  if (!out || !reqs.length) { console.error('usage: harvest.mjs <out-dir> <request.json>…'); process.exit(2); }
  OUT = path.resolve(out); CACHE = process.env.HARVEST_CACHE ? path.resolve(process.env.HARVEST_CACHE) : path.join(OUT, 'cache');
  // stop looking up new places in time to write the summary and contact sheets (the job's own limit loses them)
  const deadline = Date.now() + (Number(process.env.HARVEST_MINUTES || 0) || 1e6) * 60_000;
  DEADLINE = deadline + 5 * 60_000; // a place already started gets five minutes to finish
  fs.mkdirSync(CACHE, { recursive: true }); fs.mkdirSync(path.join(OUT, 'thumbs'), { recursive: true }); fs.mkdirSync(path.join(OUT, 'sheets'), { recursive: true });
  const all = reqs.flatMap((f) => JSON.parse(fs.readFileSync(f, 'utf8')).places.map((p) => ({ ...p, request: path.basename(f) })));
  const places = all.filter((p, i) => all.findIndex((q) => q.id === p.id) === i); // a place in two requests is looked up once
  const limit = Number(process.env.HARVEST_LIMIT || 0) || places.length;
  const todo = places.slice(0, limit);
  console.log(`[harvest] ${todo.length} places`);
  const searched = await findItems(todo);
  for (const p of todo) if (!p.wikidata && searched[p.id]) { p.wikidata = searched[p.id]; p.wikidataFoundBy = 'name search within 15 km'; }
  const items = await wikidata([...new Set(todo.map((p) => p.wikidata).filter((q) => /^Q\d+$/.test(q ?? '')))]);
  const results = {};
  let ovUsed = 0;
  let stoppedAt = null;
  for (const [i, p] of todo.entries()) {
    if (Date.now() > deadline) { stoppedAt = i; console.log(`[harvest] time limit: stopping after ${i} of ${todo.length} places (run again: the cache keeps what's done)`); break; }
    const item = p.wikidata ? items[p.wikidata] ?? { missing: true } : null;
    const at = item?.lonlat ?? p.approx ?? null;
    const check = {
      item: item ? { ...item, distFromApproxKm: item.lonlat && p.approx ? +(haversine(item.lonlat, p.approx) / 1000).toFixed(2) : null } : null,
      labelMatches: item?.label ? nameTokens(p.name).some((t) => item.label.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(t)) || item.label.toLowerCase() === p.name.toLowerCase() : null,
    };
    let cands = [];
    try { cands = await commonsCandidates(p, item?.missing ? null : item); } catch (e) { console.log(`[harvest] commons failed for ${p.id}: ${e}`); }
    const rank = { item: 0, category: 1, named: 2, 'nearby, named': 3 };
    cands.sort((a, b) => (rank[a.how] ?? 9) - (rank[b.how] ?? 9) || (b.width ?? 0) - (a.width ?? 0));
    // Openverse without a key allows only a few searches: after three refusals it's left alone for this run
    if (cands.length < 3 && ovUsed < Number(process.env.OPENVERSE_MAX || 180) && (tally['openverse 429'] ?? 0) < 3) {
      ovUsed++;
      try { cands.push(...(await openverseCandidates(p, p.areaName ?? p.region ?? ''))); } catch (e) { console.log(`[harvest] openverse failed for ${p.id}: ${e}`); }
    }
    cands = cands.slice(0, 6).map((c, n) => ({ n: n + 1, ...c, distM: c.lonlat && at ? Math.round(haversine(c.lonlat, at)) : null }));
    for (const c of cands) {
      const f = path.join(OUT, 'thumbs', `${p.id.replace(/[^a-z0-9-]/gi, '_')}-${c.n}.jpg`);
      const small = c.source === 'commons' ? c.thumb.replace(/\/960px-/, '/330px-') /* Wikimedia serves listed widths only (400 px is refused) */ : c.openverseId ? `https://api.openverse.org/v1/images/${c.openverseId}/thumb/` : c.thumb;
      c.thumbFile = (await download(small, f)) ? path.basename(f) : null;
    }
    let arr = null;
    try { arr = await arrival(p, at); } catch (e) { arr = { checked: false, error: String(e) }; }
    check.exists = !!(item && !item.missing && item.lonlat && (check.item.distFromApproxKm ?? 0) <= 15) || !!arr?.osmNamed?.length;
    check.existsBy = [item && !item.missing && item.lonlat ? `wikidata ${p.wikidata}${p.wikidataFoundBy ? ' (' + p.wikidataFoundBy + ')' : ''}` : null, arr?.osmNamed?.length ? `OpenStreetMap "${arr.osmNamed[0].name}" ${arr.osmNamed[0].distM} m from the estimate` : null].filter(Boolean);
    results[p.id] = { place: p, check, lonlat: at, arrival: arr, candidates: cands };
    console.log(`[harvest] ${i + 1}/${todo.length} ${p.id}: ${cands.length} candidates`);
    if (i % 10 === 9) console.log(`[harvest] answers so far: ${JSON.stringify(tally)}`);
    if (i % 5 === 0) { fs.writeFileSync(path.join(OUT, 'candidates.json'), JSON.stringify(results, null, 1)); }
  }
  fs.writeFileSync(path.join(OUT, 'candidates.json'), JSON.stringify(results, null, 1));
  sheets(results);
  const n = Object.values(results);
  const summary = {
    places: n.length, requested: todo.length, ...(stoppedAt != null ? { stoppedAtTimeLimit: stoppedAt } : {}), withItem: n.filter((r) => r.check.item && !r.check.item.missing).length, itemMissing: n.filter((r) => r.check.item?.missing).length,
    itemFar: n.filter((r) => (r.check.item?.distFromApproxKm ?? 0) > 5).map((r) => r.place.id),
    withCandidates: n.filter((r) => r.candidates.length).length, candidates: n.reduce((s, r) => s + r.candidates.length, 0),
    exists: n.filter((r) => r.check.exists).length, notConfirmed: n.filter((r) => !r.check.exists).map((r) => r.place.id),
    answers: tally,
    withParking: n.filter((r) => r.arrival?.parking).length, arrivalChecked: n.filter((r) => r.arrival?.checked).length, openverseCalls: ovUsed,
  };
  fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(summary, null, 1));
  console.log('[harvest] summary', JSON.stringify(summary));
}

/** One sheet per 6 places: a labelled row of up to 6 numbered thumbnails per place. */
function sheets(results) {
  const ids = Object.keys(results).filter((id) => results[id].candidates.some((c) => c.thumbFile));
  for (let s = 0; s * 6 < ids.length; s++) {
    const rows = [];
    for (const id of ids.slice(s * 6, s * 6 + 6)) {
      const r = results[id];
      const files = r.candidates.filter((c) => c.thumbFile).map((c) => ['-label', `${c.n} ${c.how}${c.distM != null ? ' ' + c.distM + 'm' : ''}`, path.join(OUT, 'thumbs', c.thumbFile)]).flat();
      const row = path.join(OUT, 'sheets', `_row-${id.replace(/[^a-z0-9-]/gi, '_')}.png`);
      try {
        execFileSync('montage', [...files, '-tile', '6x1', '-geometry', '240x170+3+3', '-pointsize', '13', '-title', `${id} · ${r.place.name}`.slice(0, 80), row]);
        rows.push(row);
      } catch (e) { console.log(`[harvest] sheet row failed for ${id}`); }
    }
    if (rows.length) execFileSync('convert', [...rows, '-append', '-resize', '1500x>', '-quality', '80', path.join(OUT, 'sheets', `sheet-${String(s + 1).padStart(3, '0')}.jpg`)]);
    for (const r of rows) fs.rmSync(r, { force: true });
  }
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) main().catch((e) => { console.error(e); process.exit(1); });
