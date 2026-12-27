/**
 * The real Samsung walk of 27 Dec: "Walking · waiting for GPS", Finish did nothing, the walk never
 * ended by itself, and the app then opened to a blank screen. These replay it with a phone whose
 * location service, step counter, permissions or storage never answer.
 */
import { m as metres } from '../../core/__tests__/helpers';

jest.setTimeout(60_000);
const g = globalThis as any;
g.fetch = jest.fn(async () => ({ ok: false, status: 404, json: async () => ({}) }));
const never = () => new Promise<any>(() => {});
let stepsHang = false;
jest.mock('expo-sensors', () => ({
  Pedometer: {
    isAvailableAsync: async () => true, requestPermissionsAsync: async () => ({ granted: true }),
    watchStepCount: () => ({ remove: () => {} }),
    getStepCountAsync: () => (stepsHang ? new Promise(() => {}) : Promise.resolve({ steps: 300 })),
  },
}), { virtual: true });
jest.mock('../cloud', () => ({ initCloud: async () => {}, getClient: () => null }));
jest.mock('@maplibre/maplibre-react-native', () => ({ OfflineManager: {} }), { virtual: true });
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: { addEventListener: () => () => {}, fetch: async () => ({ isConnected: false }) } }), { virtual: true });

const real: Record<string, any> = {};
function phone(fault: Partial<Record<string, any>> = {}) {
  const L = require('expo-location');
  for (const k of ['startLocationUpdatesAsync', 'stopLocationUpdatesAsync', 'hasStartedLocationUpdatesAsync', 'getCurrentPositionAsync', 'getLastKnownPositionAsync', 'hasServicesEnabledAsync', 'startGeofencingAsync']) {
    real[k] ??= L[k];
    L[k] = fault[k] ?? real[k];
  }
}
function load(os: 'android' | 'ios' = 'android') {
  jest.resetModules(); // a new app process: storage stays
  for (const k of Object.keys(real)) delete real[k];
  require('react-native').Platform.OS = os;
  return {
    tracking: require('../tracking') as typeof import('../tracking'),
    boot: require('../bootstrap') as typeof import('../bootstrap'),
    auto: require('../autoTrack') as typeof import('../autoTrack'),
    store: (require('../../state/store') as typeof import('../../state/store')).store,
    db: require('../../data/db') as typeof import('../../data/db'),
  };
}
let m: ReturnType<typeof load>;
const one = async (sql: string, ...a: any[]) => (await m.db.getDb()).getFirstAsync<any>(sql, ...a);
const send = (locs: any[]) => g.__tasks.get('rlt-location-recording')({ data: { locations: locs }, error: null });
function walk(n: number, speed: number, x0: number, t0: number, dt = 3) {
  return Array.from({ length: n }, (_, i) => {
    const [lon, lat] = metres(x0 + i * dt * speed, 0);
    return { timestamp: t0 + i * dt * 1000, coords: { latitude: lat, longitude: lon, accuracy: 8, speed, heading: null } };
  });
}
const within = async (ms: number, p: Promise<any>) => {
  const t = Date.now();
  const v = await p;
  expect(Date.now() - t).toBeLessThan(ms);
  return v;
};

beforeEach(() => {
  require('expo-sqlite').__resetAll();
  require('expo-location');
  g.__loc.started = false; g.__loc.options = null; g.__loc.geofence = null; g.__loc.foreground = true; g.__loc.failStart = false;
  stepsHang = false;
  m = load();
});
afterEach(async () => { phone(); await new Promise((r) => setTimeout(r, 50)); });
afterAll(() => new Promise((r) => setTimeout(r, 12_500))); // the app's own delayed start-up jobs

describe('Finish works whatever the phone’s services are doing', () => {
  test('the location service never answers: the walk is saved with every point, promptly', async () => {
    expect((await m.tracking.startJourney('passenger', 'walk')).ok).toBe(true);
    const t0 = Date.now() - 5 * 60_000;
    await send(walk(100, 1.3, 0, t0));
    phone({ startLocationUpdatesAsync: never, stopLocationUpdatesAsync: never, hasStartedLocationUpdatesAsync: never, getCurrentPositionAsync: never, getLastKnownPositionAsync: never });
    const p = m.tracking.finishJourney();
    await new Promise((r) => setTimeout(r, 200));
    expect(m.store.get().recording).toBeNull(); // the card has already gone
    const id = await within(4000, p);
    const j = await one('SELECT status, ended_at, (SELECT COUNT(*) FROM points WHERE journey_id = id) AS n FROM journeys WHERE id = ?', id);
    expect(j).toMatchObject({ status: 'processing', n: 100 });
    expect(await one("SELECT v FROM kv WHERE k = 'recording'")).toBeNull();
  });

  test('a step counter that never answers can’t hold up the save, on iPhone too', async () => {
    m = load('ios');
    await m.db.kvSet('walk:steps', true);
    await m.tracking.startJourney('passenger', 'walk');
    stepsHang = true;
    await new Promise((r) => setTimeout(r, 20));
    const id = await within(4000, m.tracking.finishJourney());
    expect(await one('SELECT status, steps FROM journeys WHERE id = ?', id)).toEqual({ status: 'processing', steps: null });
  });

  test('pressing Finish many times saves one trip once', async () => {
    await m.tracking.startJourney('driver');
    const ids = await Promise.all([1, 2, 3, 4].map(() => m.tracking.finishJourney()));
    expect(ids.filter(Boolean)).toHaveLength(1);
    expect((await one('SELECT COUNT(*) AS n FROM journeys')).n).toBe(1);
  });

  test('storage refuses the save (full phone): still recording, nothing lost, and trying again works', async () => {
    await m.tracking.startJourney('passenger', 'walk');
    await send(walk(20, 1.3, 0, Date.now() - 60_000));
    const db = await m.db.getDb() as any;
    const run = db.runAsync.bind(db);
    db.runAsync = async (sql: string, ...a: any[]) => { if (sql.includes("status = 'processing'")) throw new Error('database or disk is full'); return run(sql, ...a); };
    await expect(m.tracking.finishJourney()).rejects.toThrow('disk is full');
    expect(m.store.get().recording?.state).toBe('recording');
    db.runAsync = run;
    const id = await m.tracking.finishJourney();
    expect((await one('SELECT COUNT(*) AS n FROM points WHERE journey_id = ?', id)).n).toBe(20);
  });

  test('another storage job that never ends doesn’t block Finish', async () => {
    await m.tracking.startJourney('driver');
    m.db.inTransaction(never).catch(() => {});
    const id = await within(8000, m.tracking.finishJourney());
    expect((await one('SELECT status FROM journeys WHERE id = ?', id)).status).toBe('processing');
  });

  test('a location batch in flight when Finish is pressed doesn’t bring the walk back, and its fixes are kept', async () => {
    await m.tracking.startJourney('passenger', 'walk');
    const t0 = Date.now() - 1000;
    const fin = m.tracking.finishJourney();
    await Promise.all([fin, send(walk(3, 0, 0, t0, 0.1))]);
    const id = await fin;
    await send([{ ...walk(1, 0, 0, Date.now() - 100)[0], timestamp: (await one('SELECT ended_at FROM journeys WHERE id = ?', id)).ended_at }]);
    expect(await m.tracking.currentRec()).toBeNull();
    expect(m.store.get().recording).toBeNull();
    expect((await one('SELECT COUNT(*) AS n FROM points WHERE journey_id = ?', id)).n).toBeGreaterThanOrEqual(1);
  });
});

describe('Start', () => {
  test('location settings that never answer give a reason, and don’t block anything else', async () => {
    phone({ hasServicesEnabledAsync: never });
    const s = m.tracking.startJourney('driver');
    await within(500, m.tracking.finishJourney()); // not queued behind the question
    expect((await s).ok).toBe(false);
    expect((await one('SELECT COUNT(*) AS n FROM journeys')).n).toBe(0);
  });
  test('GPS that is slow to start still leaves a trip recording that can be finished', async () => {
    phone({ startLocationUpdatesAsync: never });
    expect((await within(9000, m.tracking.startJourney('passenger', 'walk'))).ok).toBe(true);
    expect(await within(4000, m.tracking.finishJourney())).toBeTruthy();
  });
});

describe('a trip started by hand ends when the person has stopped', () => {
  test('a walk: standing still for 8 minutes saves it, ended when the walking did, with every point kept', async () => {
    await m.tracking.startJourney('passenger', 'walk');
    const t0 = Date.now();
    await send(walk(200, 1.3, 0, t0)); // 10 minutes
    const stopAt = t0 + 199 * 3000;
    await send(walk(150, 0, 199 * 3 * 1.3, stopAt + 3000)); // 7½ minutes standing
    expect(m.store.get().recording).not.toBeNull();
    await send(walk(20, 0, 199 * 3 * 1.3, stopAt + 151 * 3000));
    expect(m.store.get().recording).toBeNull();
    const j = await one('SELECT id, ended_at, activity, (SELECT COUNT(*) FROM points WHERE journey_id = id) AS n FROM journeys');
    expect(j.activity).toBe('walk');
    expect(j.n).toBe(370);
    expect(Math.abs(j.ended_at - stopAt)).toBeLessThan(65_000);
  });
  test('a short rest doesn’t end it', async () => {
    await m.tracking.startJourney('passenger', 'walk');
    const t0 = Date.now();
    await send(walk(100, 1.3, 0, t0));
    await send(walk(100, 0, 390, t0 + 300_000)); // 5 minutes on a bench
    await send(walk(100, 1.3, 390, t0 + 600_000));
    expect(m.store.get().recording).not.toBeNull();
  });
  test('“Keep going” carries on through a long stop', async () => {
    await m.tracking.startJourney('driver');
    await m.tracking.keepRecording(true);
    await send(walk(400, 0, 0, Date.now()));
    expect(m.store.get().recording?.stop?.keep).toBe(true);
  });
  test('losing GPS is not stopping', async () => {
    await m.tracking.startJourney('passenger', 'walk');
    await send(walk(50, 1.3, 0, Date.now()));
    expect(await m.tracking.finishIfStopped(Date.now() + 20 * 60_000)).toBe(false);
    expect(m.store.get().recording).not.toBeNull();
  });
});

describe('opening the app', () => {
  test('with a walk in progress and a location service that never answers: opens, shows the walk, and Finish works', async () => {
    await m.tracking.startJourney('passenger', 'walk');
    await send(walk(30, 1.3, 0, Date.now() - 90_000));
    m = load();
    phone({ startLocationUpdatesAsync: never, stopLocationUpdatesAsync: never, hasStartedLocationUpdatesAsync: never, startGeofencingAsync: never, getLastKnownPositionAsync: never, getCurrentPositionAsync: never });
    await within(3000, m.boot.bootstrap());
    expect(m.store.get().ready).toBe(true);
    expect(m.store.get().recording?.activity).toBe('walk');
    const id = await m.tracking.finishJourney();
    expect((await one('SELECT COUNT(*) AS n FROM points WHERE journey_id = ?', id)).n).toBe(30);
  });
  test('storage that fails once: says so, keeps everything, and Try again opens it', async () => {
    await m.db.kvSet('onboarded', true);
    m = load();
    const sq = require('expo-sqlite');
    const open = sq.openDatabaseAsync;
    sq.openDatabaseAsync = async () => { throw new Error('unable to open database file'); };
    await m.boot.bootstrap();
    expect(m.store.get()).toMatchObject({ ready: false, boot: { error: expect.stringContaining('unable to open') } });
    sq.openDatabaseAsync = open;
    await m.boot.retryBootstrap();
    expect(m.store.get()).toMatchObject({ ready: true, onboarded: true, boot: { error: null } });
  });
  test('closed between saving the end and forgetting the recording: not shown as still recording', async () => {
    await m.tracking.startJourney('driver');
    await (await m.db.getDb()).runAsync("UPDATE journeys SET status = 'complete'");
    m = load();
    await m.boot.bootstrap();
    expect(m.store.get()).toMatchObject({ ready: true, recording: null });
  });
});

test('steps: pauses are left out', () => {
  const { activeSpans } = require('../steps') as typeof import('../steps');
  expect(activeSpans(0, 100, [{ from: 20, to: 40 }, { from: 90, to: 120 }])).toEqual([[0, 20], [40, 90]]);
});

/** What 1.0.111 leaves on a phone that was force-stopped mid-walk: no note of where it last moved. */
async function leftBy111(points: any[], startedAt: number, extra: any = {}) {
  const d = await m.db.getDb();
  await m.db.kvSet('onboarded', true);
  await d.runAsync("INSERT INTO journeys (id, user_id, started_at, status, role, updated_at, activity) VALUES ('old', 'local', ?, 'recording', 'passenger', ?, 'walk')", startedAt, startedAt);
  for (const p of points) await d.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed) VALUES (?, 0, ?, ?, ?, ?, ?)', 'old', p.timestamp, p.coords.latitude, p.coords.longitude, p.coords.accuracy, p.coords.speed);
  await m.db.kvSet('recording', { journeyId: 'old', state: 'recording', seg: 0, startedAt, role: 'passenger', activity: 'walk', ...extra });
  m = load(); // the new version, installed over the top
}
const old = () => one("SELECT status, started_at, ended_at, (SELECT COUNT(*) FROM points WHERE journey_id = 'old') AS n FROM journeys WHERE id = 'old'");
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('a walk left unfinished by 1.0.111, after updating over the top', () => {
  const start = Date.now() - 20 * 3600_000;
  const pts = () => [...walk(400, 1.4, 0, start), ...walk(100, 0, 1680, start + 1200_000)]; // 20 min walking, 5 min still

  test('opened from the app icon the next day: saved up to where the walking stopped, every point kept, no 20-hour walk', async () => {
    await leftBy111(pts(), start);
    await within(3000, m.boot.bootstrap());
    await wait(400);
    expect(m.store.get().recording).toBeNull();
    const j = await old();
    expect(j.n).toBe(500);
    expect(j.status).not.toBe('recording');
    expect((j.ended_at - start) / 60_000).toBeGreaterThan(19);
    expect((j.ended_at - start) / 60_000).toBeLessThan(23);
    // and today's locations don't join it
    await send(walk(5, 1.4, 90_000, Date.now() - 15_000));
    expect((await old()).n).toBe(500);
  });

  test('opened with the widget’s Stop, with the location service not answering: the same', async () => {
    await leftBy111(pts(), start);
    phone({ startLocationUpdatesAsync: never, stopLocationUpdatesAsync: never, hasStartedLocationUpdatesAsync: never });
    await within(3000, m.boot.bootstrap());
    await within(4000, m.tracking.finishJourney());
    const j = await old();
    expect(j.status).not.toBe('recording');
    expect(j.n).toBe(500);
    expect((j.ended_at - start) / 60_000).toBeLessThan(26);
  });

  test('updated while still walking: the walk carries on', async () => {
    const now = Date.now();
    await leftBy111(walk(200, 1.4, 0, now - 11 * 60_000), now - 11 * 60_000);
    await m.boot.bootstrap();
    await wait(300);
    expect(m.store.get().recording?.journeyId).toBe('old');
    await send(walk(5, 1.4, 900, Date.now() - 15_000));
    expect((await old()).n).toBe(205);
  });

  test('left paused: stays paused, and finishes when it was paused', async () => {
    const pausedAt = start + 25 * 60_000;
    await leftBy111(pts(), start, { state: 'paused', pausedAt });
    await m.boot.bootstrap();
    await wait(300);
    expect(m.store.get().recording?.state).toBe('paused');
    await m.tracking.finishJourney();
    expect((await old()).ended_at).toBe(pausedAt);
  });
});

test('“Keep going” trips aren’t ended by reopening the app later', async () => {
  const t = Date.now() - 3 * 3600_000;
  await leftBy111(walk(50, 1.4, 0, t), t, { stop: { anchor: null, lastMovingAt: t, lastFixAt: t + 150_000, keep: true } });
  await m.boot.bootstrap();
  await wait(300);
  expect(m.store.get().recording?.journeyId).toBe('old');
});
