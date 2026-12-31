/**
 * Parked, then walked away, through the real recording service, as an iPhone and as an Android phone: the drive ends at
 * the car, the walk is a trip of its own from its first steps, and every position recorded is in one or the other.
 */
import { gauss, m as metres, rng } from '../../core/__tests__/helpers';
import { whenName } from '../../core/oneOuting';

const mockP = { total: 5000, ring: [] as { t: number; n: number }[], on: false, cb: null as null | ((r: any) => void), first: 0, log: [] as { t: number; n: number }[], counts: true };
const mockBy = (t: number) => { let n = 5000; for (const x of mockP.log) { if (x.t > t) break; n = x.n; } return n; };
jest.mock('../../../modules/rlt-motion', () => ({
  motionAvailable: () => true, motionPermission: () => true, motionOn: () => true, startMotion: async () => 'ok', stopMotion: async () => {}, motionEventsRaw: () => '[]', appExitsRaw: () => '[]', endNotice: () => true,
  quickLooks: () => 'ok', quickNow: () => null, calm: () => {}, closerOnFoot: () => {}, stepReadings: async () => (mockP.on && mockP.counts ? [...mockP.ring] : []),
  stepWatch: (on: boolean) => { if (on && !mockP.on) mockP.ring = [{ t: Date.now(), n: Math.round(mockP.total) }]; mockP.on = on; if (!on) mockP.ring = []; return 'ok'; },
}));
jest.mock('expo-sensors', () => ({ Pedometer: {
  isAvailableAsync: async () => mockP.counts, requestPermissionsAsync: async () => ({ granted: true }), getPermissionsAsync: async () => ({ granted: true }),
  watchStepCount: (cb: any) => { mockP.cb = cb; mockP.first = Math.round(mockP.total); return { remove: () => { mockP.cb = null; } }; },
  getStepCountAsync: async (a: Date, b: Date) => ({ steps: mockBy(b.getTime()) - mockBy(a.getTime()) }),
} }), { virtual: true });
jest.mock('../cloud', () => ({ initCloud: async () => {}, getClient: () => null }));
jest.mock('@maplibre/maplibre-react-native', () => ({ OfflineManager: {} }), { virtual: true });
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: { addEventListener: () => () => {}, fetch: async () => ({ isConnected: false }) } }), { virtual: true });
jest.setTimeout(90_000);
const g = globalThis as any; g.fetch = jest.fn(async () => ({ ok: false, status: 404, json: async () => ({}) }));
let m: { auto: typeof import('../autoTrack'); store: typeof import('../../state/store').store; db: typeof import('../../data/db'); tracking: typeof import('../tracking') };
let clock: jest.SpyInstance, now = 0, x = 0, y = 0, dir = 0, sent = 0, r = rng(3), os: 'ios' | 'android' = 'android';
const rows = async (sql: string, ...a: any[]) => (await m.db.getDb()).getAllAsync<any>(sql, ...a);
const trips = async () => (await rows("SELECT j.*, (SELECT COUNT(*) FROM points WHERE journey_id = j.id) AS n FROM journeys j ORDER BY started_at"));

async function phone(which: 'ios' | 'android', o: { walks?: boolean; counts?: boolean; start?: number } = {}) {
  os = which; require('expo-sqlite').__resetAll(); require('expo-location');
  Object.assign(g.__loc, { started: false, options: null, geofence: null, foreground: true, failStart: false });
  Object.assign(mockP, { total: 5000, ring: [], on: false, cb: null, log: [], counts: o.counts ?? true });
  now = o.start ?? 1_780_000_000_000; x = y = dir = sent = 0; r = rng(3);
  clock?.mockRestore(); clock = jest.spyOn(Date, 'now').mockImplementation(() => now);
  open();
  await m.db.kvSet('walk:steps', o.counts ?? true);
  await m.db.kvSet('autoTrack', { enabled: true, walks: o.walks ?? true, pausedUntil: null });
  await m.auto.loadAutoTrack(); await anchor(); await m.auto.ensureWatcher();
}
/** A new app process: what is stored stays. */
function open() {
  jest.resetModules(); require('react-native').Platform.OS = os;
  const L = require('expo-location'), here = async () => { const [longitude, latitude] = metres(x, y); return { timestamp: now, coords: { latitude, longitude, accuracy: 20, speed: 0, heading: null } }; };
  L.getLastKnownPositionAsync = here; L.getCurrentPositionAsync = here;
  m = { auto: require('../autoTrack'), store: require('../../state/store').store, db: require('../../data/db'), tracking: require('../tracking') };
}
/** The rule: every moment, every metre and every position belongs to one trip at most. */
async function neverTwice() {
  const t = (await trips()).filter((j) => j.ended_at != null || j.status === 'recording'), rec = m.store.get().recording;
  for (let i = 1; i < t.length; i++) expect({ i, over: Math.max(0, (t[i - 1].ended_at ?? Infinity) - t[i].started_at) }).toEqual({ i, over: 0 });
  expect(t.filter((j) => j.status === 'recording').length).toBeLessThanOrEqual(1); if (rec) expect(t.find((j) => j.status === 'recording')?.id).toBe(rec.journeyId);
  expect(await rows('SELECT t FROM points GROUP BY t HAVING COUNT(DISTINCT journey_id) > 1')).toEqual([]);
  expect(await rows(`SELECT p.t FROM points p JOIN journeys j ON j.id = p.journey_id WHERE (p.t < j.started_at OR p.t > COALESCE(j.ended_at, p.t)) AND p.${m.db.OWN.replace('AND t <=', 'AND p.t <=').replace(/, t\)/g, ', p.t)')}`)).toEqual([]);
  const span = t.reduce((n, j) => n + ((j.ended_at ?? now) - j.started_at), 0); expect(span).toBeLessThanOrEqual(now - t[0].started_at);
}
afterEach(async () => { if (m && (await trips()).length) await neverTwice(); });
const anchor = async () => { const [lon, lat] = metres(x, y); await m.db.kvSet('auto:anchor', { lat, lon, at: now - 1000 }); await require('expo-location').startGeofencingAsync('rlt-auto-zone', [{ identifier: 'z', latitude: lat, longitude: lon, radius: 200 }]).catch(() => {}); };
afterEach(async () => { clock.mockRestore(); await new Promise((res) => setTimeout(res, 40)); });
afterAll(() => new Promise((res) => setTimeout(res, 12_500)));

let zone: [number, number] = [0, 0];
/** Time goes by. Android looks every minute while waiting (rough, by Wi-Fi); an iPhone only says when a 200 m zone is left. */
async function live(secs: number, o: { v?: number | ((s: number) => number); turn?: (s: number) => number; spm?: number; off?: number; acc?: number } = {}) {
  let bx = 0, by = 0;
  for (let s = 0; s < secs; s++) {
    now += 1000;
    const v = typeof o.v === 'function' ? o.v(s) : o.v ?? 0; if (o.turn) dir = o.turn(s);
    x += Math.cos(dir) * v; y += Math.sin(dir) * v; mockP.total += (o.spm ?? 0) / 60;
    if (o.spm && s % 5 === 0) { const n = Math.round(mockP.total); mockP.log.push({ t: now, n }); if (mockP.on) mockP.ring.push({ t: now, n }); mockP.cb?.({ steps: n - mockP.first, t: now, total: n }); }
    const rec = m.store.get().recording;
    if (!rec) {
      if (os === 'ios' && Math.hypot(x - zone[0], y - zone[1]) > 200) { zone = [x, y]; await g.__tasks.get('rlt-auto-zone')({ data: { eventType: 2, region: {} }, error: null }); }
      if (os === 'ios' || s % 60) continue;
    } else { zone = [x, y]; if (s % 3) continue; }
    const off = rec ? o.off ?? 3 : 15; bx = bx * 0.85 + gauss(r) * off * 0.53; by = by * 0.85 + gauss(r) * off * 0.53;
    const [longitude, latitude] = metres(x + bx, y + by); if (rec) sent++;
    await g.__tasks.get('rlt-location-recording')({ data: { locations: [{ timestamp: now, coords: { latitude, longitude, accuracy: rec ? o.acc ?? 6 : 25, speed: rec ? Math.max(0, v + gauss(r) * 0.3) : null, heading: null } }] }, error: null });
  }
}
const wander = (s: number) => Math.floor(s / 40) * 1.9 + Math.floor(s / 300);
const shop = (secs: number, off = 30, acc = 35) => live(secs, { v: (s) => (s % 120 < 70 ? 1.2 : 0.1), turn: wander, spm: 65, off, acc });
/** (`looks`: fewer where a trip is finished but nobody works it through) */
const settle = async (looks = 100) => { for (let i = 0; i < 40; i++) await new Promise((res) => setImmediate(res)); for (let i = 0; i < looks && (await rows("SELECT 1 FROM journeys WHERE status = 'processing'")).length; i++) await new Promise((res) => setTimeout(res, 60)); };

describe.each(['ios', 'android'] as const)('%s', (which) => {
  test('drove to a big shop, walked about in it, and drove home: a drive, a walk and a drive', async () => {
    await phone(which);
    await live(600, { v: 14 }); expect(m.store.get().recording?.auto?.phase).toBe('driving');
    await live(20, { v: 2 }); const car = now; await live(25);
    const first = now; await live(90, { v: 1.3, spm: 105, turn: () => 1 });
    const walked = mockP.total; await shop(2100); expect(m.store.get().recording?.activity).toBe('walk');
    const [d, w] = await trips(), all = await rows('SELECT COUNT(*) AS n FROM points');
    expect(d.activity).toBe('drive'); expect(Math.abs(d.ended_at - car)).toBeLessThan(45_000); expect(d.status).not.toBe('recording');
    expect(w.activity).toBe('walk'); expect(Math.abs(w.started_at - first)).toBeLessThan(20_000);
    expect(all[0].n).toBeGreaterThanOrEqual(sent); // nothing thrown away
    expect((await rows('SELECT COUNT(*) AS n FROM points WHERE journey_id = ? AND t > ?', d.id, d.ended_at))[0].n).toBe(0);
    dir = 0; await live(600, { v: 14, turn: () => 3 }); await live(400); await settle();
    const t = await trips(); expect(t.map((j) => j.activity)).toEqual(['drive', 'walk', 'drive']);
    const steps = mockP.total - walked; expect(t[1].steps).toBeGreaterThan(steps * 0.95); expect(t[1].steps).toBeLessThan(steps + 200);
    // about 1,560 m were walked; the places, 30 m out, say more than twice that
    expect(t[1].status).toBe('complete'); expect(t[1].distance_m).toBeGreaterThan(1250); expect(t[1].distance_m).toBeLessThan(1950);
  });

  test('no steps to go by: it is still ended at the car, a little later', async () => {
    await phone(which, { counts: false });
    await live(600, { v: 14 }); await live(20, { v: 2 }); const car = now; await live(25); await live(90, { v: 1.3, turn: () => 1 }); await shop(1500);
    const [d, w] = await trips(); expect(Math.abs(d.ended_at - car)).toBeLessThan(75_000); expect(w.activity).toBe('walk'); expect(w.steps).toBeNull();
  });

  test('walks aren’t wanted: the drive ends at the car, what came after is stored and not counted', async () => {
    await phone(which, { walks: false });
    await live(600, { v: 14 }); await live(20, { v: 2 }); const car = now; await live(25); await live(90, { v: 1.3, spm: 105, turn: () => 1 });
    for (let k = 0; k < 1500 && m.store.get().recording; k += 3) await live(3, { v: () => (k % 120 < 70 ? 1.2 : 0.1), turn: () => wander(k), spm: 65, off: 30, acc: 35 }); expect(m.store.get().recording).toBeNull(); await settle();
    const t = await trips(); expect(t.map((j) => j.activity)).toEqual(['drive']);
    expect(Math.abs(t[0].ended_at - car)).toBeLessThan(75_000);
    expect((await rows('SELECT COUNT(*) AS n FROM points'))[0].n).toBeGreaterThanOrEqual(sent);
    await m.tracking.repairJourneyTimes(); expect((await trips())[0].ended_at).toBe(t[0].ended_at); // and it isn't stretched over them later
    expect((await rows(`SELECT MAX(t) AS t FROM points WHERE ${m.db.OWN}`))[0].t).toBeLessThanOrEqual(t[0].ended_at);
  });
});

test('the phone can’t save at the moment of splitting: nothing has changed, and it is done a little later', async () => {
  await phone('android'); await live(600, { v: 14 }); await live(25);
  const db: any = await m.db.getDb(), proto = Object.getPrototypeOf(db), real = proto.runAsync; let failed = 0;
  proto.runAsync = function (sql: string, ...a: any[]) { if (/UPDATE points SET journey_id/.test(sql) && failed < 2) { failed++; throw new Error('database or disk is full'); } return real.call(this, sql, ...a); };
  try {
    await live(200, { v: 1.3, spm: 110, turn: () => 1 }); while (!failed) await live(10, { v: 1.3, spm: 110 });
    expect((await trips()).map((j) => [j.activity, j.status])).toEqual([['drive', 'recording']]); expect(m.store.get().recording?.activity).toBeUndefined();
    await live(200, { v: 1.3, spm: 110 });
  } finally { proto.runAsync = real; }
  expect((await trips()).map((j) => j.activity)).toEqual(['drive', 'walk']); expect((await rows('SELECT COUNT(*) AS n FROM points'))[0].n).toBeGreaterThanOrEqual(sent);
});

describe.each(['ios', 'android'] as const)('%s: nothing is counted twice', (which) => {
  const parkAndGo = async (secs: number) => { await live(600, { v: 14 }); await live(20, { v: 2 }); const car = now; await live(15); await live(secs, { v: 1.3, spm: 108, turn: () => 1 }); return car; };

  test.each([40, 100, 170])('Finish pressed by hand %s s into the walk: the drive ends at the car', async (secs) => {
    await phone(which); const car = await parkAndGo(secs);
    if (secs > 60) expect(m.store.get().recording?.auto?.parkedAt).toBeDefined(); // the screen says “Parked? Still checking”
    await m.tracking.finishJourney(); await settle(); await neverTwice();
    const t = await trips(); expect(t[0].activity).toBe('drive'); expect(Math.abs(t[0].ended_at - car)).toBeLessThan(secs > 60 ? 15_000 : 60_000); expect(m.store.get().recording).toBeNull();
    expect(t.length).toBe(secs >= 100 ? 2 : 1); if (t[1]) expect(t[1].activity).toBe('walk');
    expect((await rows('SELECT COUNT(*) AS n FROM points'))[0].n).toBeGreaterThanOrEqual(sent);
  });

  test('back to the car and off again: a drive, a walk and a drive that begins at the car', async () => {
    await phone(which); await parkAndGo(240); await live(120, { spm: 10 }); await live(240, { v: 1.3, spm: 108, turn: () => 1 + Math.PI });
    const inCar = now; await live(20); await live(15, { v: 2, turn: () => 0 }); await live(500, { v: 14 }); await neverTwice();
    const t = await trips(); expect(t.map((j) => j.activity)).toEqual(['drive', 'walk', 'drive']);
    expect(Math.abs(t[1].ended_at - inCar)).toBeLessThan(45_000); expect(t[2].started_at).toBeGreaterThanOrEqual(t[1].ended_at); expect(t[2].started_at - inCar).toBeLessThan(45_000);
  });

  test('the app is closed at any moment around the change, and opened again', async () => {
    await phone(which); await live(600, { v: 14 }); await live(25);
    for (let i = 0; i < 9; i++) { await live(30, { v: 1.3, spm: 108, turn: () => 1 }); open(); await m.auto.loadAutoTrack(); await m.tracking.hydrateRecording(); await neverTwice(); }
    expect((await trips()).map((j) => j.activity)).toEqual(['drive', 'walk']);
  });

  test.each([200, 240, 270, 285, 295, 420])('sat in the car %s s first: then walked off', async (sat) => {
    await phone(which); await live(600, { v: 14 }); await live(20, { v: 2 }); const car = now; await live(sat);
    const first = now; await live(90, { v: 1.3, spm: 105, turn: () => 1 }); await live(900, { v: 1.2, spm: 100, turn: (s) => Math.floor(s / 200) });
    const t = await trips(); expect(t.map((j) => j.activity)).toEqual(['drive', 'walk']); expect(Math.abs(t[0].ended_at - car)).toBeLessThan(35_000);
    // the drive was saved before the first steps, so the walk is noticed afresh: a minute late, or on an iPhone once 200 m away
    expect(Math.abs(t[1].started_at - first)).toBeLessThan(sat < 270 ? 30_000 : which === 'ios' ? 300_000 : 75_000);
  });

  test('no signal at all inside, for twenty minutes', async () => {
    await phone(which); await parkAndGo(60); const upTo = now;
    for (let i = 0; i < 1200; i++) { now += 1000; mockP.total += 1; if (i % 5 === 0) { const n = Math.round(mockP.total); mockP.log.push({ t: now, n }); if (mockP.on) mockP.ring.push({ t: now, n }); mockP.cb?.({ steps: n - mockP.first, t: now, total: n }); } }
    await live(60, { v: 1.3, spm: 108 }); await neverTwice();
    const t = await trips(); expect(t[0].activity).toBe('drive'); expect(t[0].ended_at).toBeLessThan(upTo); expect(t[1]?.activity).toBe('walk');
  });
});

describe('storage busy with something else for a long time, as Finish is pressed', () => {
  /** The same waits, shorter, so that nobody has to sit them out: a save of `SLOW` is longer than Finish waits, `ENDLESS` than one press may wait after it, `OVER` than one turn. One test below keeps the real ones. */
  const short = () => Object.assign(m.tracking.WAITS, { turn: 6000, steps: 1200, saving: 1500 }), SLOW = 3500, ENDLESS = 5700, OVER = 7000;
  /** (real time goes by here: that is what is measured) */
  const timed = async (walk: boolean) => {
    await phone('android'); await live(600, { v: 14 }); await live(20, { v: 2 }); const car = now; await live(15); if (walk) await live(170, { v: 1.3, spm: 108, turn: () => 1 });
    let free!: () => void, open!: () => void; const opened = new Promise<void>((r) => { open = r; }), until = new Promise<void>((r) => { free = r; });
    const other = m.db.inTransaction(async () => { open(); await until; }); await opened;
    const t0 = performance.now(), id = await m.tracking.finishJourney(), took = performance.now() - t0;
    return { car, id, took, free: async () => { free(); await other; await new Promise((r) => setTimeout(r, 400)); await settle(8); } };
  };
  test('after parking and walking off: no slower than a plain drive, one trip that ends at the car, and nothing begins later', async () => {
    const plain = await timed(false); await plain.free();
    const r = await timed(true); expect(m.store.get().recording).toBeNull(); expect(r.took).toBeLessThan(plain.took + 350);
    await r.free(); expect(m.store.get().recording).toBeNull();
    const t = await trips(); expect(t.map((j) => [j.id, j.activity])).toEqual([[r.id, 'drive']]); expect(Math.abs(t[0].ended_at - r.car)).toBeLessThan(15_000);
    expect(await m.db.kvGet('recording', null)).toBeNull(); expect((await rows('SELECT COUNT(*) AS n FROM points'))[0].n).toBeGreaterThanOrEqual(sent);
  });
  test.each([[2300, 0], [2450, 0], [2550, 0], [2600, 2700], [3250, 2700], [2550, 3600]] as const)('steps that take %s ms to come, storage free at %s ms: nothing begins after Finish', async (slow, busy) => {
    await phone('android'); await live(600, { v: 14 }); await live(20, { v: 2 }); await live(15); await live(170, { v: 1.3, spm: 108, turn: () => 1 });
    let free = () => {}, other: Promise<unknown> = Promise.resolve();
    if (busy) { const opened = new Promise<void>((o) => { other = m.db.inTransaction(async () => { o(); await new Promise<void>((r) => { free = r; }); }); }); await opened; setTimeout(() => free(), busy); }
    // not kept in the app's own list: the phone itself is asked
    jest.spyOn(require('../steps'), 'driveSteps').mockImplementation(async () => { await new Promise((r) => setTimeout(r, slow)); return [...mockP.ring]; });
    const id = await m.tracking.finishJourney(); expect(id).toBeTruthy(); expect(m.store.get().recording).toBeNull();
    await other; await new Promise((r) => setTimeout(r, 1800)); await settle(8);
    expect(m.store.get().recording).toBeNull(); expect(await m.db.kvGet('recording', null)).toBeNull();
    const t = await trips(); expect(t.filter((j) => j.ended_at == null || j.status === 'recording')).toEqual([]); expect((await rows('SELECT COUNT(*) AS n FROM points'))[0].n).toBeGreaterThanOrEqual(sent);
  });
  test.each([[1600, 0], [3000, 0], [3000, 1600], [4500, 0], [8000, 0], [12000, 0], [SLOW, -1]] as const)('the change takes %s ms to be saved (steps after %s ms; -1: and then fails): nothing is left recording', async (slow, wait) => {
    await phone('android'); if (wait < 0) short(); await live(600, { v: 14 }); await live(20, { v: 2 }); const car = now; await live(15); await live(170, { v: 1.3, spm: 108, turn: () => 1 });
    const db = await m.db.getDb() as any, whole = db.withTransactionAsync.bind(db); let first = true;
    db.withTransactionAsync = (fn: () => Promise<void>) => whole(async () => { await fn(); if (first) { first = false; await new Promise((r) => setTimeout(r, slow)); if (wait < 0) throw new Error('disk I/O error'); } });
    if (wait > 0) jest.spyOn(require('../steps'), 'driveSteps').mockImplementation(async () => { await new Promise((r) => setTimeout(r, wait)); return [...mockP.ring]; });
    const press = () => m.tracking.finishJourney().catch(() => null), t0 = performance.now(); let id = await press(); const took = performance.now() - t0;
    if (slow <= 8000 && wait >= 0) { expect(id).toBeTruthy(); expect(took).toBeLessThan(slow + wait + 2500); expect(m.store.get().recording).toBeNull(); }
    else { expect(id).toBeNull(); expect(took).toBeLessThan(12_000); id = await press(); expect(id).toBeTruthy(); } // it says that it isn't saved; “Try again” does it
    await new Promise((r) => setTimeout(r, 1500)); await settle(8); expect(m.store.get().recording).toBeNull(); expect(await m.db.kvGet('recording', null)).toBeNull();
    const t = await trips(); expect(t.map((j) => j.activity)).toEqual(wait < 0 ? ['drive'] : ['drive', 'walk']); expect(t.filter((j) => j.ended_at == null || j.status === 'recording')).toEqual([]);
    expect(Math.abs(t[0].ended_at - car)).toBeLessThan(15_000); expect((await rows('SELECT COUNT(*) AS n FROM points'))[0].n).toBeGreaterThanOrEqual(sent);
    expect((await m.tracking.startJourney('driver')).ok).toBe(true); await m.tracking.discardJourney();
  });
  test('nobody presses Try again: it is saved all the same', async () => {
    await phone('android'); short(); await live(600, { v: 14 }); await live(20, { v: 2 }); await live(15); await live(170, { v: 1.3, spm: 108, turn: () => 1 });
    const db = await m.db.getDb() as any, whole = db.withTransactionAsync.bind(db); let first = true;
    db.withTransactionAsync = (fn: () => Promise<void>) => whole(async () => { await fn(); if (first) { first = false; await new Promise((r) => setTimeout(r, SLOW)); } });
    await m.tracking.finishJourney().catch(() => null); await new Promise((r) => setTimeout(r, 2500)); await settle(8);
    expect(m.store.get().recording).toBeNull(); expect((await trips()).map((j) => [j.activity, j.ended_at != null, j.status === 'recording'])).toEqual([['drive', true, false], ['walk', true, false]]);
  });
  /** Finish has given up on a change whose saving takes `ms`, and it is still being saved. */
  const givenUp = async (ms = SLOW, before = async () => {}) => {
    await phone('android'); short(); await live(600, { v: 14 }); await live(20, { v: 2 }); await live(15); await live(170, { v: 1.3, spm: 108, turn: () => 1 }); await before();
    const db = await m.db.getDb() as any, whole = db.withTransactionAsync.bind(db); let first = true;
    db.withTransactionAsync = (fn: () => Promise<void>) => whole(async () => { await fn(); if (first) { first = false; await new Promise((r) => setTimeout(r, ms)); } });
    await expect(m.tracking.finishJourney()).rejects.toThrow(/storage/); expect(await m.db.kvGet('recording', null)).not.toBeNull();
  };
  const landedAll = async (ms = 1500) => { await new Promise((r) => setTimeout(r, ms)); await settle(8); };
  const both = async () => { const t = await trips(); expect(t.slice(0, 2).map((j) => [j.activity, j.status === 'recording' || j.status === 'paused', j.ended_at != null])).toEqual([['drive', false, true], ['walk', false, true]]); return t; };
  test.each(['walk', 'drive'] as const)('a %s is started just then: the two before it are saved, and it alone is recorded', async (kind) => {
    await givenUp(); expect((await m.tracking.startJourney('driver', kind)).ok).toBe(true); await landedAll();
    const t = await both(), rec = m.store.get().recording!; expect(t).toHaveLength(3); expect(rec.journeyId).toBe(t[2].id); expect(await m.db.kvGet<any>('recording', null)).toMatchObject({ journeyId: rec.journeyId });
    const had = t[2].n; await live(60, { v: kind === 'walk' ? 1.3 : 14 }); expect((await trips())[2].n).toBeGreaterThan(had + 5); expect((await trips()).slice(0, 2).map((j) => j.n)).toEqual(t.slice(0, 2).map((j) => j.n));
    await m.tracking.discardJourney(); expect(m.store.get().recording).toBeNull();
  });
  test('Pause just then: both are saved and nothing stays paused', async () => {
    await givenUp(); expect(m.store.get().toast?.text).not.toBe('Sharing has stopped.'); await m.tracking.pauseJourney(); await landedAll(); await both(); expect(m.store.get().recording).toBeNull(); expect(await m.db.kvGet('recording', null)).toBeNull();
  });
  test('Discard just then, and Start: what was finished is kept, and the new trip keeps its places', async () => {
    await givenUp(); await m.tracking.discardJourney(); const a = await m.tracking.startJourney('driver'); expect(a.ok).toBe(true); await landedAll(); await both();
    await live(60, { v: 14 }); const t = await trips(); expect(t).toHaveLength(3); expect(t[2].n).toBeGreaterThan(5); await m.tracking.discardJourney();
  });
  test('storage takes far longer: Start and Discard say so, nothing is changed, and it is saved in the end', async () => {
    await givenUp(ENDLESS); const [a, b] = await Promise.all([m.tracking.startJourney('driver'), m.tracking.discardJourney().then(() => 'done', (e) => e.message)]);
    expect(a).toEqual({ ok: false, reason: m.tracking.STILL_SAVING }); expect(b).toBe(m.tracking.STILL_SAVING); await landedAll(3500); await both(); expect(await trips()).toHaveLength(2); expect(m.store.get().recording).toBeNull();
  });
  test('Pause and Finish pressed again before Finish has given up: the same', async () => {
    let more: Promise<unknown>[] = [];
    await givenUp(SLOW, async () => { const T = m.tracking, f = T.finishJourney; setTimeout(() => { more = [T.pauseJourney(), f()]; more.forEach((p) => p.catch(() => {})); }, 700); });
    await landedAll(2500); await Promise.all(more); await both(); expect(m.store.get().recording).toBeNull();
  });
  test('a share with a time limit really stops, and the walk has its steps', async () => {
    let L!: typeof import('../live'); await givenUp(SLOW, async () => { L = require('../live'); await L.createSession({ kind: 'share', minutes: 60 } as any); expect(L.liveState().sessions).toHaveLength(1); expect((await m.db.kvGet<any>('live:kept', null)).sharing).toHaveLength(1); });
    expect(m.store.get().toast?.text).toBe('Sharing has stopped.');
    await landedAll(2500); const t = await both(); expect(L.liveState().sessions).toEqual([]); expect((await m.db.kvGet<any>('live:kept', null)).sharing).toEqual([]);
    expect(t[1].steps).toBeGreaterThan(200); expect(t[1].steps).toBeLessThan(360);
  });
  test.each([true, false])('Finish pressed with storage stuck: the next place isn’t sent, now or after the app was closed (saved in the end: %s)', async (ok) => {
    let L!: typeof import('../live'), id = ''; let posts!: jest.SpyInstance, told!: jest.SpyInstance;
    await phone('android'); short(); await live(600, { v: 14 });
    L = require('../live'); const P = (require('../livePreview') as typeof import('../livePreview')).preview; posts = jest.spyOn(P, 'post'); told = jest.spyOn(P, 'finish');
    id = await L.createSession({ kind: 'share', minutes: 600 } as any); await live(30, { v: 14 }); await new Promise((r) => setTimeout(r, 100)); expect(posts).toHaveBeenCalled();
    await live(20, { v: 2 }); await live(15); await live(170, { v: 1.3, spm: 108, turn: () => 1 }); await new Promise((r) => setTimeout(r, 100));
    let free!: () => void, open!: () => void; const opened = new Promise<void>((r) => { open = r; }), until = new Promise<void>((r) => { free = r; });
    const other = m.db.inTransaction(async () => { open(); await until; if (!ok) throw new Error('disk I/O error'); }).catch(() => {}); await opened;
    // as it is when the database is held: nothing written to it comes back
    const db = await m.db.getDb() as any, run = db.runAsync.bind(db); db.runAsync = async (...a: any[]) => { await until; if (!ok) throw new Error('disk I/O error'); return run(...a); };
    const n = posts.mock.calls.length, done = m.tracking.finishJourney().catch(() => null); await Promise.resolve(); await Promise.resolve();
    expect(L.liveState().sessions).toEqual([]); L.onRecordedFixes([{ timestamp: now, coords: { latitude: -34.5, longitude: 138.9, accuracy: 5, speed: 14, heading: null } } as any]);
    now += 60_000; L.onRecordedFixes([{ timestamp: now, coords: { latitude: -34.4, longitude: 138.9, accuracy: 5, speed: 14, heading: null } } as any]);
    await new Promise((r) => setTimeout(r, 600)); expect(told).toHaveBeenCalledTimes(1); expect(posts.mock.calls).toHaveLength(n); // told while the storage is still stuck
    const file = `${require('expo-file-system/legacy').documentDirectory}live-ended.json`, FS = require('expo-file-system/legacy');
    expect(JSON.parse(await FS.readAsStringAsync(file))).toMatchObject({ ended: [{ ids: [id] }] }); expect(await FS.readAsStringAsync(file)).not.toMatch(/138|lat/);
    // the app closed just then: the database still says it is shared, the file knows better
    expect((await m.db.kvGet<any>('live:kept', null)).sharing).toEqual([id]);
    L.forgetLiveMemory(); const after = L.loadLive(); await after; L.onRecordedFixes([{ timestamp: now, coords: { latitude: -34.4, longitude: 138.9, accuracy: 5, speed: 14, heading: null } } as any]); await new Promise((r) => setTimeout(r, 200)); expect(posts.mock.calls).toHaveLength(n);
    free(); await other; await done; db.runAsync = run; await new Promise((r) => setTimeout(r, 1500)); await settle(8);
    L.onRecordedFixes([{ timestamp: (now += 60_000), coords: { latitude: -34.3, longitude: 138.9, accuracy: 5, speed: 14, heading: null } } as any]); await new Promise((r) => setTimeout(r, 200)); expect(posts.mock.calls).toHaveLength(n);
    if (ok) expect((await FS.getInfoAsync(file)).exists).toBe(false);
    if (m.store.get().recording) { expect(ok).toBe(false); await m.tracking.finishJourney(); } // and Finish works then
    // shared again: only by them
    const again = await L.createSession({ kind: 'share', minutes: 60 } as any); expect(L.liveState().sessions.map((s) => s.id)).toEqual([again]); await FS.deleteAsync(file, { idempotent: true });
  });
  test('“Two trips” is only said of the walk that was saved with its drive', async () => {
    // an earlier outing saved two; this one's change fails in the end, and ends as one
    await phone('android'); short(); await live(600, { v: 14 }); await live(20, { v: 2 }); await live(15); await live(170, { v: 1.3, spm: 108, turn: () => 1 });
    const walk = (await m.tracking.finishJourney())!; expect(m.tracking.finishedWithDrive(walk)).toBe(true); await settle(8); await anchor(); await m.auto.ensureWatcher();
    dir = 0; await live(700, { v: 14 }); await live(20, { v: 2 }); await live(15); await live(170, { v: 1.3, spm: 108, turn: () => 1 }); const had = (await trips()).length, now2 = m.store.get().recording!.journeyId;
    const db = await m.db.getDb() as any, whole = db.withTransactionAsync.bind(db); let first = true;
    db.withTransactionAsync = (fn: () => Promise<void>) => whole(async () => { await fn(); if (first) { first = false; await new Promise((r) => setTimeout(r, SLOW)); throw new Error('disk I/O error'); } });
    await expect(m.tracking.finishJourney()).rejects.toThrow(/storage/); const id = await m.tracking.finishJourney(); await landedAll();
    expect(id).toBe(now2); expect(m.tracking.finishedWithDrive(id!)).toBe(false); expect(m.tracking.finishedWithDrive(walk)).toBe(false); expect(await trips()).toHaveLength(had);
  });
  test.each(['finished', 'paused', 'discarded', 'paused and resumed', 'followed by a walk'] as const)('the change is saved after more than a whole turn (20 s), and the drive has been %s meanwhile: that stands', async (what) => {
    await phone('android'); short(); await live(600, { v: 14 }); await live(25); await live(120, { v: 1.3, spm: 108, turn: () => 1 });
    const db = await m.db.getDb() as any, whole = db.withTransactionAsync.bind(db); let first = true;
    db.withTransactionAsync = (fn: () => Promise<void>) => whole(async () => { await fn(); if (first) { first = false; await new Promise((r) => setTimeout(r, OVER)); } });
    const rec = m.store.get().recording!, split = m.tracking.splitTrip(rec.journeyId, { ended: now - 118_000, from: now - 110_000 }, 'walk', { ...rec.auto!, phase: 'walking' }, null);
    await new Promise((r) => setTimeout(r, 500));
    await (what === 'finished' ? m.tracking.finishJourney() : what === 'paused' ? m.tracking.pauseJourney() : what === 'discarded' ? m.tracking.discardJourney() : what === 'followed by a walk' ? m.tracking.startJourney('passenger', 'walk') : Promise.all([m.tracking.pauseJourney(), m.tracking.resumeJourney()]) as Promise<unknown>).catch(() => {}); await split; await landedAll();
    const t = await trips(), stored = await m.db.kvGet<any>('recording', null);
    // the drive they threw away is gone, with its places; the walk since is saved with its own
    if (what === 'discarded') {
      expect(t.map((j) => [j.activity, j.ended_at != null, j.status === 'recording' || j.status === 'paused'])).toEqual([['walk', true, false]]); expect(t[0].n).toBeGreaterThan(10); expect(t[0].id).not.toBe(rec.journeyId);
      expect(stored).toBeNull(); expect(m.store.get().recording).toBeNull(); expect(await rows('SELECT 1 FROM points WHERE journey_id = ?', rec.journeyId)).toEqual([]); return;
    }
    expect(t[0].ended_at).toBe(now - 118_000); expect(['recording', 'paused']).not.toContain(t[0].status); // at the car, whatever was pressed
    if (what === 'followed by a walk') {
      expect(t.map((j) => [j.activity, j.status === 'recording', j.ended_at != null])).toEqual([['drive', false, true], ['walk', false, true], ['walk', true, false]]);
      expect(m.store.get().recording?.journeyId).toBe(t[2].id); expect(stored).toMatchObject({ journeyId: t[2].id }); await m.tracking.finishJourney(); return;
    }
    expect(t.map((j) => j.activity)).toEqual(['drive', 'walk']);
    if (what === 'paused and resumed') {
      expect(m.store.get().recording).toMatchObject({ journeyId: t[1].id, state: 'recording' }); expect(stored).toMatchObject({ journeyId: t[1].id, state: 'recording' }); expect(t[1].status).toBe('recording'); expect(await m.tracking.finishJourney()).toBe(t[1].id); return;
    }
    if (what === 'finished') { expect(m.store.get().recording).toBeNull(); expect(stored).toBeNull(); expect(t[1].ended_at).not.toBeNull(); }
    else { expect(m.store.get().recording).toMatchObject({ journeyId: t[1].id, state: 'paused' }); expect(stored).toMatchObject({ journeyId: t[1].id, state: 'paused' }); expect(t[1].status).toBe('paused'); await m.tracking.resumeJourney(); expect(await m.tracking.finishJourney()).toBe(t[1].id); }
    expect((await rows('SELECT COUNT(*) AS n FROM points'))[0].n).toBeGreaterThanOrEqual(sent);
  });
  test('the change by itself waits a second at most, does nothing late, and is made once there is room', async () => {
    await phone('android'); await live(600, { v: 14 }); await live(25); await live(120, { v: 1.3, spm: 108, turn: () => 1 });
    let free!: () => void, open!: () => void; const opened = new Promise<void>((r) => { open = r; }), until = new Promise<void>((r) => { free = r; });
    const other = m.db.inTransaction(async () => { open(); await until; }); await opened;
    const rec = m.store.get().recording!, t0 = performance.now(), cut = { ended: now - 118_000, from: now - 110_000 };
    expect(await m.tracking.splitTrip(rec.journeyId, cut, 'walk', { ...rec.auto!, phase: 'walking' }, null)).toBeNull(); expect(performance.now() - t0).toBeLessThan(1500);
    free(); await other; await new Promise((r) => setTimeout(r, 300)); expect(m.store.get().recording?.journeyId).toBe(rec.journeyId); expect(await trips()).toHaveLength(1);
    await live(200, { v: 1.3, spm: 108 }); expect((await trips()).map((j) => j.activity)).toEqual(['drive', 'walk']);
  });
});

describe('Finish can’t save, its save lands after all, and they drive on: all of the drive counts', () => {
  test.each([['by itself', ''], ['by hand', ''], ['by itself', 'paused'], ['by hand', 'paused'], ['by itself', 'closed'], ['by hand', 'closed']] as const)('started %s, %s in between', async (how, then) => {
    await phone('android');
    if (how === 'by hand') expect((await m.tracking.startJourney('driver')).ok).toBe(true);
    await live(539, { v: 14 }); const id = m.store.get().recording!.journeyId; expect(!!m.store.get().recording!.auto).toBe(how === 'by itself');
    // the storage answers nobody until after Finish has given up
    const db = await m.db.getDb() as any, run = db.runAsync; let free!: () => void; const until = new Promise<void>((r) => { free = r; });
    db.runAsync = async (...a: any[]) => { await until; return run.apply(db, a); };
    await expect(m.tracking.finishJourney()).rejects.toThrow(/storage/); expect(m.store.get().recording?.journeyId).toBe(id);
    free(); db.runAsync = run; await new Promise((r) => setTimeout(r, 400));
    const row = async () => (await rows('SELECT * FROM journeys WHERE id = ?', id))[0];
    if (then === 'paused') {
      await m.tracking.pauseJourney(); expect((await row()).status).toBe('paused'); now += 60_000; await m.tracking.resumeJourney(); expect((await row()).status).toBe('recording');
    }
    if (then === 'closed') { await live(9, { v: 14 }); open(); await m.auto.loadAutoTrack(); await m.tracking.restoreRecording(); expect(m.store.get().recording?.journeyId).toBe(id); }
    await live(1200, { v: 14 }); const at = now; expect(m.store.get().recording?.journeyId).toBe(id);
    expect(await m.tracking.finishJourney()).toBe(id); const j = await row(), n = (await rows(`SELECT COUNT(*) AS n FROM points WHERE journey_id = ?`, id))[0].n, own = (await rows(`SELECT COUNT(*) AS n FROM points WHERE journey_id = ? AND ${m.db.OWN}`, id))[0].n;
    expect(Math.abs(j.ended_at - at)).toBeLessThan(32_000); expect(n).toBeGreaterThan(540); expect(own).toBeGreaterThan(n - 12); expect(j.ended_at - j.started_at).toBeGreaterThan(1_650_000);
    expect(await trips()).toHaveLength(1); expect(m.store.get().recording).toBeNull(); expect(await m.db.kvGet('recording', null)).toBeNull();
  });
});

test('the app was asleep since they walked off, and is opened: the drive still ends at the car', async () => {
  await phone('ios'); await live(600, { v: 14 }); await live(20, { v: 2 }); const car = now; await live(15); await live(150, { v: 1.3, spm: 108, turn: () => 1 });
  now += 40 * 60_000; await m.auto.checkAutoIdle(); const t = await trips(); expect(Math.abs(t[0].ended_at - car)).toBeLessThan(15_000); expect(t[1]?.activity).toBe('walk');
});

test.each([[30, 1], [170, 2]] as const)('Finish %s s after walking off says how many trips it saved, and sharing until then has stopped', async (secs, n) => {
  await phone('android'); await live(600, { v: 14 }); await live(20, { v: 2 }); await live(15); await live(secs, { v: 1.3, spm: 108, turn: () => 1 });
  const over = jest.spyOn(require('../live'), 'onRecordingFinished'), id = await m.tracking.finishJourney(); expect(await trips()).toHaveLength(n);
  expect(m.tracking.finishedWithDrive(id!)).toBe(n === 2); expect(over.mock.calls.map((c) => c[0])).toEqual(n === 2 ? [true, false, false] : [true, false]); // all of it as Finish is pressed
});

describe('Finish after parking and walking off, as the map does it (services/afterFinish.ts)', () => {
  const MIN = 60_000, TWO = 'Two trips saved: your drive to where you parked, and your walk from there.';
  const parts = () => ({ after: require('../afterFinish') as typeof import('../afterFinish'), light: require('../tripLight') as typeof import('../tripLight'), work: require('../processing') as typeof import('../processing') });
  /** The road map gets here (with no roads on it: what is lit is the way gone). */
  const reception = () => { const R = require('../roadData'), { RoadNetwork } = require('../../core/roads'); jest.spyOn(R, 'ensureTiles').mockImplementation(async () => []); jest.spyOn(R, 'loadNetwork').mockImplementation(async () => new RoadNetwork()); };
  const words = () => { const said: string[] = []; m.store.subscribe(() => { const t = m.store.get().toast?.text; if (t && said[said.length - 1] !== t) said.push(t); }); return said; };
  async function finish(byHand = true) {
    require('react-native').AppState.currentState = 'active';
    await m.tracking.refreshLive(); const said = words(), line = m.store.get().live.track, walk = m.store.get().recording?.activity === 'walk', id = (await m.tracking.finishJourney())!;
    const { heardAt } = parts().light; heardAt({ t: 1, lon: 0, lat: 0, speed: 0, acc: 5 }); for (let s = 70; s >= 0; s -= 2) heardAt({ t: Date.now() - s * 1000, lon: 0, lat: 0, speed: 0, acc: 5 }); // standing still, as the map had heard (hooks/useLiveTracking.ts)
    const { after, light } = parts(), asked = jest.spyOn(light, 'lightNow'), opens = after.afterFinish(id, byHand ? { line, walk } : undefined);
    return { id, line, walk, said, asked, opens };
  }
  const parkedAndOff = async () => { await phone('android'); await live(600, { v: 14 }); await live(20, { v: 2 }); await live(15); await live(170, { v: 1.3, spm: 108, turn: () => 1 }); expect(m.store.get().recording?.activity).not.toBe('walk'); };
  /** Asking for the roads takes a few real seconds, more on a busy computer. */
  const saved = async () => { for (let i = 0; i < 400 && (await rows("SELECT 1 FROM journeys WHERE status = 'processing'")).length; i++) await new Promise((res) => setTimeout(res, 100)); await settle(); };
  const worked = async () => { await parts().work.processPending(); await saved(); };

  test('it says two trips and opens nothing; both are lit later, as one outing, and once', async () => {
    await parkedAndOff(); const f = await finish(), { light } = parts();
    expect(f.opens).toBe(false); expect(f.asked).not.toHaveBeenCalled(); expect(light.lightNow(f.id, f.line, f.walk)).toBe(true); // it would have, had it been one trip
    await saved(); expect(f.said).toEqual([TWO]); // nothing else is said over it, also with no reception
    const [d, w] = await trips(); expect([d.activity, w.activity, w.id]).toEqual(['drive', 'walk', f.id]); expect(w.status).toBe('complete');
    // no reception yet: it waits for the whole of it, however long
    expect(d.status).toBe('pending'); expect(await light.lightDue(now + 40 * MIN)).toBeNull();
    reception(); await worked(); expect((await trips()).map((j) => j.status)).toEqual(['complete', 'complete']);
    // they may be on their way back to the car
    expect(await light.lightDue(now + 5 * MIN)).toBeNull(); expect(await light.lightDue(now + 31 * MIN)).toBe(w.id);
    const t = (await light.tripLight(w.id, true))!; expect(t).toMatchObject({ ids: [d.id, w.id], name: whenName(d.started_at), wait: null, more: false }); expect(t.scene.foot).toEqual(expect.arrayContaining([false, true]));
    expect(t.says).toMatch(/ driven, .+ walked$/);
    await light.lightSeen(t); for (const later of [32, 60, 24 * 60]) expect(await light.lightDue(now + later * MIN)).toBeNull();
    expect(f.said).toEqual([TWO]);
  });
  test('back to the car and home, by itself: all three are lit once, when they are home', async () => {
    await parkedAndOff(); reception(); const f = await finish(), { light } = parts(); await saved(); expect(f.said).toEqual([TWO]);
    await live(180, { v: 1.3, spm: 108, turn: () => 1 + Math.PI }); // not begun again by hand: whatever it notices is kept
    await live(600, { v: 14, turn: () => Math.PI }); await live(420); await saved(); await worked();
    const t = await trips(), last = t[t.length - 1]; expect(last.activity).toBe('drive'); expect(t.length).toBeGreaterThanOrEqual(3); expect(m.store.get().recording).toBeNull();
    const due = await light.lightDue(now + 31 * MIN); expect(due).toBe(last.id);
    const all = (await light.tripLight(due!, true))!; expect(all.ids).toEqual(t.map((j) => j.id)); await light.lightSeen(all); expect(await light.lightDue(now + 60 * MIN)).toBeNull();
  });
  test('from a shortcut the words are the same; one trip opens its own light-up, and says so only where nothing opens', async () => {
    await parkedAndOff(); reception(); const f = await finish(false); await saved(); expect(f.opens).toBe(false); expect(f.said).toEqual([TWO]);
    for (const byHand of [true, false]) {
      await phone('android'); reception(); await live(600, { v: 14 }); await live(170); const one = await finish(byHand); await saved();
      expect(await trips()).toHaveLength(1); expect(one.opens).toBe(byHand); expect(one.said[0]).toBe(byHand ? undefined : 'Journey saved'); expect(one.said).not.toContain(TWO);
    }
  });
});

test('sitting in the car first is no part of the walk’s live distance', async () => {
  await phone('android'); await live(600, { v: 14 }); await live(5); await live(170, { off: 12, acc: 14 }); await live(200, { v: 1.3, spm: 108, turn: () => 1 }); while (m.store.get().recording?.activity !== 'walk') await live(10, { v: 1.3, spm: 108 });
  const w = m.store.get().recording!; await m.tracking.refreshLive(); const [{ n }] = await rows('SELECT COUNT(*) AS n FROM points WHERE journey_id = ? AND t >= ?', w.journeyId, w.startedAt); expect(m.store.get().live.fixes).toBe(n);
});

test('a working day of drop-offs and pick-ups, 5 to 20 minutes each, across midnight', async () => {
  const start = new Date(2026, 5, 4, 22, 40).getTime(); await phone('android', { start });
  const stops: { at: number; walk: boolean }[] = [];
  for (const [mins, walk] of [[6, true], [12, false], [20, true], [8, true], [15, false], [5.5, true]] as const) {
    await live(420, { v: 13, turn: () => stops.length }); await live(15, { v: 2 }); stops.push({ at: now, walk });
    if (walk) { await live(15); const half = ((mins * 60 - 15) / 2) | 0, far = Math.min(half, 150); await live(far, { v: 1.3, spm: 108, turn: () => 1 }); await live((half - far) * 2, { spm: 5 }); await live(far, { v: 1.3, spm: 108, turn: () => 1 + Math.PI }); } else await live(mins * 60);
  }
  await live(420, { v: 13 }); await live(420); await settle();
  const t = await trips(), drives = t.filter((j) => j.activity === 'drive'), walks = t.filter((j) => j.activity === 'walk');
  if (process.env.SAY) console.log(stops.map((s, i) => `${i} ${s.walk ? 'walk' : 'sat'} ${Math.round((s.at - start) / 1000)}`).join('; '), t.map((j) => `${j.activity} ${Math.round((j.started_at - start) / 1000)}-${Math.round((j.ended_at - start) / 1000)} ${Math.round(j.distance_m)}m ${j.steps} ${j.status}`).join('\n'));
  expect(drives).toHaveLength(7); expect(walks).toHaveLength(4);
  stops.forEach((s, i) => expect(Math.abs(drives[i].ended_at - s.at)).toBeLessThan(45_000));
});
