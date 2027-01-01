/** Through the real recording service: short walks with "Count my steps" off (Android), and an iPhone's walk from when they set off. */
import { m as metres } from '../../core/__tests__/helpers';

const mockPhone = { ring: [] as { t: number; n: number }[], rate: (_: number) => 0, cb: null as null | ((r: any) => void), first: null as number | null };
const mockSteps = (a: number, b: number) => { let n = 0; for (let t = a; t < b; t += 1000) n += mockPhone.rate(t) / 60; return Math.round(n); };
jest.mock('../../../modules/rlt-motion', () => ({
  motionAvailable: () => true, motionPermission: () => true, motionOn: () => true, startMotion: async () => 'ok', stopMotion: async () => {}, motionEventsRaw: () => '[]', appExitsRaw: () => '[]', endNotice: () => true,
  quickLooks: () => 'ok', quickNow: () => null, calm: () => {}, closerOnFoot: () => {}, stepReadings: async () => [...mockPhone.ring], stepWatch: () => 'ok',
}));
jest.mock('expo-sensors', () => ({ Pedometer: {
  isAvailableAsync: async () => true, requestPermissionsAsync: async () => ({ granted: true }), getPermissionsAsync: async () => ({ granted: true }),
  getStepCountAsync: async (a: Date, b: Date) => ({ steps: mockSteps(+a, +b) }), watchStepCount: (cb: any) => { mockPhone.cb = cb; mockPhone.first = null; return { remove: () => { mockPhone.cb = null; } }; },
} }), { virtual: true });
jest.mock('../cloud', () => ({ initCloud: async () => {}, getClient: () => null }));
jest.mock('@maplibre/maplibre-react-native', () => ({ OfflineManager: {} }), { virtual: true });
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: { addEventListener: () => () => {}, fetch: async () => ({ isConnected: false }) } }), { virtual: true });
jest.setTimeout(60_000);
const g = globalThis as any; g.fetch = jest.fn(async () => ({ ok: false, status: 404, json: async () => ({}) }));
const ZONE = (require('fs').readFileSync(require('path').join(__dirname, '../autoTrack.ts'), 'utf8') as string).match(/const ZONE_TASK = '([^']+)'/)![1];
const T0 = 1_780_000_000_000;
let m: { auto: typeof import('../autoTrack'); store: typeof import('../../state/store').store; db: typeof import('../../data/db'); tracking: typeof import('../tracking') }, clock: jest.SpyInstance;
async function ready(os: string, count: boolean) {
  require('expo-sqlite').__resetAll(); require('expo-location'); Object.assign(g.__loc, { started: false, options: null, geofence: null, foreground: true, failStart: false });
  jest.resetModules(); require('react-native').Platform.OS = os;
  m = { auto: require('../autoTrack'), store: require('../../state/store').store, db: require('../../data/db'), tracking: require('../tracking') };
  await m.db.kvSet('walk:steps', count); await m.db.kvSet('autoTrack', { enabled: true, walks: true, pausedUntil: null }); await m.auto.loadAutoTrack();
  const [lon, lat] = metres(0, 0); await m.db.kvSet('auto:anchor', { lat, lon, at: T0 - 3600_000 });
}
beforeEach(() => { clock = jest.spyOn(Date, 'now').mockImplementation(() => T0); });
afterEach(async () => { clock.mockRestore(); await new Promise((r) => setTimeout(r, 30)); });
afterAll(() => new Promise((r) => setTimeout(r, 12_500)));
/** the counter speaks: to the watch, and to a trip that counts */
function tick(t: number) { const n = 1000 + mockSteps(T0, t); mockPhone.ring.push({ t, n }); if (mockPhone.cb) { mockPhone.first ??= n - 1; mockPhone.cb({ steps: n - mockPhone.first, t, total: n }); } }
/** a place each 3 s */
async function walk(from: number, secs: number, where: (s: number) => number, acc = 8) {
  for (let s = 3; s <= secs; s += 3) {
    const t = from + s * 1000; if (!m.store.get().recording && s % 9) { if (mockPhone.rate(t) && !(s % 6)) { clock.mockImplementation(() => t); tick(t); } continue; }
    const [longitude, latitude] = metres(where(s), 0); clock.mockImplementation(() => t);
    if (mockPhone.rate(t) && !(s % 6)) tick(t);
    await g.__tasks.get('rlt-location-recording')({ data: { locations: [{ timestamp: t, coords: { latitude, longitude, accuracy: acc, speed: null, heading: null } }] }, error: null });
    if (m.store.get().recording?.activity === 'walk') return s;
  }
  return null;
}

test.each([true, false])('Android, count my steps %s: 130 m down the street is a walk within two minutes', async (count) => {
  mockPhone.rate = (t) => (t > T0 && t < T0 + 600_000 ? 105 : 0); mockPhone.ring = [{ t: T0 - 1_000_000, n: 1000 }];
  await ready('android', count); await m.auto.ensureWatcher();
  const s = await walk(T0, 400, (x) => Math.min(130, x * 1.35)); expect(s).not.toBeNull(); expect(s!).toBeLessThanOrEqual(110);
});
test('Android, count my steps off: round a small block, which never gets far enough, is kept too', async () => {
  mockPhone.rate = (t) => (t > T0 && t < T0 + 176_000 ? 105 : 0); mockPhone.ring = [{ t: T0 - 1_000_000, n: 1000 }];
  await ready('android', false); await m.auto.ensureWatcher();
  expect(await walk(T0, 560, (x) => Math.max(0, 122 - Math.abs(90 - x) * 1.35))).not.toBeNull(); // before: thrown away
  const id = m.store.get().recording!.journeyId; await m.tracking.finishJourney();
  expect((await (await m.db.getDb()).getFirstAsync<any>('SELECT steps FROM journeys WHERE id = ?', id)).steps).toBeNull(); // and no steps are saved
});
test.each([[true, 30], [false, 220]])('iPhone, count my steps %s: after leaving the zone a walk is known within %s s', async (count, most) => {
  mockPhone.rate = (t) => (t > T0 && t < T0 + 600_000 ? 105 : 0); mockPhone.ring = [];
  await ready('ios', count); const out = T0 + 190_000; clock.mockImplementation(() => out); // 250 m on
  await g.__tasks.get(ZONE)({ data: { eventType: 2, region: {} }, error: null });
  expect(m.store.get().recording).not.toBeNull();
  const s = await walk(out, 500, (x) => 250 + x * 1.3); expect(s!).toBeLessThanOrEqual(most);
  const id = m.store.get().recording!.journeyId;
  clock.mockImplementation(() => T0 + 620_000); await m.tracking.finishJourney(); await new Promise((r) => setTimeout(r, 50));
  const j = await (await m.db.getDb()).getFirstAsync<any>('SELECT * FROM journeys WHERE id = ?', id);
  expect(j.started_at).toBeGreaterThanOrEqual(out); // the time, and the way, only from the first place located
  // every step from the door until then, though the first 190 s weren't located
  if (count) expect(Math.abs(j.steps - ((j.ended_at - T0) * 105) / 60_000)).toBeLessThanOrEqual(12); else expect(j.steps).toBeNull();
});

test('Android, 160 m from home to the car, then a drive: the walk is one trip, and the drive begins at the car', async () => {
  mockPhone.rate = (t) => (t > T0 && t < T0 + 120_000 ? 108 : 0); mockPhone.ring = [{ t: T0 - 1_000_000, n: 1000 }];
  await ready('android', true); await m.auto.ensureWatcher();
  const place = (s: number) => (s < 120 ? s * 1.35 : s < 150 ? 162 : 162 + (s - 150) * 14);
  const known = await walk(T0, 120, place); expect(known).not.toBeNull();
  for (let s = known! + 3; s < 420; s += 3) {
    const t = T0 + s * 1000, [longitude, latitude] = metres(place(s), 0); clock.mockImplementation(() => t); if (mockPhone.rate(t)) tick(t);
    await g.__tasks.get('rlt-location-recording')({ data: { locations: [{ timestamp: t, coords: { latitude, longitude, accuracy: 8, speed: s > 150 ? 14 : 0, heading: null } }] }, error: null });
  }
  expect(m.store.get().recording?.activity).not.toBe('walk');
  await m.tracking.finishJourney();
  const all = await (await m.db.getDb()).getAllAsync<any>('SELECT activity, started_at, (SELECT MIN(t) FROM points p WHERE p.journey_id = j.id AND (j.own_from IS NULL OR p.t >= j.own_from)) t FROM journeys j ORDER BY started_at');
  expect(all.map((x: any) => x.activity === 'walk')).toEqual([true, false]);
  expect(Math.abs(all[1].started_at - (T0 + 150_000))).toBeLessThanOrEqual(35_000); // (sat in the car from 120 s on)
});
