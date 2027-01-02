/**
 * The store version on Android: nothing runs between trips, and the phone itself wakes the app. The fake refuses to start
 * a service from the background, as Android does; `wakes` is what our patch to expo-location does when a zone is left or Google
 * Play services speaks. Whether a real phone does it, and how soon, only a real phone can show. Made-up tracks.
 */
import { m as metres } from '../../core/__tests__/helpers';

jest.setTimeout(60_000);
const g = globalThis as any;
g.fetch = jest.fn(async () => { throw new TypeError('Network request failed'); });
const mockNative = { events: [] as any[], asleepFor: jest.fn(), stepWatch: jest.fn(), quickLooks: jest.fn(() => 'ok') };
jest.mock('../../../modules/rlt-motion', () => ({
  motionAvailable: () => true, motionPermission: () => true, motionOn: () => true, startMotion: async () => 'ok', stopMotion: async () => {},
  mayTell: () => true, endNotice: () => true,
  motionEventsRaw: () => JSON.stringify(mockNative.events), appExitsRaw: () => '[]',
  asleepFor: (...a: any[]) => mockNative.asleepFor(...a), stepWatch: (...a: any[]) => mockNative.stepWatch(...a), quickLooks: () => mockNative.quickLooks(),
}));

let at: { x: number; speed: number } | null = { x: 0, speed: 0 };
function load(store = true, os = 'android') {
  if (store) process.env.EXPO_PUBLIC_STORE = '1'; else delete process.env.EXPO_PUBLIC_STORE;
  jest.resetModules();
  require('react-native').Platform.OS = os;
  const L = require('expo-location'), pos = () => { const [longitude, latitude] = metres(at!.x, 0); return { timestamp: Date.now(), coords: { longitude, latitude, accuracy: 20, speed: at!.speed, heading: null } }; };
  jest.spyOn(L, 'getLastKnownPositionAsync').mockImplementation(async () => (at ? pos() : null));
  jest.spyOn(L, 'getCurrentPositionAsync').mockImplementation(async () => { if (!at) throw new Error('no position'); return pos(); });
  return { tracking: require('../tracking') as typeof import('../tracking'), auto: require('../autoTrack') as typeof import('../autoTrack'), store: (require('../../state/store') as typeof import('../../state/store')).store, db: require('../../data/db') as typeof import('../../data/db') };
}
let m: ReturnType<typeof load>;
const settle = (ms = 60) => new Promise((r) => setTimeout(r, ms));
const fix = (x: number, t: number, speed: number, acc = 6) => { const [longitude, latitude] = metres(x, 0); return { timestamp: t, coords: { longitude, latitude, accuracy: acc, speed, heading: null } }; };
const send = (locs: any[]) => g.__tasks.get('rlt-location-recording')({ data: { locations: locs }, error: null });
/** What the patch does at that moment: the service and the location start, with the options it was given. */
const wakes = () => { g.__loc.awake = true; };
const leftZone = () => { wakes(); return g.__tasks.get('rlt-auto-zone')({ data: { eventType: 2, region: {} }, error: null }); };
const serviceRuns = () => !!g.__loc.started && (g.__loc.options.asleep == null || !!g.__loc.awake);
const says = (a: 'vehicle' | 'walking', t: number) => mockNative.events.push({ t, e: 'transition', a, x: 'enter' });
const log = async () => (await m.auto.autoLog()).map((x) => x.e);
/** real minutes can't pass, so the places are a while ago, as if handed over together */
const ride = async (secs: number, x0: number, speed: number, t0: number) => { for (let s = 0; s < secs; s += 30) await send(Array.from({ length: 10 }, (_, i) => fix(x0 + (s + i * 3) * speed, t0 + (s + i * 3) * 1000, speed))); await settle(); };

const was = process.env.EXPO_PUBLIC_STORE;
beforeEach(async () => {
  require('expo-sqlite').__resetAll(); require('expo-location'); require('expo-notifications'); g.__notifications.length = 0;
  Object.assign(g.__loc, { started: false, options: null, geofence: null, foreground: true, failStart: false, background: true, awake: false });
  mockNative.events = []; mockNative.asleepFor.mockClear(); mockNative.stepWatch.mockClear(); mockNative.quickLooks.mockClear();
  at = { x: 0, speed: 0 };
  m = load();
});
afterAll(async () => { if (was === undefined) delete process.env.EXPO_PUBLIC_STORE; else process.env.EXPO_PUBLIC_STORE = was; await settle(1500); });
const on = async (which: 'drives' | 'walks' = 'drives') => { await m.auto.loadAutoTrack(); expect((await m.auto.enableAutoTrack(which)).ok).toBe(true); g.__loc.foreground = false; await settle(); };

test('turned on: a zone, and nothing running: no service, no location, no step counter', async () => {
  await on('walks');
  expect(g.__loc.options.asleep).toBe(0);
  expect(serviceRuns()).toBe(false);
  expect(g.__loc.geofence.regions[0]).toMatchObject({ radius: 150, notifyOnExit: true });
  expect(mockNative.stepWatch.mock.calls.every(([x]) => !x)).toBe(true);
  expect(mockNative.asleepFor).toHaveBeenLastCalledWith(false, true, 0);
  expect((await m.auto.autoReadiness()).find((x) => x.key === 'watching')).toMatchObject({ ok: true, text: expect.stringContaining('Nothing runs until then') });
});

test('drives only: the ordinary zone of 200 m', async () => { await on(); expect(g.__loc.geofence.regions[0].radius).toBe(200); expect(mockNative.asleepFor).toHaveBeenLastCalledWith(true, false, 0); });

test('a drive noticed by leaving the zone: recorded, then asleep again round the new place', async () => {
  await on();
  const t0 = Date.now() - 300_000;
  await leftZone();
  expect(m.store.get().recording?.auto?.phase).toBe('checking');
  expect(g.__loc.options.asleep).toBeUndefined();
  await ride(180, 300, 14, t0);
  expect(m.store.get().recording?.auto?.phase).toBe('driving');
  at = { x: 2800, speed: 0 };
  const id = await m.tracking.finishJourney();
  expect(id).toBeTruthy();
  await settle(300);
  expect(m.store.get().recording).toBeNull();
  expect(serviceRuns()).toBe(false);
  expect(g.__loc.geofence.regions[0].longitude).toBeCloseTo(metres(2800, 0)[0], 4);
  // the last places of that trip, handed over late, don't begin another
  wakes(); await send([fix(2800, Date.now() - 2000, 0)]);
  expect(m.store.get().recording).toBeNull();
});

test('a drive noticed by "in a vehicle": the first places begin it, and it says so in the log', async () => {
  await on(); says('vehicle', Date.now()); wakes();
  await settle(20);
  await send([fix(120, Date.now(), 11)]);
  expect(m.store.get().recording?.auto).toMatchObject({ phase: 'checking' });
  expect(m.store.get().recording?.auto?.foot).toBeFalsy();
  expect((await m.auto.autoLog()).find((x) => x.e === 'checking')?.d).toBe('woken: in a vehicle');
});

test('woken by the zone: it says so, also when the first places come before its own message; "in a vehicle" from before they parked is no reason', async () => {
  says('vehicle', Date.now() - 60_000);
  await on(); await settle(20);
  await leftZone();
  expect((await m.auto.autoLog()).pop()).toMatchObject({ e: 'checking', d: 'woken: you left the place you stopped' });
  await m.tracking.discardJourney(); await settle(200);
  wakes(); await send([fix(400, Date.now(), 11)]);
  expect(m.store.get().recording?.auto).toMatchObject({ phase: 'checking' });
  expect((await m.auto.autoLog()).filter((x) => x.e === 'checking').map((x) => x.d)).toEqual(Array(2).fill('woken: you left the place you stopped'));
});

test('"in a vehicle", nobody goes anywhere, and one place is 4 km off: no trip is kept', async () => {
  await on(); says('vehicle', Date.now()); wakes();
  const t0 = Date.now(); // (the minutes that follow can't pass here: their places come early)
  for (let s = 0; s < 400; s += 20) await send(Array.from({ length: 5 }, (_, i) => fix(s === 100 && i === 2 ? 4500 : 0, t0 + (s + i * 4) * 1000, 0)));
  await settle(300);
  expect(m.store.get().recording).toBeNull();
  expect(await log()).toContain('not-drive');
  expect(await log()).not.toContain('drive');
  expect((await (await m.db.getDb()).getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM journeys'))!.n).toBe(0);
});

test('a walk noticed by "walking" begins on foot, from the door', async () => {
  await on('walks'); says('walking', Date.now()); wakes();
  await settle(20);
  await send([fix(90, Date.now(), 1.3)]);
  expect(m.store.get().recording?.auto?.foot).toBeTruthy();
});

test('closed by Android: a new process is woken the same way, and nothing says that watching was lost', async () => {
  await on();
  m = load(); await m.auto.loadAutoTrack();
  await leftZone();
  expect(m.store.get().recording?.auto?.phase).toBe('checking');
  expect(await log()).not.toContain('watch-lost');
});

test('after a restart, still at home: the zone stays, and nothing starts', async () => {
  await on();
  m = load(); await m.auto.ensureAutoTrack(); await settle();
  expect(serviceRuns()).toBe(false); expect(g.__loc.geofence).toBeTruthy(); expect(m.store.get().recording).toBeNull();
  expect(await log()).not.toContain('watch-lost');
});

test('paused: the phone isn’t to wake it before the pause ends, and leaving records nothing', async () => {
  await on();
  const until = Date.now() + 3600_000;
  await m.auto.pauseAutoTrack(until);
  expect(g.__loc.options.asleep).toBe(until); expect(mockNative.asleepFor).toHaveBeenLastCalledWith(true, false, until); // (the phone's own side looks at it too: Watch.kt, maybeTrip)
  at = { x: 900, speed: 12 };
  await g.__tasks.get('rlt-auto-zone')({ data: { eventType: 2, region: {} }, error: null });
  await send([fix(900, Date.now(), 12)]);
  expect(m.store.get().recording).toBeNull(); expect(serviceRuns()).toBe(false);
});

test('a trip paused by hand: nothing wakes the app for GPS until Resume or Finish, wherever they go', async () => {
  await on('walks'); await on(); g.__loc.foreground = true; await m.tracking.startJourney('driver'); await settle(); await m.tracking.pauseJourney(); await settle();
  expect(m.store.get().recording?.state).toBe('paused');
  expect(g.__loc.options.asleep).toBeGreaterThan(Date.now() + 365 * 86_400_000); expect(mockNative.asleepFor).toHaveBeenLastCalledWith(true, true, g.__loc.options.asleep);
  expect(serviceRuns()).toBe(false);
  await m.tracking.resumeJourney(); await settle(); expect(g.__loc.options.asleep).toBeUndefined();
  await m.tracking.pauseJourney(); await settle(); await m.tracking.finishJourney(); await settle(300);
  expect(g.__loc.options.asleep).toBe(0); expect(mockNative.asleepFor).toHaveBeenLastCalledWith(true, true, 0);
});

test('Android refuses the service: nothing is lost quietly: it is written down, the person is asked, and it watches from here', async () => {
  await on();
  m.auto.WOKEN.again = 10; at = { x: 700, speed: 12 };
  await g.__tasks.get('rlt-auto-zone')({ data: { eventType: 2, region: {} }, error: null }); // no service came up
  expect(m.store.get().recording).toBeNull();
  expect(await log()).toContain('blocked');
  expect(g.__notifications.some((n: any) => n.identifier === 'rlt-drive-prompt')).toBe(true);
  expect(g.__loc.geofence.regions[0].longitude).toBeCloseTo(metres(700, 0)[0], 4);
  expect(serviceRuns()).toBe(false);
});

test('refused again and again: written down and asked once, not for every few places', async () => {
  await on();
  m.auto.WOKEN.again = 10; at = { x: 700, speed: 12 };
  for (let i = 0; i < 4; i++) await send([fix(700 + i * 30, Date.now() + i, 12)]);
  expect((await log()).filter((x) => x === 'blocked')).toHaveLength(1);
  wakes(); await send([fix(900, Date.now() + 10, 12)]); // let in after all: it still records
  expect(m.store.get().recording?.auto?.phase).toBe('checking');
});

test('after a trip the phone never answers about the zone: the service and its notice stop all the same', async () => {
  await on(); await leftZone(); await ride(180, 300, 14, Date.now() - 300_000);
  m.tracking.ARMING.limit = 300; at = { x: 2800, speed: 0 };
  const zone = jest.spyOn(require('expo-location'), 'startGeofencingAsync').mockImplementation(() => new Promise(() => {}));
  expect(await m.tracking.finishJourney()).toBeTruthy();
  expect(serviceRuns()).toBe(true); await settle(700); expect(serviceRuns()).toBe(false);
  zone.mockRestore(); wakes(); await send([fix(4000, Date.now(), 12)]); // and the next drive is still noticed
  expect(m.store.get().recording?.auto?.phase).toBe('checking');
});

test('after a trip with no position to be had: the notice goes in seconds, and the trip’s own wide zone stays', async () => {
  await on(); await leftZone(); await ride(180, 300, 14, Date.now() - 1300_000);
  at = null; jest.spyOn(require('expo-location'), 'getCurrentPositionAsync').mockImplementation(() => new Promise(() => {}));
  await m.tracking.finishJourney(); await settle(5000);
  expect(serviceRuns()).toBe(false); expect(g.__loc.geofence.regions[0].radius).toBe(2000);
  expect(await log()).toContain('no-position');
});

test('the service comes up a moment late: tried once more, and it records', async () => {
  await on();
  m.auto.WOKEN.again = 80;
  const p = g.__tasks.get('rlt-auto-zone')({ data: { eventType: 2, region: {} }, error: null });
  await settle(20); wakes(); await p;
  expect(m.store.get().recording?.auto?.phase).toBe('checking');
});

test('turned off: no zone and nothing kept ready', async () => {
  await on(); await m.auto.disableAutoTrack(); await settle();
  expect(g.__loc.started).toBe(false); expect(g.__loc.geofence).toBeNull();
});

test('Kara’s version keeps its quiet watch, and iPhone is the same in both', async () => {
  m = load(false); await on();
  expect(g.__loc.options).toMatchObject({ accuracy: 3, foregroundService: { notificationTitle: 'Ready for your next drive' } });
  expect('asleep' in g.__loc.options).toBe(false); expect(serviceRuns()).toBe(true);
  expect(mockNative.asleepFor).not.toHaveBeenCalled(); expect(mockNative.quickLooks).toHaveBeenCalled();
  expect(g.__loc.geofence.regions[0].radius).toBe(200);
  expect(load(true, 'ios').auto.sleepsBetween()).toBe(false);
});
