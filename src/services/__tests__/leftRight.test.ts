import { m as metres, drive, way } from '../../core/__tests__/helpers';
import { tileKeyFor } from '../../core/roads';

const g = globalThis as any;
g.fetch = jest.fn(async () => { throw new Error('offline'); });
jest.mock('../cloud', () => ({ initCloud: async () => {}, getClient: () => null }));
jest.mock('@maplibre/maplibre-react-native', () => ({ OfflineManager: {} }), { virtual: true });
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: { addEventListener: () => () => {}, fetch: async () => ({ isConnected: false }) } }), { virtual: true });
const mockSpoken: string[] = []; const mockHow: any[] = []; let mockThere = true;
jest.mock('expo-speech', () => ({ getAvailableVoicesAsync: async () => (mockThere ? [{ identifier: 'karen', name: 'Karen', language: 'en-AU', quality: 'Default' }] : []) }));
const mockNative: Record<string, any> = {};
jest.mock('expo-modules-core', () => ({ requireOptionalNativeModule: (n: string) => mockNative[n] ?? null }), { virtual: true });
let mockHear: (f: any[]) => void = () => {};
jest.mock('../tracking', () => ({ onLiveFixes: (l: any) => { mockHear = l; return () => { mockHear = () => {}; }; } }));
mockNative.ExpoSpeech = { speak: (_: string, s: string, o: any) => { mockSpoken.push(s); mockHow.push(o); }, stop: () => {} };
import * as LR from '../leftRight';
import { resetAreaNetwork, resetRoadMemory } from '../roadData';
import { exportData } from '../dataExport';
import { getDb, wipePersonalData } from '../../data/db';
import { store } from '../../state/store';

const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const NET = [
  way(1, [[0, 0], [600, 0], [2400, 0]], { nm: 'Long Road', nodes: [1, 2, 3] }),
  way(2, [[600, 0], [600, 1500]], { nm: 'North Street', nodes: [2, 4] }), way(3, [[600, 0], [600, -1500]], { nm: 'South Street', nodes: [2, 5] }),
];
async function roads() {
  const db = await getDb();
  const keys = new Set<string>(); for (let x = -4000; x <= 6000; x += 1000) for (let y = -4000; y <= 4000; y += 1000) { const p = metres(x, y); keys.add(tileKeyFor(p[0], p[1])); }
  for (const k of keys) await db.runAsync('INSERT OR REPLACE INTO road_tiles (key, fetched_at, data) VALUES (?, ?, ?)', k, Date.now(), JSON.stringify(NET));
}
async function rec(id: string, o: any = {}) {
  await (await getDb()).runAsync("INSERT INTO journeys (id, user_id, started_at, status, role, activity, updated_at) VALUES (?, ?, 1, 'recording', 'passenger', 'drive', 1)", id, store.get().me.id);
  store.set({ recording: { journeyId: id, state: 'recording', seg: 0, startedAt: 1, role: 'passenger', ...o } });
}
async function ride(path: [number, number][], after = Date.now()) {
  for (const f of drive(path, { speed: 14, noise: 2 })) { mockHear([{ timestamp: after + (f.t as number), coords: { longitude: f.lon, latitude: f.lat, speed: 14, accuracy: 6 } }]); await wait(0); }
}
beforeEach(async () => { require('expo-sqlite').__resetAll(); resetRoadMemory(); resetAreaNetwork(); await wipePersonalData(); await (await getDb()).runAsync('DELETE FROM road_tiles'); mockSpoken.length = 0; });
afterEach(() => { LR.endLeftRight(); store.set({ recording: null }); });

test('it listens to the recording there is, calls one way early, and adds up new road', async () => {
  await roads(); await rec('a'); await LR.beginLeftRight(true);
  expect(LR.leftRightView().journeyId).toBe('a');
  await ride([[0, 0], [1200, 0]]);
  expect(mockSpoken).toHaveLength(1);
  expect(mockSpoken[0]).toMatch(/if you like\.|You choose!/);
  expect(LR.leftRightView().newM).toBeGreaterThan(1000);
  expect(await LR.wasLeftRight('a')).toBe(true); expect(await LR.wasLeftRight('b')).toBe(false);
  expect((await (await getDb()).getAllAsync('SELECT id FROM journeys')).length).toBe(1); // never a second recording
});
test('no road map and no reception: it draws, says so, and calls nothing', async () => {
  await rec('a'); await LR.beginLeftRight(true); await ride([[0, 0], [1200, 0]]);
  expect(mockSpoken).toEqual([]); expect(LR.leftRightView()).toMatchObject({ roads: false, call: null, newM: 0 });
});
test('silent when switched off, when nobody but the driver could use it, on the way home, and after leaving', async () => {
  await roads(); await rec('a');
  await LR.beginLeftRight(false); await ride([[0, 0], [700, 0]]); expect(mockSpoken).toEqual([]);
  LR.endLeftRight(); await LR.setLeftRightPrefs({ calls: false, dirt: false });
  await LR.beginLeftRight(true); await ride([[0, 0], [700, 0]]); expect(mockSpoken).toEqual([]);
  LR.endLeftRight(); await LR.setLeftRightPrefs({ calls: true, dirt: false });
  await LR.beginLeftRight(true); LR.stopCalls(); await ride([[0, 0], [700, 0]]); expect(mockSpoken).toEqual([]);
  LR.endLeftRight(); await ride([[0, 0], [700, 0]]); expect(LR.leftRightView().journeyId).toBeNull();
});
test('coming back to the screen counts what was already driven, once', async () => {
  await roads(); await rec('a');
  const db = await getDb();
  for (const f of drive([[0, 0], [1000, 0]], { speed: 14, noise: 2 })) await db.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed) VALUES (?, 0, ?, ?, ?, 6, 14)', 'a', f.t, f.lat, f.lon);
  await LR.beginLeftRight(true);
  const n = LR.leftRightView().newM;
  expect(n).toBeGreaterThan(850); expect(n).toBeLessThan(1101); expect(mockSpoken).toEqual([]);
  LR.endLeftRight(); await LR.beginLeftRight(true); expect(LR.leftRightView().newM).toBeCloseTo(n, 0);
  expect((await LR.setOffFrom('a'))![0]).toBeCloseTo(metres(0, 0)[0], 3);
});
test('the picture: turns, new roads counted once each, what was saved on the way; none of it in an export or a backup', async () => {
  const db = await getDb(), me = store.get().me.id;
  await rec('a'); await LR.beginLeftRight(true);
  for (const f of drive([[0, 0], [600, 0], [600, 600]], { speed: 14, noise: 2 })) await db.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon, acc) VALUES (?, 0, ?, ?, ?, 6)', 'a', f.t, f.lat, f.lon);
  expect(await LR.shapeOf('a')).toBeNull(); // still going
  await db.runAsync("UPDATE journeys SET status = 'pending', ended_at = 500000, distance_m = 1200 WHERE id = 'a'");
  expect(await LR.shapeOf('a')).toMatchObject({ newRoads: null, waiting: true }); // no reception yet: not "none"
  await db.runAsync("UPDATE journeys SET status = 'complete' WHERE id = 'a'");
  const ex = (id: string, w: number, name: string | null, len: number, us = 0) => db.runAsync("INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, name, highway, unsealed, first_at, last_at, times, first_journey) VALUES (?, ?, ?, 0, 0, 0, 0, 0, ?, ?, 'residential', ?, 1, 1, 1, 'a')", me, id, w, len, name, us);
  await ex('p1', 1, 'Long Road', 50); await ex('p2', 1, 'Long Road', 50); await ex('p3', 2, 'North Street', 300, 1); await ex('p4', 7, 'Corner Street', 20);
  await db.runAsync("INSERT INTO discoveries (id, user_id, title, category, lat, lon, visited_at, created_at, updated_at) VALUES ('d', ?, 'A big old tree', 'other', 0, 0, 5000, 5000, 5000)", me);
  const s = (await LR.shapeOf('a'))!;
  expect(s.turns).toEqual({ left: 1, right: 0 });
  expect(s.newRoads!.map((r) => [r.name, r.dirt])).toEqual([['North Street', true], ['Long Road', false]]);
  expect(s.finds).toEqual([expect.objectContaining({ name: 'A big old tree', what: 'saved' })]);
  expect(JSON.stringify((await exportData()).data)).not.toMatch(/leftRight/);
  const fs = require('fs'); for (const f of ['sync.ts', 'live.ts', 'cloud.ts']) expect(fs.readFileSync(`${__dirname}/../${f}`, 'utf8')).not.toMatch(/leftRight/);
});
test('it never starts, stops or changes a recording by itself', () => {
  expect(require('fs').readFileSync(`${__dirname}/../leftRight.ts`, 'utf8')).not.toMatch(/startJourney|finishJourney|watchPositionAsync|startLocationUpdates|INSERT|UPDATE /);
});
test('it speaks in the voice chosen for directions, and in the usual one when that has gone', async () => {
  const V = require('../voice') as typeof import('../voice'); await roads(); await V.setVoice({ id: 'karen', title: 'Karen' });
  await rec('v1'); await LR.beginLeftRight(true); await ride([[0, 0], [700, 0]]); await wait(); expect(mockSpoken).toHaveLength(1); expect(mockHow.at(-1).voice).toBe('karen');
  LR.endLeftRight(); mockThere = false; V.forgetVoices(); await rec('v2'); await LR.beginLeftRight(true); await ride([[0, 0], [700, 0]]); await wait(); expect(mockSpoken).toHaveLength(2); expect(mockHow.at(-1).voice).toBeUndefined();
  await V.setVoice(null);
});
