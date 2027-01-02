/**
 * Android automatic recording, as on Kara's Samsung: the app is in the background and Android
 * refuses to START a location service from there (the fake throws, like the real phone). Only
 * changing the already-running watcher is allowed. Trips must still start and stop by themselves,
 * with no "Are you driving?" prompts.
 */
import { m as metres, way } from '../../core/__tests__/helpers';
import { Way } from '../../core/roads';

jest.setTimeout(60_000);
const g = globalThis as any;
const WAYS: Way[] = [way(301, [[0, 0], [4000, 0]], { nodes: [1, 2], nm: 'Long Road' })];
g.fetch = jest.fn(async (url: string) => {
  if (url.includes('overpass') || url.includes('interpreter'))
    return { ok: true, status: 200, json: async () => ({ elements: WAYS.map((w) => ({ type: 'way', id: w.id, nodes: w.n, tags: { highway: 'residential', name: w.nm }, geometry: w.c.map(([lon, lat]) => ({ lon, lat })) })) }) };
  return { ok: false, status: 404, json: async () => ({}) };
});

function fixes(n: number, speed: number, x0: number, t0: number, dt = 3, acc = 6) {
  return Array.from({ length: n }, (_, i) => {
    const [lon, lat] = metres(x0 + i * dt * speed, 0);
    return { timestamp: t0 + i * dt * 1000, coords: { latitude: lat, longitude: lon, accuracy: acc, speed, heading: null } };
  });
}
async function deliver(locs: any[]) {
  const task = g.__tasks.get('rlt-location-recording');
  for (let i = 0; i < locs.length; i += 10) await task({ data: { locations: locs.slice(i, i + 10) }, error: null });
}
const leaveZone = () => g.__tasks.get('rlt-auto-zone')({ data: { eventType: 2, region: {} }, error: null });

// as they leave the zone, the phone's own answer is from before they left. One from this very second would say they are still there, and the app would rightly stay put
beforeAll(() => { g.__heardAt = Date.now() - 10 * 60_000; });
afterAll(() => { delete g.__heardAt; });

function load() {
  jest.resetModules();
  require('react-native').Platform.OS = 'android';
  return {
    tracking: require('../tracking') as typeof import('../tracking'),
    auto: require('../autoTrack') as typeof import('../autoTrack'),
    store: require('../../state/store') as typeof import('../../state/store'),
    db: require('../../data/db') as typeof import('../../data/db'),
  };
}

describe('automatic recording on Android (quiet watcher)', () => {
  let m: ReturnType<typeof load>;
  const count = async (sql: string, ...a: any[]) => (await (await m.db.getDb()).getFirstAsync<{ n: number }>(sql, ...a))!.n;
  const title = () => g.__loc.options?.foregroundService?.notificationTitle as string;
  /** asked for without a colour: Android isn't told to put it back once swiped away */
  const quiet = () => g.__loc.options?.foregroundService?.notificationColor === undefined;
  const prompts = () => g.__notifications.filter((n: any) => n.identifier === 'rlt-drive-prompt').length;
  beforeAll(async () => {
    require('expo-sqlite').__resetAll();
    m = load();
    g.__loc.started = false; g.__loc.options = null; g.__loc.geofence = null; g.__loc.foreground = true;
    require('expo-notifications');
    g.__notifications.length = 0;
    await m.auto.loadAutoTrack();
  });
  afterAll(async () => { g.__loc.foreground = true; await new Promise((r) => setTimeout(r, 1500)); });

  test('turning it on (in the app) starts the quiet low-power watcher', async () => {
    expect((await m.auto.enableAutoTrack()).ok).toBe(true);
    expect(g.__loc.started).toBe(true);
    expect(g.__loc.options.accuracy).toBe(3); // Balanced: Wi-Fi and mobile network, not GPS
    expect(title()).toBe('Ready for your next drive');
    expect(quiet()).toBe(true);
    expect(g.__loc.geofence).toBeTruthy();
  });

  test('in the background, a drive starts, records and ends by itself, then it watches again', async () => {
    g.__loc.foreground = false; // phone locked, app not open
    const t0 = Date.now();
    await deliver(fixes(3, 0, 0, t0 - 60_000, 30, 40)); // sitting at home: nothing happens
    expect(m.store.store.get().recording).toBeNull();
    await deliver(fixes(1, 12, 450, t0, 3, 40)); // the watcher notices the phone has moved off
    expect(m.store.store.get().recording?.auto?.phase).toBe('checking');
    expect(title()).toMatch(/Checking/);
    expect(quiet()).toBe(true);
    await deliver(fixes(60, 14, 500, t0 + 3000));
    expect(m.store.store.get().recording?.auto?.phase).toBe('driving');
    expect(quiet()).toBe(false); // a recording always shows
    await deliver(fixes(120, 0, 500 + 59 * 3 * 14, t0 + 200_000)); // parked 6 minutes
    expect(m.store.store.get().recording).toBeNull();
    await require('../processing').processPending();
    expect(await count("SELECT COUNT(*) n FROM journeys WHERE status != 'recording'")).toBe(1);
    expect(g.__loc.started).toBe(true); // never stopped: back to watching
    expect(title()).toBe('Ready for your next drive');
    expect(prompts()).toBe(0);
    const log = (await m.auto.autoLog()).map((x) => x.e);
    expect(log).toEqual(expect.arrayContaining(['checking', 'drive', 'saved']));
    expect(log).not.toContain('blocked');
  });

  test('a second trip in a row works too (no app opened in between)', async () => {
    const t0 = Date.now();
    await deliver(fixes(1, 12, 5000, t0, 3, 30)); // far from where the last trip ended
    expect(m.store.store.get().recording?.auto?.phase).toBe('checking');
    await deliver(fixes(40, 15, 5000, t0 + 3000));
    expect(m.store.store.get().recording?.auto?.phase).toBe('driving');
    await deliver(fixes(120, 0, 5000 + 39 * 45, t0 + 130_000));
    expect(m.store.store.get().recording).toBeNull();
    await require('../processing').processPending();
    expect(await count("SELECT COUNT(*) n FROM journeys WHERE status != 'recording'")).toBe(2);
    expect(prompts()).toBe(0);
  });

  test('a walk to the shops is checked and dropped, and it goes back to watching', async () => {
    const saved = "SELECT COUNT(*) n FROM journeys WHERE status != 'recording'";
    const before = await count(saved);
    await leaveZone();
    expect(m.store.store.get().recording?.auto?.phase).toBe('checking'); // allowed: the watcher is running
    await deliver(fixes(125, 1.4, 0, Date.now()));
    expect(m.store.store.get().recording).toBeNull();
    expect(await count(saved)).toBe(before);
    expect(g.__loc.started).toBe(true);
    expect(title()).toBe('Ready for your next drive');
  });

  test('if recording really can\'t start: the reason is kept, one notification at most, no repeats', async () => {
    await m.tracking.discardJourney().catch(() => {});
    g.__loc.started = false; // e.g. the phone restarted and the app hasn't been opened
    const hour = jest.spyOn(Date.prototype, 'getHours').mockReturnValue(23);
    await leaveZone();
    expect(prompts()).toBe(1); // at night too, because the drive isn't being recorded: without a sound, once
    expect(g.__notifications[0]).toMatchObject({ trigger: { channelId: 'missed' } });
    hour.mockReturnValue(12);
    await leaveZone();
    await leaveZone();
    hour.mockRestore();
    expect(m.store.store.get().recording).toBeNull();
    expect(prompts()).toBe(1); // not three
    const log = await m.auto.autoLog();
    const blocked = log.filter((x) => x.e === 'blocked');
    expect(blocked.length).toBe(3);
    expect(blocked[0].d).toMatch(/^Android blocked starting from the background · noticed by (zone|watcher) · app \w+ · watcher /);
    const items = await m.auto.autoReadiness();
    expect(items.find((i) => i.key === 'proven')).toMatchObject({ ok: false });
    expect(items.find((i) => i.key === 'watching')).toMatchObject({ ok: false, fix: 'arm' });
    // opening the app fixes it: the watcher starts again and the prompt goes away once recording starts
    g.__loc.foreground = true;
    await m.auto.ensureAutoTrack();
    expect(g.__loc.started).toBe(true);
    expect(m.store.store.get().toast?.text).toMatch(/couldn’t start by itself at .* that trip may be missing/); // and said in the app, once
    expect(prompts()).toBe(0);
    m.store.store.set({ toast: null });
    await m.auto.ensureAutoTrack();
    expect(m.store.store.get().toast).toBeNull();
    g.__loc.foreground = false;
    await deliver(fixes(1, 12, 9000, Date.now(), 3, 30));
    expect(m.store.store.get().recording?.auto?.phase).toBe('checking');
    expect(prompts()).toBe(0);
    await m.tracking.discardJourney();
  });

  test('walks only: the watcher says so, and a drive is not recorded', async () => {
    g.__loc.foreground = true;
    await m.auto.enableAutoTrack('walks');
    await m.auto.disableAutoTrack();
    expect(title()).toBe('Ready for your next walk');
    g.__loc.foreground = false;
    const before = await count('SELECT COUNT(*) n FROM journeys');
    await deliver(fixes(1, 12, 20000, Date.now(), 3, 30));
    await deliver(fixes(10, 14, 20000, Date.now() + 3000));
    expect(m.store.store.get().recording).toBeNull();
    expect(await count('SELECT COUNT(*) n FROM journeys')).toBe(before);
    expect(prompts()).toBe(0); // never "Are you driving?" when drives are off
    expect(g.__loc.started).toBe(true);
  });

  test('pause: nothing is recorded, the notification says so, and it carries on by itself afterwards', async () => {
    g.__loc.foreground = true;
    await m.auto.enableAutoTrack();
    await m.auto.pauseAutoTrack(Date.now() + 60_000);
    expect(title()).toMatch(/paused/);
    g.__loc.foreground = false;
    await deliver(fixes(1, 12, 30000, Date.now(), 3, 30));
    expect(m.store.store.get().recording).toBeNull();
    // later, after the pause: it resumes by itself, from the background
    const now = Date.now;
    Date.now = () => now() + 2 * 60_000;
    try {
      await deliver(fixes(1, 12, 31000, Date.now(), 3, 30));
      expect(m.store.store.get().autoTrack.pausedUntil).toBeNull();
      expect(m.store.store.get().recording?.auto?.phase).toBe('checking');
    } finally {
      Date.now = now;
    }
    await m.tracking.discardJourney();
  });

  test('if the phone closes the app, opening it again says so and restarts watching', async () => {
    g.__loc.foreground = true;
    await m.auto.ensureAutoTrack();
    g.__loc.started = false; // Samsung closed the app and its service
    m = load(); // a new app process
    await m.auto.loadAutoTrack();
    await m.auto.ensureAutoTrack();
    const log = (await m.auto.autoLog()).map((x) => x.e);
    expect(log[log.length - 2]).toBe('watch-lost');
    expect(log[log.length - 1]).toBe('watch-on');
    expect(g.__loc.started).toBe(true);
  });

  test('after a phone restart (app never opened): a drive still records, under the right account', async () => {
    g.__loc.foreground = true;
    await m.db.kvSet('me', { id: 'acct-1', name: 'Kara', color: '#000', emoji: '🚗', shareHistory: true });
    await m.auto.ensureAutoTrack();
    expect(g.__loc.started).toBe(true);
    // the phone restarts: Android starts a new process for the background service only. Nothing
    // the app loads on screen (settings, account, automatic recording) has been loaded.
    m = load();
    g.__loc.foreground = false;
    expect(m.store.store.get().autoTrack.enabled).toBeFalsy();
    const t0 = Date.now();
    await deliver(fixes(1, 12, 40000, t0, 3, 30));
    expect(m.store.store.get().recording?.auto?.phase).toBe('checking');
    await deliver(fixes(60, 14, 40000, t0 + 3000));
    expect(m.store.store.get().recording?.auto?.phase).toBe('driving');
    const id = m.store.store.get().recording!.journeyId;
    await deliver(fixes(120, 0, 40000 + 59 * 3 * 14, t0 + 200_000));
    expect(m.store.store.get().recording).toBeNull();
    const j = await (await m.db.getDb()).getFirstAsync<{ user_id: string; status: string }>('SELECT user_id, status FROM journeys WHERE id = ?', id);
    expect(j).toMatchObject({ user_id: 'acct-1' });
    expect(j!.status).not.toBe('recording');
    expect(g.__loc.started).toBe(true); // still watching for the next drive
    expect(title()).toMatch(/^Ready for your next drive/);
    expect(g.__loc.geofence).toBeTruthy();
    expect(prompts()).toBe(0);
  });

  test('after a restart, a zone exit Android refuses doesn’t raise a false alarm: the running watcher records the drive', async () => {
    await m.tracking.discardJourney().catch(() => {});
    g.__loc.foreground = true;
    await m.auto.ensureAutoTrack();
    expect(g.__loc.started).toBe(true);
    g.__loc.foreground = false;
    g.__notifications.length = 0;
    g.__loc.failStart = true; // the zone job runs before Android lets the service use location (1.0.59 emulator)
    await leaveZone();
    g.__loc.failStart = false;
    expect(prompts()).toBe(0);
    const log = await m.auto.autoLog();
    expect(log.some((x) => x.e === 'zone-deferred')).toBe(true);
    expect((await m.auto.autoReadiness()).find((i) => i.key === 'proven')?.ok).not.toBe(false);
    const t0 = Date.now();
    await deliver(fixes(1, 12, 70000, t0, 3, 30));
    expect(m.store.store.get().recording?.auto?.phase).toBe('checking');
    expect(prompts()).toBe(0);
    await m.tracking.discardJourney();
  });

  test('a journey left saying "Recording now" is saved (with points) or removed (empty) when the app opens', async () => {
    const db = await m.db.getDb();
    const t = Date.now() - 600_000;
    await db.runAsync("INSERT INTO journeys (id, user_id, started_at, status, role, updated_at) VALUES ('stranded-1', 'acct-1', ?, 'recording', 'driver', ?)", t, t);
    await db.runAsync("INSERT INTO points (journey_id, seg, t, lat, lon) VALUES ('stranded-1', 0, ?, -34.9, 138.6)", t + 60_000);
    await db.runAsync("INSERT INTO journeys (id, user_id, started_at, status, role, updated_at) VALUES ('stranded-2', 'acct-1', ?, 'recording', 'driver', ?)", t, t);
    expect(await m.tracking.repairStrandedJourneys()).toEqual({ saved: 1, removed: 1 });
    expect(await db.getFirstAsync('SELECT status, ended_at FROM journeys WHERE id = ?', 'stranded-1')).toEqual({ status: 'processing', ended_at: t + 60_000 });
    expect(await db.getFirstAsync('SELECT id FROM journeys WHERE id = ?', 'stranded-2')).toBeNull();
    expect(await count("SELECT COUNT(*) n FROM points WHERE journey_id = 'stranded-1'")).toBe(1);
  });

  test('it is watching before a position is found: leaving the app after a few seconds can’t stop it', async () => {
    const L = require('expo-location');
    const last = jest.spyOn(L, 'getLastKnownPositionAsync').mockResolvedValue(null);
    let answer: (p: any) => void = () => {};
    const fresh = jest.spyOn(L, 'getCurrentPositionAsync').mockImplementation(() => new Promise((r) => { answer = r; })); // indoors: slow to answer
    try {
      await m.tracking.discardJourney().catch(() => {});
      g.__loc.foreground = true;
      await m.auto.disableAutoTrack('walks');
      await m.auto.disableAutoTrack();
      expect(g.__loc.started).toBe(false);
      const [oldLon, oldLat] = metres(200000, 0);
      await m.db.kvSet('auto:anchor', { lat: oldLat, lon: oldLon, at: Date.now() - 3600_000 }); // where it last watched, far away
      const on = m.auto.enableAutoTrack();
      for (let i = 0; i < 100 && !fresh.mock.calls.length; i++) await new Promise((r) => setTimeout(r, 20));
      expect(fresh).toHaveBeenCalled(); // still looking for a position
      await new Promise((r) => setTimeout(r, 3000));
      g.__loc.foreground = false; // home pressed, a few seconds in
      expect(g.__loc.started).toBe(true);
      expect(title()).toBe('Ready for your next drive');
      await deliver(fixes(1, 0, 90000, Date.now(), 3, 30)); // its first fix isn't taken for a departure from the old place
      expect(m.store.store.get().recording).toBeNull();
      answer({ timestamp: Date.now(), coords: { latitude: metres(90000, 0)[1], longitude: metres(90000, 0)[0], accuracy: 30, speed: 0, heading: null } });
      expect((await on).ok).toBe(true);
      expect(g.__loc.geofence).toBeTruthy();
      await deliver(fixes(1, 12, 90450, Date.now() + 1000, 3, 30)); // and the next drive is noticed
      expect(m.store.store.get().recording?.auto?.phase).toBe('checking');
      await m.tracking.discardJourney();
    } finally {
      answer(null);
      last.mockRestore();
      fresh.mockRestore();
    }
  });

  test('turning everything off stops the watcher and its notification', async () => {
    g.__loc.foreground = true;
    await m.auto.disableAutoTrack('walks');
    await m.auto.disableAutoTrack();
    expect(g.__loc.started).toBe(false);
    expect(g.__loc.geofence).toBeNull();
  });
});
