/**
 * The drives that go wrong quietly. "Registered" and "running" are apart here (test/shims/expo-location.ts), as they are on a
 * phone: Android keeps a registration when it has closed the app or refused the service, and nothing notices the next drive.
 * The native side (Watch.kt) is a stand-in that answers as the phone would; what it says by itself is tried on the practice
 * phone (tools/live-test/auto-start.sh).
 */
import { m as metres } from '../../core/__tests__/helpers';
const g = globalThis as any;
const mockNative = { bringBack: jest.fn(async () => false), watchFor: jest.fn(), mayTell: jest.fn(() => true), events: [] as any[], exits: [] as any[], told: 0, quiet: null as any, tripPaused: jest.fn(async (_: any) => false) };
const kindly = () => { const first = Date.now() - mockNative.told >= 30 * 60_000; mockNative.told = Date.now(); return first; }; // as Watch.kt
jest.mock('../buildInfo', () => ({ appBuildLabel: () => 'x' }));
jest.mock('../../../modules/rlt-motion', () => ({
  motionAvailable: () => true, motionPermission: () => true, startMotion: async () => 'ok', stopMotion: async () => {}, appExitsRaw: () => JSON.stringify(mockNative.exits), endNotice: () => true,
  motionEventsRaw: () => JSON.stringify(mockNative.events), watching: () => !!(globalThis as any).__loc.running,
  bringBack: () => mockNative.bringBack(), watchFor: (...a: any[]) => mockNative.watchFor(...a), mayTell: () => mockNative.mayTell(), tripPaused: (w: any) => mockNative.tripPaused(w),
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
const later = (ms = 50) => new Promise((r) => setTimeout(r, ms));
/** one rough look of the quiet watch: no speed, as from Wi-Fi and the mobile network */
const rough = (x: number, t: number, acc = 40) => fixes(1, 0, x, t, 0, acc).map((l) => ({ ...l, coords: { ...l.coords, speed: null } }));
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
  mockNative.events = []; mockNative.bringBack.mockReset().mockResolvedValue(false); mockNative.told = 0; mockNative.quiet = null; mockNative.exits = []; mockNative.mayTell.mockReset().mockImplementation(kindly);
  // the watch's own notice says it, when its service is up (Watch.kt)
  mockNative.tripPaused.mockReset().mockImplementation(async (w: any) => { mockNative.quiet = w && g.__loc.running ? w : null; return !!mockNative.quiet; }); mockNative.watchFor.mockClear();
  require('expo-notifications'); g.__notifications.length = 0;
  await m.auto.loadAutoTrack(); await m.auto.enableAutoTrack();
});
afterAll(async () => { delete g.__loc.running; delete g.__loc.services; await new Promise((r) => setTimeout(r, 1500)); });

describe('Location switched off for the whole phone', () => {
  test('the native side is told what is on, paused, and whether to speak', async () => {
    expect(mockNative.watchFor).toHaveBeenLastCalledWith(true, false, 0, true, false);
    await m.auto.pauseAutoTrack('hour'); await new Promise((r) => setTimeout(r, 20));
    expect(mockNative.watchFor.mock.calls.pop()![2]).toBeGreaterThan(Date.now() + 50 * MIN);
    await m.auto.resumeAutoTrack(); await require('../notices').setNotices(false); await new Promise((r) => setTimeout(r, 20));
    expect(mockNative.watchFor).toHaveBeenLastCalledWith(true, false, 0, false, false);
    await m.auto.disableAutoTrack(); await new Promise((r) => setTimeout(r, 20));
    expect(mockNative.watchFor).toHaveBeenLastCalledWith(false, false, 0, false, false);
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
  expect(prompts()).toHaveLength(0); expect(mockNative.quiet).toMatchObject({ title: 'Your trip is paused', body: 'Tap to carry on.' }); // one notice, not two
  expect(mockNative.tripPaused).toHaveBeenCalledTimes(1);
  expect((await log()).filter((e) => e === 'trip-paused')).toHaveLength(1);
  expect(await trips()).toBe(before); expect(m.store.store.get().recording).toMatchObject({ journeyId: rec!.journeyId, state: 'paused', pausedAt: rec!.pausedAt });
  expect(await count('SELECT COUNT(*) n FROM points')).toBe(0);
  expect(await check('trip')).toMatchObject({ state: 'fix' }); expect((await verdict()).state).toBe('not-ready');
  expect(await m.pre.problemReport()).toMatch(/Trip open: drive, PAUSED since/);
  await m.tracking.finishJourney(); await later(); expect(title()).toBe('Ready for your next drive'); expect(mockNative.quiet).toBeNull();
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

describe('the button was bumped: paused, and they drive on', () => {
  const bump = async () => { const t = Date.now() - 20 * MIN; await m.tracking.startJourney('driver'); await deliver(fixes(60, 14, 0, Date.now() - 180_000));
    await m.tracking.pauseJourney(); await later(); return Math.max(t, m.store.store.get().recording!.pausedAt!); };
  test.each([['with the app in front', true], ['with the phone in a pocket', false]])('said once within two minutes, on the notice that is up, %s', async (_, front) => {
    const t = await bump(), rec = { ...m.store.store.get().recording }, n = await count('SELECT COUNT(*) n FROM points');
    g.__loc.foreground = front; expect(g.__loc.running).toBe(true); expect(mockNative.quiet).toBeNull();
    await deliver(rough(2520 + 840, t + MIN)); expect(mockNative.quiet).toBeNull(); expect(m.note.recordingNote().driving).toBe(false);
    await deliver(rough(2520 + 1680, t + 2 * MIN));
    expect(mockNative.quiet).toEqual({ title: 'Your trip is paused', body: 'Tap to carry on.', link: 'roadlesstravelled://track?action=open' });
    expect(m.note.recordingNote().driving).toBe(true); // the map's big line
    for (let i = 3; i < 9; i++) await deliver(rough(2520 + 840 * i, t + i * MIN));
    expect(mockNative.tripPaused.mock.calls.filter(([w]) => w)).toHaveLength(1); expect(prompts()).toHaveLength(0);
    expect(m.store.store.get().recording).toEqual(rec); expect(await count('SELECT COUNT(*) n FROM points')).toBe(n);
  });
  test('walking about at a stop, and a place that jumps once, say nothing', async () => {
    const t = await bump();
    for (let i = 1; i < 15; i++) await deliver(rough(2520 + 80 * i, t + i * MIN));
    await deliver(rough(9000, t + 15 * MIN)); await deliver(rough(9000, t + 16 * MIN)); await deliver(rough(3700, t + 17 * MIN)); await leaveZone();
    expect(mockNative.quiet).toBeNull(); expect(prompts()).toHaveLength(0); expect(m.note.recordingNote().driving).toBe(false);
  });
  test.each([['Resume', 'resumeJourney'], ['Finish', 'finishJourney'], ['Discard', 'discardJourney']] as const)('%s takes it away, also one of its own', async (_, how) => {
    for (const own of [false, true]) {
      const t = await bump(); if (own) mockNative.tripPaused.mockResolvedValue(false);
      await deliver(rough(3360, t + MIN)); await deliver(rough(4200, t + 2 * MIN));
      expect(own ? prompts().length : !!mockNative.quiet).toBeTruthy();
      await m.tracking[how](); await later();
      expect(prompts()).toHaveLength(0); expect(mockNative.tripPaused).toHaveBeenLastCalledWith(null); expect(m.note.recordingNote().driving).toBe(false);
      if (how === 'resumeJourney') await m.tracking.finishJourney(); await later();
    }
  });
  test('with notices off it is only on the map, and isn’t taken to have been said', async () => {
    await require('../notices').setNotices(false); const t = await bump();
    await deliver(rough(3360, t + MIN)); await deliver(rough(4200, t + 2 * MIN));
    expect(mockNative.quiet).toBeNull(); expect(prompts()).toHaveLength(0); expect(m.note.recordingNote().driving).toBe(true);
    await require('../notices').setNotices(true); await deliver(rough(5040, t + 3 * MIN)); expect(mockNative.quiet).toBeTruthy();
    expect((await log()).filter((e) => e === 'trip-paused')).toHaveLength(1);
  });
  test('a paused trip and a refused start don’t keep each other quiet', async () => {
    const t = await bump(); await deliver(rough(3360, t + MIN)); await deliver(rough(4200, t + 2 * MIN)); await m.tracking.finishJourney(); await later();
    await restart(false); g.__loc.failStart = true; await leaveZone();
    expect(prompts().map((n: any) => n.content.title)).toEqual(['Recording didn’t start by itself']);
  });
});

describe('opening, parked somewhere new after a drive nobody saw', () => {
  const parked = async () => {
    await later(); await m.db.kvSet('auto:anchor', { lat: -35, lon: 138.5, at: Date.now() - 60 * MIN, acc: 20 }); // where the car stood last
    m = load(); g.__loc.running = false; g.__loc.foreground = true; await m.auto.loadAutoTrack(); await m.tracking.hydrateRecording();
  };
  const here = () => [{ timestamp: Date.now(), coords: { latitude: -34.9, longitude: 138.6, accuracy: 30, speed: 0, heading: null } }];
  const L = () => require('expo-location');
  test('the first look starts no trip, and the missed one is still noticed', async () => {
    await parked(); const l = L(); l.getLastKnownPositionAsync = async () => here()[0];
    m.auto.watchFromOpening(); const look = deliver(here()), zone = leaveZone(); // both come while it is still opening
    await later(300); expect(await trips()).toBe(0);
    await m.tracking.reviveRecording(); await m.auto.ensureAutoTrack(); await look; await zone;
    expect(await trips()).toBe(0); expect(await log()).toContain('missed'); expect(await log()).not.toContain('checking');
    await m.auto.ensureAutoTrack(); // and everybody has let go: a real drive starts
    await deliver(fixes(1, 12, 30_000, Date.now(), 3, 30)); expect(await trips()).toBe(1);
  });
  test('a trip started by hand while it is still opening: its positions are saved as they come, not behind a look that waits', async () => {
    await parked(); m.auto.watchFromOpening(); await later(100);
    const look = deliver(here()), zone = leaveZone(); await later(100); // both wait to hear whether a trip was missed, and nothing answers
    expect((await m.tracking.startJourney('driver')).ok).toBe(true); await later(50);
    const t = Date.now(); await deliver(fixes(5, 14, 0, t)); expect(Date.now() - t).toBeLessThan(2000);
    expect(await count('SELECT COUNT(*) n FROM points')).toBe(5);
    await look; await zone; await m.auto.ensureAutoTrack(); // the rest of opening comes later, and leaves the trip alone
    expect(await trips()).toBe(1); expect(m.store.store.get().recording).toMatchObject({ state: 'recording' }); expect(m.store.store.get().recording!.auto).toBeUndefined();
  });
  test('whatever goes wrong while opening, the watch isn’t held for good', async () => {
    await parked(); m.auto.watchFromOpening(); const l = L(); const was = l.hasStartedGeofencingAsync; l.hasStartedGeofencingAsync = async () => { throw new Error('no'); };
    await m.auto.ensureAutoTrack().catch(() => {}); l.hasStartedGeofencingAsync = was;
    g.__loc.foreground = false; const t = Date.now(); await deliver(fixes(1, 12, 30_000, Date.now(), 3, 30)); expect(Date.now() - t).toBeLessThan(5000); expect(await trips()).toBe(1);
  });
});

test('driven with Location off, then parked and on again: finding out where it is now doesn’t hide the drive', async () => {
  const t = Date.now(); await m.db.kvSet('auto:ridesFrom', t - 90 * MIN);
  mockNative.events = [{ t: t - 60 * MIN, e: 'location-off' }, { t: t - 40 * MIN, e: 'transition', a: 'vehicle', x: 'enter' }, { t: t - 11 * MIN, e: 'location-on' }, { t: t - 10 * MIN, e: 'transition', a: 'vehicle', x: 'exit' }];
  await m.auto.logAuto('checking', undefined, t - 10.5 * MIN); await m.auto.logAuto('not-drive', undefined, t - 7 * MIN);
  await restart(true); expect(m.note.recordingNote().missed).toMatchObject({ from: t - 40 * MIN, why: 'location' });
});
test('a cause only when it was there as they set off', async () => {
  const t = Date.now(), ride = [{ t: t - 40 * MIN, e: 'transition', a: 'vehicle', x: 'enter' }, { t: t - 10 * MIN, e: 'transition', a: 'vehicle', x: 'exit' }];
  await m.db.kvSet('auto:ridesFrom', t - 90 * MIN); mockNative.events = [...ride, { t: t - 20 * MIN, e: 'location-off' }, { t: t - 12 * MIN, e: 'location-on' }]; mockNative.exits = [{ t: t - 15 * MIN, r: 'memory' }];
  await restart(true); expect(m.note.recordingNote().missed).toMatchObject({ why: null });
});
test('a trip started by hand is watched over too, with automatic recording off', async () => {
  await m.auto.disableAutoTrack(); await m.tracking.startJourney('driver'); await later();
  expect(mockNative.watchFor).toHaveBeenLastCalledWith(false, false, 0, true, true);
  await m.tracking.pauseJourney(); await later(); expect(mockNative.watchFor).toHaveBeenLastCalledWith(false, false, 0, true, false);
});
test('the card is for the one who drove', async () => {
  await m.db.kvSet('auto:ridesFrom', Date.now() - 90 * MIN); m.note.showMissed({ from: 1, to: 2, why: null });
  await require('../../state/accountChange').accountChanged(); expect(m.note.recordingNote().missed).toBeNull();
  expect(require('../../data/whose').whoseSetting('auto:missed')).toBe('account');
  expect(await m.db.kvGet<number>('auto:ridesFrom', 0)).toBeGreaterThan(Date.now() - MIN);
});

/** What the practice phone showed in its first run of these (build 85). */
describe('the practice phone, build 85', () => {
  const L = () => require('expo-location');
  /** where the phone is found: asked what it knows already, and asked to look */
  const found = (known: any, fresh: any = null, slow = 300) => {
    L().getLastKnownPositionAsync = async () => { await later(slow); return known; }; L().getCurrentPositionAsync = async () => { if (!fresh) return new Promise(() => {}); return fresh; };
  };
  const drove = async () => { await m.tracking.startJourney('driver'); await deliver(fixes(60, 14, 5000, Date.now() - 180_000)); return Date.now(); };
  test.each([['Finish', 'finishJourney'], ['Discard', 'discardJourney']] as const)('%s: a look or a zone that comes before the new place is known starts no check', async (_, how) => {
    await drove(); const at = 5000 + 59 * 42;
    found(fixes(1, 0, at, Date.now(), 0, 10)[0]);
    await m.tracking[how](); g.__loc.foreground = false;
    await Promise.all([deliver(fixes(1, 0, at, Date.now(), 0, 10)), leaveZone()]); await later(600);
    expect(m.store.store.get().recording).toBeNull(); expect(await log()).not.toContain('checking'); expect(title()).toBe('Ready for your next drive');
    await deliver(fixes(1, 12, at + 900, Date.now(), 3, 30)); expect(m.store.store.get().recording?.auto?.phase).toBe('checking'); // and the next drive starts as ever
  });
  test('driving off again at once isn’t lost: the next look starts it', async () => {
    await drove(); const at = 5000 + 59 * 42; found(fixes(1, 0, at, Date.now(), 0, 10)[0]);
    await m.tracking.finishJourney(); const look = deliver(fixes(1, 14, at + 500, Date.now() + 2000, 0, 10)); await look;
    expect(m.store.store.get().recording?.auto?.phase).toBe('checking');
  });
  test('a paused trip finished: it waits from where the phone is, not from where it was a minute ago', async () => {
    await drove(); await m.tracking.pauseJourney(); await later(); const at = 12_000;
    found(fixes(1, 0, at - 1000, Date.now() - 55_000, 0, 10)[0], fixes(1, 0, at, Date.now(), 0, 30)[0], 0);
    await m.tracking.finishJourney(); await later(300); g.__loc.foreground = false;
    await deliver(fixes(1, 0, at, Date.now(), 0, 10)); expect(m.store.store.get().recording).toBeNull(); expect(await log()).not.toContain('checking');
  });
  test('no place to be had when a trip ends: the next look is where it waits, not a drive', async () => {
    await drove(); const at = 5000 + 59 * 42; found(null); L().getCurrentPositionAsync = async () => null;
    await m.tracking.finishJourney(); await later(600); await deliver(fixes(1, 0, at, Date.now(), 0, 10));
    expect(m.store.store.get().recording).toBeNull(); expect(title()).toBe('Ready for your next drive');
  });
  test('Location off and on during a trip, finished from a notice: opening doesn’t put the zone back where the trip began', async () => {
    await drove(); await g.__tasks.get('rlt-auto-zone')({ data: null, error: new Error('no location') });
    const at = 5000 + 59 * 42; found(null, fixes(1, 0, at, Date.now(), 0, 20)[0]); const set = jest.spyOn(L(), 'startGeofencingAsync');
    await m.tracking.finishJourney(); await m.auto.ensureAutoTrack(); await later(600);
    const where = set.mock.calls.map((c: any) => Math.round(c[1][0].longitude * 1000)); set.mockRestore();
    expect(new Set(where)).toEqual(new Set([Math.round(metres(at, 0)[0] * 1000)]));
  });
  test('updated with a trip paused: Android starts the app anew for every look, and it still says so once', async () => {
    await m.tracking.startJourney('driver'); await deliver(fixes(5, 0, 0, Date.now() - 15_000)); await m.tracking.pauseJourney(); await later();
    const since = m.store.store.get().recording!.pausedAt!;
    for (let i = 1; i <= 4; i++) { await restart(false); g.__loc.running = true; await deliver(rough(1000 * i, since + i * MIN)); await later(); }
    expect(mockNative.tripPaused.mock.calls.filter(([w]) => w)).toHaveLength(1); expect((await log()).filter((e) => e === 'trip-paused')).toHaveLength(1);
    expect(await trips()).toBe(1); expect(await count('SELECT COUNT(*) n FROM points')).toBe(5);
    await restart(true); await m.tracking.finishJourney(); await later(600); expect(await m.db.kvGet('auto:pausedLooks', null)).toBeNull(); // no place is kept once it is over
  });
  test('the same, waiting in one place: nothing is said', async () => {
    await m.tracking.startJourney('driver'); await deliver(fixes(5, 0, 0, Date.now() - 15_000)); await m.tracking.pauseJourney(); await later();
    const since = m.store.store.get().recording!.pausedAt!;
    for (let i = 1; i <= 4; i++) { await restart(false); g.__loc.running = true; await deliver(rough(i % 2 ? 30 : 0, since + i * MIN)); }
    expect(mockNative.tripPaused.mock.calls.filter(([w]) => w)).toHaveLength(0);
  });
  /** refused all the way, parked 900 m from where the car stood last, and opened */
  const missed = async () => {
    const t = Date.now(); await later(); await m.db.kvSet('auto:ridesFrom', t - 90 * MIN); const [lon, lat] = metres(0, 0); await m.db.kvSet('auto:anchor', { lat, lon, at: t - 30 * MIN, acc: 10 });
    mockNative.events = [{ t: t - 9 * MIN, e: 'transition', a: 'vehicle', x: 'enter' }, { t: t - 9 * MIN + 3000, e: 'wake-failed', d: 'refused' }, { t: t - 3 * MIN, e: 'transition', a: 'still', x: 'enter' }];
    m = load(); g.__loc.running = false; g.__loc.foreground = true;
  };
  test('opened after a drive that was refused, parked nearby: the card is there and nothing is being checked', async () => {
    await missed(); found(null, fixes(1, 0, 900, Date.now(), 0, 20)[0], 0);
    await m.auto.loadAutoTrack(); await m.tracking.hydrateRecording(); m.auto.watchFromOpening(); const look = deliver(fixes(1, 0, 900, Date.now(), 0, 10));
    await m.auto.ensureAutoTrack(); await look; await deliver(fixes(1, 0, 900, Date.now(), 0, 10));
    expect(m.note.recordingNote().missed).toMatchObject({ why: 'refused' }); expect(m.store.store.get().recording).toBeNull(); expect(title()).toBe('Ready for your next drive');
  });
  test('a check isn’t a trip yet: it doesn’t hide the card. A real one does', async () => {
    await missed(); await restart(true); await deliver(fixes(1, 12, 5000, Date.now(), 3, 30));
    const rec = () => m.store.store.get().recording;
    expect(rec()?.auto?.phase).toBe('checking'); expect(m.note.recordingNote().missed).toBeTruthy(); expect(m.note.onATrip(rec())).toBe(false);
    await deliver(fixes(40, 14, 5040, Date.now() + 3000)); expect(rec()?.auto?.phase).toBe('driving'); expect(m.note.onATrip(rec())).toBe(true);
  });
});
/** What its second run showed (build 86). */
describe('the practice phone, build 86', () => {
  const L = () => require('expo-location');
  const place = (x: number, age = 0, speed: number | null = 0) => { const l = fixes(1, 0, x, Date.now() - age, 0, 10)[0]; return { ...l, coords: { ...l.coords, speed } }; };
  /** it waits at 0, the watch runs, and the app is not open */
  const waiting = async (since = 5000) => { const [lon, lat] = metres(0, 0); await m.auto.ensureAutoTrack(); await later(100); await m.db.kvSet('auto:anchor', { lat, lon, at: Date.now() - since, acc: 10 }); g.__loc.foreground = false; g.__loc.running = true; };
  const answers = (known: any, fresh: any) => { L().getLastKnownPositionAsync = async () => known; L().getCurrentPositionAsync = async () => fresh ?? new Promise(() => {}); };
  const phase = () => m.store.store.get().recording?.auto?.phase;

  test('“left”, seconds after the zone was set, and the phone is right there: nothing is checked', async () => {
    await waiting(); answers(place(4), null); await leaveZone(); expect(phase()).toBeUndefined(); // it knows
    answers(null, place(4)); await leaveZone(); expect(phase()).toBeUndefined(); // it looks
    expect(title()).toBe('Ready for your next drive');
  });
  test.each<[string, () => any, () => any]>([
    ['far off', () => place(400, 0, 14), () => null], ['a place from before they left', () => place(0, 9000), () => place(260, 0, 14)], ['driving off, still near', () => place(60, 0, 9), () => place(90, 0, 11)], ['no place to be had', () => null, () => null],
  ])('really leaving, %s: checked as ever', async (_, known, fresh) => { await waiting(); answers(known(), fresh()); await leaveZone(); expect(phase()).toBe('checking'); });
  test('the watch not running: “left” always counts', async () => { await waiting(); g.__loc.running = false; answers(place(4), place(4)); mockNative.bringBack.mockResolvedValue(true); await leaveZone(); expect([phase(), (await log()).some((e) => e === 'checking' || e === 'zone-deferred' || e === 'blocked')]).not.toEqual([undefined, false]); });
  test('a ride less than ten minutes after one that was told of: its card is there too, and nothing is checked', async () => {
    const t = Date.now(); await later(); const at = (min: number, a: string) => ({ t: t - min * MIN, e: 'transition', a, x: 'enter' }); const [lon, lat] = metres(0, 0);
    await m.db.kvSet('auto:ridesFrom', t - 17 * MIN); await m.db.kvSet('auto:anchor', { lat, lon, at: t - 16 * MIN, acc: 10 });
    mockNative.events = [at(22, 'vehicle'), at(17, 'still'), at(7.2, 'vehicle'), { t: t - 7 * MIN, e: 'wake-failed', d: 'refused' }, at(2.6, 'still')];
    m = load(); g.__loc.running = false; g.__loc.foreground = true; answers(null, place(900));
    await m.auto.loadAutoTrack(); await m.tracking.hydrateRecording(); m.auto.watchFromOpening(); await m.auto.ensureAutoTrack(); answers(place(900), null); await leaveZone();
    expect(m.note.recordingNote().missed).toMatchObject({ from: t - 7.2 * MIN, to: t - 2.6 * MIN, why: 'refused' }); expect(phase()).toBeUndefined();
  });
  test('two stretches of one drive are still one', () => {
    const { rides } = require('../../core/missed') as typeof import('../../core/missed'), t = Date.now(), at = (min: number, a: string) => ({ t: t - min * MIN, e: 'transition', a, x: 'enter' }) as any;
    expect((rides as any)([at(40, 'vehicle'), at(30, 'still'), at(25, 'vehicle'), at(10, 'still')], t, t - 90 * MIN)).toEqual([{ from: t - 40 * MIN, to: t - 10 * MIN }]);
  });
});
/** Build 85, 08:26 to 08:41: why the drive with Location off had no card. */
test('a false check still going when Location goes off turns the gap into a drive of its own', () => {
  const D = require('../../core/driveDetect') as typeof import('../../core/driveDetect'), t = Date.UTC(2027, 0, 1, 8, 26, 30);
  const at = (x: number, s: number) => { const [lon, lat] = metres(x, 0); return { t: t + s * 1000, lat, lon, speed: 0, acc: 5 }; };
  let s = D.newDetectState(t); s = D.detectStep(s, [at(0, 0), at(0, 60), at(0, 179)]).state; expect(s.phase).toBe('checking');
  expect(D.detectStep(s, [at(5400, 503)]).decision).toBe('confirm'); // the first place after 08:34:51
});
