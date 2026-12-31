/**
 * What can go wrong with a recording on a real phone, replayed against the app's own tracking,
 * detection and database code: storage that refuses a write, an old first fix, a choice pressed
 * while an automatic trip runs, and step counts that would only cover part of a walk.
 * Simulated: it proves the app's logic, not Android's or iOS's.
 */
import { m as metres } from '../../core/__tests__/helpers';

jest.setTimeout(60_000);
const g = globalThis as any;
g.fetch = jest.fn(async () => ({ ok: false, status: 404, json: async () => ({}) }));
const pedo = { subs: 0, emit: (_n: number) => {} };
jest.mock('expo-sensors', () => ({
  Pedometer: {
    isAvailableAsync: async () => true,
    requestPermissionsAsync: async () => ({ granted: true }),
    watchStepCount: (cb: (r: { steps: number }) => void) => { pedo.subs++; pedo.emit = (n) => cb({ steps: n }); return { remove: () => { pedo.subs--; } }; },
    getStepCountAsync: async () => ({ steps: 0 }),
  },
}), { virtual: true });

function load() {
  jest.resetModules();
  require('react-native').Platform.OS = 'android';
  return {
    tracking: require('../tracking') as typeof import('../tracking'),
    auto: require('../autoTrack') as typeof import('../autoTrack'),
    times: require('../driveTimes') as typeof import('../driveTimes'),
    store: (require('../../state/store') as typeof import('../../state/store')).store,
    db: require('../../data/db') as typeof import('../../data/db'),
  };
}
let m: ReturnType<typeof load>;
const one = async (sql: string, ...a: any[]) => (await m.db.getDb()).getFirstAsync<any>(sql, ...a);
const send = async (locs: any[]) => {
  for (let i = 0; i < locs.length; i += 10) await g.__tasks.get('rlt-location-recording')({ data: { locations: locs.slice(i, i + 10) }, error: null });
};
function move(n: number, speed: number, x0: number, t0: number, dt = 3) {
  return Array.from({ length: n }, (_, i) => {
    const [lon, lat] = metres(x0 + i * dt * speed, 0);
    return { timestamp: t0 + i * dt * 1000, coords: { latitude: lat, longitude: lon, accuracy: 6, speed, heading: null } };
  });
}
/** The phone refuses writes that `when` picks out, until the returned function is called. */
async function full(when: (sql: string, args: any[]) => boolean) {
  const db = (await m.db.getDb()) as any, run = db.runAsync.bind(db);
  db.runAsync = async (sql: string, ...a: any[]) => { if (when(sql, a)) throw new Error('database or disk is full'); return run(sql, ...a); };
  return () => { db.runAsync = run; };
}
const detect = () => require('../../core/driveDetect') as typeof import('../../core/driveDetect');

beforeEach(() => {
  require('expo-sqlite').__resetAll();
  require('expo-location');
  Object.assign(g.__loc, { started: false, options: null, geofence: null, foreground: true, failStart: false });
  pedo.subs = 0;
  m = load();
});
afterEach(() => new Promise((r) => setTimeout(r, 50)));
afterAll(() => new Promise((r) => setTimeout(r, 1500)));

describe('storage that refuses a write', () => {
  test('Start: it never says "recording" when that could not be saved, and pressing Start again works', async () => {
    const free = await full((sql, a) => /kv/.test(sql) && a[0] === 'recording');
    const r = await m.tracking.startJourney('driver');
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/storage|space|full/i);
    expect(await m.tracking.currentRec()).toBeNull();
    expect(m.store.get().recording).toBeNull();
    free();
    expect((await m.tracking.startJourney('driver')).ok).toBe(true);
    const saved = JSON.parse((await one("SELECT v FROM kv WHERE k = 'recording'")).v);
    expect(m.store.get().recording?.journeyId).toBe(saved.journeyId);
    expect((await one("SELECT COUNT(*) AS n FROM journeys WHERE status = 'recording'")).n).toBe(1);
  });

  test('an automatic start is reported as failed, and leaves nothing half-started', async () => {
    const free = await full((sql, a) => /kv/.test(sql) && a[0] === 'recording');
    expect(await m.tracking.startAutoCheck(detect().newDetectState(Date.now()), 'driver')).toBe('failed');
    expect(await m.tracking.currentRec()).toBeNull();
    free();
    expect((await one('SELECT COUNT(*) AS n FROM journeys')).n).toBe(0);
  });

  test('Pause that could not be saved: still recording', async () => {
    await m.tracking.startJourney('driver');
    const free = await full((sql, a) => /kv/.test(sql) && a[0] === 'recording');
    await expect(m.tracking.pauseJourney()).rejects.toThrow('full');
    expect((await m.tracking.currentRec())?.state).toBe('recording');
    free();
  });

  test('fixes that could not be stored are kept and stored once, in order, when it works again', async () => {
    await m.tracking.startJourney('driver');
    const t0 = Date.now(), all = move(30, 14, 0, t0);
    await send(all.slice(0, 10));
    let n = 0; // fails part-way through a batch, so a half-written one would show as duplicates
    const free = await full((sql) => /INTO points/.test(sql) && ++n % 4 === 0);
    await send(all.slice(10, 20)).catch(() => {});
    free();
    await send(all.slice(20));
    const id = m.store.get().recording!.journeyId;
    const ts = (await (await m.db.getDb()).getAllAsync<{ t: number }>('SELECT t FROM points WHERE journey_id = ? ORDER BY t', id)).map((r) => r.t);
    expect(ts).toEqual(all.map((l) => l.timestamp));
  });

  test('the last fixes failed and then Finish is pressed: they are in the saved trip', async () => {
    await m.tracking.startJourney('driver');
    const all = move(20, 14, 0, Date.now() - 60_000);
    await send(all.slice(0, 10));
    const free = await full((sql) => /INTO points/.test(sql));
    await send(all.slice(10)).catch(() => {});
    free();
    const id = await m.tracking.finishJourney();
    expect((await one('SELECT COUNT(*) AS n FROM points WHERE journey_id = ?', id)).n).toBe(20);
  });

  test('discarding a trip discards the fixes that were still waiting', async () => {
    await m.tracking.startJourney('driver');
    const free = await full((sql) => /INTO points/.test(sql));
    await send(move(10, 14, 0, Date.now())).catch(() => {});
    free();
    await m.tracking.discardJourney();
    await m.tracking.startJourney('driver');
    await send(move(5, 14, 0, Date.now()));
    expect((await one('SELECT COUNT(*) AS n FROM points')).n).toBe(5);
  });
});

describe('a trip deleted before everything of it was stored', () => {
  test('positions still held back for it are not written for nothing; the next trip gets all of its own', async () => {
    await m.tracking.startJourney('driver');
    const free = await full((sql) => /INTO points/.test(sql));
    await send(move(10, 14, 0, Date.now() - 60_000)).catch(() => {});
    const id = (await m.tracking.finishJourney())!;
    free();
    await (require('../processing') as typeof import('../processing')).deleteJourney(id);
    await m.tracking.startJourney('driver');
    await send(move(5, 14, 0, Date.now()));
    expect((await one('SELECT COUNT(*) AS n FROM points')).n).toBe(5);
    expect((await one('SELECT COUNT(*) AS n FROM points WHERE journey_id = ?', id)).n).toBe(0);
  });
});

describe('the trip measured again while it goes on', () => {
  test('a position that comes in the middle is kept on the screen, and asked twice it is read once', async () => {
    await m.tracking.startJourney('driver');
    await send(move(3000, 14, 0, Date.now() - 3000 * 3000));
    const db = (await m.db.getDb()) as any, all = db.getAllAsync; let reads = 0;
    db.getAllAsync = function (sql: string, ...a: any[]) { if (/SELECT lat, lon, t, acc, speed, seg FROM points/.test(sql)) reads++; return all.call(this, sql, ...a); };
    await m.tracking.refreshLive(); const plain = m.store.get().live;
    expect(plain.fixes).toBe(3000); expect(plain.distance).toBeGreaterThan(120_000);
    // the screen counts one more at the first pause of the next measuring
    const P = require('../pauses') as typeof import('../pauses'), real = P.yieldToUI; let pauses = 0;
    const steps = jest.spyOn(P, 'inSteps').mockImplementation(async (_job, work) => { for (let i = 0; ; i++) { const r = work.next(); if (r.done) return r.value; if (i === 3) { pauses++; const l = m.store.get().live; m.store.set({ live: { ...l, distance: l.distance + 42, fixes: l.fixes + 1, lastFixAt: l.lastFixAt! + 3000, speed: 9, track: [...l.track, [1, 2]] } }); } if (i % 20 === 0) await real(); } });
    reads = 0; const a = m.tracking.refreshLive(), b = m.tracking.refreshLive(); await Promise.all([a, b]); steps.mockRestore(); db.getAllAsync = all;
    expect([reads, pauses]).toEqual([1, 1]);
    const now = m.store.get().live;
    expect(now).toMatchObject({ fixes: 3001, lastFixAt: plain.lastFixAt! + 3000, speed: 9 }); expect(now.distance).toBeCloseTo(plain.distance + 42, 6); expect(now.track).toHaveLength(plain.track.length + 1);
    await m.tracking.refreshLive(); expect(m.store.get().live).toEqual(plain); // and measured from what is stored the next time
  });
  test('asked for again after more was saved, the answer has it, though the first was still being measured', async () => {
    const t0 = Date.now() - 3000_000; await m.tracking.startJourney('driver'); await send(move(300, 14, 0, t0));
    const P = require('../pauses') as typeof import('../pauses'); let go = () => {}, first = true; const hold = new Promise<void>((r) => { go = r; }), real = P.inSteps;
    const steps = jest.spyOn(P, 'inSteps').mockImplementation(async (...a: any[]) => { if (first) { first = false; await hold; } return (real as any)(...a); });
    const a = m.tracking.refreshLive(); while (first) await new Promise((r) => setTimeout(r, 5));
    await send(move(2, 14, 4200, t0 + 1000_000)); // no screen is open to count them
    const b = m.tracking.refreshLive(); go(); await Promise.all([a, b]); steps.mockRestore();
    expect(m.store.get().live.fixes).toBe(302);
  });
  test('a position saved while the trip is being read is counted once: not lost, not twice', async () => {
    const t0 = Date.now() - 3000_000; await m.tracking.startJourney('driver'); await send(move(300, 14, 0, t0));
    const off = m.tracking.onLiveFixes((l) => { const x = m.store.get().live; m.store.set({ live: { ...x, fixes: x.fixes + l.length, lastFixAt: l[l.length - 1].timestamp } }); });
    const db = (await m.db.getDb()) as any, all = db.getAllAsync; let once = true;
    db.getAllAsync = async function (sql: string, ...a: any[]) { const rows = await all.call(this, sql, ...a); if (once && /SELECT lat, lon, t, acc, speed, seg FROM points/.test(sql)) { once = false; await send(move(1, 14, 4200, t0 + 1000_000)); } return rows; };
    try { await m.tracking.refreshLive(); } finally { db.getAllAsync = all; off(); }
    expect(once).toBe(false); expect(m.store.get().live.fixes).toBe(301);
  });
  test('begun for one trip, it never shows on another that is being recorded by then', async () => {
    await m.tracking.startJourney('driver');
    await send(move(3000, 14, 0, Date.now() - 3000 * 3000));
    const drive = m.store.get().recording!, id = 'walk-after', db = await m.db.getDb(), P = require('../pauses') as typeof import('../pauses'), real = P.yieldToUI, empty = { distance: 0, fixes: 0, lastFixAt: null, speed: null, fastAt: null, track: [] };
    await db.runAsync("INSERT INTO journeys (id, user_id, started_at, status, activity, updated_at) VALUES (?, 'local', ?, 'recording', 'walk', 1)", id, Date.now() - 60_000);
    for (const l of move(20, 1.4, 0, Date.now() - 60_000)) await db.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon, acc) VALUES (?, 0, ?, ?, ?, 6)', id, l.timestamp, l.coords.latitude, l.coords.longitude);
    let next: Promise<void> | null = null;
    const steps = jest.spyOn(P, 'inSteps').mockImplementation(async (_job, work, stopped) => { for (let i = 0; ; i++) { const r = work.next(); if (r.done) return r.value; if (i === 3 && !next) { m.store.set({ recording: { ...drive, journeyId: id, activity: 'walk' }, live: empty }); next = m.tracking.refreshLive(); } if (i % 20 === 0) await real(); if (stopped?.()) return null; } });
    await m.tracking.refreshLive(); await next; steps.mockRestore();
    const l = m.store.get().live; expect(l.fixes).toBe(20); expect(l.distance).toBeLessThan(120); expect(l.track.length).toBeLessThanOrEqual(20);
    m.store.set({ recording: drive });
  });
});

describe('how long a trip took', () => {
  const MIN = 60_000;
  test.each([['12 minutes', 12 * MIN], ['20 years (wrong GPS date)', 20 * 365 * 24 * 60 * MIN]])('an old first fix from %s ago does not make the trip longer, now or when the app reopens', async (_n, old) => {
    await m.tracking.startJourney('driver');
    const start = m.store.get().recording!.startedAt;
    await send(move(1, 0, -900, start - old));
    await send(move(100, 14, 0, start + 2000));
    const id = await m.tracking.finishJourney();
    const j = async () => one('SELECT started_at, ended_at FROM journeys WHERE id = ?', id);
    expect((await j()).started_at).toBe(start);
    await m.tracking.repairJourneyTimes();
    expect((await j()).started_at).toBe(start);
    await m.times.saveDriveTime(id!);
    const t = await one('SELECT moving_ms, est_ms FROM journeys WHERE id = ?', id);
    expect(t.moving_ms).toBeLessThan(6 * MIN);
    expect(t.est_ms).toBe(0);
    expect((await one('SELECT COUNT(*) AS n FROM points WHERE journey_id = ?', id)).n).toBe(101); // nothing thrown away
  });

  test('the phone’s clock is set back during a trip with no GPS: never a negative time', async () => {
    await m.tracking.startJourney('driver');
    const now = Date.now(), spy = jest.spyOn(Date, 'now').mockImplementation(() => now - 3600_000);
    const id = await m.tracking.finishJourney();
    spy.mockRestore();
    const j = await one('SELECT started_at, ended_at FROM journeys WHERE id = ?', id);
    expect(j.ended_at).toBeGreaterThanOrEqual(j.started_at);
  });
});

describe('pressing Start while an automatic trip is running', () => {
  const autoTrip = async (kind: 'drive' | 'walk', t0: number) => {
    await m.db.kvSet('autoTrack', { enabled: true, walks: true, pausedUntil: null });
    await m.auto.loadAutoTrack();
    expect(await m.tracking.startAutoCheck(detect().newDetectState(t0), 'driver')).toBe('started');
    await send(kind === 'drive' ? move(100, 14, 0, t0) : move(150, 1.4, 0, t0));
    const rec = m.store.get().recording!;
    expect(rec.auto?.phase).toBe(kind === 'drive' ? 'driving' : 'walking');
    return rec.journeyId;
  };
  test('Walk after a confirmed automatic drive: the drive is saved, and the walk is its own trip', async () => {
    const drive = await autoTrip('drive', Date.now() - 6 * 60_000);
    expect((await m.tracking.startJourney('passenger', 'walk')).ok).toBe(true);
    expect(await one('SELECT status, activity, (SELECT COUNT(*) FROM points WHERE journey_id = id) AS n FROM journeys WHERE id = ?', drive)).toMatchObject({ activity: 'drive', n: 100 });
    expect(m.store.get().recording).toMatchObject({ activity: 'walk', state: 'recording' });
    expect(m.store.get().recording!.journeyId).not.toBe(drive);
  });
  test('Walk during an automatic walk: the same walk carries on', async () => {
    const walk = await autoTrip('walk', Date.now() - 8 * 60_000);
    await m.tracking.startJourney('passenger', 'walk');
    expect(m.store.get().recording).toMatchObject({ journeyId: walk, activity: 'walk' });
    expect(m.store.get().recording!.auto).toBeUndefined();
  });
  test('Drive during an automatic walk: the walk is saved, and the drive is a drive', async () => {
    const walk = await autoTrip('walk', Date.now() - 8 * 60_000);
    await m.tracking.startJourney('driver');
    expect((await one('SELECT activity, status FROM journeys WHERE id = ?', walk))).toMatchObject({ activity: 'walk' });
    const rec = m.store.get().recording!;
    expect(rec.journeyId).not.toBe(walk);
    expect((await one('SELECT activity FROM journeys WHERE id = ?', rec.journeyId)).activity).toBe('drive');
    expect(rec.activity).toBeUndefined();
  });
});

describe('automatic walks', () => {
  const begin = async (t0: number) => {
    await m.db.kvSet('walk:steps', true);
    await m.db.kvSet('autoTrack', { enabled: true, walks: true, pausedUntil: null });
    await m.auto.loadAutoTrack();
    await m.tracking.startAutoCheck(detect().newDetectState(t0), 'driver');
  };
  test('steps are counted from the start of the walk, not from when it was recognised, and stop where the walk does', async () => {
    const t0 = Date.now() - 20 * 60_000;
    // the walk's own clock, so everything has the times a phone would give it
    const spy = jest.spyOn(Date, 'now').mockImplementation(() => t0);
    await begin(t0);
    expect(pedo.subs).toBe(1);
    const w = move(200, 1.4, 0, t0);
    for (let i = 0; i < 200; i += 10) { spy.mockImplementation(() => w[i + 9].timestamp); pedo.emit((i + 10) * 5); await send(w.slice(i, i + 10)); }
    expect(m.store.get().recording?.activity).toBe('walk');
    const id = m.store.get().recording!.journeyId;
    // home: 150 steps around the kitchen until the walk is seen to be over
    const s = move(170, 0, 199 * 4.2, t0 + 200 * 3000);
    for (let i = 0; i < 170; i += 10) { spy.mockImplementation(() => s[i + 9].timestamp); if (i >= 20) pedo.emit(1000 + i); await send(s.slice(i, i + 10)); }
    spy.mockRestore();
    expect(m.store.get().recording?.journeyId).not.toBe(id);
    expect((await one('SELECT steps FROM journeys WHERE id = ?', id)).steps).toBe(1000);
  });
  test('a check that turns out to be a drive, or nothing, stops counting', async () => {
    await begin(Date.now());
    await send(move(10, 14, 0, Date.now()));
    expect(m.store.get().recording?.auto?.phase).toBe('driving');
    expect(pedo.subs).toBe(0);
    await m.tracking.discardJourney();
    await begin(Date.now());
    expect(pedo.subs).toBe(1);
    await m.tracking.discardJourney();
    expect(pedo.subs).toBe(0);
    await begin(Date.now());
    await m.tracking.startJourney('driver'); // Record pressed during the check
    expect(pedo.subs).toBe(0);
  });
});

describe('an old place given as the first position, dated now', () => {
  // the walkthrough's: the last parked place, 414 m away, 4 s before the first real one
  const old = (x: number, t: number) => { const [lon, lat] = metres(x, 0); return { timestamp: t, coords: { latitude: lat, longitude: lon, accuracy: 5, speed: 0, heading: null } }; };
  const trip = async (kind: 'drive' | 'walk', fixes: any[]) => {
    await m.tracking.startJourney('driver', kind);
    await send(fixes);
    await m.tracking.refreshLive();
    const live = m.store.get().live.distance, id = (await m.tracking.finishJourney())!;
    await require('../processing').processJourney(id, { quiet: true });
    return { live, id, j: await one('SELECT * FROM journeys WHERE id = ?', id), n: (await one('SELECT COUNT(*) AS n FROM points WHERE journey_id = ?', id)).n };
  };
  test('a drive: not counted or drawn, and still stored', async () => {
    const t = Date.now() + 100, r = await trip('drive', [old(-414, t), ...move(30, 15, 0, t + 4400, 2)]);
    expect(r.n).toBe(31);
    expect(r.j.own_from).toBe(t + 4400);
    expect(r.live).toBeGreaterThan(800); expect(r.live).toBeLessThan(880); // 870 m driven
    expect(r.j.distance_m).toBeCloseTo(r.live, 0);
    const { decodePolyline } = require('../../core/geo'), line = (JSON.parse(r.j.route) as string[]).flatMap((e: string) => decodePolyline(e));
    expect(Math.min(...line.map((p: number[]) => p[0]))).toBeGreaterThan(metres(-20, 0)[0]);
  });
  test('a walk', async () => {
    const t = Date.now() + 100, r = await trip('walk', [old(-100, t), ...move(60, 1.4, 0, t + 5000, 5)]);
    expect(r.j.own_from).toBe(t + 5000);
    expect(r.live).toBeGreaterThan(380); expect(r.live).toBeLessThan(430); // 413 m walked
    expect(r.j.distance_m).toBeCloseTo(r.live, 0);
  });
  test('an ordinary trip has no such note, and one saved before this keeps its distance if it is worked out again', async () => {
    const t = Date.now() + 100, a = await trip('drive', move(30, 15, 0, t, 2));
    expect(a.j.own_from).toBeNull();
    const b = await trip('drive', [old(-414, t + 70_000), ...move(30, 15, 0, t + 74_400, 2)]);
    const db = await m.db.getDb();
    await db.runAsync("UPDATE journeys SET own_from = NULL, distance_m = 1200, status = 'pending' WHERE id = ?", b.id); // as an earlier version left it
    await require('../processing').processJourney(b.id, { quiet: true });
    const again = await one('SELECT own_from, distance_m FROM journeys WHERE id = ?', b.id);
    expect(again.own_from).toBeNull();
    expect(again.distance_m).toBeGreaterThan(1100);
  });
});
