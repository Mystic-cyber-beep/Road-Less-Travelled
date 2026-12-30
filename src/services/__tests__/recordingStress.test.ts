/**
 * Hard days for the recorder, with made-up tracks around public places in Adelaide, on the app's own
 * tracking, detection, database and processing code: everything pressed at once, the clock and the time
 * zone changing, no reception, a full phone, the app killed part-way through a write, a 12-hour day,
 * very short walks and their steps, pauses, and parking to walk the last bit.
 * Simulated: it proves the app's logic, not Android's or iOS's.
 */
import { gauss, m as metres, rng } from '../../core/__tests__/helpers';

jest.setTimeout(120_000);
const g = globalThis as any;
let online = true;
g.fetch = jest.fn(async (url: string) => {
  if (!online) throw new TypeError('Network request failed');
  if (/interpreter/.test(url)) return { ok: true, status: 200, json: async () => ({ elements: [] }) };
  return { ok: true, status: 200, json: async () => ({ address: { suburb: 'Testville', state: 'SA' } }) };
});
/** The step counter: counts since it was started, and says when each step was taken (our patch), however late it is told. */
const pedo = { subs: 0, base: 0, cb: null as null | ((r: any) => void) };
let iosSteps: (a: number, b: number) => number = () => 0;
jest.mock('expo-sensors', () => ({
  Pedometer: {
    isAvailableAsync: async () => true,
    watchStepCount: (cb: any) => { pedo.subs++; pedo.cb = cb; return { remove: () => { pedo.subs--; if (pedo.cb === cb) pedo.cb = null; } }; },
    getStepCountAsync: async (a: Date, b: Date) => ({ steps: iosSteps(a.getTime(), b.getTime()) }),
  },
}), { virtual: true });

function load(os: 'android' | 'ios' = 'android') {
  jest.resetModules();
  require('react-native').Platform.OS = os;
  return {
    tracking: require('../tracking') as typeof import('../tracking'), auto: require('../autoTrack') as typeof import('../autoTrack'),
    processing: require('../processing') as typeof import('../processing'), steps: require('../steps') as typeof import('../steps'),
    store: (require('../../state/store') as typeof import('../../state/store')).store, db: require('../../data/db') as typeof import('../../data/db'),
  };
}
let m: ReturnType<typeof load>;
const one = async (sql: string, ...a: any[]) => (await m.db.getDb()).getFirstAsync<any>(sql, ...a);
const all = async (sql: string, ...a: any[]) => (await m.db.getDb()).getAllAsync<any>(sql, ...a);
const task = () => g.__tasks.get('rlt-location-recording');
const send = async (locs: any[], batch = 10) => { for (let i = 0; i < locs.length; i += batch) await task()({ data: { locations: locs.slice(i, i + batch) }, error: null }); };
const settle = (ms = 40) => new Promise((r) => setTimeout(r, ms));

/** Along a straight line at `speed` for `secs`, with ordinary GPS wobble (which drifts, as real GPS does). */
function move(secs: number, speed: number, x0: number, t0: number, o: { dt?: number; noise?: number; seed?: number; y?: number } = {}) {
  const dt = o.dt ?? 3, noise = o.noise ?? 0, r = rng(o.seed ?? 7);
  let ex = 0, ey = 0;
  return Array.from({ length: Math.floor(secs / dt) + 1 }, (_, i) => {
    ex = ex * 0.95 + gauss(r) * noise * 0.31; ey = ey * 0.95 + gauss(r) * noise * 0.31;
    const [lon, lat] = metres(x0 + i * dt * speed + ex, (o.y ?? 0) + ey);
    return { timestamp: t0 + i * dt * 1000, coords: { latitude: lat, longitude: lon, accuracy: noise ? 6 : 4, speed, heading: null } };
  });
}
/** The phone's clock, under the test's control. */
let now = 0;
const real = Date.now;
const clock = (t: number) => { now = t; };

beforeEach(() => {
  require('expo-sqlite').__resetAll();
  require('expo-location');
  Object.assign(g.__loc, { started: false, options: null, geofence: null, foreground: true, failStart: false });
  Object.assign(pedo, { subs: 0, cb: null });
  online = true;
  clock(real());
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  m = load();
});
afterEach(async () => { (Date.now as any).mockRestore?.(); await settle(); });
afterAll(() => settle(1500));

describe('everything at once', () => {
  test('Start pressed three times while the phone also notices a drive: one trip', async () => {
    await m.db.kvSet('autoTrack', { enabled: true, pausedUntil: null });
    await m.auto.loadAutoTrack();
    await Promise.all([
      m.tracking.startJourney('driver'), g.__tasks.get('rlt-auto-zone')({ data: { eventType: 2, region: {} }, error: null }),
      m.tracking.startJourney('driver'), send(move(30, 14, 900, now)), m.tracking.startJourney('driver'),
    ]);
    expect((await one('SELECT COUNT(*) AS n FROM journeys')).n).toBe(1);
    expect(m.store.get().recording).toMatchObject({ state: 'recording' });
  });

  test('Finish twice, then Start at once, with fixes still arriving: two trips, each with only its own points', async () => {
    await m.tracking.startJourney('driver');
    const a = move(300, 14, 0, now);
    await send(a);
    clock(now + 300_000);
    const second = move(120, 14, 4200, now + 1000);
    const [f1, f2, s] = await Promise.all([m.tracking.finishJourney(), m.tracking.finishJourney(), m.tracking.startJourney('driver')]);
    expect([f1, f2].filter(Boolean)).toHaveLength(1);
    expect(s.ok).toBe(true);
    await send(second);
    clock(now + 121_000);
    const last = await m.tracking.finishJourney();
    const rows = await all('SELECT id, status, started_at, ended_at, (SELECT COUNT(*) FROM points p WHERE p.journey_id = j.id) AS n FROM journeys j ORDER BY started_at');
    expect(rows.map((r) => [r.id, r.n])).toEqual([[f1 ?? f2, a.length], [last, second.length]]);
    expect(rows[0].ended_at).toBeLessThanOrEqual(rows[1].started_at);
  });
});

describe('the clock', () => {
  test.each([['forward', 3600_000], ['back', -3600_000]])('put %s an hour part-way through: every point kept, one trip, and the driving time is right', async (_n, by) => {
    await m.tracking.startJourney('driver');
    const fixes = move(1200, 14, 0, now); // GPS keeps its own time
    await send(fixes.slice(0, 200));
    clock(now + 600_000 + by);
    await send(fixes.slice(200));
    clock(now + 600_000);
    expect(m.store.get().recording?.state).toBe('recording');
    const id = (await m.tracking.finishJourney())!;
    await m.processing.processJourney(id);
    const j = await one('SELECT *, (SELECT COUNT(*) FROM points WHERE journey_id = id) AS n FROM journeys WHERE id = ?', id);
    expect(j.n).toBe(fixes.length);
    expect(j.ended_at).toBeGreaterThan(j.started_at);
    expect(Math.abs(j.moving_ms - 1200_000)).toBeLessThan(15_000);
    expect(Math.abs((j.ended_at - j.started_at) - 1200_000)).toBeLessThan(15_000);
    expect(Math.abs(j.distance_m / 16800 - 1)).toBeLessThan(0.03);
  });

  test('driving into another time zone changes nothing about how long it took', async () => {
    const tz = process.env.TZ;
    process.env.TZ = 'Australia/Adelaide';
    await m.tracking.startJourney('driver');
    const fixes = move(1200, 14, 0, now);
    await send(fixes.slice(0, 200));
    process.env.TZ = 'Australia/Perth';
    await send(fixes.slice(200));
    clock(now + 1200_000);
    const id = (await m.tracking.finishJourney())!;
    process.env.TZ = tz;
    const j = await one('SELECT started_at, ended_at FROM journeys WHERE id = ?', id);
    expect(Math.abs(j.ended_at - j.started_at - 1200_000)).toBeLessThan(5000);
  });
});

describe('no reception, no space, no app', () => {
  test('no reception from start to after Finish: saved with its distance, coloured and named later, even after a restart', async () => {
    online = false;
    await m.tracking.startJourney('driver');
    const fixes = move(900, 14, 0, now);
    await send(fixes);
    clock(now + 900_000);
    const id = (await m.tracking.finishJourney())!;
    expect(await m.processing.processJourney(id)).toBe('pending');
    expect((await one('SELECT distance_m FROM journeys WHERE id = ?', id)).distance_m).toBeGreaterThan(12_000);
    m = load();
    online = true;
    await m.processing.processPending();
    expect(await one('SELECT status, title FROM journeys WHERE id = ?', id)).toMatchObject({ status: 'complete', title: expect.stringContaining('Testville') });
    expect((await one('SELECT COUNT(*) AS n FROM points WHERE journey_id = ?', id)).n).toBe(fixes.length);
  });

  test('the phone is full from the middle of the trip until after Finish was first pressed: nothing is lost', async () => {
    await m.tracking.startJourney('driver');
    const fixes = move(600, 14, 0, now);
    await send(fixes.slice(0, 100));
    const db = (await m.db.getDb()) as any, run = db.runAsync.bind(db);
    db.runAsync = async (sql: string, ...a: any[]) => { if (/^\s*(INSERT|UPDATE)/i.test(sql)) throw new Error('database or disk is full'); return run(sql, ...a); };
    for (let i = 100; i < fixes.length; i += 10) await send(fixes.slice(i, i + 10)).catch(() => {});
    clock(now + 600_000);
    await expect(m.tracking.finishJourney()).rejects.toThrow('full');
    expect(m.store.get().recording?.state).toBe('recording');
    db.runAsync = run;
    const id = (await m.tracking.finishJourney())!;
    expect((await all('SELECT t FROM points WHERE journey_id = ? ORDER BY t', id)).map((r) => r.t)).toEqual(fixes.map((f) => f.timestamp));
  });

  test('killed part-way through saving a batch: that batch is saved whole or not at all, and the same trip carries on', async () => {
    await m.tracking.startJourney('driver');
    const id = m.store.get().recording!.journeyId;
    const fixes = move(300, 14, 0, now);
    await send(fixes.slice(0, 50));
    const db = (await m.db.getDb()) as any, run = db.runAsync.bind(db);
    let n = 0;
    db.runAsync = (sql: string, ...a: any[]) => (/INTO points/.test(sql) && ++n === 5 ? new Promise(() => {}) : run(sql, ...a)); // the app stops existing here
    task()({ data: { locations: fixes.slice(50, 60) }, error: null });
    await settle();
    g.__sqliteDbs.get('roadlesstravelled.db').exec('ROLLBACK'); // what SQLite does with a half-written step when the file is next opened
    m = load();
    await m.tracking.restoreRecording();
    expect(m.store.get().recording).toMatchObject({ journeyId: id, state: 'recording' });
    expect((await one('SELECT COUNT(*) AS n FROM points')).n).toBe(50);
    await send(fixes.slice(60));
    clock(now + 300_000);
    expect(await m.tracking.finishJourney()).toBe(id);
    expect((await one('SELECT COUNT(*) AS n FROM points')).n).toBe(fixes.length - 10);
  });
});

test('twelve hours, a fix every 2 seconds, with stops: Finish is quick, and distance and time are right', async () => {
  await m.tracking.startJourney('driver');
  await m.tracking.keepRecording(true);
  const fixes: any[] = [], t0 = now;
  let x = 0;
  for (let leg = 0; leg < 12; leg++) {
    fixes.push(...move(3300, 20, x, t0 + leg * 3600_000, { dt: 2, noise: 4, seed: leg + 1 }).slice(0, -1));
    x += 3300 * 20;
    fixes.push(...move(300, 0, x, t0 + leg * 3600_000 + 3300_000, { dt: 2, noise: 4, seed: leg + 50 }).slice(0, -1));
  }
  expect(fixes.length).toBe(21_600);
  const slow: number[] = [];
  for (let i = 0; i < fixes.length; i += 60) {
    clock(fixes[Math.min(i + 59, fixes.length - 1)].timestamp);
    const a = performance.now();
    await task()({ data: { locations: fixes.slice(i, i + 60) }, error: null });
    slow.push(performance.now() - a);
  }
  // the last hour's fixes are saved about as quickly as the first's
  const avg = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
  expect(avg(slow.slice(-30))).toBeLessThan(avg(slow.slice(0, 30)) * 4 + 5);
  const a = performance.now();
  const id = (await m.tracking.finishJourney())!;
  expect(performance.now() - a).toBeLessThan(2000);
  expect(await m.processing.processJourney(id)).toBe('complete');
  const j = await one('SELECT * FROM journeys WHERE id = ?', id);
  expect(Math.abs(j.distance_m / (12 * 3300 * 20) - 1)).toBeLessThan(0.03);
  expect(Math.abs(j.ended_at - j.started_at - 12 * 3600_000)).toBeLessThan(15_000);
  expect((await one('SELECT COUNT(*) AS n FROM points WHERE journey_id = ?', id)).n).toBe(21_600);
});

describe('short walks', () => {
  const RATE = 1.8; // steps a second
  /** Steps reach the app in lumps, up to 10 s after they were taken; the walker then keeps moving about. */
  const walk = async (secs: number, stamped: boolean) => {
    const t0 = now;
    const taken = Array.from({ length: Math.floor((secs + 12) * RATE) }, (_, i) => t0 + ((i + 1) * 1000) / RATE);
    let told = 0;
    const tell = (upTo: number) => {
      const n = taken.filter((t) => t <= upTo).length;
      if (n > told && pedo.cb) pedo.cb(stamped ? { steps: n, t: taken[n - 1] } : { steps: n });
      told = n;
    };
    expect((await m.tracking.startJourney('driver', 'walk')).ok).toBe(true);
    const fixes = move(secs, 1.3, 0, t0, { noise: 3, seed: secs });
    for (let i = 0; i < fixes.length; i++) {
      clock(fixes[i].timestamp);
      await send([fixes[i]]);
      if (i && i % 3 === 0) tell(now - 8000); // every 9 s, and 8 s late
    }
    clock(t0 + secs * 1000);
    const a = performance.now();
    const id = (await m.tracking.finishJourney())!;
    expect(performance.now() - a).toBeLessThan(2000);
    clock(now + 2000);
    tell(now - 8000);
    clock(now + 9000);
    tell(now - 8000); // this lump has steps from both sides of Finish
    await settle(120);
    return id;
  };
  beforeEach(async () => { await m.db.kvSet('walk:steps', true); m.steps.LATE.ms = 60; });

  test.each([60, 120, 180, 300])('%i seconds: distance within 3% (or 5 m), steps within 5%, and never the ones after Finish', async (secs) => {
    const id = await walk(secs, true);
    await m.processing.processJourney(id);
    const j = await one('SELECT * FROM journeys WHERE id = ?', id);
    expect(j).toMatchObject({ status: 'complete', activity: 'walk' });
    expect(Math.abs(j.distance_m - secs * 1.3)).toBeLessThan(Math.max(5, secs * 1.3 * 0.03));
    expect(Math.abs(j.steps - secs * RATE)).toBeLessThanOrEqual(Math.max(2, secs * RATE * 0.05));
    expect(pedo.subs).toBe(0); // the sensor isn't left running
  });

  test('a phone that doesn’t say when steps were taken: only what had arrived by Finish, nothing guessed', async () => {
    const id = await walk(60, false);
    const j = await one('SELECT steps FROM journeys WHERE id = ?', id);
    expect(j.steps).toBeGreaterThan(80);
    expect(j.steps).toBeLessThanOrEqual(108);
    expect(pedo.subs).toBe(0);
  });

  test('iPhone: the last few steps, which it reports a moment later, are read again', async () => {
    m = load('ios'); m.steps.LATE.ms = 60;
    const t0 = now;
    let known = t0 + 52_000;
    iosSteps = (a, b) => Math.round(((Math.min(b, known) - a) / 1000) * RATE);
    await m.tracking.startJourney('driver', 'walk');
    await send(move(60, 1.3, 0, t0));
    clock(t0 + 60_000);
    const id = await m.tracking.finishJourney();
    known = t0 + 70_000;
    await settle(120);
    expect((await one('SELECT steps FROM journeys WHERE id = ?', id)).steps).toBe(108);
  });

  test('another walk begun at once: each has its own steps', async () => {
    const t0 = now;
    await m.tracking.startJourney('driver', 'walk');
    await send(move(60, 1.3, 0, t0));
    clock(t0 + 60_000);
    pedo.cb!({ steps: 100, t: t0 + 55_000 });
    const a = await m.tracking.finishJourney();
    await m.tracking.startJourney('driver', 'walk');
    clock(t0 + 120_000);
    pedo.cb!({ steps: 90, t: t0 + 115_000 }); // counting begins again with the new walk
    const b = await m.tracking.finishJourney();
    await settle(120);
    expect((await one('SELECT steps FROM journeys WHERE id = ?', a)).steps).toBe(100);
    expect((await one('SELECT steps FROM journeys WHERE id = ?', b)).steps).toBe(90);
    expect(pedo.subs).toBe(0);
  });

  test('paused: neither the time nor the steps in between count, even when they are reported late', async () => {
    const t0 = now;
    await m.tracking.startJourney('driver', 'walk');
    await send(move(120, 1.3, 0, t0));
    clock(t0 + 120_000);
    pedo.cb!({ steps: 200, t: t0 + 112_000 });
    await m.tracking.pauseJourney();
    clock(t0 + 128_000);
    pedo.cb!({ steps: 216, t: t0 + 120_000 }); // the end of the walking, told after Pause
    clock(t0 + 420_000);
    pedo.cb!({ steps: 700, t: t0 + 400_000 }); // around the shops
    await m.tracking.resumeJourney();
    await send(move(120, 1.3, 156, t0 + 420_000));
    clock(t0 + 540_000);
    pedo.cb!({ steps: 916, t: t0 + 540_000 });
    const id = (await m.tracking.finishJourney())!;
    await settle(120);
    await m.processing.processJourney(id);
    const j = await one('SELECT * FROM journeys WHERE id = ?', id);
    expect(j.steps).toBe(432);
    expect(Math.abs(j.moving_ms - 240_000)).toBeLessThan(10_000);
    expect(Math.abs(j.distance_m - 312)).toBeLessThan(10);
  });
});

test('parking and walking the last bit: the drive ends where the car is, the walk is its own, and nothing overlaps', async () => {
  await m.db.kvSet('walk:steps', true);
  await m.tracking.startJourney('driver');
  const t0 = now;
  await send(move(600, 14, 0, t0));
  await send(move(60, 0, 8400, t0 + 601_000));
  clock(t0 + 661_000);
  const live = require('../live') as typeof import('../live');
  expect((await live.parkAndWalk()).ok).toBe(true);
  await send(move(180, 1.3, 8400, now + 1000));
  clock(now + 181_000);
  pedo.cb!({ steps: 300, t: now - 11_000 });
  await m.tracking.finishJourney();
  await m.processing.processPending();
  const [d, w] = await all('SELECT * FROM journeys ORDER BY started_at');
  expect([d.activity, w.activity]).toEqual(['drive', 'walk']);
  expect(d.ended_at).toBeLessThanOrEqual(w.started_at);
  expect(Math.abs(d.distance_m - 8400)).toBeLessThan(100);
  expect(Math.abs(w.distance_m - 234)).toBeLessThan(10);
  expect(w.steps).toBe(300);
  expect(d.steps).toBeNull();
});
