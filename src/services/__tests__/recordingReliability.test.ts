/**
 * Recording reliability, end to end on the app's real tracking, detection, database and
 * processing code (GPS, the background task runner, the step sensor and the network are
 * simulated). These are emulator-level checks: what they cannot prove on a real phone is listed
 * in docs/RECORDING_TEST_MATRIX.md.
 */
import { m as metres, way } from '../../core/__tests__/helpers';
import { Way } from '../../core/roads';

jest.setTimeout(60_000);
const g = globalThis as any;

const WAYS: Way[] = [way(401, [[0, 0], [6000, 0]], { nodes: [1, 2], nm: 'Ridge Road' })];
g.fetch = jest.fn(async (url: string) => {
  if (url.includes('overpass') || url.includes('interpreter'))
    return { ok: true, status: 200, json: async () => ({ elements: WAYS.map((w) => ({ type: 'way', id: w.id, nodes: w.n, tags: { highway: 'residential', name: w.nm }, geometry: w.c.map(([lon, lat]) => ({ lon, lat })) })) }) };
  if (url.includes('nominatim')) return { ok: true, status: 200, json: async () => ({ address: { suburb: 'Hahndorf', state: 'South Australia' } }) };
  return { ok: false, status: 404, json: async () => ({}) };
});

// A step sensor the test controls (only read on Android, only when step counting is on).
const pedo = { subs: 0, emit: (_n: number) => {} };
jest.mock('expo-sensors', () => ({
  Pedometer: {
    isAvailableAsync: async () => true,
    requestPermissionsAsync: async () => ({ granted: true }),
    watchStepCount: (cb: (r: { steps: number }) => void) => {
      pedo.subs++;
      pedo.emit = (n) => cb({ steps: n });
      return { remove: () => { pedo.subs--; } };
    },
    getStepCountAsync: async () => ({ steps: 0 }),
  },
}), { virtual: true });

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

function load(os: 'android' | 'ios' = 'android') {
  jest.resetModules(); // a fresh app process; the database (shim) and the OS service state persist
  require('react-native').Platform.OS = os;
  return {
    tracking: require('../tracking') as typeof import('../tracking'),
    auto: require('../autoTrack') as typeof import('../autoTrack'),
    processing: require('../processing') as typeof import('../processing'),
    store: require('../../state/store') as typeof import('../../state/store'),
    db: require('../../data/db') as typeof import('../../data/db'),
  };
}

describe('manual recording: pause, resume, finish and restarts', () => {
  let m: ReturnType<typeof load>;
  const one = async (sql: string, ...a: any[]) => (await (await m.db.getDb()).getFirstAsync<any>(sql, ...a))!;
  beforeAll(async () => {
    require('expo-sqlite').__resetAll();
    m = load();
    g.__loc.started = false; g.__loc.options = null; g.__loc.geofence = null; g.__loc.foreground = true; g.__loc.failStart = false;
    await m.auto.loadAutoTrack();
  });

  test('pausing twice and resuming gives one segment per stretch; nothing is kept while paused', async () => {
    expect((await m.tracking.startJourney('driver')).ok).toBe(true);
    const id = m.store.store.get().recording!.journeyId;
    const t0 = Date.now();
    await deliver(fixes(20, 14, 0, t0));
    await m.tracking.pauseJourney();
    expect(m.store.store.get().recording).toMatchObject({ state: 'paused' });
    expect(g.__loc.started).toBe(false); // automatic recording off: location stops entirely
    await deliver(fixes(5, 14, 900, t0 + 70_000)); // a late batch while paused
    await m.tracking.resumeJourney();
    await deliver(fixes(20, 14, 1000, t0 + 120_000));
    await m.tracking.pauseJourney();
    await m.tracking.resumeJourney();
    await deliver(fixes(20, 14, 2000, t0 + 240_000));
    const segs = await (await m.db.getDb()).getAllAsync<{ seg: number; n: number }>('SELECT seg, COUNT(*) AS n FROM points WHERE journey_id = ? GROUP BY seg ORDER BY seg', id);
    expect(segs).toEqual([{ seg: 0, n: 20 }, { seg: 1, n: 20 }, { seg: 2, n: 20 }]);
    expect(m.store.store.get().recording?.pausedAt).toBeUndefined();
    expect(g.__loc.options.foregroundService.notificationTitle).toBe('Recording your drive');
    await m.tracking.finishJourney();
  });

  test('restarting the app while paused keeps it paused (no service), and it resumes afterwards', async () => {
    await m.tracking.startJourney('passenger');
    const id = m.store.store.get().recording!.journeyId;
    await deliver(fixes(10, 14, 0, Date.now()));
    await m.tracking.pauseJourney();
    m = load(); // phone closed the app
    await m.tracking.restoreRecording();
    expect(m.store.store.get().recording).toMatchObject({ journeyId: id, state: 'paused', role: 'passenger' });
    expect(g.__loc.started).toBe(false);
    expect((await m.tracking.repairStrandedJourneys())).toEqual({ saved: 0, removed: 0 }); // the paused one is not "stranded"
    await m.tracking.resumeJourney();
    expect(g.__loc.started).toBe(true);
    await deliver(fixes(10, 14, 500, Date.now() + 60_000));
    expect((await one('SELECT COUNT(*) n FROM points WHERE journey_id = ? AND seg = 1', id)).n).toBe(10);
    await m.tracking.finishJourney();
  });

  test('finishing while paused ends the journey when it was paused, not when Finish was pressed', async () => {
    const realNow = Date.now;
    let now = realNow();
    Date.now = () => now;
    try {
      await m.tracking.startJourney('driver');
      const id = m.store.store.get().recording!.journeyId;
      const start = now;
      await deliver(fixes(20, 14, 0, now));
      now += 30 * 60_000;
      await m.tracking.pauseJourney();
      const pausedAt = now;
      now += 5 * 3600_000; // forgot about it until the evening
      expect(await m.tracking.finishJourney()).toBe(id);
      const j = await one('SELECT started_at, ended_at, status FROM journeys WHERE id = ?', id);
      expect(j).toEqual({ started_at: start, ended_at: pausedAt, status: 'processing' });
      expect(m.store.store.get().recording).toBeNull();
    } finally {
      Date.now = realNow;
    }
  });

  test('restarting the app during a walk restarts the walk service (not a drive one)', async () => {
    await m.tracking.startJourney('passenger', 'walk');
    const id = m.store.store.get().recording!.journeyId;
    g.__loc.started = false; // the OS stopped the service with the process
    m = load();
    await m.tracking.restoreRecording();
    expect(m.store.store.get().recording).toMatchObject({ journeyId: id, activity: 'walk', state: 'recording' });
    expect(g.__loc.started).toBe(true);
    expect(g.__loc.options.foregroundService.notificationTitle).toBe('Recording your walk');
    await m.tracking.discardJourney();
    expect((await one('SELECT COUNT(*) n FROM journeys WHERE id = ?', id)).n).toBe(0);
  });

  test('drives and walks back to back stay separate journeys, each processed correctly', async () => {
    await (await m.db.getDb()).execAsync('DELETE FROM journeys; DELETE FROM points; DELETE FROM explored;');
    const t = Date.now();
    const ids: string[] = [];
    const plan: ['drive' | 'walk', number, number][] = [['drive', 14, 0], ['walk', 1.4, 3000], ['drive', 14, 3200], ['walk', 1.4, 5000]];
    for (const [i, [act, speed, x0]] of plan.entries()) {
      expect((await m.tracking.startJourney('driver', act)).ok).toBe(true);
      expect(g.__loc.options.foregroundService.notificationTitle).toBe(act === 'walk' ? 'Recording your walk' : 'Recording your drive');
      await deliver(fixes(act === 'walk' ? 200 : 40, speed, x0, t + i * 3600_000));
      ids.push((await m.tracking.finishJourney())!);
    }
    expect(new Set(ids).size).toBe(4);
    await m.processing.processPending();
    const rows = await (await m.db.getDb()).getAllAsync<any>('SELECT id, activity, status, distance_m, new_m, (SELECT COUNT(*) FROM points p WHERE p.journey_id = j.id) AS pts FROM journeys j ORDER BY started_at');
    expect(rows.map((r) => [r.activity, r.status, r.pts])).toEqual([['drive', 'complete', 40], ['walk', 'complete', 200], ['drive', 'complete', 40], ['walk', 'complete', 200]]);
    expect(rows[0].new_m).toBeGreaterThan(1000);
    expect(rows[1].new_m).toBe(0); // walks never colour roads
    expect(rows[1].distance_m).toBeGreaterThan(700);
    expect(g.__loc.started).toBe(false);
    expect(m.store.store.get().recording).toBeNull();
  });

  test('discarding a walk stops the step counter (no sensor left running)', async () => {
    await m.db.kvSet('walk:steps', true);
    const subs = pedo.subs;
    await m.tracking.startJourney('driver', 'walk');
    expect(pedo.subs).toBe(subs + 1);
    pedo.emit(120);
    await m.tracking.discardJourney();
    expect(pedo.subs).toBe(subs);
    // and a finished walk keeps its count
    await m.tracking.startJourney('driver', 'walk');
    const id = m.store.store.get().recording!.journeyId;
    pedo.emit(842);
    await m.tracking.finishJourney();
    expect((await one('SELECT steps FROM journeys WHERE id = ?', id)).steps).toBe(842);
    expect(pedo.subs).toBe(subs);
    await m.db.kvSet('walk:steps', false);
  });
});

afterAll(() => new Promise((r) => setTimeout(r, 1500))); // let background processing settle

describe('automatic recording: pause/resume during a check, auto-stop and consecutive trips', () => {
  let m: ReturnType<typeof load>;
  const count = async (sql: string, ...a: any[]) => (await (await m.db.getDb()).getFirstAsync<{ n: number }>(sql, ...a))!.n;
  beforeAll(async () => {
    require('expo-sqlite').__resetAll();
    m = load('ios');
    g.__loc.started = false; g.__loc.options = null; g.__loc.geofence = null; g.__loc.foreground = true; g.__loc.failStart = false;
    await m.auto.loadAutoTrack();
    expect((await m.auto.enableAutoTrack()).ok).toBe(true);
  });

  test('a paused check resumes as a check (same notice), and is never ended while paused', async () => {
    const leave = () => g.__tasks.get('rlt-auto-zone')({ data: { eventType: 2, region: {} }, error: null });
    await leave();
    expect(m.store.store.get().recording?.auto?.phase).toBe('checking');
    await m.tracking.pauseJourney();
    expect(await m.auto.checkAutoIdle()).toBe(false); // paused: the idle timer doesn't apply
    expect(m.store.store.get().recording?.state).toBe('paused');
    await m.tracking.resumeJourney();
    expect(g.__loc.options.foregroundService.notificationTitle).toMatch(/Checking/);
    await m.tracking.discardJourney();
  });

  test('three automatic drives in a row each start, save after parking and get processed', async () => {
    const leave = () => g.__tasks.get('rlt-auto-zone')({ data: { eventType: 2, region: {} }, error: null });
    await (await m.db.getDb()).execAsync('DELETE FROM journeys; DELETE FROM points;');
    for (let i = 0; i < 3; i++) {
      const t = Date.now();
      await leave();
      expect(m.store.store.get().recording?.auto?.phase).toBe('checking');
      await deliver(fixes(60, 14, i * 1500, t));
      expect(m.store.store.get().recording?.auto?.phase).toBe('driving');
      await deliver(fixes(120, 0, i * 1500 + 59 * 3 * 14, t + 180_000)); // parked 6 minutes
      expect(m.store.store.get().recording).toBeNull();
    }
    await m.processing.processPending();
    expect(await count("SELECT COUNT(*) n FROM journeys WHERE status = 'complete' AND activity = 'drive'")).toBe(3);
    // each ends shortly after the car stopped, not when the stop was noticed
    const js = await (await m.db.getDb()).getAllAsync<{ started_at: number; ended_at: number }>('SELECT started_at, ended_at FROM journeys ORDER BY started_at');
    for (const j of js) expect(j.ended_at - j.started_at).toBeLessThan(4 * 60_000);
    expect(g.__loc.geofence).toBeTruthy(); // watching again for the next one
  });
});
