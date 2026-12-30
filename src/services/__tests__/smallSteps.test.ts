import { m as metres, way } from '../../core/__tests__/helpers';
import { encodePolyline } from '../../core/geo';
import { RoadNetwork, tileKeyFor } from '../../core/roads';

const g = globalThis as any;
g.fetch = jest.fn(async () => { throw new Error('nothing may be asked of the network'); });
jest.mock('../cloud', () => ({ initCloud: async () => {}, getClient: () => null }));
jest.mock('@maplibre/maplibre-react-native', () => ({ OfflineManager: {} }), { virtual: true });
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: { addEventListener: () => () => {}, fetch: async () => ({ isConnected: false }) } }), { virtual: true });
import * as small from '../smallSteps';
import { exportData } from '../dataExport';
import { getDb, kvGet, wipePersonalData } from '../../data/db';
import { store } from '../../state/store';
import { loadRangeMap } from '../mapRange';
import { walksLayer } from '../roadLayer';

const DAY = 86_400_000, NOW = 1_780_000_000_000;
const line = (...c: [number, number][]) => c.slice(1).flatMap(([x, y], i) => Array.from({ length: 20 }, (_, k) => metres(c[i][0] + ((x - c[i][0]) * k) / 19, c[i][1] + ((y - c[i][1]) * k) / 19)));
const garden = Array.from({ length: 60 }, (_, i) => metres(6 * Math.cos(i / 3), 6 * Math.sin(i / 3)));
async function add(id: string, daysAgo: number, pts: [number, number][], o: { activity?: string; steps?: number | null; meters?: number; purpose?: string; points?: boolean } = {}) {
  const db = await getDb(), start = NOW - daysAgo * DAY, end = start + 240_000;
  await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, route, activity, steps, purpose, updated_at) VALUES (?, ?, ?, ?, 'complete', 'driver', ?, ?, ?, ?, ?, ?)",
    id, store.get().me.id, start, end, o.meters ?? 100, JSON.stringify([encodePolyline(pts)]), o.activity ?? 'walk', o.steps === undefined ? 200 : o.steps, o.purpose ?? null, end);
  if (o.points !== false) for (const [i, p] of pts.entries()) await db.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon, acc) VALUES (?, 0, ?, ?, ?, 6)', id, start + (i * 240_000) / pts.length, p[1], p[0]);
}
beforeEach(() => { require('expo-sqlite').__resetAll(); });
beforeEach(async () => { await wipePersonalData(); });
afterEach(() => { expect(g.fetch).not.toHaveBeenCalled(); });

test('a first walk round a garden: one card, shown once, gone when closed', async () => {
  await add('a', 0.01, garden, { meters: 0 });
  const x = (await small.firstMoment(NOW))!;
  expect(x.moment).toMatchObject({ kind: 'first-walk', id: 'a' });
  await small.momentShown(x.moment, NOW);
  expect((await small.firstMoment(NOW + 3600_000))?.moment.id).toBe('a'); // still there when they come back to it
  expect(await small.firstMoment(NOW + 1.5 * DAY)).toBeNull(); // and gone by itself
  await small.closeMoment(x.moment, NOW);
  expect(await small.firstMoment(NOW + 60_000)).toBeNull();
});
test('off means off, nothing shows while recording, and work is never a first', async () => {
  await add('a', 0.01, garden);
  await small.setFirsts(false);
  expect(await small.firstsOn()).toBe(false);
  expect(await small.firstMoment(NOW)).toBeNull();
  await small.setFirsts(true);
  store.set({ recording: { journeyId: 'x' } as any });
  expect(await small.firstMoment(NOW)).toBeNull();
  store.set({ recording: null });
  await wipePersonalData();
  await add('w', 0.01, line([0, 0], [9000, 0]), { activity: 'drive', meters: 9000, purpose: 'work' });
  expect(await small.firstMoment(NOW)).toBeNull();
});
test('a new street comes from the road map already on the phone, and says nothing without one', async () => {
  const net = new RoadNetwork([way(1, [[0, 0], [300, 0]], { nm: 'First Avenue' }), way(2, [[0, 0], [0, 300]], { nm: 'Palm Street' })]);
  expect(small.streetsAlong(line([0, 6], [250, 6]), net)).toEqual(['First Avenue']);
  expect(small.streetsAlong(line([100, -100], [100, 100]), net)).toEqual([]); // only crossed
  await add('g', 9, garden); await add('b', 8, line([0, 0], [250, 0])); await add('c', 0.01, line([0, 0], [0, 200]));
  expect(await small.firstMoment(NOW)).toBeNull(); // no road map here yet
  const db = await getDb(), ways = [way(1, [[0, 0], [300, 0]], { nm: 'First Avenue' }), way(2, [[0, 0], [0, 300]], { nm: 'Palm Street' })];
  const keys = new Set([metres(-60, -60), metres(320, 320), metres(-60, 320), metres(320, -60)].map((p) => tileKeyFor(p[0], p[1])));
  for (const k of keys) await db.runAsync('INSERT INTO road_tiles (key, fetched_at, data) VALUES (?, ?, ?)', k, NOW, JSON.stringify(ways));
  expect((await small.firstMoment(NOW))?.moment).toMatchObject({ kind: 'street', street: 'Palm Street' });
});
test('close up: a garden is an area, a street isn’t, and a walk from a backup still has its shape', async () => {
  await add('a', 3, garden); await add('b', 2, line([0, 0], [150, 0])); await add('c', 1, garden, { points: false });
  const [a, b, c] = await Promise.all(['a', 'b', 'c'].map((x) => small.closeUp(x)));
  expect(a!.area).toBeTruthy(); expect(small.isSmall(a!)).toBe(true);
  expect(b!.area).toBeNull(); expect(small.isSmall(b!)).toBe(true); // four minutes
  expect(c!.area).toBeTruthy(); expect(c!.pts[0].t).toBeNull();
  expect(await small.closeUp('nothing')).toBeNull();
});
test('no map in the app draws laps of a garden as an exact line', async () => {
  await add('a', 1, garden);
  const ringed = (fs: any[]) => { expect(fs).toHaveLength(1); const l = fs[0].geometry.coordinates; expect(l[0][0]).toBeCloseTo(l[l.length - 1][0], 9); expect(l).toHaveLength(41); };
  ringed(JSON.parse(await walksLayer(store.get().me.id)).features);
  const r = await loadRangeMap({ kind: 'range', start: NOW - 5 * DAY, end: NOW } as any, { color: '#000' });
  ringed(r.fc.features); expect(r.walkKm).toBe(0);
});
test('your circle grows from the garden, and drives are only added when asked for', async () => {
  await add('a', 30, garden); await add('b', 14, line([0, 0], [400, 0])); await add('c', 1, line([0, 0], [6000, 0]), { activity: 'drive', meters: 6000 });
  const c = await small.circles();
  expect(c.walk.stages).toHaveLength(2); expect(c.all!.stages).toHaveLength(3);
});
test('what was said stays out of the export and goes with the person’s data', async () => {
  await add('a', 0.01, garden);
  await small.closeMoment((await small.firstMoment(NOW))!.moment, NOW);
  expect(JSON.stringify((await exportData()).data)).not.toMatch(/first-walk|smallSteps/);
  await wipePersonalData();
  expect(await kvGet('smallSteps', null)).toBeNull();
});
test('nothing here can reach the backup, family or live sharing', () => {
  const fs = require('fs'), dir = __dirname + '/../';
  for (const f of ['sync.ts', 'live.ts', 'cloud.ts', 'widgets.ts', 'dataExport.ts']) expect(fs.readFileSync(dir + f, 'utf8')).not.toMatch(/smallSteps/);
  expect(fs.readFileSync(dir + 'smallSteps.ts', 'utf8')).not.toMatch(/fetch\(|getClient|ensureTiles|Notifications/);
});
