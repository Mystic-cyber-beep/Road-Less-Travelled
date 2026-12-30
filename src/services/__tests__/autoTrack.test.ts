/**
 * Automatic journey recording, end to end: the app's real tracking, detection, database and
 * processing code, with only GPS, geofencing, notifications and the network simulated.
 */
import { m as metres, way } from '../../core/__tests__/helpers';
import { Way } from '../../core/roads';

jest.setTimeout(60_000);
const g = globalThis as any;

const WAYS: Way[] = [way(201, [[0, 0], [3000, 0]], { nodes: [1, 2], nm: 'Long Road' })];
g.fetch = jest.fn(async (url: string) => {
  if (url.includes('overpass') || url.includes('interpreter'))
    return {
      ok: true, status: 200,
      json: async () => ({ elements: WAYS.map((w) => ({ type: 'way', id: w.id, nodes: w.n, tags: { highway: 'residential', name: w.nm }, geometry: w.c.map(([lon, lat]) => ({ lon, lat })) })) }),
    };
  if (url.includes('nominatim')) return { ok: true, status: 200, json: async () => ({ address: { suburb: 'Hahndorf', state: 'South Australia' } }) };
  return { ok: false, status: 404, json: async () => ({}) };
});

/** fixes every `dt` s moving east along y = 0 at `speed` m/s from x0, starting at t0 */
function fixes(n: number, speed: number, x0: number, t0: number, dt = 3) {
  return Array.from({ length: n }, (_, i) => {
    const [lon, lat] = metres(x0 + i * dt * speed, 0);
    return { timestamp: t0 + i * dt * 1000, coords: { latitude: lat, longitude: lon, accuracy: 6, speed, heading: null } };
  });
}
async function deliver(locs: any[]) {
  const task = g.__tasks.get('rlt-location-recording');
  for (let i = 0; i < locs.length; i += 10) await task({ data: { locations: locs.slice(i, i + 10) }, error: null });
}
async function leaveZone() {
  await g.__tasks.get('rlt-auto-zone')({ data: { eventType: 2, region: {} }, error: null });
}

/** This suite checks the zone-only design (as on iPhone); Android's watcher is in autoTrackAndroid.test.ts. */
function load() {
  jest.resetModules();
  require('react-native').Platform.OS = 'ios';
  return {
    tracking: require('../tracking') as typeof import('../tracking'),
    auto: require('../autoTrack') as typeof import('../autoTrack'),
    processing: require('../processing') as typeof import('../processing'),
    widgets: require('../widgets') as typeof import('../widgets'),
    store: require('../../state/store') as typeof import('../../state/store'),
    db: require('../../data/db') as typeof import('../../data/db'),
  };
}

describe('automatic journey recording (zone wakes the app, as on iPhone)', () => {
  let m: ReturnType<typeof load>;
  const count = async (sql: string, ...a: any[]) => (await (await m.db.getDb()).getFirstAsync<{ n: number }>(sql, ...a))!.n;
  beforeAll(() => {
    require('expo-sqlite').__resetAll();
    m = load();
  });

  test('is off until turned on; turning it on watches the stopping place without GPS', async () => {
    await m.auto.loadAutoTrack();
    expect(m.store.store.get().autoTrack.enabled).toBe(false);
    const r = await m.auto.enableAutoTrack();
    expect(r.ok).toBe(true);
    expect(g.__loc.geofence.regions[0]).toMatchObject({ radius: 200, notifyOnExit: true, notifyOnEnter: false });
    expect(g.__loc.started).toBe(false); // no GPS while waiting
  });

  test('needs "Allow all the time" and says so', async () => {
    g.__loc.background = false;
    const r = await m.auto.enableAutoTrack();
    g.__loc.background = true;
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/Always/);
  });

  test('a walk wakes a check that is then deleted completely, and the zone grows', async () => {
    await leaveZone();
    const rec = m.store.store.get().recording!;
    expect(rec.auto?.phase).toBe('checking');
    expect(g.__loc.options.foregroundService.notificationTitle).toMatch(/Checking/);
    await deliver(fixes(140, 1.4, 0, Date.now())); // 7 minutes of walking
    expect(m.store.store.get().recording).toBeNull();
    expect(await count('SELECT COUNT(*) n FROM journeys')).toBe(0);
    expect(await count('SELECT COUNT(*) n FROM points')).toBe(0);
    expect(g.__loc.started).toBe(false);
    expect(g.__loc.geofence).toBeTruthy(); // watching again from here
  });

  test('a drive is detected, recorded, ends by itself after parking, and its roads are coloured', async () => {
    const t0 = Date.now();
    await leaveZone();
    await deliver(fixes(60, 14, 20, t0)); // 3 minutes along Long Road at 50 km/h
    const rec = m.store.store.get().recording!;
    expect(rec.auto?.phase).toBe('driving');
    expect(g.__loc.options.foregroundService.notificationTitle).toMatch(/automatic/);
    // red light for 2 minutes: still the same journey
    const x1 = 20 + 59 * 3 * 14;
    await deliver(fixes(40, 0, x1, t0 + 180_000));
    expect(m.store.store.get().recording?.journeyId).toBe(rec.journeyId);
    // park for 6 minutes
    await deliver(fixes(120, 0, x1, t0 + 300_000));
    expect(m.store.store.get().recording).toBeNull();
    await m.processing.processPending();
    const j = await (await m.db.getDb()).getFirstAsync<any>('SELECT * FROM journeys WHERE id = ?', rec.journeyId);
    expect(j.status).toBe('complete');
    expect(j.distance_m).toBeGreaterThan(2000);
    // the journey ends when the car stopped, not when we noticed
    expect(j.ended_at).toBeLessThan(t0 + 300_000 + 60_000);
    expect(await count('SELECT COUNT(*) n FROM explored')).toBeGreaterThan(0);
    expect(g.__loc.started).toBe(false);
    expect(g.__loc.geofence).toBeTruthy();
  });

  test('pressing Start during a check keeps what was recorded as a normal journey', async () => {
    await leaveZone();
    await deliver(fixes(5, 1, 0, Date.now()));
    const id = m.store.store.get().recording!.journeyId;
    await m.tracking.startJourney('passenger');
    const rec = m.store.store.get().recording!;
    expect(rec.journeyId).toBe(id);
    expect(rec.auto).toBeUndefined();
    expect(await count('SELECT COUNT(*) n FROM points WHERE journey_id = ?', id)).toBe(5);
    await m.tracking.discardJourney();
  });

  test('privacy pause: leaving the zone records nothing; resuming turns it back on', async () => {
    await m.auto.pauseAutoTrack('hour');
    expect(m.auto.isAutoActive()).toBe(false);
    await leaveZone();
    expect(m.store.store.get().recording).toBeNull();
    expect(g.__loc.started).toBe(false);
    await m.auto.resumeAutoTrack();
    expect(m.auto.isAutoActive()).toBe(true);
  });

  test('pausing during an automatic drive deletes it', async () => {
    await leaveZone();
    await deliver(fixes(10, 14, 0, Date.now()));
    expect(m.store.store.get().recording?.auto?.phase).toBe('driving');
    await m.auto.pauseAutoTrack('tomorrow');
    expect(m.store.store.get().recording).toBeNull();
    expect(await count("SELECT COUNT(*) n FROM journeys WHERE status = 'recording'")).toBe(0);
    await m.auto.resumeAutoTrack();
  });

  test('if recording can\'t start, one notification is shown', async () => {
    g.__loc.failStart = true;
    await leaveZone();
    g.__loc.failStart = false;
    expect(m.store.store.get().recording).toBeNull();
    const n = g.__notifications[g.__notifications.length - 1];
    expect(n.content.data.url).toBe('roadlesstravelled://track?action=start');
    expect(await count("SELECT COUNT(*) n FROM journeys WHERE status = 'recording'")).toBe(0);
  });

  test('a check left hanging (no more fixes) is cleaned up when the app opens', async () => {
    await leaveZone();
    const rec = m.store.store.get().recording!;
    // pretend it started 10 minutes ago and nothing has arrived since
    await m.tracking.setRec({ ...rec, auto: { ...rec.auto!, startedAt: Date.now() - 10 * 60_000 } });
    m = load();
    await m.auto.loadAutoTrack();
    await m.tracking.restoreRecording();
    expect(m.store.store.get().recording).toBeNull();
    expect(await count('SELECT COUNT(*) n FROM journeys WHERE id = ?', rec.journeyId)).toBe(0);
  });

  test('widget text follows the state', async () => {
    let p = await m.widgets.widgetProps(null);
    expect(p).toMatchObject({ mode: 'auto', action: 'Start', status: 'Auto on', secondary: 'Pause' });
    await m.auto.pauseAutoTrack('hour');
    p = await m.widgets.widgetProps(null);
    expect(p).toMatchObject({ mode: 'paused', secondary: 'Resume' });
    await m.auto.resumeAutoTrack();
    await m.tracking.startJourney('driver');
    p = await m.widgets.widgetProps(null);
    expect(p).toMatchObject({ mode: 'recording', action: 'Stop', actionUrl: 'roadlesstravelled://track?action=stop' });
    await m.tracking.discardJourney();
  });

  test('the recent-activity log explains what happened, and readiness lists what matters', async () => {
    const log = (await m.auto.autoLog()).map((x) => x.e);
    // from the tests above: a walk deleted, a drive confirmed and saved, a pause, a blocked start
    for (const e of ['watching', 'checking', 'not-drive', 'drive', 'saved', 'paused', 'blocked'] as const) expect(log).toContain(e);
    expect(log.filter((e) => e === 'watching').length).toBe(1); // repeated "watching" collapses
    const items = await m.auto.autoReadiness();
    expect(items.find((i) => i.key === 'on')?.ok).toBe(true);
    expect(items.find((i) => i.key === 'always')?.ok).toBe(true);
    expect(items.find((i) => i.key === 'watching')?.ok).toBe(true);
    await m.auto.pauseAutoTrack('hour');
    expect((await m.auto.autoReadiness()).find((i) => i.key === 'pause')?.ok).toBe(false);
    await m.auto.resumeAutoTrack();
  });

  test('the large widget suggests where to next: an adventure step first, then your list', async () => {
    let p = await m.widgets.widgetProps(null);
    expect(p.autoLine).toBe('Auto on · ready');
    const { saveDiscovery } = require('../discoveries');
    await saveDiscovery({ title: 'Morialta Falls', note: null, category: 'waterfall', lat: -34.9, lon: 138.72, visited_at: Date.now(), photos: [], shared: false, wish: true });
    p = await m.widgets.widgetProps(null);
    expect(p).toMatchObject({ idea: 'Morialta Falls', ideaUrl: 'roadlesstravelled://discoveries' });
    expect(p.ideaSub).toMatch(/^On your list/);
    await require('../challenges').startStarter('water');
    p = await m.widgets.widgetProps(null);
    expect(p.idea).toBe('Stop at a public beach');
    expect(p.ideaSub).toBe('Follow the Water · 0 of 1');
  });

  test('automatic walks are their own opt-in: a real walk is kept as a walk, a short one too', async () => {
    const db = await m.db.getDb();
    const before = await count('SELECT COUNT(*) n FROM journeys');
    await m.auto.enableAutoTrack('walks');
    expect(m.store.store.get().autoTrack).toMatchObject({ enabled: true, walks: true });
    // a 14-minute walk, then standing still for 9 minutes
    const t0 = Date.now() - 30 * 60_000;
    await leaveZone();
    await deliver(fixes(280, 1.3, 0, t0));
    let rec = m.store.store.get().recording!;
    expect(rec.activity).toBe('walk');
    expect(rec.auto?.phase).toBe('walking');
    await deliver(fixes(180, 0, 279 * 3 * 1.3, t0 + 280 * 3000));
    expect(m.store.store.get().recording).toBeNull();
    const j = await db.getFirstAsync<any>('SELECT * FROM journeys WHERE id = ?', rec.journeyId);
    expect(j.activity).toBe('walk');
    await m.processing.processPending();
    const exploredBefore = await count('SELECT COUNT(*) n FROM explored');
    expect(await count("SELECT COUNT(*) n FROM journeys WHERE activity = 'walk'")).toBe(1);
    expect(await count('SELECT COUNT(*) n FROM journeys')).toBe(before + 1);
    // walks never colour roads
    expect(await count('SELECT COUNT(*) n FROM explored WHERE journey_id = ?', rec.journeyId).catch(() => 0)).toBe(0);
    // a 5-minute walk is a walk too: nothing the phone recognised as one is erased for being short
    const t1 = Date.now() - 20 * 60_000;
    await leaveZone();
    await deliver(fixes(100, 1.4, 0, t1));
    rec = m.store.store.get().recording!;
    expect(rec?.activity).toBe('walk');
    await deliver(fixes(180, 0, 99 * 3 * 1.4, t1 + 100 * 3000));
    expect(m.store.store.get().recording).toBeNull();
    expect(await count("SELECT COUNT(*) n FROM journeys WHERE activity = 'walk'")).toBe(2);
    await m.processing.processPending();
    expect((await db.getFirstAsync<any>('SELECT distance_m FROM journeys WHERE id = ?', rec.journeyId)).distance_m).toBeGreaterThan(380); // 416 m walked
    expect(await count('SELECT COUNT(*) n FROM explored')).toBe(exploredBefore);
    // turning walks off leaves drives on
    await m.auto.disableAutoTrack('walks');
    expect(m.store.store.get().autoTrack).toMatchObject({ enabled: true, walks: false });
    expect(g.__loc.geofence).toBeTruthy();
  });

  test('walks only (drives off): a drive is not recorded', async () => {
    await m.auto.disableAutoTrack();
    expect(g.__loc.geofence).toBeNull();
    await m.auto.enableAutoTrack('walks');
    expect(m.store.store.get().autoTrack).toMatchObject({ enabled: false, walks: true });
    expect(g.__loc.geofence).toBeTruthy();
    const before = await count('SELECT COUNT(*) n FROM journeys');
    await leaveZone();
    await deliver(fixes(10, 14, 0, Date.now()));
    expect(m.store.store.get().recording).toBeNull();
    expect(await count('SELECT COUNT(*) n FROM journeys')).toBe(before);
    await m.auto.disableAutoTrack('walks');
    expect(g.__loc.geofence).toBeNull();
    await m.auto.enableAutoTrack();
  });

  test('turning it off removes the zone entirely', async () => {
    await m.auto.disableAutoTrack();
    expect(g.__loc.geofence).toBeNull();
    await leaveZone();
    expect(m.store.store.get().recording).toBeNull();
  });
});
