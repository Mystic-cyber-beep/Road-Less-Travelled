/**
 * When Android closes the app: during a trip, a zone travelling with it brings the recording back; after
 * a trip that was missed, the app says so once, plainly, and starts watching again. Made-up tracks near
 * public places. What Android itself does with a zone needs a phone: this proves the app's half.
 */
import { haversine } from '../../core/geo';
import { m as metres } from '../../core/__tests__/helpers';

jest.setTimeout(60_000);
const g = globalThis as any;
g.fetch = jest.fn(async () => { throw new TypeError('Network request failed'); });
const mockNative = { events: [] as any[], exits: [] as any[] };
jest.mock('../../../modules/rlt-motion', () => ({
  motionAvailable: () => true, motionPermission: () => true, motionOn: () => true, startMotion: async () => 'ok', stopMotion: async () => {},
  motionEventsRaw: () => JSON.stringify(mockNative.events), appExitsRaw: () => JSON.stringify(mockNative.exits),
}));

function load() {
  jest.resetModules();
  require('react-native').Platform.OS = 'android';
  const L = require('expo-location');
  jest.spyOn(L, 'getLastKnownPositionAsync').mockImplementation(async () => here && { timestamp: Date.now(), coords: { longitude: here.p[0], latitude: here.p[1], accuracy: 20, speed: here.speed } });
  jest.spyOn(L, 'getCurrentPositionAsync').mockImplementation(async () => { const at = next ?? here; if (!at || (!next && here?.speed == null)) throw new Error('no position'); return { timestamp: Date.now(), coords: { longitude: at.p[0], latitude: at.p[1], accuracy: 20, speed: at.speed, heading: null } }; });
  return {
    tracking: require('../tracking') as typeof import('../tracking'), auto: require('../autoTrack') as typeof import('../autoTrack'),
    store: (require('../../state/store') as typeof import('../../state/store')).store, db: require('../../data/db') as typeof import('../../data/db'),
  };
}
let here: { p: [number, number]; speed: number | null } | null = null;
let next: { p: [number, number]; speed: number | null } | null = null; // where the phone says it is when asked afresh
let m: ReturnType<typeof load>;
const settle = (ms = 40) => new Promise((r) => setTimeout(r, ms));
const send = async (secs: number, speed: number, x0: number, t0: number) => {
  for (let s = 0; s < secs; s += 30) await g.__tasks.get('rlt-location-recording')({ data: { locations: Array.from({ length: 10 }, (_, i) => {
    const [longitude, latitude] = metres(x0 + (s + i * 3) * speed, 0);
    return { timestamp: t0 + (s + i * 3) * 1000, coords: { longitude, latitude, accuracy: 5, speed, heading: null } };
  }) }, error: null });
  await settle();
};
const leftZone = () => g.__tasks.get('rlt-auto-zone')({ data: { eventType: 2, region: {} }, error: null });
const zone = () => g.__loc.geofence?.regions[0];
const zoneFrom = (x: number) => haversine([zone().longitude, zone().latitude], metres(x, 0));
const log = async (e: string) => (await m.auto.autoLog()).filter((x) => x.e === e);

beforeEach(() => {
  require('expo-sqlite').__resetAll(); require('expo-location');
  Object.assign(g.__loc, { started: false, options: null, geofence: null, foreground: true, failStart: false, background: true });
  Object.assign(mockNative, { events: [], exits: [] });
  here = null; next = null;
  m = load();
});
afterAll(() => settle(1500));

describe('during a trip', () => {
  test.each([['drive', 14, 700, 2000], ['walk', 1.3, 900, 300]] as const)('a zone travels with a %s, so leaving it can bring a closed app back', async (what, speed, secs, radius) => {
    await m.tracking.startJourney('driver', what === 'walk' ? 'walk' : 'drive');
    await send(secs, speed, 0, Date.now() - secs * 1000);
    expect(zone()).toMatchObject({ radius, notifyOnExit: true, notifyOnEnter: false });
    expect(zoneFrom(secs * speed)).toBeLessThan(radius * 0.7); // still well inside it
    await m.tracking.finishJourney();
    await settle();
    expect(g.__loc.geofence).toBeNull(); // automatic recording is off: nothing is watched after the trip
  });

  test('Android closes the app mid-trip: leaving the zone starts the location service again, for the same trip', async () => {
    await m.tracking.startJourney('driver');
    const id = m.store.get().recording!.journeyId;
    await send(300, 14, 0, Date.now() - 600_000);
    m = load(); // a new process, woken by the zone
    // our patch to expo-location has put the service back in front, as Android allows at this moment
    Object.assign(g.__loc, { started: true, options: { foregroundService: {} }, foreground: false });
    await leftZone();
    expect(g.__loc.options.foregroundService.notificationTitle).toBe('Recording your drive');
    expect(g.__loc.options.timeInterval).toBe(2000);
    expect(await m.tracking.currentRec()).toMatchObject({ journeyId: id, state: 'recording' });
    expect(await log('trip-woke')).toHaveLength(1);
    await send(60, 14, 6000, Date.now() - 60_000);
    expect(await m.tracking.finishJourney()).toBe(id);
  });

  test('…and if Android refuses, it isn’t written down as having worked; the trip and its points are still there', async () => {
    await m.tracking.startJourney('driver');
    await send(300, 14, 0, Date.now() - 600_000);
    m = load();
    Object.assign(g.__loc, { started: false, foreground: false });
    await leftZone();
    expect(await log('trip-woke')).toHaveLength(0);
    expect(await m.tracking.currentRec()).toMatchObject({ state: 'recording' });
  });

  test('a phone that refuses the zone, or a paused trip, changes nothing', async () => {
    const L = require('expo-location');
    const spy = jest.spyOn(L, 'startGeofencingAsync').mockRejectedValue(new Error('no'));
    await m.tracking.startJourney('driver');
    await send(120, 14, 0, Date.now() - 120_000);
    expect(spy.mock.calls.length).toBeLessThanOrEqual(2); // not asked again with every fix
    await m.tracking.pauseJourney();
    await leftZone();
    expect(m.store.get().recording).toMatchObject({ state: 'paused' });
    expect(await m.tracking.finishJourney()).toBeTruthy();
  });

  test('with automatic recording on, the zone goes back to where you stopped', async () => {
    here = { p: metres(0, 0), speed: 0 };
    await m.auto.enableAutoTrack();
    await m.tracking.startJourney('driver');
    await send(600, 14, 0, Date.now() - 600_000);
    here = { p: metres(8400, 0), speed: 0 };
    await m.tracking.finishJourney();
    await settle();
    expect(zoneFrom(8400)).toBeLessThan(5);
    expect(zone().radius).toBe(200);
  });
});

test('Location switched off and on again: the phone forgets the zone, so it is set again at the same place', async () => {
  here = { p: metres(0, 0), speed: 0 };
  await m.auto.enableAutoTrack();
  const before = zone();
  await g.__tasks.get('rlt-auto-zone')({ data: null, error: { message: 'Geofencing not available.' } });
  g.__loc.geofence = { task: 'rlt-auto-zone', regions: [] }; // the phone still says it's there
  await send(3, 0, 60, Date.now() + 1000);
  expect(zone()).toEqual(before);
});

describe('a trip that was missed', () => {
  const HOUR = 3600_000;
  /** Watching from home three hours ago; the app is opened again somewhere else. */
  const later = async (km: number, speed: number | null = 0) => {
    here = { p: metres(0, 0), speed: 0 };
    await m.auto.enableAutoTrack();
    await m.db.kvSet('auto:anchor', { lat: here.p[1], lon: here.p[0], at: Date.now() - 3 * HOUR });
    here = { p: metres(km * 1000, 0), speed };
    m = load();
    g.__loc.started = false;
    await m.auto.ensureAutoTrack();
  };

  test('is said once, with how far in rough numbers and why, and watching starts from here', async () => {
    mockNative.exits = [{ t: Date.now() - 2.5 * HOUR, r: 'memory' }];
    await later(12.3);
    const [e] = await log('missed');
    expect(e.d).toMatch(/about 12 km/);
    expect(e.d).toMatch(/needed the memory/);
    expect(e.d).not.toMatch(/battery|\d\.\d{3}/i);
    expect(zoneFrom(12_300)).toBeLessThan(5);
    expect(m.auto.proven(await m.auto.autoLog())).toMatchObject({ ok: false, text: expect.stringMatching(/press Start/) });
    await m.auto.ensureAutoTrack();
    expect(await log('missed')).toHaveLength(1);
    // no trip is made up
    expect((await (await m.db.getDb()).getFirstAsync<any>('SELECT COUNT(*) AS n FROM journeys')).n).toBe(0);
  });

  test('the phone gives no reason: none is suggested', async () => {
    await later(5);
    const [e] = await log('missed');
    expect(e.d).not.toMatch(/because|battery|closed/i);
  });

  test.each([['still nearby', 0.6, 0], ['driving right now (it is about to be recorded)', 12, 15]] as const)('not said when %s', async (_n, km, speed) => {
    await later(km, speed);
    expect(await log('missed')).toHaveLength(0);
  });

  describe('the phone gives a place but no speed', () => {
    const fresh = (p: typeof next) => { next = p; };
    const anchored = async () => (await m.db.kvGet<any>('auto:anchor', null));
    test('a second place agrees that it is standing still: the missed trip is said', async () => {
      fresh({ p: metres(12_010, 0), speed: null });
      await later(12, null);
      expect(await log('missed')).toHaveLength(1);
      expect(zoneFrom(12_000)).toBeLessThan(20);
    });
    test('a second place further on: it is a drive happening now, so nothing is said and the watcher records it', async () => {
      fresh({ p: metres(12_400, 0), speed: null });
      await later(12, null);
      expect(await log('missed')).toHaveLength(0);
      expect(g.__loc.started).toBe(true); // watching, whatever was decided
      expect(haversine([(await anchored()).lon, (await anchored()).lat], metres(0, 0))).toBeLessThan(5); // still from where it last stopped
      await send(30, 14, 900, Date.now());
      expect(m.store.get().recording?.auto?.phase).toBe('checking');
      await m.tracking.discardJourney();
    });
    test('no second place: nothing is claimed either way', async () => {
      fresh(null);
      await later(12, null);
      expect(await log('missed')).toHaveLength(0);
      expect(g.__loc.started).toBe(true);
    });
    test('it is watching before that is worked out, and what it sees meanwhile waits for the answer', async () => {
      here = { p: metres(0, 0), speed: 0 };
      await m.auto.enableAutoTrack();
      await m.db.kvSet('auto:anchor', { lat: here.p[1], lon: here.p[0], at: Date.now() - 3 * HOUR });
      here = { p: metres(12_000, 0), speed: null };
      m = load();
      g.__loc.started = false;
      let answer: (p: any) => void = () => {};
      const spy = jest.spyOn(require('expo-location'), 'getCurrentPositionAsync').mockImplementation(() => new Promise((r) => { answer = r; }));
      const opening = m.auto.ensureAutoTrack();
      for (let i = 0; i < 400 && !spy.mock.calls.length; i++) await settle(20);
      expect(spy).toHaveBeenCalled();
      expect(g.__loc.started).toBe(true);
      const far = g.__tasks.get('rlt-location-recording')({ data: { locations: [{ timestamp: Date.now(), coords: { longitude: here!.p[0], latitude: here!.p[1], accuracy: 20, speed: 0 } }] }, error: null });
      await settle(100);
      expect(m.store.get().recording).toBeNull();
      spy.mockRestore();
      answer({ timestamp: Date.now(), coords: { longitude: here!.p[0], latitude: here!.p[1], accuracy: 20, speed: null } });
      await opening; await far; await settle(100);
      expect(await log('missed')).toHaveLength(1);
      expect(m.store.get().recording).toBeNull(); // standing still in a new place isn't setting off
    });
  });

  test('not said when a trip was recorded since, or recording was paused', async () => {
    await later(0);
    const db = await m.db.getDb();
    await m.db.kvSet('auto:anchor', { lat: metres(0, 0)[1], lon: metres(0, 0)[0], at: Date.now() - 3 * HOUR });
    here = { p: metres(9000, 0), speed: 0 };
    await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, updated_at) VALUES ('x','local',?,?,'complete','driver',1)", Date.now() - 2 * HOUR, Date.now() - HOUR);
    await m.auto.ensureAutoTrack();
    expect(await log('missed')).toHaveLength(0);
    await db.runAsync('DELETE FROM journeys');
    await m.db.kvSet('auto:anchor', { lat: metres(0, 0)[1], lon: metres(0, 0)[0], at: Date.now() - 3 * HOUR });
    await m.db.kvSet('autoTrack', { enabled: true, pausedUntil: Date.now() - HOUR });
    await m.auto.ensureAutoTrack();
    expect(await log('missed')).toHaveLength(0);
  });
});

test('a wake-up Android refused is never reported as one that worked', () => {
  const { newWakeUps } = require('../../core/motion') as typeof import('../../core/motion');
  expect(newWakeUps([{ t: 5, e: 'wake-failed', d: 'refused' }], 0)).toEqual([{ t: 5, why: 'failed: refused', ok: false }]);
});
