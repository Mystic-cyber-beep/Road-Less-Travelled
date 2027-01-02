/** The road map that comes with the app: made by tools/roads, read a square at a time, and used before any road server. Made-up roads. */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { m, longestStep } from '../../core/__tests__/helpers';
import type { LonLat } from '../../core/geo';
import { pack } from '../../../tools/roads/pack';
import { build } from '../../../tools/roads/build';

process.env.EXPO_PUBLIC_NAVIGATION = '1';
jest.mock('expo-router', () => ({ router: { push: () => {} } }));
const NEAR = { minLon: 138.55, minLat: -34.95, maxLon: 138.65, maxLat: -34.85 }, box = { minLon: 138.5, minLat: -35, maxLon: 138.7, maxLat: -34.8 };
const road = (id: number, name: string, nodes: number[], pts: [number, number][], tags = {}) => JSON.stringify({ type: 'way', id, nodes, tags: { highway: 'residential', name, ...tags }, geometry: pts.map(([x, y]) => { const [lon, lat] = m(x, y); return { lat, lon }; }) });
const LINES = [
  road(1, 'Pretend Street', [1, 2, 3], [[0, 0], [0, 500], [0, 900]]), road(2, 'Invented Avenue', [2, 4], [[0, 500], [400, 500]]), road(3, 'Made-up Lane', [3, 5, 4], [[0, 900], [400, 900], [400, 500]]),
  JSON.stringify({ type: 'relation', id: 9, tags: { type: 'restriction', restriction: 'no_right_turn' }, members: [{ type: 'way', ref: 1, role: 'from' }, { type: 'node', ref: 2, role: 'via' }, { type: 'way', ref: 2, role: 'to' }] }),
];
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rlt-pack-')), file = path.join(dir, 'roads.zip');
let asked: string[] = [];
const sq = () => require('../shippedRoads') as typeof import('../shippedRoads'), go = (from: LonLat, to: LonLat, again = false) => (require('../routing') as typeof import('../routing')).getRoute({ from, to, again });
beforeAll(async () => { await build({ lines: (async function* () { yield* LINES; })(), out: dir, date: '2026-12-29', area: box, name: 'made-up' } as any); const p = pack(dir, NEAR); fs.writeFileSync(file, p.file); expect(p.list.turns).toBe(true); });
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
beforeEach(() => {
  jest.resetModules(); require('expo-sqlite').__resetAll(); asked = [];
  (globalThis as any).fetch = async (_: string, o: any) => { asked.push(decodeURIComponent(o.body)); throw new Error('Network request failed'); };
  sq().useRoadsIn(file);
});

test('a first route near home asks nobody anything, and keeps a banned turn', async () => {
  const r = await go(m(0, 5), m(390, 500));
  expect(asked).toEqual([]); expect(r.steps.map((s) => s.road).filter(Boolean)).toEqual(['Pretend Street', 'Made-up Lane', 'Invented Avenue']); expect(r.note).toBeUndefined();
  const db = await (require('../../data/db') as typeof import('../../data/db')).getDb();
  expect(await db.getFirstAsync('SELECT COUNT(*) AS n FROM road_tiles')).toEqual({ n: 0 }); // the map of where they've been isn't touched
});
test('a short street between two main roads, far from both ends, is used when every street is on the phone', async () => {
  const d = path.join(dir, 'two'), wide = { minLon: 138.4, minLat: -35.1, maxLon: 138.8, maxLat: -34.7 }, main = { highway: 'primary', maxspeed: '80' };
  const lines = [road(1, 'First Highway', [1, 2, 3], [[-6600, 0], [-2300, 0], [5200, -2500]], main), road(2, 'Second Highway', [4, 5, 6], [[-6600, 400], [-2300, 400], [5200, 400]], main), road(3, 'Meyer Street', [2, 5], [[-2300, 0], [-2300, 400]]), road(4, 'Far Road', [3, 6], [[5200, -2500], [5200, 400]], main)];
  await build({ lines: (async function* () { yield* LINES.slice(3); yield* lines; })(), out: d, date: '2026-12-29', area: wide, name: 'two' } as any); const f = path.join(dir, 'two.zip'); fs.writeFileSync(f, pack(d, wide).file); sq().useRoadsIn(f);
  const r = await go(m(-6500, 0), m(5000, 400)); expect(r.steps.map((x) => x.road).filter(Boolean)).toEqual(['First Highway', 'Meyer Street', 'Second Highway']);
  expect(asked).toEqual([]);
});
test('roads a server gave since are used instead, and older ones are not', async () => {
  const { getDb } = require('../../data/db') as typeof import('../../data/db'), db = await getDb(), key = (p: LonLat) => `${Math.floor(p[0] * 20 + 1e-9)}_${Math.floor(p[1] * 20 + 1e-9)}`;
  const put = async (at: number, nm: string) => { (require('../phoneRoutes') as typeof import('../phoneRoutes')).forgetPhoneRoads(); (require('../roadData') as typeof import('../roadData')).resetRoadMemory(); await db.runAsync('INSERT OR REPLACE INTO road_tiles (key, fetched_at, data) VALUES (?, ?, ?)', key(m(0, 0)), at, JSON.stringify([{ id: 1, n: [1, 2, 3], c: [m(0, 0), m(0, 500), m(0, 900)], h: 'residential', nm }])); return (await go(m(0, 5), m(0, 800))).steps[0].road; };
  expect(await put(Date.parse('2026-12-01'), 'Old Name')).toBe('Pretend Street'); expect(await put(Date.parse('2026-12-30'), 'New Name')).toBe('New Name'); expect(asked).toEqual([]);
});
test('outside it, or with a damaged file, the road servers are asked as before', async () => {
  await expect(go(m(-9000, 0), m(-8000, 0))).rejects.toMatchObject({ why: 'offline' }); expect(asked.length).toBeGreaterThan(0);
  const b = fs.readFileSync(file), bad = path.join(dir, 'bad.zip'); b.fill(7, b.indexOf('squares.bin') + 11, b.lastIndexOf('roads.json') - 60); fs.writeFileSync(bad, b);
  sq().useRoadsIn(bad); asked = []; await expect(go(m(0, 5), m(390, 500))).rejects.toMatchObject({ why: 'offline' }); expect(asked.length).toBeGreaterThan(0);
  fs.writeFileSync(bad, 'nonsense'); sq().useRoadsIn(bad); expect(await sq().shippedRoads()).toBeNull();
});
test('the one in the repository is empty, so the code carries no map, and a normal build has none at all', () => {
  expect(fs.statSync('assets/roads/roads.zip').size).toBeLessThan(1000);
  expect(fs.readFileSync('src/config/shippedRoads.ts', 'utf8')).toMatch(/EXPO_PUBLIC_NAVIGATION === '1' && process\.env\.EXPO_PUBLIC_STORE !== '1' \? require/);
});
test('a town of roads is put together in small pieces', async () => {
  const { WayGraph } = require('../../core/wayGraph') as typeof import('../../core/wayGraph'), { gently } = require('../../core/slices') as typeof import('../../core/slices'), { breather } = require('../pauses') as typeof import('../pauses');
  const ways = Array.from({ length: 20_000 }, (_, i) => { const x = (i % 200) * 60, y = Math.floor(i / 200) * 60; return { id: i + 1, n: [i, i + 1, i + 201], c: [m(x, y), m(x + 60, y), m(x + 60, y + 60)] as LonLat[], h: 'residential' }; });
  const all = await longestStep(async () => new WayGraph(ways)), bits = await longestStep(async () => { const g = await gently(WayGraph.making(ways, { turns: [], round: [] }), breather()); return g!; });
  expect(bits.result.edges).toBe(all.result.edges); expect(bits.longest).toBeLessThan(all.longest / 2);
});
test('a square is unpacked a little at a time, and comes out exactly as it went in', () => {
  const { gzipSync, strToU8 } = require('fflate') as typeof import('fflate'), { textOf } = sq();
  const text = Array.from({ length: 9000 }, (_, i) => `${i}:${(i * 7919) % 10_007},Rue de l’Église ${i}é Ōtaki 道路 🛣`).join('|'), raw = strToU8(text), b = gzipSync(raw); // letters of one, two, three and four bytes, cut anywhere
  const w = textOf(b, raw.length); let n = 0, r = w.next(); while (!r.done) { n++; r = w.next(); }
  expect(r.value === text).toBe(true); expect(n).toBeGreaterThan(raw.length / 16_384 + b.length / 4096 - 1);
  const all = (x: Uint8Array, size: number) => () => { const v = textOf(x, size); while (!v.next().done); };
  expect(all(b.subarray(0, b.length - 400), raw.length)).toThrow(); expect(all(b, raw.length + 1)).toThrow(); expect(all(b, raw.length - 1)).toThrow();
});
test('for work somebody waits for, a piece lasts as long as the last wait did, never longer than it may', async () => {
  const { breather } = require('../pauses') as typeof import('../pauses'), real = global.setTimeout;
  let now = 1000, drawing = 200, waits = 0; const clock = jest.spyOn(Date, 'now').mockImplementation(() => now);
  (global as any).setTimeout = (f: () => void) => { waits++; now += drawing; queueMicrotask(f); return 0; };
  const runs = async (most?: number) => { waits = 0; const rest = breather(most); for (let i = 0; i < 400; i++) { now += 1; await rest(); } return waits; };
  try { expect(await runs()).toBe(33); expect(await runs(40)).toBe(10); drawing = 3; expect(await runs(40)).toBe(33); } finally { (global as any).setTimeout = real; clock.mockRestore(); }
});
