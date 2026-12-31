/** The lamps on your own map after years of it: 900 trips and 30,000 pieces of road, in a town with a full road map. Made-up roads. */
import * as fs from 'fs';
jest.mock('@react-native-community/netinfo', () => ({ fetch: async () => ({ isConnected: true, isInternetReachable: true }), addEventListener: () => () => {} }));
jest.mock('@maplibre/maplibre-react-native', () => ({ OfflineManager: {} }));
import { metresPerPx } from '../../core/chase';
import { LonLat, encodePolyline } from '../../core/geo';
import { groundFor, restingLamps, restingSteps, streetSteps, walkSteps, walked, fineOf } from '../../core/mapLamps';
import { straight } from '../../core/bySteps';
import { tileKeyFor } from '../../core/roads';
import { getDb } from '../../data/db';
import { store } from '../../state/store';
import { lampsFor } from '../mapLamps';
import { savedWays } from '../roadData';
import { longest, notOurs } from './ownTime';

jest.setTimeout(120_000);
const HELD = 50, O: LonLat = [20.0, -30.05], NOTE = process.env.LONG_NOTE, STEP = 0.0009, ROWS = 100;
const view = (zoom: number) => { const at: LonLat = [O[0] + 0.045, O[1] + 0.045], m = metresPerPx(zoom, at[1]), w = (195 * m) / 96_400, h = (420 * m) / 110_900; return { zoom, bounds: [at[0] - w, at[1] - h, at[0] + w, at[1] + h] as [number, number, number, number] }; };
const walks: LonLat[][] = [];
let keys: string[] = [];
beforeAll(async () => {
  const db = await getDb(), me = store.get().me.id;
  for (const m of ['getAllAsync', 'getFirstAsync'] as const) { const was = (db as any)[m].bind(db); (db as any)[m] = async (...a: unknown[]) => { const r = await was(...a); notOurs(); return r; }; }
  // every second street of the town gone down, end to end, and the same again round about: 30,000 pieces, all near enough to be in one view
  await db.execAsync('BEGIN');
  for (let r = 0; r < 300; r++) for (let k = 0; k < 100; k += 10) {
    const some = Array.from({ length: 10 }, (_, j) => k + j), y = O[1] + (r - 100) * STEP * 2;
    await db.runAsync(`INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at) VALUES ${some.map(() => '(?,?,?,?,?,?,?,?,45,1,1)').join(',')}`, ...some.flatMap((i) => [me, `${r}:${i}`, r, i, O[0] + i * STEP, y, O[0] + (i + 1) * STEP, y]));
  }
  let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let t = 0; t < 900; t++) { // 600 walks of 200 bends, 300 drives
    let p: LonLat = [O[0] + rnd() * 0.09, O[1] + rnd() * 0.09]; const line = Array.from({ length: 200 }, () => (p = [p[0] + (rnd() - 0.5) * 0.0004, p[1] + (rnd() - 0.4) * 0.0004])), walk = t % 3 < 2; if (walk) walks.push(line);
    await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, activity, distance_m, new_m, route, updated_at) VALUES (?, ?, ?, ?, 'complete', 'driver', ?, 3000, 1, ?, 1)", `t${t}`, me, t * 1e6, t * 1e6 + 9e5, walk ? 'walk' : 'drive', JSON.stringify([encodePolyline(line)]));
  }
  // the town's road map: 5,000 streets
  const tiles = new Map<string, any[]>();
  for (let r = 0; r < 5000; r++) { const y = O[1] + ((r % ROWS) + 0.5) * STEP, x = O[0] + Math.floor(r / ROWS) * 0.0018, c = Array.from({ length: 8 }, (_, i) => [x + i * 0.00025, y]); const k = tileKeyFor(x, y); if (!tiles.has(k)) tiles.set(k, []); tiles.get(k)!.push({ id: 10_000 + r, n: [], nm: `Street ${r}`, h: 'residential', c }); }
  for (const [k, w] of tiles) await db.runAsync('INSERT INTO road_tiles (key, fetched_at, data) VALUES (?, 1, ?)', k, JSON.stringify(w));
  keys = [...tiles.keys()]; await db.execAsync('COMMIT');
});

test('this file would notice: the same work in one go is held up too long', async () => {
  const v = view(13), { box, s } = groundFor(v);
  const { most } = await longest(async () => { for (const z of [11, 13]) { const u = groundFor(view(z)); restingLamps(straight(walkSteps(walks.map(walked), u.box, fineOf(u.s))), [], view(z), u.s); } restingLamps(straight(walkSteps(walks.map(walked), box, fineOf(s))), straight(streetSteps((await savedWays(keys)).values(), box)), v, s); });
  if (NOTE) fs.appendFileSync(NOTE, `lamps, in one go: ${most.toFixed(0)} ms\n`);
  expect(most).toBeGreaterThan(HELD);
});
test('however close the map is, the app is never held up while its lamps are worked out', async () => {
  for (const z of [9, 11, 12.9, 13, 14, 14.6, 15.5, 17]) {
    let n = 0; const { most, all } = await longest(async () => { n = (await lampsFor(view(z)))!.length; });
    if (NOTE) fs.appendFileSync(NOTE, `lamps, zoom ${z}: longest ${most.toFixed(1)} ms, all ${all.toFixed(0)} ms, ${n} lamps\n`);
    expect(n).toBeGreaterThan(0); expect([z, most < HELD]).toEqual([z, true]);
  }
});
/** The longest single step of a piece of work: the best of several goes, so what else the computer is doing doesn't count. */
function longestStep(work: () => Generator<void, any, void>): number {
  let best: number[] = [];
  for (let g = 0; g < 6; g++) { const it = work(), took: number[] = []; for (;;) { const t = performance.now(), x = it.next(); took.push(performance.now() - t); if (x.done) break; } best = best.length ? best.map((b, i) => Math.min(b, took[i])) : took; }
  return Math.max(...best);
}
test('no single step is a lump of work: a phone twenty times slower can still stop often enough', async () => {
  const ways = [...(await savedWays(keys)).values()], all = walks.map(walked);
  for (const z of [11, 13, 14.6, 15.5]) {
    const v = view(z), { box, s } = groundFor(v), been = straight(walkSteps(all, box, fineOf(s))), streets = z > 14.5 ? straight(streetSteps(ways, box)) : [];
    const most = [longestStep(() => walkSteps(all, box, fineOf(s))), longestStep(() => streetSteps(ways, box)), longestStep(() => restingSteps(been, streets, v, s))];
    if (NOTE) fs.appendFileSync(NOTE, `one step, zoom ${z}: walks ${most[0].toFixed(2)}, streets ${most[1].toFixed(2)}, lamps ${most[2].toFixed(2)} ms; ${been.length} walked, ${streets.length} streets\n`);
    expect([z, Math.max(...most) < 2]).toEqual([z, true]);
  }
});
