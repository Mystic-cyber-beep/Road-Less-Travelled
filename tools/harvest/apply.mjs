#!/usr/bin/env node
/**
 * Turns a reviewed harvest into app data, in two steps a person can re-run at any time:
 *
 *   node tools/harvest/apply.mjs accept <candidates.json> <decisions.json>
 *       Copies the chosen candidates (with the licence, author and links the source gave) into
 *       tools/harvest/accepted.json, so the app's data never depends on a CI download again.
 *       decisions.json: { "<place id>": { "photos": [n, …] (lead first) , "place": "ok"|"reject",
 *                          "note": "…" } }   n = the numbers on the contact sheet.
 *
 *   node tools/harvest/apply.mjs apply
 *       Writes accepted.json into the bundled data:
 *       - catalogue places (src/data/catalogue.json): the accepted photos (lead first, no file twice)
 *         and, when OpenStreetMap has a public car park within 600 m, that car park as the arrival;
 *       - curated destinations (src/data/curatedPlaces.json): the accepted Commons file, if they
 *         had none (bundled by tools/curate-photos.mjs in CI);
 *       - worldwide picks (tools/harvest/request-world.json): only places confirmed to exist
 *         (Wikidata or OpenStreetMap) and not rejected, into src/data/worldPicks.json.
 *       Run it again after every catalogue rebuild (the rebuild replaces catalogue.json).
 */
import fs from 'node:fs';
import path from 'node:path';
import { screen } from './screen.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const ACCEPTED = path.join(ROOT, 'tools/harvest/accepted.json');
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const today = () => new Date().toISOString().slice(0, 10);
const BY = 'development session: each photo looked at for subject and quality; licence from the source';

const KIND = { waterfall: 'waterfall', lookout: 'lookout', beach: 'beach', garden: 'garden', heritage: 'heritage', cafe: 'cafe', market: 'market', farm: 'farm', picnic: 'picnic', camp: 'camp', scenic: 'scenic', reserve: 'reserve',
  walk: 'reserve', gorge: 'reserve', lake: 'reserve', cave: 'reserve', island: 'reserve', forest: 'reserve', canyon: 'reserve', river: 'reserve', village: 'heritage', castle: 'heritage', church: 'heritage', pass: 'scenic', viewpoint: 'lookout', bakery: 'cafe' };
export const kindOf = (kinds) => (kinds ?? []).map((k) => KIND[k]).find(Boolean) ?? 'reserve';

export function asPhoto(c) {
  return {
    file: c.file, licence: c.licence, author: c.author || 'Unknown author', thumb: c.thumb,
    ...(c.source === 'commons' ? {} : { page: c.page }), reviewed: false, ...(c.licenceUrl ? { licenceUrl: c.licenceUrl } : {}),
    ...(c.caption ? { of: c.caption.slice(0, 120) } : {}),
  };
}

/** The car park to drive to: public, within 600 m of the confirmed place. */
export function arrivalFrom(r) {
  const p = r.arrival?.parking;
  if (!p || p.distM > 600) return null;
  return { lonlat: p.lonlat, label: p.name ? `${p.name} (car park)` : `car park ${p.distM} m away`, vehicle: '2wd', source: `OpenStreetMap ${p.osm}: nearest public car park`, checked: today() };
}

function accept(candFile, decFile) {
  const cand = read(candFile), dec = read(decFile);
  const acc = fs.existsSync(ACCEPTED) ? read(ACCEPTED) : { about: 'Harvest results a person accepted (tools/harvest/apply.mjs). Licence, author and links are copied from the source, not typed.', places: {} };
  let n = 0;
  for (const [id, d] of Object.entries(dec)) {
    const r = cand[id];
    if (!r) { console.log(`not in the harvest: ${id}`); continue; }
    // the screen's facts win over a look: a photo geotagged far away or named for elsewhere is never accepted
    const out = new Map(screen(r).verdicts.filter((v) => v.out).map((v) => [v.n, v.out]));
    for (const k of d.photos ?? []) if (out.has(k)) console.log(`refused ${id} #${k}: ${out.get(k)}`);
    const photos = (d.photos ?? []).filter((k) => !out.has(k)).map((k) => r.candidates.find((c) => c.n === k)).filter(Boolean).map(asPhoto);
    acc.places[id] = {
      name: r.place.name, place: d.place ?? 'ok', ...(d.note ? { note: d.note } : {}),
      exists: !!r.check.exists, existsBy: r.check.existsBy ?? [], wikidata: r.place.wikidata ?? null,
      lonlat: r.lonlat, arrival: arrivalFrom(r), photos, by: BY, at: today(),
    };
    n += photos.length;
  }
  fs.writeFileSync(ACCEPTED, JSON.stringify(acc, null, 1) + '\n');
  console.log(`accepted: ${Object.keys(dec).length} places, ${n} photos → ${path.relative(ROOT, ACCEPTED)}`);
}

function apply() {
  const acc = read(ACCEPTED).places;
  const catFile = path.join(ROOT, 'src/data/catalogue.json');
  const cat = read(catFile);
  const byId = new Map();
  for (const e of cat.places) for (const id of [e.id, ...(e.aliases ?? [])]) if (!byId.has(id)) byId.set(id, e);
  const curFile = path.join(ROOT, 'src/data/curatedPlaces.json');
  const cur = read(curFile);
  const world = new Map(read(path.join(ROOT, 'tools/harvest/request-world.json')).places.map((p) => [p.id, p]));
  // a photo shows one place: one already on another entry isn't added again
  const usedBy = new Map();
  for (const x of cat.places) for (const f of [x.photo, ...(x.more ?? [])].filter(Boolean)) usedBy.set(f.file.replace(/_/g, ' '), x.id);
  const stats = { catalogue: 0, cataloguePhotos: 0, arrivals: 0, curated: 0, picks: 0, picksWithPhoto: 0, rejected: 0, notCommons: 0, onAnotherPlace: 0 };
  const picks = [];
  for (const [id, a] of Object.entries(acc)) {
    if (a.place === 'reject') { stats.rejected++; continue; }
    // the app shows Wikimedia Commons photos only (a reviewed licence record and credit page, and phones
    // never contact other photo hosts); a photo accepted from elsewhere is kept in accepted.json, not shown
    const commons = a.photos.filter((p) => p.file.startsWith('File:'));
    stats.notCommons += a.photos.length - commons.length;
    const owner = byId.get(id)?.id ?? `pick:${id}`;
    const photos = commons.filter((p) => { const by = usedBy.get(p.file.replace(/_/g, ' ')); return !by || by === owner; });
    stats.onAnotherPlace += commons.length - photos.length;
    for (const p of photos) usedBy.set(p.file.replace(/_/g, ' '), owner);
    const e = byId.get(id);
    if (e) {
      const all = [...(e.photo ? [e.photo] : []), ...(e.more ?? [])];
      const had = new Set(all.map((p) => p.file));
      const add = photos.filter((p) => !had.has(p.file));
      if (add.length) {
        const list = all.length ? [...all, ...add] : add;
        delete e.photo; delete e.more;
        e.photo = list[0];
        if (list.length > 1) e.more = list.slice(1);
        stats.catalogue++; stats.cataloguePhotos += add.length;
      }
      if (a.arrival && !e.arrival) { e.arrival = a.arrival; stats.arrivals++; }
      continue;
    }
    const c = cur.places.find((x) => x.id === id);
    if (c) {
      const commons = photos[0];
      if (commons && !c.file) { c.file = commons.file; c.reviewed = true; c.note = `${c.note ? c.note + '. ' : ''}Photo from the ${a.at} harvest, looked at by the development session`; stats.curated++; }
      continue;
    }
    const w = world.get(id);
    if (w && a.exists) {
      picks.push({
        id: `pick:${id}`, kind: kindOf(w.kinds), name: w.name, lonlat: a.lonlat, region: `picks-${w.region}`, tier: a.wikidata ? 'corroborated' : 'candidate',
        info: { description: w.why, ...(w.access && w.access !== 'verify' ? { access: w.access } : {}) },
        ...(a.wikidata ? { wikidata: a.wikidata } : {}),
        evidence: { pick: { why: w.why, existsBy: a.existsBy, hiddenGem: !!w.hiddenGem, ...(w.sun ? { sun: w.sun, sunWhy: w.sunWhy } : {}), ...(w.walkMinOneWay ? { walkMin: w.walkMinOneWay } : {}), accessToCheck: w.accessToCheck !== false, at: a.at } },
        ...(a.arrival ? { arrival: a.arrival } : {}),
        ...(photos.length ? { photo: photos[0] } : {}), ...(photos.length > 1 ? { more: photos.slice(1) } : {}),
      });
      stats.picks++; if (photos.length) stats.picksWithPhoto++;
    }
  }
  fs.writeFileSync(catFile, JSON.stringify(cat));
  fs.writeFileSync(curFile, JSON.stringify(cur, null, 1) + '\n');
  const NAMES = { 'sa-adelaide': ['Adelaide (picks)', 'SA', 'AU'], 'sa-hills': ['Adelaide Hills (picks)', 'SA', 'AU'], 'sa-fleurieu': ['Fleurieu (picks)', 'SA', 'AU'], 'sa-barossa': ['Barossa (picks)', 'SA', 'AU'], 'sa-clare': ['Clare Valley (picks)', 'SA', 'AU'], 'sa-kangaroo-island': ['Kangaroo Island (picks)', 'SA', 'AU'], 'sa-flinders': ['Flinders Ranges (picks)', 'SA', 'AU'],
    vic: ['Victoria (picks)', 'VIC', 'AU'], nsw: ['New South Wales (picks)', 'NSW', 'AU'], tas: ['Tasmania (picks)', 'TAS', 'AU'], qld: ['Queensland (picks)', 'QLD', 'AU'], wa: ['Western Australia (picks)', 'WA', 'AU'],
    bali: ['Bali (picks)', 'Bali', 'ID'], 'nz-north': ['New Zealand: North Island (picks)', 'North Island', 'NZ'], 'nz-south': ['New Zealand: South Island (picks)', 'South Island', 'NZ'],
    italy: ['Italy (picks)', 'Italy', 'IT'], croatia: ['Croatia (picks)', 'Croatia', 'HR'], norway: ['Norway (picks)', 'Norway', 'NO'], morocco: ['Morocco (picks)', 'Morocco', 'MA'], egypt: ['Egypt (picks)', 'Egypt', 'EG'] };
  // places checked by hand against their official page (evidence.pick.page) keep that, whatever the harvest found
  for (const p of JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/worldPicks.json'), 'utf8')).places) {
    if (!p.evidence.pick?.page) continue;
    const mine = picks.find((x) => x.id === p.id);
    if (!mine) { picks.push(p); continue; }
    Object.assign(mine.info, p.info);
    if (p.arrival) mine.arrival = p.arrival;
    Object.assign(mine.evidence.pick, { existsBy: p.evidence.pick.existsBy, accessToCheck: p.evidence.pick.accessToCheck, at: p.evidence.pick.at, page: p.evidence.pick.page, ...Object.fromEntries(['walk', 'stay', 'open'].filter((f) => p.evidence.pick[f]).map((f) => [f, p.evidence.pick[f]])) });
  }
  const regions = [...new Set(picks.map((p) => p.region))].map((r) => { const k = r.replace(/^picks-/, ''); const [name, state, country] = NAMES[k] ?? [k, k, '']; return { id: r, name, state, country, pilot: true }; });
  fs.writeFileSync(path.join(ROOT, 'src/data/worldPicks.json'), JSON.stringify({ about: 'Road Less Travelled picks outside the open-data catalogue: proposed for being worth the trip, confirmed to exist by Wikidata or OpenStreetMap (evidence.pick.existsBy), photos looked at. Access marked accessToCheck still needs checking on the day.', built: today(), regions, places: picks }));
  console.log('applied', JSON.stringify(stats));
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd === 'accept') accept(args[0], args[1]);
else if (cmd === 'apply') apply();
else if (cmd) { console.error('usage: apply.mjs accept <candidates.json> <decisions.json> | apply'); process.exit(2); }
