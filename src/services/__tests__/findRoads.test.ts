/** Made-up squares of map in the real format: what counts as a dirt road, joined up, and what is never given or sent. */
import { LonLat, haversine } from '../../core/geo';
import { straight } from '../../core/bySteps';
import * as C from '../../core/findRoads';

// ——— a very small writer of the vector tile format ———
const num = (n: number): number[] => { const o: number[] = []; do { o.push((n % 128) + (n >= 128 ? 128 : 0)); n = Math.floor(n / 128); } while (n); return o; };
const field = (f: number, b: number[]) => [...num(f * 8 + 2), ...num(b.length), ...b], text = (s: string) => [...Buffer.from(s)], zz = (n: number) => num(n < 0 ? -2 * n - 1 : 2 * n);
type F = { tags: Record<string, string>; pts: [number, number][]; kind?: number };
function layer(name: string, feats: F[]): number[] {
  const keys: string[] = [], vals: string[] = [], at = (l: string[], x: string) => (l.includes(x) ? l.indexOf(x) : l.push(x) - 1);
  const fs = feats.flatMap((f) => {
    const tags = Object.entries(f.tags).flatMap(([k, v]) => [...num(at(keys, k)), ...num(at(vals, v))]); let x = 0, y = 0;
    const geom = f.pts.flatMap(([a, b], i) => { const o = [...(i === 0 ? num(9) : i === 1 ? num((f.pts.length - 1) * 8 + 2) : []), ...zz(a - x), ...zz(b - y)]; x = a; y = b; return o; });
    return field(2, [...field(2, tags), ...num(24), ...num(f.kind ?? 2), ...field(4, geom)]);
  });
  return field(3, [...field(1, text(name)), ...fs, ...keys.flatMap((k) => field(3, text(k))), ...vals.flatMap((v) => field(4, field(1, text(v)))), ...num(40), ...num(4096)]);
}
/** A road: its line under, and its name over the top. */
type R = { n?: string; cls?: string; surface?: string; access?: string; pts: [number, number][] };
const tile = (roads: R[], towns: [number, number][] = []) => new Uint8Array([
  ...layer('transportation', roads.map((r) => ({ tags: { class: r.cls ?? 'minor', ...(r.surface ? { surface: r.surface } : {}), ...(r.access ? { access: r.access } : {}) }, pts: r.pts }))),
  ...layer('transportation_name', roads.filter((r) => r.n).map((r) => ({ tags: { class: r.cls ?? 'minor', name: r.n!, 'name:fr': 'Rue' }, pts: r.pts }))),
  ...layer('place', towns.map((p) => ({ tags: { class: 'town', name: 'Town' }, pts: [p], kind: 1 }))),
]);
const A: C.Square = [3623, 2480], B: C.Square = [3624, 2480]; // next to each other, about 8 km a side
const read = (roads: R[], at = A, zoom = 12) => ({ at, q: straight(C.readSquare(tile(roads), at, zoom)) });
const found = (...s: { at: C.Square; q: C.SquareRoads }[]) => straight(C.joinRoads(s));
const dirt = 'unpaved';

test('a road cut by the edge of a square is one road, and the bit both squares draw is counted once', () => {
  const r = found(read([{ n: 'Long Road', surface: dirt, pts: [[2000, 1000], [4160, 1000]] }]), read([{ n: 'Long Road', surface: dirt, pts: [[-64, 1000], [2000, 1000]] }], B)).roads;
  expect(r).toHaveLength(1); expect(r[0].km).toBeCloseTo(8.1, 0); expect(r[0].dirt).toBe(100);
  const l = r[0].line, way = Math.sign(l[l.length - 1][0] - l[0][0]); for (let i = 1; i < l.length; i++) expect((l[i][0] - l[i - 1][0]) * way).toBeGreaterThanOrEqual(-1e-5); // never doubles back
  // alone, it says which square it goes on into
  expect(found(read([{ n: 'Long Road', surface: dirt, pts: [[2000, 1000], [4160, 1000]] }])).roads[0].on).toEqual([B]);
});
test('private roads, tracks and service roads are never given, whatever their surface', () => {
  const pts = (y: number): [number, number][] => [[500, y], [3500, y]];
  const r = found(read([{ n: 'Shut Road', surface: dirt, access: 'no', pts: pts(500) }, { n: 'Old Track', cls: 'track', surface: dirt, pts: pts(1000) }, { n: 'Farm Drive', cls: 'service', surface: dirt, pts: pts(1500) }, { n: 'Open Road', surface: dirt, pts: pts(2000) },
    { n: 'Half Road', surface: dirt, pts: pts(2500) }, { n: 'Half Road', surface: dirt, access: 'no', pts: [[3500, 2500], [3900, 2500]] }]));
  expect(r.roads.map((x) => x.name)).toEqual(['Open Road']); expect(r.dropped).toMatchObject({ private: 1, tracks: 1 });
});
test('a surface nobody marked is not known, never dirt', () => {
  const r = found(read([{ n: 'Who Knows Road', pts: [[500, 500], [3500, 500]] }, { n: 'Sealed Road', surface: 'paved', pts: [[500, 900], [3500, 900]] },
    { n: 'Part Road', surface: dirt, pts: [[200, 1500], [1500, 1500]] }, { n: 'Part Road', pts: [[1500, 1500], [2000, 1500]] }, { n: 'Part Road', surface: dirt, pts: [[2000, 1500], [3500, 1500]] }]));
  expect(r.roads.map((x) => x.name)).toEqual(['Part Road']); expect(r.dropped.notKnown).toBe(1);
  expect(r.roads[0].dirt).toBeGreaterThan(80); expect(r.roads[0].dirt + r.roads[0].unsaid).toBe(100); expect(r.roads[0].unsaid).toBeGreaterThan(10);
});
test('sealed ends are cut off, a sealed middle stays and is counted, and less than 2 km of dirt isn’t given', () => {
  const r = found(read([{ n: 'Mixed Road', surface: 'paved', pts: [[0, 500], [1000, 500]] }, { n: 'Mixed Road', surface: dirt, pts: [[1000, 500], [2000, 500]] }, { n: 'Mixed Road', surface: 'paved', pts: [[2000, 500], [2200, 500]] }, { n: 'Mixed Road', surface: dirt, pts: [[2200, 500], [3200, 500]] },
    { n: 'Short Road', surface: dirt, pts: [[500, 1500], [1300, 1500]] }])).roads;
  expect(r.map((x) => x.name)).toEqual(['Mixed Road']); expect(r[0].km).toBeCloseTo(4.3, 0); expect(r[0].dirt).toBeGreaterThan(88); expect(r[0].dirt).toBeLessThan(95);
});
test('where the map left the name out for a bit, the road goes on along the dirt that is there; other dirt isn’t given that name', () => {
  const r = found(read([{ n: 'Gap Road', surface: dirt, pts: [[200, 500], [1500, 500]] }, { surface: dirt, pts: [[1500, 500], [1700, 700], [1900, 500]] }, { n: 'Gap Road', surface: dirt, pts: [[1900, 500], [3200, 500]] }, { surface: dirt, pts: [[1500, 2500], [3900, 2500]] }])).roads;
  expect(r).toHaveLength(1); expect(r[0].km).toBeGreaterThan(5.9); expect(r[0].line.some((p) => p[1] < r[0].line[0][1] - 0.002)).toBe(true);
});
test('the winding, long one away from town comes first', () => {
  const wind: [number, number][] = Array.from({ length: 30 }, (_, i) => [300 + i * 100, 3000 + (i % 2 ? 120 : 0)]);
  const q = straight(C.readSquare(tile([{ n: 'Flat Road', surface: dirt, pts: [[500, 500], [2000, 500]] }, { n: 'Winding Road', surface: dirt, pts: wind }], [[1200, 400]]), A));
  expect(found({ at: A, q }).roads.map((r) => r.name)).toEqual(['Winding Road', 'Flat Road']);
});
test('a file that isn’t a right square is refused, and nothing read from the phone is trusted', () => {
  expect(() => straight(C.readSquare(tile([{ n: 'Long Road', surface: dirt, pts: [[0, 0], [4000, 0]] }]).slice(0, 60), A))).toThrow();
  expect(straight(C.readSquare(new Uint8Array(0), A)).r).toEqual([]);
  expect(C.squareOk({ v: 1, r: [{ n: 1 }], t: [], d: 0, g: [], k: [] })).toBe(false); expect(C.squareOk(null)).toBe(false);
});

// ——— the whole of it, with a made-up map service ———
const g = globalThis as any;
const corner = ([x, y]: C.Square, fx: number, fy: number): LonLat => { const n = 4096; return [((x + fx) / n) * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + fy)) / n))) * 180) / Math.PI]; };
const MID = corner(A, 0.5, 0.5);
let asked: string[] = [], mode: 'ok' | 'offline' | 'busy' = 'ok', m: { f: typeof import('../findRoads'); db: typeof import('../../data/db') }, onAsk = () => {};
const MAP: R[] = [{ n: 'One Road', surface: dirt, pts: [[200, 500], [3800, 500]] }, { n: 'Two Road', surface: dirt, pts: [[200, 2000], [3800, 2000]] }];
g.fetch = jest.fn(async (url: string): Promise<any> => {
  asked.push(url); onAsk();
  if (mode === 'offline') throw new TypeError('Network request failed');
  if (mode === 'busy') return { ok: false, status: 429, headers: { get: () => '600' } };
  if (url.endsWith('/planet')) return { ok: true, status: 200, json: async () => ({ tiles: ['https://tiles.openfreemap.org/planet/x/{z}/{x}/{y}.pbf'] }) };
  const b = url.endsWith(`/12/${A.join('/')}.pbf`) ? tile(MAP) : new Uint8Array(0);
  return { ok: true, status: 200, url, headers: { get: () => null }, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) };
});
beforeEach(() => {
  require('expo-sqlite').__resetAll(); jest.resetModules(); asked = []; mode = 'ok'; onAsk = () => {};
  require('node:fs').rmSync(`${g.__fsRoot}/cache`, { recursive: true, force: true });
  m = { f: require('../findRoads'), db: require('../../data/db') };
});
/** `from` to `to` of One Road driven, by this person. */
const drive = async (user: string, from: number, to: number, y = 500) => { const d = await m.db.getDb(); for (let i = 0; i < 20; i++) { const a = corner(A, (from + ((to - from) * i) / 20) / 4096, y / 4096), b = corner(A, (from + ((to - from) * (i + 1)) / 20) / 4096, y / 4096);
  await d.runAsync('INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, 1, 1)', user, `${y}:${i}`, i, a[0], a[1], b[0], b[1], haversine(a, b)); } };
const look = (o: Partial<Parameters<typeof m.f.findDirtRoads>[0]> = {}) => m.f.findDirtRoads({ center: MID, km: 6, avoidDriven: false, ...o });

test('finds them, checked ones marked, and only squares of map are asked for: the same for anywhere in the square, and not again the next time', async () => {
  const r = await look(), a = m.f.aboutFind(r)!;
  expect(r.filter((x) => !x.checked).map((x) => x.name).sort()).toEqual(['One Road', 'Two Road']);
  expect(r.find((x) => x.name === 'One Road')).toMatchObject({ dirtPct: 100, checked: false, newPct: null }); // nothing recorded on this phone: not known
  expect(r.filter((x) => x.checked).every((x) => x.id.startsWith('scenic:'))).toBe(true); expect(r.some((x) => x.checked)).toBe(true);
  expect(a).toMatchObject({ offline: false, missing: 0, reachedKm: 6 });
  expect(asked.every((u) => /^https:\/\/tiles\.openfreemap\.org\/planet(\/x\/1[23]\/\d+\/\d+\.pbf)?$/.test(u))).toBe(true); expect(asked.length).toBeLessThan(m.f.MOST_ASKED);
  const first = asked; asked = [];
  await new Promise((ok) => setTimeout(ok, 50)); expect((await look()).length).toBe(r.length); expect(asked).toEqual([]);
  require('node:fs').rmSync(`${g.__fsRoot}/cache`, { recursive: true, force: true });
  await look({ center: corner(A, 0.05, 0.9) }); expect([...asked].sort()).toEqual(first.filter((u) => u.endsWith('.pbf')).sort());
});
test('how much is new comes from this person’s own roads, and a crossing or somebody else’s drive doesn’t count', async () => {
  const me = (require('../../state/store') as typeof import('../../state/store')).store.get().me.id;
  await drive(me, 200, 3000); await drive('somebody-else', 200, 3800, 2000);
  const r = await look(), one = r.find((x) => x.name === 'One Road')!, two = r.find((x) => x.name === 'Two Road')!;
  expect(one.newPct).toBeGreaterThan(18); expect(one.newPct).toBeLessThan(27); expect(two.newPct).toBe(100);
  expect((await look({ avoidDriven: true })).map((x) => x.name)).not.toContain('One Road');
});
test('with no reception: the checked roads and what the phone has, and it says so', async () => {
  mode = 'offline'; const r = await look(); expect(r.length).toBeGreaterThan(0); expect(r.every((x) => x.checked)).toBe(true); expect(m.f.aboutFind(r)).toMatchObject({ offline: true, asked: 0, reachedKm: 0 });
  mode = 'ok'; await look(); await new Promise((ok) => setTimeout(ok, 50));
  mode = 'offline'; const again = await look(); expect(again.map((x) => x.name)).toContain('One Road'); expect(m.f.aboutFind(again)!.offline).toBe(false); // everything was on the phone
});
test('told it is too busy, it stops asking', async () => {
  await look({ center: [20, 20] }); // knows the address
  mode = 'busy'; asked = []; const r = await look(); expect(m.f.aboutFind(r)!.offline).toBe(true); expect(asked.length).toBeLessThanOrEqual(m.f.AT_ONCE);
  asked = []; await look(); expect(asked).toEqual([]);
});
test('stopped part way, it asks for nothing more and gives an empty list', async () => {
  const c = new AbortController(); onAsk = () => { if (asked.length === 3) c.abort(); };
  expect(await look({ signal: c.signal })).toEqual([]); const n = asked.length; await new Promise((ok) => setTimeout(ok, 50)); expect(asked.length).toBe(n); expect(n).toBeLessThan(8);
  expect(await look({ signal: c.signal })).toEqual([]); expect(await look({ center: [NaN, 0] })).toEqual([]);
});
