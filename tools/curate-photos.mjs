#!/usr/bin/env node
/**
 * Curated real photos for well-known places (runs in CI, where Wikimedia Commons is reachable).
 *
 *   node tools/curate-photos.mjs bundle   → reviewed photos into assets/curated/ and
 *                                            src/data/curatedAssets.generated.ts (bundled in the app)
 *   node tools/curate-photos.mjs discover <dir> → for every place, licence-checked candidates near it,
 *                                            with thumbnails and a report, for a person to review
 *
 * Only files whose licence Commons itself reports as CC0, public domain, CC BY or CC BY-SA are used.
 * Author, licence, licence link and the file page are taken from Commons, never typed by hand.
 * A photo is bundled only once a person has looked at it and pinned it to one exact place
 * ("reviewed": true in src/data/curatedPlaces.json). Anything that fails is skipped, never guessed.
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const MANIFEST = path.join(ROOT, 'src/data/curatedPlaces.json');
const API = 'https://commons.wikimedia.org/w/api.php';
const UA = 'RoadLessTravelled-CI/1.0 (photo curation; https://github.com/Mystic-cyber-beep/Road-Less-Travelled)';
const OK_LICENCE = /^(cc0|public domain|pd|cc by(-sa)? \d(\.\d)?( [a-z]{2,3})?|cc by(-sa)?)$/i;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url, tries = 4) {
  for (let i = 0; i < tries; i++) {
    const res = await fetch(url, { headers: { 'User-Agent': UA } }).catch(() => null);
    if (res?.ok) return res;
    await sleep(2000 * (i + 1));
  }
  return null;
}
async function api(params) {
  const q = new URLSearchParams({ format: 'json', formatversion: '2', ...params });
  const res = await get(`${API}?${q}`);
  await sleep(700);
  return res ? res.json() : null;
}
const strip = (h) => String(h ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
const haversine = ([lo1, la1], [lo2, la2]) => {
  const R = 6371000, r = Math.PI / 180;
  const a = Math.sin(((la2 - la1) * r) / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin(((lo2 - lo1) * r) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
};

/** Commons' own record for some files: licence, author, a thumbnail, where it was taken. */
async function info(titles, width = 900) {
  const out = {};
  for (let i = 0; i < titles.length; i += 40) {
    const j = await api({ action: 'query', titles: titles.slice(i, i + 40).join('|'), prop: 'imageinfo', iiprop: 'url|extmetadata|size', iiurlwidth: String(width) });
    for (const p of j?.query?.pages ?? []) {
      const ii = p.imageinfo?.[0];
      if (!ii) continue;
      const m = ii.extmetadata ?? {};
      const licence = strip(m.LicenseShortName?.value);
      const lat = Number(m.GPSLatitude?.value), lon = Number(m.GPSLongitude?.value);
      out[p.title] = {
        file: p.title,
        licence,
        licenceOk: OK_LICENCE.test(licence) && !/nc|nd/i.test(licence),
        licenceUrl: m.LicenseUrl?.value ?? (/public domain|pd|cc0/i.test(licence) ? 'https://creativecommons.org/publicdomain/' : ''),
        author: strip(m.Artist?.value).replace(/^User:/i, '').slice(0, 120) || 'Unknown author',
        credit: strip(m.Credit?.value).slice(0, 160),
        description: strip(m.ImageDescription?.value).slice(0, 240),
        date: strip(m.DateTimeOriginal?.value).slice(0, 20),
        page: ii.descriptionurl,
        thumb: ii.thumburl,
        width: ii.thumbwidth, height: ii.thumbheight,
        where: Number.isFinite(lat) && Number.isFinite(lon) ? [lon, lat] : null,
      };
    }
  }
  return out;
}

async function download(url, file) {
  const res = await get(url);
  if (!res) return false;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  await sleep(500);
  return true;
}

const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
// Commons titles use spaces; links often use underscores
for (const p of manifest.places) if (p.file) p.file = p.file.replace(/_/g, ' ');
const mode = process.argv[2];

if (mode === 'bundle') {
  const chosen = manifest.places.filter((p) => p.reviewed && p.file);
  const meta = await info(chosen.map((p) => p.file));
  const lines = [];
  const dir = path.join(ROOT, 'assets/curated');
  let n = 0;
  for (const p of chosen) {
    const m = meta[p.file];
    if (!m) { console.log(`skip ${p.id}: not found on Commons`); continue; }
    if (!m.licenceOk) { console.log(`skip ${p.id}: licence "${m.licence}" not allowed`); continue; }
    if (!(await download(m.thumb, path.join(dir, `${p.id}.jpg`)))) { console.log(`skip ${p.id}: download failed`); continue; }
    lines.push(`  ${JSON.stringify(p.id)}: { image: require('../../assets/curated/${p.id}.jpg'), file: ${JSON.stringify(m.file)}, author: ${JSON.stringify(m.author)}, licence: ${JSON.stringify(m.licence)}, licenceUrl: ${JSON.stringify(m.licenceUrl)}, page: ${JSON.stringify(m.page)}, width: ${m.width}, height: ${m.height} },`);
    n++;
    console.log(`ok ${p.id}: ${m.author}, ${m.licence}`);
  }
  fs.writeFileSync(path.join(ROOT, 'src/data/curatedAssets.generated.ts'),
    `// Generated in CI by tools/curate-photos.mjs from Wikimedia Commons records. Do not edit.\nimport { CuratedAsset } from './curatedTypes';\n\nexport const CURATED_ASSETS: Record<string, CuratedAsset> = {\n${lines.join('\n')}\n};\n`);
  console.log(`curated photos bundled: ${n} of ${chosen.length} reviewed (${manifest.places.length} places in the list)`);
} else if (mode === 'discover') {
  const out = process.argv[3] ?? 'curated-review';
  fs.mkdirSync(out, { recursive: true });
  const report = [];
  for (const p of manifest.places.filter((x) => !x.reviewed)) {
    const [lon, lat] = p.near;
    const j = await api({ action: 'query', list: 'geosearch', gscoord: `${lat}|${lon}`, gsradius: String(Math.min(10000, Math.round((p.km ?? 1.5) * 1000))), gsnamespace: '6', gslimit: '40' });
    const titles = (j?.query?.geosearch ?? []).map((g) => g.title).filter((t) => /\.(jpe?g|png)$/i.test(t));
    if (titles.length < 6) {
      // few photos tagged with a location here: search file names and descriptions too
      const q = await api({ action: 'query', list: 'search', srsearch: `${p.names[0]} South Australia`, srnamespace: '6', srlimit: '20' });
      for (const r of q?.query?.search ?? []) if (/\.(jpe?g|png)$/i.test(r.title) && !titles.includes(r.title)) titles.push(r.title);
    }
    if (p.file && !titles.includes(p.file)) titles.unshift(p.file);
    const meta = await info(titles, 480);
    const words = (p.names ?? []).flatMap((n) => n.toLowerCase().split(/\s+/)).filter((w) => w.length > 3);
    const ranked = Object.values(meta)
      .filter((m) => m.licenceOk)
      .map((m) => {
        const t = `${m.file} ${m.description}`.toLowerCase();
        const hits = words.filter((w) => t.includes(w)).length;
        const d = m.where ? haversine(m.where, p.near) : null;
        return { ...m, hits, d, score: (m.file === p.file ? 100 : 0) + hits * 10 - (d ?? 2000) / 500 };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);
    report.push(`## ${p.id} (${p.title})  near ${p.near.join(',')}  ${titles.length} files nearby, ${ranked.length} usable shown`);
    let i = 0;
    for (const c of ranked) {
      i++;
      const name = `${p.id}-${i}.jpg`;
      await download(c.thumb, path.join(out, name));
      report.push(`${name} | ${c.file} | ${c.author} | ${c.licence} | ${c.d == null ? 'no location' : Math.round(c.d) + ' m away'} | ${c.description.slice(0, 120)}`);
    }
    report.push('');
    console.log(`${p.id}: ${ranked.length} candidates`);
  }
  fs.writeFileSync(path.join(out, 'report.txt'), report.join('\n'));
} else {
  console.error('usage: curate-photos.mjs bundle | discover <dir>');
  process.exit(2);
}
