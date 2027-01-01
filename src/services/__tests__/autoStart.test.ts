/**
 * The drives that go wrong quietly. "Registered" and "running" are apart here (test/shims/expo-location.ts), as they are on a
 * phone: Android keeps a registration when it has closed the app or refused the service, and nothing notices the next drive.
 * The native side (Watch.kt) is a stand-in that answers as the phone would; what it says by itself is tried on the practice
 * phone (tools/live-test/auto-start.sh).
 */
import { m as metres } from '../../core/__tests__/helpers';
const g = globalThis as any;
const mockNative = { bringBack: jest.fn(async () => false), watchFor: jest.fn(), mayTell: jest.fn(() => true), events: [] as any[] };
jest.mock('../buildInfo', () => ({ appBuildLabel: () => 'x' }));
jest.mock('../../../modules/rlt-motion', () => ({
  motionAvailable: () => true, motionPermission: () => true, startMotion: async () => 'ok', stopMotion: async () => {}, appExitsRaw: () => '[]', endNotice: () => true,
  motionEventsRaw: () => JSON.stringify(mockNative.events), watching: () => !!(globalThis as any).__loc.running,
  bringBack: () => mockNative.bringBack(), watchFor: (...a: any[]) => mockNative.watchFor(...a), mayTell: () => mockNative.mayTell(),
}));
jest.setTimeout(60_000);
g.fetch = jest.fn(async () => ({ ok: false, status: 404, json: async () => ({}) }));
const MIN = 60_000;

function fixes(n: number, speed: number, x0: number, t0: number, dt = 3, acc = 6) {
  return Array.from({ length: n }, (_, i) => { const [lon, lat] = metres(x0 + i * dt * speed, 0);
    return { timestamp: t0 + i * dt * 1000, coords: { latitude: lat, longitude: lon, accuracy: acc, speed, heading: null } }; });
}
const deliver = async (locs: any[]) => { const task = g.__tasks.get('rlt-location-recording'); for (let i = 0; i < locs.length; i += 10) await task({ data: { locations: locs.slice(i, i + 10) }, error: null }); };
const leaveZone = () => g.__tasks.get('rlt-auto-zone')({ data: { eventType: 2, region: {} }, error: null });
function load() { jest.resetModules(); require('react-native').Platform.OS = 'android';
  return { tracking: require('../tracking') as typeof import('../tracking'), auto: require('../autoTrack') as typeof import('../autoTrack'), store: require('../../state/store') as typeof import('../../state/store'),
    db: require('../../data/db') as typeof import('../../data/db'), pre: require('../preflight') as typeof import('../preflight'), note: require('../recordingNote') as typeof import('../recordingNote') }; }
let m: ReturnType<typeof load>;
const prompts = () => g.__notifications.filter((n: any) => n.identifier === 'rlt-drive-prompt');
const title = () => g.__loc.options?.foregroundService?.notificationTitle;
const count = async (sql: string) => (await (await m.db.getDb()).getFirstAsync<{ n: number }>(sql))!.n;
const trips = () => count('SELECT COUNT(*) n FROM journeys');
const log = async () => (await m.auto.autoLog()).map((x) => x.e);
const check = async (k: string) => (await m.pre.preflight()).find((c) => c.key === k);
const verdict = async () => m.pre.verdict(await m.pre.preflight());
/** a new app process. `app`: somebody opened it; else Android started it for a task */
const restart = async (app: boolean) => {
  m = load(); g.__loc.running = false; g.__loc.foreground = app;
  if (app) { await m.auto.loadAutoTrack(); await m.tracking.hydrateRecording(); m.auto.watchFromOpening(); m.store.store.set({ ready: true }); await m.tracking.reviveRecording(); await m.auto.ensureAutoTrack(); }
};
beforeEach(async () => {
  require('expo-sqlite').__resetAll(); m = load(); await new Promise((r) => setTimeout(r, 50));
  Object.assign(g.__loc, { started: false, running: false, services: true, options: null, geofence: null, foreground: true, failStart: false, background: true });
  mockNative.events = []; mockNative.bringBack.mockReset().mockResolvedValue(false); mockNative.mayTell.mockReset().mockReturnValue(true); mockNative.watchFor.mockClear();
  require('expo-notifications'); g.__notifications.length = 0;
  await m.auto.loadAutoTrack(); await m.auto.enableAutoTrack();
});
afterAll(async () => { delete g.__loc.running; delete g.__loc.services; await new Promise((r) => setTimeout(r, 1500)); });

describe('Location switched off for the whole phone', () => {
  test('the native side is told what is on, paused, and whether to speak', async () => {
    expect(mockNative.watchFor).toHaveBeenLastCalledWith(true, false, 0, true);
    await m.auto.pauseAutoTrack('hour'); await new Promise((r) => setTimeout(r, 20));
    expect(mockNative.watchFor.mock.calls.pop()![2]).toBeGreaterThan(Date.now() + 50 * MIN);
    await m.auto.resumeAutoTrack(); await require('../notices').setNotices(false); await new Promise((r) => setTimeout(r, 20));
    expect(mockNative.watchFor).toHaveBeenLastCalledWith(true, false, 0, false);
    await m.auto.disableAutoTrack(); await new Promise((r) => setTimeout(r, 20));
    expect(mockNative.watchFor).toHaveBeenLastCalledWith(false, false, 0, false);
  });
  test('Start says why, and so do turning it on, the list, the report and Home', async () => {
    g.__loc.services = false;
    const r = await m.tracking.startJourney('driver');
    expect(r).toEqual({ ok: false, reason: m.tracking.LOCATION_OFF }); expect(r.reason).toMatch(/Location is off/); expect(await trips()).toBe(0);
    expect(await m.auto.enableAutoTrack()).toEqual({ ok: false, reason: m.tracking.LOCATION_OFF });
    expect(await check('services')).toMatchObject({ state: 'fix', fix: 'location-settings' });
    expect((await verdict()).state).toBe('not-ready');
    expect(await m.pre.problemReport()).toContain('Phone location: OFF');
    await m.note.lookAtRecording(); expect(m.note.recordingNote().off).toBe(true);
    g.__loc.services = true; await m.note.lookAtRecording(); expect(m.note.recordingNote().off).toBe(false);
  });
  test('the switch is in the log with its own times, and a drive in between gets its reason', async () => {
    const t = Date.now(); await m.db.kvSet('auto:ridesFrom', t - 90 * MIN);
    mockNative.events = [{ t: t - 60 * MIN, e: 'location-off' }, { t: t - 40 * MIN, e: 'transition', a: 'vehicle', x: 'enter' }, { t: t - 15 * MIN, e: 'transition', a: 'vehicle', x: 'exit' }, { t: t - 10 * MIN, e: 'location-on' }];
    await restart(true);
    const l = await m.auto.autoLog(); expect(l.find((x) => x.e === 'location-off')!.t).toBe(t - 60 * MIN);
    expect(m.note.recordingNote().missed).toMatchObject({ from: t - 40 * MIN, to: t - 15 * MIN, why: 'location' });
  });
});

test('1. a trip left paused: never "Ready", plainly in the list and the report, said once, and never touched', async () => {
  await m.tracking.startJourney('driver'); await m.tracking.pauseJourney();
  const before = await trips(), rec = m.store.store.get().recording;
  expect(title()).toBe('Your trip is paused');
  await restart(true); expect(title()).toBe('Your trip is paused'); expect(g.__loc.running).toBe(true);
  g.__loc.foreground = false;
  await deliver(fixes(60, 14, 5000, Date.now() + MIN)); await leaveZone(); await deliver(fixes(60, 14, 9000, Date.now() + 5 * MIN));
  expect(prompts()).toHaveLength(1); expect(prompts()[0].content.title).toBe('Your trip is paused');
  expect((await log()).filter((e) => e === 'trip-paused')).toHaveLength(1);
  expect(await trips()).toBe(before); expect(m.store.store.get().recording).toMatchObject({ journeyId: rec!.journeyId, state: 'paused', pausedAt: rec!.pausedAt });
  expect(await count('SELECT COUNT(*) n FROM points')).toBe(0);
  expect(await check('trip')).toMatchObject({ state: 'fix' }); expect((await verdict()).state).toBe('not-ready');
  expect(await m.pre.problemReport()).toMatch(/Trip open: drive, PAUSED since/);
  await m.tracking.finishJourney(); expect(title()).toBe('Ready for your next drive');
});
test('1b. sitting in a café with a paused trip isn’t a drive', async () => {
  await m.tracking.startJourney('driver'); await m.tracking.pauseJourney(); g.__loc.foreground = false;
  await deliver(fixes(20, 1.2, 0, Date.now() + MIN, 60, 40));
  expect(prompts()).toHaveLength(0);
});
test('2. registered but not running: brought back if Android allows, else one notice however often the zone fires', async () => {
  await restart(false); g.__loc.failStart = true;
  for (let i = 0; i < 5; i++) await leaveZone();
  expect(mockNative.bringBack).toHaveBeenCalled(); expect(prompts()).toHaveLength(1);
  expect(await log()).toContain('blocked'); expect(await log()).not.toContain('zone-deferred');
  expect(await check('watching')).toMatchObject({ state: 'fix' }); expect((await verdict()).state).toBe('not-ready');
  expect(await m.pre.problemReport()).toContain('Watching: NO');
});
test('2b. brought back: nobody is alarmed, and the watch starts the trip', async () => {
  await restart(false); g.__loc.failStart = true; mockNative.bringBack.mockImplementation(async () => { g.__loc.running = true; g.__loc.failStart = false; return true; });
  await leaveZone(); expect(prompts()).toHaveLength(0); expect(await log()).toContain('zone-deferred');
  await deliver(fixes(1, 12, 5000, Date.now(), 3, 40)); expect(m.store.store.get().recording?.auto?.phase).toBe('checking');
});
test('2c. Android’s own side has said it already: not twice', async () => {
  await restart(false); g.__loc.failStart = true; mockNative.mayTell.mockReturnValue(false);
  await leaveZone(); expect(prompts()).toHaveLength(0); expect(await log()).toContain('blocked');
});
test('3. a trip that ends while the service is gone leaves the watch registered, slow, and with its zone', async () => {
  g.__loc.foreground = false;
  await deliver(fixes(1, 12, 450, Date.now(), 3, 40)); await deliver(fixes(60, 14, 500, Date.now() + 3000));
  expect(m.store.store.get().recording?.auto?.phase).toBe('driving');
  await restart(false); g.__loc.failStart = true;
  await deliver(fixes(2, 0, 3000, Date.now() + 40 * MIN)); await new Promise((r) => setTimeout(r, 2500));
  expect(m.store.store.get().recording).toBeNull();
  expect(g.__loc.started).toBe(true); expect(g.__loc.options.timeInterval).toBe(60_000); expect(g.__loc.options.accuracy).toBe(3); // not the recording's GPS
  expect(g.__loc.geofence).toBeTruthy(); expect(await log()).toContain('saved');
});
test('4. paused, off, walks only, "while using" and notifications off are all plain to see', async () => {
  await m.auto.pauseAutoTrack('tomorrow');
  expect(await check('watching')).toBeUndefined(); expect((await check('auto'))!.text).toMatch(/paused until/);
  expect((await verdict()).title).not.toBe('Ready to record'); expect(await m.pre.problemReport()).toMatch(/PAUSED until/);
  g.__loc.foreground = false; await deliver(fixes(60, 14, 5000, Date.now())); expect(prompts()).toHaveLength(0); expect(await trips()).toBe(0); g.__loc.foreground = true;
  await m.auto.resumeAutoTrack(); expect(await check('auto')).toBeUndefined();
  await m.auto.enableAutoTrack('walks'); await m.auto.disableAutoTrack('drives');
  expect((await check('auto'))!.text).toMatch(/Only for walks/); expect((await verdict()).title).not.toBe('Ready to record');
  await m.auto.disableAutoTrack('walks');
  expect((await check('auto'))!.text).toMatch(/^Off/); expect((await verdict()).title).not.toBe('Ready to record'); expect(await m.pre.problemReport()).toContain('By itself: drives off, walks off');
  await m.auto.enableAutoTrack(); g.__loc.background = false;
  expect(await check('background')).toMatchObject({ state: 'fix' }); expect((await verdict()).state).toBe('not-ready');
  g.__loc.background = true; const P = require('react-native').PermissionsAndroid, was = P.check; P.check = async () => false;
  expect(await check('notify')).toMatchObject({ state: 'warn' }); expect((await verdict()).state).not.toBe('ready'); P.check = was;
});
test('5. there and back with the app closed: a card says so, once, without a road or a distance', async () => {
  const t = Date.now(); await m.db.kvSet('auto:ridesFrom', t - 3 * 60 * MIN);
  mockNative.events = [{ t: t - 90 * MIN, e: 'transition', a: 'vehicle', x: 'enter' }, { t: t - 90 * MIN + 3000, e: 'wake-failed', d: 'refused' }, { t: t - 50 * MIN, e: 'transition', a: 'vehicle', x: 'exit' }];
  await restart(true);
  expect(m.note.recordingNote().missed).toEqual({ from: t - 90 * MIN, to: t - 50 * MIN, why: 'refused' });
  expect(await trips()).toBe(0);
  expect((m.store.store.get() as any).toast ?? null).toBeNull(); // not a card and a message
  await restart(true); await m.note.lookAtRecording(); expect(m.note.recordingNote().missed).toBeTruthy(); // until it is put away
  await m.note.putAway(); await restart(true); await m.note.lookAtRecording(); expect(m.note.recordingNote().missed).toBeNull();
});
test('5b. nothing is claimed for a recorded drive, a deleted one, a paused stretch, or the first time it looks', async () => {
  const t = Date.now(), ride = [{ t: t - 90 * MIN, e: 'transition', a: 'vehicle', x: 'enter' }, { t: t - 50 * MIN, e: 'transition', a: 'vehicle', x: 'exit' }];
  const db = await m.db.getDb();
  mockNative.events = ride; await restart(true); expect(m.note.recordingNote().missed).toBeNull(); // switched on since
  await m.db.kvSet('auto:ridesFrom', t - 3 * 60 * MIN);
  await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, updated_at) VALUES ('a', 'local', ?, ?, 'complete', 'driver', ?)", t - 88 * MIN, t - 50 * MIN, t);
  await restart(true); expect(m.note.recordingNote().missed).toBeNull();
  await db.runAsync("DELETE FROM journeys"); await m.db.kvSet('auto:ridesFrom', t - 3 * 60 * MIN); await m.auto.logAuto('saved', undefined, t - 50 * MIN);
  await restart(true); expect(m.note.recordingNote().missed).toBeNull();
});
test('6. approximate location: not ready, in so many words', async () => {
  const L = require('expo-location'), was = L.getForegroundPermissionsAsync;
  L.getForegroundPermissionsAsync = async () => ({ ...(await was()), android: { accuracy: 'coarse' } });
  try { expect(await check('precise')).toMatchObject({ state: 'fix' }); expect((await verdict()).state).toBe('not-ready'); } finally { L.getForegroundPermissionsAsync = was; }
});
test('7. refused at night: said, without a sound', async () => {
  await restart(false); g.__loc.failStart = true; g.__loc.started = false;
  const h = jest.spyOn(Date.prototype, 'getHours').mockReturnValue(22);
  await leaveZone(); h.mockRestore();
  expect(prompts()).toHaveLength(1); expect(prompts()[0].trigger).toEqual({ channelId: 'missed' });
});
test('8. a trip started by hand and left recording: the report says since when', async () => {
  await m.tracking.startJourney('driver'); await deliver(fixes(20, 14, 0, Date.now())); await restart(false); await m.tracking.hydrateRecording(); await m.auto.loadAutoTrack();
  expect(await m.pre.problemReport()).toMatch(/Trip open: drive, recording, started by hand/);
});
test('opened for three seconds: the watch runs before anything else of opening is done', async () => {
  m = load(); g.__loc.running = false; g.__loc.foreground = true;
  await m.auto.loadAutoTrack(); await m.tracking.hydrateRecording();
  const t = Date.now(); await m.auto.watchFromOpening();
  expect(g.__loc.running).toBe(true); expect(title()).toBe('Ready for your next drive'); expect(Date.now() - t).toBeLessThan(1000);
  g.__loc.foreground = false; await m.auto.ensureAutoTrack(); // left already: nothing is undone
  expect(g.__loc.running).toBe(true); expect(await log()).toContain('watch-lost');
});
