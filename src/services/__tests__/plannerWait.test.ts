/** The planner never leaves someone waiting: a silent places server is given up on, then saved places are used. */
const kv = new Map<string, any>();
jest.mock('../../data/db', () => ({ kvGet: async (k: string, d: any) => kv.get(k) ?? d, kvSet: async (k: string, v: any) => { kv.set(k, v); }, getDb: async () => ({}) }));
jest.mock('../exploreActions', () => ({}));
jest.mock('expo-network', () => ({}), { virtual: true });

import { placesFor } from '../planner';

const silent = jest.fn((_url: string, init: any) => new Promise((_, no) => init.signal.addEventListener('abort', () => no(new Error('aborted')))));

beforeEach(() => { jest.useFakeTimers(); silent.mockClear(); (globalThis as any).fetch = silent; });
afterEach(() => jest.useRealTimers());

test('servers that never answer: saved places within about 75 seconds, not four minutes', async () => {
  let r: any = null;
  const t0 = Date.now();
  placesFor([138.72, -35.0], { maxKm: 60 }, 'any', () => {}).then((x) => { r = { ...x, at: Date.now() - t0 }; });
  for (let s = 0; s < 90 && !r; s++) await jest.advanceTimersByTimeAsync(1000);
  expect(r).not.toBeNull();
  expect(r.at).toBeLessThanOrEqual(77_000);
  expect(r.offline).toBe(true);
  expect(r.places.length).toBeGreaterThan(0); // the catalogue that comes with the app
  expect(silent).toHaveBeenCalledTimes(2); // both servers had their turn
});

test('once a server has failed in this plan, the next search asks nobody', async () => {
  const r = await placesFor([138.72, -35.0], { maxKm: 60 }, 'any', () => {}, undefined, true);
  expect(r.offline).toBe(true);
  expect(silent).not.toHaveBeenCalled();
});
