/**
 * Roads worked through while the app is behind another. Android then runs no timers, but calls to the phone still come
 * back; and the app must be able to hear that it was opened again in the middle of a large square, not after it.
 */
import { AppState } from 'react-native';
jest.mock('expo-file-system/legacy', () => ({ documentDirectory: '/docs/', getInfoAsync: jest.fn(() => new Promise((r) => setImmediate(() => r({ exists: true })))) }));
jest.mock('@react-native-community/netinfo', () => ({ fetch: async () => ({ isConnected: true, isInternetReachable: true }), addEventListener: () => () => {} }));
import * as R from '../roadData';

const app = AppState as { currentState: string }, g = globalThis as any, timeout = g.setTimeout;
const square = (n: number) => JSON.stringify(Array.from({ length: n }, (_, i) => ({ id: i + 1, n: [i * 2, i * 2 + 1], c: [[138.71, -34.81], [138.711, -34.81]], h: 'residential', nm: `Sample ${i}`, cr: 0 })));
/** Behind another app: a timer is taken down and never runs. */
const leave = () => { app.currentState = 'background'; g.setTimeout = (() => 0) as any; };
const open = () => { app.currentState = 'active'; g.setTimeout = timeout; };
afterEach(open);

test('opened again in the middle of a large square: the app hears it at once, and the work then makes room as usual', async () => {
  const text = square(60_000);
  leave();
  let done = false, heard: boolean | null = null, turns = 0;
  setImmediate(() => { heard = !done; open(); const tick = () => { turns++; if (!done) setImmediate(tick); }; tick(); });
  const ways = await R.waysIn(text); done = true;
  expect(heard).toBe(true); // not only once all of it was read
  expect(turns).toBeGreaterThan(3);
  expect(ways).toHaveLength(60_000);
});

test('storing a big answer: named for the problem report, with room for a press between joining it and handing it over', async () => {
  const B = require('../busy') as typeof import('../busy'), P = require('../pauses') as typeof import('../pauses'), db = await (require('../../data/db') as typeof import('../../data/db')).getDb() as any, said: string[] = [];
  const busy = jest.spyOn(B, 'busy').mockImplementation((job, run) => { if (job === 'storing roads') said.push('work'); return run(); }), pause = jest.spyOn(P, 'yieldToUI').mockImplementation(async () => { said.push('pause'); });
  const key = '2774_-697', ways = JSON.parse(square(3000)); await R.saveTiles(ways, [key]);
  busy.mockRestore(); pause.mockRestore();
  expect(said.slice(-3)).toEqual(['work', 'pause', 'work']); // the joining, room, the handing over
  R.resetRoadMemory(); expect(JSON.parse((await db.getFirstAsync('SELECT data FROM road_tiles WHERE key = ?', key)).data)).toEqual(ways);
  await db.runAsync('DELETE FROM road_tiles'); R.resetRoadMemory();
});

test('left alone behind another app, with no timer ever running, roads are still fetched, kept and built', async () => {
  const elements = Array.from({ length: 20_000 }, (_, i) => ({ type: 'way', id: i + 1, nodes: [i * 2 + 1, i * 2 + 2], tags: { highway: 'residential' }, geometry: [{ lat: -34.81, lon: 138.71 + (i % 100) * 0.0003 }, { lat: -34.8102, lon: 138.71 + (i % 100) * 0.0003 }] }));
  g.fetch = jest.fn(async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ elements }) }));
  leave();
  const key = '2774_-697';
  expect(await R.ensureTiles([key])).toEqual([]);
  R.resetRoadMemory(); // as after a restart: read back from the phone
  expect((await R.loadNetwork([key])).wayCount).toBe(20_000);
});
