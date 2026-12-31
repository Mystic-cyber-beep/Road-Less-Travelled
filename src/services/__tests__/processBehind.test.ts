/**
 * Working a finished trip through with the app behind another. Android then runs no timers, but calls to the phone still
 * come back. Nothing may be left hanging, whenever the app is left; and a drive being recorded always comes first.
 */
const g = globalThis as any, RN = require('react-native');
const heard = new Set<(s: string) => void>();
RN.AppState.addEventListener = (_: string, f: (s: string) => void) => { heard.add(f); return { remove: () => heard.delete(f) }; };
jest.mock('expo-file-system/legacy', () => ({ documentDirectory: '/docs/', getInfoAsync: () => new Promise((r) => setImmediate(() => r({ exists: true }))) }));
jest.mock('@react-native-community/netinfo', () => ({ fetch: async () => ({ isConnected: true, isInternetReachable: true }), addEventListener: () => () => {} }));
jest.mock('../cloud', () => ({ initCloud: async () => {}, getClient: () => null }));

const real = g.setTimeout, realClear = g.clearTimeout;
let waiting: { f: () => void; ms: number }[] = [], pauses = 0, leaveAt = -1;
const go = (s: string) => { RN.AppState.currentState = s; for (const f of [...heard]) f(s); };
const leave = () => go('background');
const open = () => { go('active'); const w = waiting; waiting = []; for (const x of w) real(x.f, x.ms); };
/** In front timers run. Behind they don't, and one set in front that hasn't run yet doesn't either. */
g.setTimeout = (f: () => void, ms = 0, ...a: any[]) => {
  const x = { f: () => f(...(a as [])), ms };
  if (RN.AppState.currentState !== 'active') { waiting.push(x); return { unref() {} }; }
  if (ms === 0 && pauses++ === leaveAt) queueMicrotask(leave);
  return real(() => (RN.AppState.currentState === 'active' ? x.f() : waiting.push(x)), ms);
};
jest.setTimeout(30_000);
afterAll(() => { g.setTimeout = real; g.clearTimeout = realClear; });
const turn = (n = 1) => new Promise<void>((r) => { const f = () => (n-- > 0 ? setImmediate(f) : r()); f(); });
const within = async <T,>(p: Promise<T>, what: string): Promise<T> => { let t: any; try { return await Promise.race([p, new Promise<T>((_, no) => { t = real(() => no(new Error(`left hanging: ${what}`)), 8000); })]); } finally { realClear(t); } };
const until = async (ok: () => Promise<boolean>) => { for (let i = 0; i < 3000; i++) { if (await ok()) return true; await turn(); } return false; };

const dbm = require('../../data/db') as typeof import('../../data/db'), P = require('../processing') as typeof import('../processing');
const { store } = require('../../state/store') as typeof import('../../state/store'), geocode = require('../geocode') as typeof import('../geocode');
const roads = require('../roadData') as typeof import('../roadData'), T = require('../tracking') as typeof import('../tracking');
const { way, m } = require('../../core/__tests__/helpers') as typeof import('../../core/__tests__/helpers');
let db: any;
const LONG = 12_000; // metres of one straight made-up road, 50 m between its corners
beforeAll(async () => {
  db = await dbm.getDb(); geocode.pace.ms = 20;
  const w = Array.from({ length: LONG / 500 }, (_, k) => way(k + 1, Array.from({ length: 11 }, (_, i) => [k * 500 + i * 50, 0] as [number, number]), { nodes: Array.from({ length: 11 }, (_, i) => 1 + k * 10 + i), nm: 'Sample Road' }));
  await roads.saveTiles(w as any, roads.tilesAlongTrack(Array.from({ length: LONG / 100 + 1 }, (_, i) => m(i * 100, 0))));
  g.fetch = jest.fn(async (url: string) => ({ ok: true, status: 200, json: async () => ({ elements: [], address: { town: `Town ${/lon=([\d.]+)/.exec(url)?.[1] ?? ''}`, state: 'SA' } }), text: async () => '{"elements":[]}' }));
});
let n = 0;
/** A finished drive along the road, not worked through yet. */
async function trip(to = LONG, status = 'processing') {
  const id = `trip${++n}`, t0 = 1_700_000_000_000 + n * 1e7;
  await db.runAsync('INSERT INTO journeys (id, user_id, started_at, ended_at, status, updated_at) VALUES (?, ?, ?, ?, ?, 1)', id, store.get().me.id, t0, t0 + (to / 10) * 1000, status);
  for (let i = 0; i * 10 <= to; i++) { const p = m(i * 10, 1); await db.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed, heading) VALUES (?, 0, ?, ?, ?, 5, 10, 90)', id, t0 + i * 1000, p[1], p[0]); }
  return id;
}
const state = async (id: string) => (await db.getFirstAsync('SELECT status FROM journeys WHERE id = ?', id)).status as string;
const lit = async () => (await db.getFirstAsync('SELECT COUNT(*) AS n, TOTAL(times) AS t FROM explored')) as { n: number; t: number };
const pieces = async (id: string) => (await db.getFirstAsync('SELECT COUNT(*) AS n FROM journey_pieces WHERE journey_id = ?', id)).n as number;
const recording = (id = 'now') => ({ journeyId: id, state: 'recording', startedAt: Date.now(), role: 'driver', seg: 0, activity: 'drive' }) as any;
beforeEach(async () => { store.set({ recording: null }); if (RN.AppState.currentState !== 'active') open(); await turn(3); leaveAt = -1; geocode.forgetAnswers(); await db.execAsync('DELETE FROM explored; DELETE FROM journey_pieces; DELETE FROM journeys; DELETE FROM points'); });
afterEach(() => { leaveAt = -1; store.set({ recording: null }); if (RN.AppState.currentState !== 'active') open(); });

test('from start to finish with no timer at all, its name too', async () => {
  const id = await trip();
  leave();
  expect(await within(P.processJourney(id, { quiet: true }), 'the whole trip')).toBe('complete');
  expect((await lit()).n).toBeGreaterThan(200);
  expect((await db.getFirstAsync('SELECT title FROM journeys WHERE id = ?', id)).title).toMatch(/^Town .* to Town /);
});

test('the app left at every pause there is: it always finishes, with the same result', async () => {
  const id = await trip();
  roads.resetRoadMemory(); pauses = 0;
  await P.processJourney(id, { quiet: true });
  const all = pauses, want = await lit();
  expect(all).toBeGreaterThan(4); expect(want.n).toBeGreaterThan(200);
  let left = 0;
  for (let k = 0; k < all; k++) {
    await db.execAsync(`DELETE FROM explored; DELETE FROM journey_pieces; UPDATE journeys SET status = 'processing'`);
    roads.resetRoadMemory(); geocode.forgetAnswers(); pauses = 0; leaveAt = k;
    expect(await within(P.processJourney(id, { quiet: true }), `left at pause ${k + 1} of ${all}`)).toBe('complete');
    if (RN.AppState.currentState !== 'active') left++;
    expect(await lit()).toEqual(want);
    leaveAt = -1; if (RN.AppState.currentState !== 'active') open();
  }
  expect(left).toBeGreaterThan(4);
}, 60_000);

test('an earlier trip waits while a drive records in the background, and is worked through once that is over, with no timer', async () => {
  const id = await trip(3000, 'pending');
  leave(); store.set({ recording: recording() });
  await within(P.processPending(), 'nothing to do yet');
  store.set({ recording: { ...recording(), seg: 1 } }); await turn(50);
  expect([await state(id), (await lit()).n]).toEqual(['pending', 0]);
  store.set({ recording: null });
  expect(await until(async () => (await state(id)) === 'complete')).toBe(true);
  expect((await lit()).n).toBeGreaterThan(50);
});

test('a drive that begins while an earlier trip is being worked through: it stops with nothing half done, and starts again afterwards', async () => {
  const id = await trip();
  leave();
  const off = store.subscribe(() => { if (/^Matching/.test(store.get().processing?.message ?? '') && !store.get().recording) { off(); store.set({ recording: recording() }); } });
  await within(P.processPending(), 'stopping');
  expect([await state(id), (await lit()).n, await pieces(id)]).toEqual(['processing', 0, 0]);
  store.set({ recording: null });
  expect(await until(async () => (await state(id)) === 'complete')).toBe(true);
  expect(await pieces(id)).toBe((await lit()).n);
});

test('the trip that has just ended is not kept waiting by the next one', async () => {
  const id = await trip(3000);
  leave(); store.set({ recording: recording() });
  expect(await within(P.processJourney(id, { quiet: true }), 'the trip just saved')).toBe('complete');
});

test('left within the minute after a trip: earlier ones are started then, not when the app is next opened', async () => {
  const id = await trip(3000, 'pending');
  store.set({ recording: recording() }); await P.processPending();
  store.set({ recording: null }); await turn(20);
  expect(await state(id)).toBe('pending'); // in front the trip just saved has a minute to itself
  leave();
  expect(await until(async () => (await state(id)) === 'complete')).toBe(true);
});

test('asked for twice at once, a trip is worked through once', async () => {
  const id = await trip(3000), a = P.processJourney(id, { quiet: true });
  expect(await Promise.all([a, P.processJourney(id, { quiet: true }), P.processPending()])).toEqual(['complete', 'complete', undefined]);
  expect((await lit()).t).toBe((await lit()).n);
});

/** What is asked of the database between a transaction's beginning and its end. */
function watchDb() {
  const D = Object.getPrototypeOf(db), was = { run: D.runAsync, first: D.getFirstAsync, tx: D.withTransactionAsync }; let inside = 0, most = 0, on = false, fail = '';
  for (const [k, f] of [['runAsync', was.run], ['getFirstAsync', was.first]] as const) D[k] = async function (this: any, sql: string, ...a: any[]) { if (on) inside++; await turn(); if (fail && sql.includes(fail)) throw new Error('made to fail'); return f.call(this, sql, ...a); };
  D.withTransactionAsync = async function (this: any, fn: any) { on = true; inside = 0; try { return await was.tx.call(this, fn); } finally { on = false; most = Math.max(most, inside); } };
  return { most: () => most, failAt: (s: string) => { fail = s; }, stop: () => { D.runAsync = was.run; D.getFirstAsync = was.first; D.withTransactionAsync = was.tx; } };
}
test('colouring a long trip takes the database for a handful of questions, so a new position is stored at once', async () => {
  const id = await trip(), w = watchDb(); let slowest = 0, stored = 0, over = false;
  try {
    leave();
    const work = P.processJourney(id, { quiet: true }).finally(() => { over = true; });
    // positions of the next drive keep coming, each stored the way tracking.ts does it
    while (!over) { let turns = 0, kept = false; dbm.inTransaction(async () => { await db.runAsync("INSERT INTO points (journey_id, seg, t, lat, lon) VALUES ('now', 0, ?, 1, 1)", ++stored); }).then(() => { kept = true; }); while (!kept) { await turn(); turns++; } slowest = Math.max(slowest, turns); }
    expect(await within(work, 'colouring')).toBe('complete');
  } finally { w.stop(); }
  expect((await lit()).n).toBeGreaterThan(200);
  expect(w.most()).toBeLessThan(10);
  expect(slowest).toBeLessThan(40);
  expect((await db.getFirstAsync("SELECT COUNT(*) AS n FROM points WHERE journey_id = 'now'")).n).toBe(stored);
});

test('stopped anywhere in the colouring, none of it is left; done again it is right', async () => {
  const first = await trip(3000); await P.processJourney(first, { quiet: true });
  const before = await lit(), id = await trip(6000), w = watchDb();
  try { for (const at of ['UPDATE explored', 'INTO explored', 'INTO journey_pieces']) { w.failAt(at); await expect(P.processJourney(id, { quiet: true })).rejects.toThrow('made to fail'); expect([await lit(), await pieces(id)]).toEqual([before, 0]); } } finally { w.stop(); }
  for (let i = 0; i < 2; i++) { // a second time over changes nothing
    expect(await P.processJourney(id, { quiet: true })).toBe('complete');
    const now = await lit(), j = await db.getFirstAsync('SELECT new_m, repeat_m FROM journeys WHERE id = ?', id);
    expect(now.t).toBe(now.n + before.n); // the first half driven twice
    expect(await pieces(id)).toBe(now.n);
    expect(Math.abs(j.new_m - 3000)).toBeLessThan(60); expect(Math.abs(j.repeat_m - 3000)).toBeLessThan(60);
    expect(await db.getFirstAsync('SELECT COUNT(*) AS n FROM explored WHERE first_journey = ? AND name = ? AND unsealed = 0 AND first_at < last_at', id, 'Sample Road')).toEqual({ n: now.n - before.n });
  }
});

/** A long, quick drive on a town's grid of streets, positions far apart: the most work for its length. */
async function quickTrip(n: number) {
  const { squareWays, weekSquares, WEEK } = require('../../data/keenWeek') as typeof import('../../data/keenWeek'), id = `quick${++count}`, t0 = 1_800_000_000_000;
  for (const [x, y] of weekSquares()) await db.runAsync('INSERT OR REPLACE INTO road_tiles (key, fetched_at, data) VALUES (?, ?, ?)', `${x}_${y}`, Date.now(), JSON.stringify(squareWays(x, y)));
  await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, updated_at) VALUES (?, ?, ?, ?, 'processing', 1)", id, store.get().me.id, t0, t0 + n * 4000);
  let lat = WEEK.south + 0.01, lon = WEEK.west + 0.05, dir = 1;
  for (let i = 0; i < n; i++) { lat += (dir * 100) / 110_900; if (lat > -34.82 || lat < WEEK.south + 0.01) { dir = -dir; lon += 0.004; } await db.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed, heading) VALUES (?, 0, ?, ?, ?, 6, 25, ?)', id, t0 + i * 4000, lat, lon, dir > 0 ? 0 : 180); }
  return id;
}
let count = 0;
test('a long quick drive is worked through a moment at a time, earlier trip or just finished', async () => {
  const { worked } = require('../../core/__tests__/helpers') as typeof import('../../core/__tests__/helpers'), work: [string, () => Promise<unknown>][] = [];
  // on a phone the database works beside the app, not in its way as it does here: its time is taken off
  const D = Object.getPrototypeOf(db), was: Record<string, any> = {}; let inDb = 0;
  for (const k of ['runAsync', 'getAllAsync', 'getFirstAsync']) { const f = was[k] = D[k]; D[k] = function (this: any, ...a: any[]) { const t = worked(); try { return f.apply(this, a); } finally { inDb += worked() - t; } }; }
  const own = () => worked() - inDb;
  const longest = async (go: () => Promise<unknown>) => { let last = own(), most = 0, on = true; const look = () => { const n = own(); most = Math.max(most, n - last); last = n; if (on) setImmediate(look); }; setImmediate(look); await go(); on = false; look(); return most; };
  const id = await quickTrip(1600), again = () => db.execAsync(`DELETE FROM explored; DELETE FROM journey_pieces; UPDATE journeys SET status = 'processing'`);
  await P.processJourney(id, { quiet: true }); const want = await lit(); expect(want.n).toBeGreaterThan(1000); // everything is loaded now, as on a phone that has been open
  work.push(['just finished', () => P.processJourney(id, { quiet: true })], ['earlier', () => P.processPending()]);
  const took: Record<string, number> = {};
  try { for (const [name, go] of work) for (let k = 0; k < 2 && !(took[name] < 50); k++) { await again(); took[name] = await longest(go); expect(await lit()).toEqual(want); } } finally { Object.assign(D, was); }
  // here; a phone is about 20 times slower, so this is a second there. In one go it was 160 and more
  expect(Object.entries(took).filter(([, ms]) => ms >= 50)).toEqual([]);
}, 90_000);

test('a drive that begins in the middle of the matching stops it at once, with the trip whole and still to be done', async () => {
  const id = await quickTrip(800), M = require('../../core/matcher') as typeof import('../../core/matcher'), real = M.matchSteps; let steps = 0, after = 0;
  const spy = jest.spyOn(M, 'matchSteps').mockImplementation(function* (...a: Parameters<typeof real>) { const it = real(...a); for (;;) { const r = it.next(); if (r.done) return r.value; if (++steps === 300) store.set({ recording: recording() }); if (steps > 300) after++; yield; } } as typeof real);
  try { await within(P.processPending(), 'stopping'); } finally { spy.mockRestore(); }
  expect(steps).toBeGreaterThanOrEqual(300); expect(after).toBeLessThan(2000);
  expect([await state(id), (await lit()).n, await pieces(id), (await db.getFirstAsync('SELECT COUNT(*) AS n FROM points WHERE journey_id = ?', id)).n]).toEqual(['processing', 0, 0, 800]);
  store.set({ recording: null }); await turn(5); leave(); // (in front it would wait a minute first)
  for (const end = Date.now() + 20_000; (await state(id)) !== 'complete' && Date.now() < end;) await turn(50);
  expect(await state(id)).toBe('complete');
  expect(await pieces(id)).toBe((await lit()).n);
}, 60_000);
void T;
