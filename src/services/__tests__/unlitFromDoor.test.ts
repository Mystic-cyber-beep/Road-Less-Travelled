/**
 * Today's unlit road when it starts at the front door, all the way through on an Android phone: picked, walked with nobody
 * pressing Start, recorded by the real service from its step counter and locations, and lit when they are home.
 */
import { gauss, m as metres, rng } from '../../core/__tests__/helpers';

const mockPhone = { ring: [] as { t: number; n: number }[], listening: null as boolean | null, now: null as any, gps: 0, cb: null as null | ((r: any) => void), first: null as number | null };
jest.mock('../../../modules/rlt-motion', () => ({
  motionAvailable: () => true, motionPermission: () => true, motionOn: () => true, startMotion: async () => 'ok', stopMotion: async () => {},
  motionEventsRaw: () => '[]', appExitsRaw: () => '[]', endNotice: () => true, quickLooks: () => 'ok', quickNow: () => mockPhone.now, calm: () => { mockPhone.now = null; },
  closerOnFoot: () => { mockPhone.gps++; }, stepReadings: async () => (mockPhone.listening ? [...mockPhone.ring] : []),
  stepWatch: (on: boolean) => { mockPhone.listening = on; if (!on) mockPhone.ring = []; return 'ok'; },
}));
jest.mock('expo-sensors', () => ({
  Pedometer: {
    isAvailableAsync: async () => true, requestPermissionsAsync: async () => ({ granted: true }), getPermissionsAsync: async () => ({ granted: true }),
    watchStepCount: (cb: any) => { mockPhone.cb = cb; mockPhone.first = null; return { remove: () => { mockPhone.cb = null; } }; },
  },
}), { virtual: true });
jest.mock('../../core/sun', () => ({ ...jest.requireActual('../../core/sun'), sunDown: () => false }));
jest.mock('../cloud', () => ({ initCloud: async () => {}, getClient: () => null }));
jest.mock('@maplibre/maplibre-react-native', () => ({ OfflineManager: {} }), { virtual: true });
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: { addEventListener: () => () => {}, fetch: async () => ({ isConnected: false }) } }), { virtual: true });

jest.setTimeout(60_000);
const g = globalThis as any;
g.fetch = jest.fn(async () => ({ ok: false, status: 404, json: async () => ({}) }));
let m: { auto: typeof import('../autoTrack'); store: typeof import('../../state/store').store; db: typeof import('../../data/db'); tracking: typeof import('../tracking') };
let clock: jest.SpyInstance;
const T0 = 1_780_000_000_000, one = async (sql: string, ...a: any[]) => (await m.db.getDb()).getFirstAsync<any>(sql, ...a);

beforeEach(async () => {
  require('expo-sqlite').__resetAll(); require('expo-location');
  Object.assign(g.__loc, { started: false, options: null, geofence: null, foreground: true, failStart: false });
  Object.assign(mockPhone, { ring: [], listening: null, now: null, gps: 0, cb: null, first: null });
  jest.resetModules();
  require('react-native').Platform.OS = 'android';
  m = { auto: require('../autoTrack'), store: require('../../state/store').store, db: require('../../data/db'), tracking: require('../tracking') };
  clock = jest.spyOn(Date, 'now').mockImplementation(() => T0);
});
afterEach(async () => { clock.mockRestore(); await new Promise((r) => setTimeout(r, 30)); });
afterAll(() => new Promise((r) => setTimeout(r, 12_500)));


/** One made-up lane from the gate and nothing else about: 400 m, a dead end, so it is there and back. */
async function lane() {
  const { tilesAround } = require('../roadData') as typeof import('../roadData'), db = await m.db.getDb();
  const ways = [{ id: 1, n: Array.from({ length: 9 }, (_, i) => i + 1), c: Array.from({ length: 9 }, (_, i) => metres(6 + i * 50, 0)), h: 'residential', nm: 'Fern Lane', cr: 0 }];
  for (const k of tilesAround(metres(0, 0), 4000)) await db.runAsync('INSERT OR REPLACE INTO road_tiles (key, fetched_at, data) VALUES (?, ?, ?)', k, T0, JSON.stringify(ways));
}
async function walk(from: number, secs: number, where: (s: number) => number, spm: number) {
  const r = rng(4); let total = 7000;
  for (let s = 1; s <= secs; s++) {
    const t = from + s * 1000; clock.mockImplementation(() => t); total += spm / 60;
    if (spm && s % 5 === 0) { const n = Math.round(total); if (mockPhone.listening) mockPhone.ring.push({ t, n }); if (mockPhone.cb) { mockPhone.first ??= n - 1; mockPhone.cb({ steps: n - mockPhone.first, t, total: n }); } }
    const rec = m.store.get().recording;
    if (s % (rec ? 3 : 10)) continue;
    const [longitude, latitude] = metres(where(s) + gauss(r) * 2, gauss(r) * 3);
    await g.__tasks.get('rlt-location-recording')({ data: { locations: [{ timestamp: t, coords: { latitude, longitude, accuracy: rec ? 8 : 25, speed: null, heading: null } }] }, error: null });
  }
  return from + secs * 1000;
}
const setOff = async (secs: number) => {
  await m.db.kvSet('walk:steps', true);
  await m.db.kvSet('autoTrack', { enabled: true, walks: true, pausedUntil: null });
  await m.auto.loadAutoTrack(); await m.auto.ensureWatcher();
  const [lon, lat] = metres(0, 0);
  await m.db.kvSet('auto:anchor', { lat, lon, at: T0 - 600_000 });
  mockPhone.ring = [{ t: T0 - 500_000, n: 7000 }];
  const back = await walk(T0, secs, (s) => (secs / 2 - Math.abs(s - secs / 2)) * 1.35, 108);
  await walk(back, 700, () => 0, 0);
  await (require('../processing') as typeof import('../processing')).processPending();
};

test('a lane that starts at the door lights up after a walk that starts at the door', async () => {
  await lane();
  const { unlitToday } = require('../unlit') as typeof import('../unlit'), door = metres(0, 0), u = await unlitToday(door);
  expect(u).toMatchObject({ state: 'dark', pick: { name: 'Fern Lane', mode: 'walk', loop: false } });
  await setOff(600); // to the far end and home, and nothing pressed
  expect(m.store.get().recording).toBeNull();
  expect(await one('SELECT activity FROM journeys')).toEqual({ activity: 'walk' });
  expect(await unlitToday(door)).toMatchObject({ state: 'lit', fresh: true, pick: { name: 'Fern Lane' } });
});

test('turning back a third of the way along doesn’t light it', async () => {
  await lane();
  const { unlitToday } = require('../unlit') as typeof import('../unlit'), door = metres(0, 0);
  await unlitToday(door); await setOff(240);
  expect((await one('SELECT COUNT(*) n FROM journeys')).n).toBe(1);
  expect((await unlitToday(door)).state).toBe('dark');
});
