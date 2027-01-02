/**
 * Which toilets, playgrounds, picnic tables, barbecues, drinking water and named paths the map shows round each of the app's own places.
 * Only what the map says, and only close enough to be called "near": a park's own boundary is used where the map has one, but never
 * further than FAR from where the app sends people, because "near" has to stay true in a park the size of a town. Nothing found is left
 * out of the file, and the app then says nothing. The same extract always makes the same file.
 *   tools/roads/around.sh <extract.osm.pbf> <out.json> <w,s,e,n>      (does the osmium part, then this)
 */
import * as fs from 'node:fs';
import * as readline from 'node:readline';
import { LonLat, haversine } from '../../src/core/geo';
import { mergeSamePlaces } from '../../src/core/canonical';
import { foldName } from '../../src/core/placeMatch';
import { Place, THEMED_KINDS } from '../../src/core/places';
import { MAP_THINGS, MapFacts, MapThing } from '../../src/core/mapFacts';

/** Metres: with no boundary; outside one but by the car park; and the most in any park. */
export const NEAR = 300, GATE = 150, FAR = 3000, SHORTEST = 200, MOST_PATHS = 4;
/** Shops and the like: a playground down the street is nothing to do with them. */
const NOT_THESE = ['cafe', 'thrift', 'market', ...THEMED_KINDS];
export interface Spot { id: string; ids: string[]; name: string; kind: string; points: LonLat[] }
type Box = [number, number, number, number];
interface Shape { box: Box; rings: LonLat[][][] }
const KEPT_OUT = /^(private|no|customers|members|permit|residents|employees|students)$/;

const boxOf = (l: LonLat[]): Box => l.reduce<Box>((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [180, 90, -180, -90]);
const inRing = (p: LonLat, r: LonLat[]) => { let hit = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > p[1] !== r[j][1] > p[1] && p[0] < ((r[j][0] - r[i][0]) * (p[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) hit = !hit; return hit; };
const inside = (p: LonLat, s: Shape) => p[0] >= s.box[0] && p[0] <= s.box[2] && p[1] >= s.box[1] && p[1] <= s.box[3] && s.rings.some(([out, ...holes]) => inRing(p, out) && !holes.some((h) => inRing(p, h)));
const shape = (g: any): Shape | null => { const rings = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : null; return rings && { rings, box: boxOf(rings.flatMap((r: LonLat[][]) => r[0])) }; };
/** osmium's "a" ids: twice the way's, or twice the relation's and one. */
const osmId = (id: string) => (id[0] !== 'a' ? id : Number(id.slice(1)) % 2 ? `r${(Number(id.slice(1)) - 1) / 2}` : `w${Number(id.slice(1)) / 2}`);
const middle = (g: any): LonLat => { if (g.type === 'Point') return g.coordinates; const b = boxOf((g.coordinates.flat(Infinity) as number[]).reduce<LonLat[]>((l, v, i, all) => (i % 2 ? l : [...l, [v, all[i + 1]]]), [])); return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; };

const thingsIn = (t: Record<string, string>): MapThing[] => {
  if (['access', 'foot'].some((k) => KEPT_OUT.test(t[k] ?? '')) || ['disused', 'abandoned', 'demolished', 'removed', 'razed'].some((k) => t[k] === 'yes') || /^(closed|no)$/.test(t.operational_status ?? '')) return [];
  const out: MapThing[] = [];
  if (t.amenity === 'toilets') out.push('toilets'); if (t.leisure === 'playground') out.push('playground'); if (t.leisure === 'picnic_table') out.push('tables'); if (t.amenity === 'bbq') out.push('barbecues');
  if ((t.amenity === 'drinking_water' || t.drinking_water === 'yes') && t.drinking_water !== 'no') out.push('water');
  return out;
};

export async function around(lines: AsyncIterable<string> | Iterable<string>, spots: Spot[], date: string): Promise<MapFacts> {
  const things: { at: LonLat; what: MapThing[] }[] = [], schools: Shape[] = [], parks: { id: string; name: string; s: Shape }[] = [], ways: { name: string; l: LonLat[] }[] = [];
  for await (const line of lines) {
    if (!line.trim()) continue;
    const f = JSON.parse(line), t = f.properties ?? {}, s = shape(f.geometry), what = thingsIn(t);
    if (what.length) things.push({ at: middle(f.geometry), what });
    if (s && /^(school|kindergarten|childcare)$/.test(t.amenity ?? '')) schools.push(s);
    else if (s && (/^(park|nature_reserve|garden)$/.test(t.leisure ?? '') || /^(protected_area|national_park)$/.test(t.boundary ?? '') || t.landuse === 'recreation_ground')) parks.push({ id: `osm:${osmId(String(f.id))}`, name: foldName(t.name), s });
    if (f.geometry.type === 'LineString' && /^(path|footway|steps|bridleway)$/.test(t.highway ?? '') && t.name && !/^(sidewalk|crossing)$/.test(t.footway ?? '') && !['access', 'foot'].some((k) => KEPT_OUT.test(t[k] ?? ''))) ways.push({ name: t.name.trim(), l: f.geometry.coordinates });
  }
  // one path is often drawn in many pieces: those of one name that touch are one
  const trails: { name: string; l: LonLat[][]; box: Box; m: number }[] = [], byName = new Map<string, LonLat[][]>();
  for (const w of ways) { const l = byName.get(w.name); if (l) l.push(w.l); else byName.set(w.name, [w.l]); }
  const len = (l: LonLat[]) => l.slice(1).reduce((m, p, i) => m + haversine(l[i], p), 0);
  for (const [name, all] of byName) {
    const up = all.map((_, i) => i), top = (i: number): number => (up[i] === i ? i : (up[i] = top(up[i]))), seen = new Map<string, number>();
    all.forEach((l, i) => l.forEach((p) => { const k = p.join(), j = seen.get(k); if (j === undefined) seen.set(k, i); else up[top(i)] = top(j); }));
    const sets = new Map<number, LonLat[][]>(); all.forEach((l, i) => { const k = top(i); sets.set(k, [...(sets.get(k) ?? []), l]); });
    for (const l of sets.values()) trails.push({ name, l, box: boxOf(l.flat()), m: l.reduce((m, x) => m + len(x), 0) });
  }
  const places: MapFacts['places'] = {}; let bounded = 0;
  for (const p of [...spots].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    if (NOT_THESE.includes(p.kind)) continue;
    const near = (q: LonLat) => Math.min(...p.points.map((x) => haversine(x, q))), name = foldName(p.name);
    const own = parks.find((x) => p.ids.includes(x.id)) ?? parks.find((x) => name && x.name === name && p.points.some((q) => inside(q, x.s)));
    const here = (q: LonLat) => { const d = near(q); return own ? d <= GATE || (d <= FAR && inside(q, own.s)) : d <= NEAR; };
    const pad = FAR / 90_000, all = boxOf(p.points), box: Box = [all[0] - pad, all[1] - pad, all[2] + pad, all[3] + pad];
    const got = new Set<MapThing>();
    for (const t of things) if (t.at[0] > box[0] && t.at[0] < box[2] && t.at[1] > box[1] && t.at[1] < box[3] && here(t.at) && t.what.some((w) => !got.has(w)) && !schools.some((s) => inside(t.at, s))) t.what.forEach((w) => got.add(w));
    const paths: [string, number, boolean][] = [];
    for (const t of trails) {
      if (t.box[0] > box[2] || t.box[2] < box[0] || t.box[1] > box[3] || t.box[3] < box[1]) continue;
      let m = 0; for (const l of t.l) for (let i = 1; i < l.length; i++) if (here([(l[i - 1][0] + l[i][0]) / 2, (l[i - 1][1] + l[i][1]) / 2])) m += haversine(l[i - 1], l[i]);
      if (m >= SHORTEST) paths.push([t.name, m, m > 0.9 * t.m]);
    }
    const best = new Map<string, [string, number, boolean]>(); // two pieces of one name that don't touch: how long it is isn't known
    for (const x of paths) { const k = foldName(x[0]), o = best.get(k); best.set(k, o ? [o[0], o[1] + x[1], false] : x); }
    // the map's whole of it gives its length; one that carries on past here is only "part of", because how much of it is near says nothing
    const l = [...best.values()].sort((a, b) => Number(b[2]) - Number(a[2]) || b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, MOST_PATHS).map(([n, m, whole]): [string, number] | [string] => (whole ? [n, Math.round(m / 100) * 100] : [n]));
    if (!got.size && !l.length) continue;
    if (own) bounded++;
    places[p.id] = { ...(got.size ? { has: MAP_THINGS.filter((x) => got.has(x)) } : {}), ...(l.length ? { paths: l } : {}) };
  }
  console.log(`${spots.filter((p) => !NOT_THESE.includes(p.kind)).length} places looked round (${spots.length} with the shops), ${Object.keys(places).length} with something near, ${bounded} of them by their own boundary`);
  for (const t of MAP_THINGS) console.log(`  ${t}: ${Object.values(places).filter((x) => x.has?.includes(t)).length}`);
  console.log(`  named paths: ${Object.values(places).filter((x) => x.paths).length}`);
  return { about: 'Made by tools/roads/around.sh. What the map shows near each place: not checked by anybody, and never mixed with what was.', credit: '© OpenStreetMap contributors', licence: 'ODbL 1.0, openstreetmap.org/copyright', date, places };
}
/** A line to each place, so a newer map shows what changed. */
export const written = (f: MapFacts) => { const { places, ...top } = f; return `${JSON.stringify(top).slice(0, -1)},"places":{\n${Object.entries(places).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n')}\n}}\n`; };

/** The app's own places inside the area, each once, with where it sends people. */
export function ourSpots([w, s, e, n]: Box): Spot[] {
  const { catalogue, asPlace } = require('../../src/services/catalogue') as typeof import('../../src/services/catalogue'), { curatedDestinations, asCuratedPlace, arrivalFor } = require('../../src/services/curation') as typeof import('../../src/services/curation');
  const all = mergeSamePlaces<Place>([...curatedDestinations().map(asCuratedPlace), ...catalogue().places.map(asPlace)].filter((p) => p.name && !p.route), haversine);
  return all.filter((p) => p.lonlat[0] >= w && p.lonlat[0] <= e && p.lonlat[1] >= s && p.lonlat[1] <= n).map((p) => { const a = arrivalFor(p); return { id: p.id, ids: [p.id, ...(p.aliases ?? [])], name: p.name!, kind: p.kind, points: [p.lonlat, ...(a ? [a.lonlat as LonLat] : [])] }; });
}
if (/around\.ts$/.test(process.argv[1] ?? '')) (async () => {
  const [from, to] = process.argv.slice(2), arg = (k: string) => process.argv[process.argv.indexOf(k) + 1], date = arg('--date');
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) throw new Error('--date is the day the map data is from');
  const f = await around(readline.createInterface({ input: fs.createReadStream(from) }), ourSpots(arg('--area').split(',').map(Number) as Box), date), { gzipSync } = await import('node:zlib'), text = written(f);
  if (!Object.keys(f.places).length) throw new Error('nothing was found near any place: that is never true of a real map');
  fs.writeFileSync(to, text); console.log(`${to}: ${(text.length / 1024).toFixed(1)} KB, ${(gzipSync(text).length / 1024).toFixed(1)} KB packed`);
})().catch((e) => { console.error(e); process.exit(1); });
