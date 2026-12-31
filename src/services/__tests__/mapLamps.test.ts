/** The lamps on your own map: lit where you have been, off close by where you haven't, few from far out, and quick with years of roads. */
jest.mock('@react-native-community/netinfo', () => ({ fetch: async () => ({ isConnected: true, isInternetReachable: true }), addEventListener: () => () => {} }));
jest.mock('@maplibre/maplibre-react-native', () => ({ OfflineManager: {} }));
import { projectToSegment } from '../../core/geo';
import type { LonLat } from '../../core/geo';
import { MOST_LIT, MOST_OFF, CLOSE, LAMPS_IN, OFF_IN } from '../../core/mapLamps';
import { metresPerPx } from '../../core/chase';
import { tileKeyFor } from '../../core/roads';
import { getDb } from '../../data/db';
import { mapState, settled } from '../../state/mapState';
import { store } from '../../state/store';
import { lampsFor, watchResting } from '../mapLamps';

// a made-up town: a street every 0.002 degrees each way
const O: LonLat = [20.01, -30.04], STEP = 0.002, N = 24, me = () => store.get().me.id;
const view = (zoom: number, at: LonLat = [O[0] + 0.02, O[1] + 0.02]) => { const m = metresPerPx(zoom, at[1]), w = (195 * m) / 96_400, h = (420 * m) / 110_900; return { zoom, bounds: [at[0] - w, at[1] - h, at[0] + w, at[1] + h] as [number, number, number, number] }; };
async function been(rows: { way: number; seq: number; a: LonLat; b: LonLat }[]) {
  const db = await getDb();
  for (let i = 0; i < rows.length; i += 80) { const some = rows.slice(i, i + 80); await db.runAsync(`INSERT OR IGNORE INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at) VALUES ${some.map(() => '(?,?,?,?,?,?,?,?,45,1,1)').join(',')}`, ...some.flatMap((r) => [me(), `${r.way}:${r.seq}`, r.way, r.seq, r.a[0], r.a[1], r.b[0], r.b[1]])); }
}
const across = (row: number, n = 100): { way: number; seq: number; a: LonLat; b: LonLat }[] => Array.from({ length: n }, (_, i) => ({ way: 1000 + row, seq: i, a: [O[0] + (i * STEP) / 4, O[1] + row * STEP] as LonLat, b: [O[0] + ((i + 1) * STEP) / 4, O[1] + row * STEP] as LonLat }));
const lines: [LonLat, LonLat][] = [];
beforeAll(async () => {
  const ways = [];
  for (let r = 0; r < N; r++) { ways.push({ id: 1000 + r, n: [], nm: `Row ${r}`, h: 'residential', c: Array.from({ length: N }, (_, i) => [O[0] + i * STEP, O[1] + r * STEP]) }, { id: 2000 + r, n: [], nm: `Lane ${r}`, h: 'residential', c: Array.from({ length: N }, (_, i) => [O[0] + r * STEP, O[1] + i * STEP]) }); }
  ways.push({ id: 9, n: [], nm: 'Big Road', h: 'motorway', c: [[O[0], O[1] + 0.021], [O[0] + 0.05, O[1] + 0.021]] });
  const keys = new Set(ways.flatMap((w) => w.c.map((p) => tileKeyFor(p[0], p[1]))));
  for (const k of keys) await (await getDb()).runAsync('INSERT INTO road_tiles (key, fetched_at, data) VALUES (?, 1, ?)', k, JSON.stringify(ways));
  const mine = [8, 9, 10, 11].flatMap((r) => across(r)); mine.forEach((r) => lines.push([r.a, r.b])); await been(mine);
});
const near = (p: LonLat) => Math.min(...lines.map(([a, b]) => projectToSegment(p, a, b).dist));

test('at street level: lit beside the streets gone down, off beside the others, none standing on a lit road', async () => {
  const v = view(15), l = (await lampsFor(v))!, lit = l.filter((x) => x.lit), off = l.filter((x) => !x.lit);
  expect(lit.length).toBeGreaterThan(4); expect(off.length).toBeGreaterThan(2);
  expect(lit.length).toBeLessThanOrEqual(CLOSE.most); expect(off.length).toBeLessThanOrEqual(MOST_OFF);
  for (const x of lit) expect(near(x.on!)).toBeLessThan(1);
  for (const x of off) expect(near(x.on!)).toBeGreaterThan(20);
  for (const x of l) expect(near(x.p)).toBeGreaterThan(6);
  expect(off.every((x) => Math.abs(x.on![1] - (O[1] + 0.021)) > 0.0001)).toBe(true); // never a motorway
});
test('few from far out, only lit ones there, and none from further still', async () => {
  for (const z of [9, 11, 13]) { const l = (await lampsFor(view(z)))!; expect(l.length).toBeGreaterThan(0); expect(l.length).toBeLessThanOrEqual(MOST_LIT); expect(l.every((x) => x.lit)).toBe(true); }
  expect(OFF_IN).toBeGreaterThan(13); expect(await lampsFor(view(LAMPS_IN - 0.5))).toEqual([]);
});
test('moving the map a little moves no lamp, and coming closer keeps those that were there', async () => {
  const at: LonLat = [O[0] + 0.02, O[1] + 0.02], a = (await lampsFor(view(15, at)))!, b = (await lampsFor(view(15, [at[0] + 0.0012, at[1]])))!;
  const both = a.filter((x) => x.lit && x.on![0] > at[0] - 0.002 && x.on![0] < at[0] + 0.002);
  expect(both.length).toBeGreaterThan(1); expect(both.filter((x) => b.some((y) => y.id === x.id && y.p[0] === x.p[0])).length).toBeGreaterThanOrEqual(both.length * 0.7);
  const far = (await lampsFor(view(12, at)))!, close = (await lampsFor(view(13, at)))!, [w, s, e, n] = view(13, at).bounds;
  const seen = far.filter((x) => x.on![0] > w && x.on![0] < e && x.on![1] > s && x.on![1] < n);
  expect(seen.filter((x) => close.some((y) => y.id === x.id)).length).toBeGreaterThanOrEqual(seen.length * 0.7);
});
test('a street lights up once it has been gone down: the map is told when there are new roads, and works nothing out twice', async () => {
  let got: any[] = [], told = 0; Object.assign(mapState, view(15));
  const wait = async (n: number) => { for (let i = 0; i < 200 && told < n; i++) await new Promise((r) => setTimeout(r, 10)); };
  const stop = watchResting((l) => { got = l; told++; });
  await wait(1); const row = O[1] + 12 * STEP, on = () => got.filter((x) => Math.abs(x.on[1] - row) < 1e-6);
  expect(on().some((x) => x.lit)).toBe(false);
  settled(); await new Promise((r) => setTimeout(r, 40)); expect(told).toBe(1);
  await been(across(12)); store.set({ dataVersion: store.get().dataVersion + 1 }); await wait(2);
  expect(on().some((x) => x.lit)).toBe(true); expect(on().every((x) => x.lit)).toBe(true);
  stop(); store.set({ dataVersion: store.get().dataVersion + 1 }); await new Promise((r) => setTimeout(r, 40)); expect(told).toBe(2);
});
test('years of roads: 40 trips, 30,000 stretches', async () => {
  const many = []; for (let r = 0; r < 300; r++) for (let i = 0; i < 100; i++) many.push({ way: 50_000 + r, seq: i, a: [O[0] - 0.3 + i * 0.006, O[1] - 0.3 + r * 0.002] as LonLat, b: [O[0] - 0.3 + (i + 0.08) * 0.006, O[1] - 0.3 + r * 0.002] as LonLat });
  await been(many);
  const ms: Record<number, number> = {};
  for (const z of [9, 11, 13, 15, 16.5]) { const t = performance.now(); const l = (await lampsFor(view(z)))!; ms[z] = Math.round(performance.now() - t); expect(l.length).toBeGreaterThan(0);
    if (z === 11) { const [, s, , n] = view(z).bounds, mid = (s + n) / 2; expect(l.some((x) => x.p[1] > mid)).toBe(true); expect(l.some((x) => x.p[1] < mid)).toBe(true); } } // all over the view, not only one end of it
  if (process.env.SHOW_MS) console.log(JSON.stringify(ms));
  expect(Math.max(...Object.values(ms))).toBeLessThan(3000); // a guard against something running away, not a phone's speed
});
