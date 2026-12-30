/**
 * A few laps of a garden, or one lap of the block, is a walk. These replay them through the real recorder,
 * with a phone's drifting GPS, beside phones that only sat on a table.
 */
import { gauss, m as metres, rng } from '../../core/__tests__/helpers';

jest.setTimeout(60_000);
const g = globalThis as any;
g.fetch = jest.fn(async () => ({ ok: false, status: 404, json: async () => ({}) }));
const pedo = { subs: 0, cb: null as null | ((r: { steps: number; t?: number }) => void), emit(steps: number) { this.cb?.({ steps, t: Date.now() }); } };
jest.mock('expo-sensors', () => ({
  Pedometer: {
    isAvailableAsync: async () => true, requestPermissionsAsync: async () => ({ granted: true }), getPermissionsAsync: async () => ({ granted: true }),
    watchStepCount: (cb: any) => { pedo.subs++; pedo.cb = cb; return { remove: () => { pedo.subs--; pedo.cb = null; } }; },
    getStepCountAsync: async () => ({ steps: 0 }),
  },
}), { virtual: true });
jest.mock('../cloud', () => ({ initCloud: async () => {}, getClient: () => null }));
jest.mock('@maplibre/maplibre-react-native', () => ({ OfflineManager: {} }), { virtual: true });
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: { addEventListener: () => () => {}, fetch: async () => ({ isConnected: false }) } }), { virtual: true });

let m: { tracking: typeof import('../tracking'); auto: typeof import('../autoTrack'); proc: typeof import('../processing'); store: typeof import('../../state/store').store; db: typeof import('../../data/db') };
const one = async (sql: string, ...a: any[]) => (await m.db.getDb()).getFirstAsync<any>(sql, ...a);
const send = (locs: any[]) => g.__tasks.get('rlt-location-recording')({ data: { locations: locs }, error: null });

let clock: jest.SpyInstance;
beforeEach(() => {
  require('expo-sqlite').__resetAll();
  require('expo-location');
  Object.assign(g.__loc, { started: false, options: null, geofence: null, foreground: true, failStart: false });
  pedo.subs = 0; pedo.cb = null;
  jest.resetModules();
  require('react-native').Platform.OS = 'android';
  m = { tracking: require('../tracking'), auto: require('../autoTrack'), proc: require('../processing'), store: require('../../state/store').store, db: require('../../data/db') };
  clock = jest.spyOn(Date, 'now');
});
afterEach(async () => { clock.mockRestore(); await new Promise((r) => setTimeout(r, 30)); });
afterAll(() => new Promise((r) => setTimeout(r, 12_500)));

const T0 = 1_780_000_000_000;
type XY = [number, number];
/** The recorder is fed one batch each 15 s: where the person is, what the GPS says (drifting, `sd` metres), and their steps. */
async function live(from: number, secs: number, where: (s: number) => XY, stepsPerMin: number, start = 0, sd = 4, seed = 5): Promise<number> {
  const r = rng(seed); let ex = 0, ey = 0;
  for (let s = 0; s < secs; s += 15) {
    const batch = Array.from({ length: 5 }, (_, i) => {
      const at = s + (i + 1) * 3, k = 0.94, w = sd * Math.sqrt(1 - k * k);
      ex = ex * k + gauss(r) * w; ey = ey * k + gauss(r) * w;
      const [x, y] = where(at), [longitude, latitude] = metres(x + ex, y + ey);
      return { timestamp: from + at * 1000, coords: { latitude, longitude, accuracy: 9, speed: where === still ? 0 : null, heading: null } };
    });
    clock.mockImplementation(() => from + (s + 15) * 1000);
    if (stepsPerMin) pedo.emit(start + Math.round(((s + 15) / 60) * stepsPerMin));
    await send(batch);
  }
  return start + Math.round((secs / 60) * stepsPerMin);
}
/** round and round a garden, eight metres across */
const garden = (s: number): XY => [4 * Math.cos(s / 5), 4 * Math.sin(s / 5)];
const still = (): XY => [0, 0];
/** once round a block, 100 m by 60 m, back at the start after `lap` seconds */
const block = (s: number, lap = 270): XY => {
  const d = Math.min(1, s / lap) * 320;
  return d < 100 ? [d, 0] : d < 160 ? [100, d - 100] : d < 260 ? [260 - d, 60] : [0, 320 - d];
};
async function start(steps = true) {
  clock.mockImplementation(() => T0);
  if (steps) await m.db.kvSet('walk:steps', true);
  expect((await m.tracking.startJourney('passenger', 'walk')).ok).toBe(true);
  return m.store.get().recording!.journeyId;
}
async function check(steps = true) {
  clock.mockImplementation(() => T0);
  await m.db.kvSet('walk:steps', steps);
  await m.db.kvSet('autoTrack', { enabled: true, walks: true, pausedUntil: null });
  await m.auto.loadAutoTrack();
  await m.tracking.startAutoCheck(require('../../core/driveDetect').newDetectState(T0), 'driver');
  return m.store.get().recording!.journeyId;
}
const mins = (j: any) => (j.ended_at - j.started_at) / 60_000;

describe('a walk the person started', () => {
  test.each([1, 4, 10])('%i minutes round the garden is kept, with its steps', async (n) => {
    const id = await start();
    const steps = await live(T0, n * 60, garden, 70);
    await m.tracking.finishJourney();
    await m.proc.processJourney(id, { quiet: true });
    const j = await one('SELECT * FROM journeys WHERE id = ?', id);
    expect(j).toMatchObject({ status: 'complete', activity: 'walk', steps });
    expect(mins(j)).toBeCloseTo(n, 0);
  });
  test('laps of the garden aren’t “stopped”: the walk carries on past eight minutes, and ends when the steps do', async () => {
    const id = await start();
    const steps = await live(T0, 14 * 60, garden, 70);
    expect(m.store.get().recording?.journeyId).toBe(id);
    await live(T0 + 14 * 60_000, 11 * 60, still, 0, steps);
    expect(m.store.get().recording).toBeNull();
    const j = await one('SELECT * FROM journeys WHERE id = ?', id);
    expect(mins(j)).toBeGreaterThan(13); expect(mins(j)).toBeLessThan(16);
    expect(j.steps).toBe(steps);
  });
  test('without a step counter, a walk that stayed close in isn’t cut down to its first half minute', async () => {
    const id = await start(false);
    await live(T0, 12 * 60, garden, 0);
    expect(m.store.get().recording).toBeNull(); // nothing the phone knows says it is still a walk
    expect(mins(await one('SELECT * FROM journeys WHERE id = ?', id))).toBeGreaterThan(7);
  });
  test('home from a real walk, Finish forgotten: pottering about doesn’t keep it going', async () => {
    const id = await start();
    let n = await live(T0, 6 * 60, (s) => [s * 1.3, 0], 100);
    n = await live(T0 + 6 * 60_000, 10 * 60, () => [468, 0], 40, n);
    expect(m.store.get().recording).toBeNull();
    const j = await one('SELECT * FROM journeys WHERE id = ?', id);
    expect(mins(j)).toBeLessThan(8);
  });
});

describe('a walk nobody pressed anything for', () => {
  test('once round the block and home inside the check is a walk, and ends when they got back', async () => {
    const id = await check();
    const n = await live(T0, 270, block, 100);
    await live(T0 + 270_000, 11 * 60, still, 0, n);
    expect(m.store.get().recording).toBeNull();
    const j = await one('SELECT * FROM journeys WHERE id = ?', id);
    expect(j).toMatchObject({ activity: 'walk', steps: n });
    expect(mins(j)).toBeGreaterThan(3.5); expect(mins(j)).toBeLessThan(6);
    await m.proc.processJourney(id, { quiet: true });
    expect((await one('SELECT distance_m FROM journeys WHERE id = ?', id)).distance_m).toBeGreaterThan(250);
  });
  test('no step counter: nothing proves it was a walk, so nothing is kept (as before)', async () => {
    const id = await check(false);
    await live(T0, 9 * 60, block, 0);
    expect(await one('SELECT id FROM journeys WHERE id = ?', id)).toBeNull();
  });
  test.each([[4, 0], [15, 0], [25, 0], [15, 30], [25, 60]])('a parked phone drifting %i m, %i steps a minute indoors: never a walk', async (sd, spm) => {
    for (let seed = 1; seed <= 6; seed++) {
      const id = await check();
      await live(T0, 9 * 60, still, spm, 0, sd, seed * 31);
      expect(await one('SELECT id FROM journeys WHERE id = ?', id)).toBeNull();
    }
  });
});
