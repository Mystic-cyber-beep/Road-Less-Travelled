/**
 * A drive couldn't be finished on a Samsung (30 Dec 2026): presses on Finish and Save were answered long after they
 * were made. With a made-up week of city driving, the home-screen widgets' maps, drawn every four minutes of a trip
 * with the app open, kept the app busy for most of a minute on a computer. Nothing here is anybody's real trip.
 */
const g = globalThis as any;
jest.setTimeout(60_000);
g.fetch = jest.fn(async () => ({ ok: false, status: 500, json: async () => ({}) }));
jest.mock('../cloud', () => ({ initCloud: async () => {}, getClient: () => null }));
const sent = jest.fn();
jest.mock('../../widgets', () => ({ widgetsDirectory: null, updateRoadWidgets: (...a: any[]) => sent(...a) }));
const noted = jest.fn();
jest.mock('../incidents', () => ({ ...jest.requireActual('../incidents'), note: (...a: any[]) => noted(...a) }));

import { tileKeyFor } from '../../core/roads';
const RN = require('react-native'), FS = require('expo-file-system/legacy');
const dbm = require('../../data/db') as typeof import('../../data/db');
const { store } = require('../../state/store') as typeof import('../../state/store');
const W = require('../widgets') as typeof import('../widgets'), P = require('../processing') as typeof import('../processing');
const at: [number, number] = [100.02, 10.02];
const trip = (o: object = {}) => ({ journeyId: 'now', state: 'recording' as const, seg: 0, startedAt: Date.now() - 480_000, role: 'driver' as const, ...o });
const turn = () => new Promise((r) => setImmediate(r));
const pictures = async () => ((await FS.readDirectoryAsync(`${FS.documentDirectory}ExpoWidgets/`).catch(() => [])) as string[]).filter((f) => f.endsWith('.png'));
const wrote = jest.spyOn(FS, 'writeAsStringAsync');
// what the phone's own answers are like: each comes in a later turn
const info = FS.getInfoAsync; let asked = 0, onAsk: (n: number) => void = () => {};
jest.spyOn(FS, 'getInfoAsync').mockImplementation(async (...a: any[]) => { await turn(); onAsk(++asked); return info(...a); });

beforeAll(async () => {
  const db = await dbm.getDb();
  const ways = Array.from({ length: 300 }, (_, i) => ({ id: i + 1, n: [i * 10, i * 10 + 1, i * 10 + 2], c: [[at[0] + i * 1e-4, at[1]], [at[0] + i * 1e-4, at[1] + 0.001], [at[0] + i * 1e-4, at[1] + 0.002]], h: 'residential', nm: 'A street', ok: 1, u: 0 }));
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) await db.runAsync('INSERT INTO road_tiles (key, fetched_at, data) VALUES (?, ?, ?)', tileKeyFor(at[0] + x * 0.05, at[1] + y * 0.05), Date.now(), JSON.stringify(ways));
  for (let i = 0; i < 400; i++) await db.runAsync("INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at) VALUES ('local', ?, ?, 0, ?, ?, ?, ?, 30, 1, 1)", `p${i}`, i, at[0] + i * 3e-4, at[1], at[0] + (i + 1) * 3e-4, at[1]);
});
beforeEach(() => { onAsk = () => {}; wrote.mockClear(); sent.mockClear(); store.set({ recording: null, live: { ...store.get().live, track: [at] } }); RN.AppState.currentState = 'active'; });
afterAll(() => { store.set({ recording: null }); });

test('during a trip no widget map is drawn, open or not, and the widgets still get the distance', async () => {
  store.set({ recording: trip() });
  for (const state of ['active', 'background']) {
    RN.AppState.currentState = state;
    await W.updateWidgets(false); await W.updateWidgets(true); await W.updateWidgets(true, true);
  }
  expect(wrote).not.toHaveBeenCalled();
  expect(sent).toHaveBeenCalledTimes(6);
  expect(sent.mock.calls[5][0]).toMatchObject({ mode: 'recording', action: 'Stop' });
});

test('with the app open they wait; on leaving they are drawn, stop when it is opened again, and carry on next time', async () => {
  await W.updateWidgets(true);
  expect(wrote).not.toHaveBeenCalled();
  RN.AppState.currentState = 'background';
  onAsk = () => { if (wrote.mock.calls.length === 1) RN.AppState.currentState = 'active'; }; // back as the second is being drawn
  await W.updateWidgets(false);
  expect(wrote).toHaveBeenCalledTimes(1);
  expect(sent.mock.calls.at(-1)![0].mapLight).toBeNull(); // no half-finished set
  onAsk = () => {}; RN.AppState.currentState = 'background';
  await W.updateWidgets(false);
  expect(wrote).toHaveBeenCalledTimes(4); // the other three, not all four again
  expect(await pictures()).toHaveLength(4);
  expect(sent.mock.calls.at(-1)![0].mapLight).toMatch(/map-light-\d+\.png$/);
});

test('one set at a time: asking again while they are drawn never starts another beside it', async () => {
  RN.AppState.currentState = 'background';
  await Promise.all([W.updateWidgets(true), ...Array.from({ length: 5 }, () => turn().then(() => W.updateWidgets(true)))]);
  expect(wrote).toHaveBeenCalledTimes(4);
  await W.updateWidgets(false); // what changed meanwhile is drawn once more
  expect(wrote).toHaveBeenCalledTimes(8);
  await W.updateWidgets(false);
  expect(wrote).toHaveBeenCalledTimes(8);
});

test('a trip starting while they are drawn stops them, and the last set stays', async () => {
  const before = await pictures();
  RN.AppState.currentState = 'background';
  const from = asked; onAsk = (n) => { if (n > from + 4) store.set({ recording: trip() }); };
  await W.updateWidgets(true);
  expect(wrote).not.toHaveBeenCalled();
  expect(await pictures()).toEqual(before);
  expect(sent.mock.calls.at(-1)![0].mapLight).toMatch(/\.png$/);
});

test('earlier trips are not worked through while one is recorded with the app open; they are afterwards', async () => {
  const db = await dbm.getDb(), state = async () => (await db.getFirstAsync<{ status: string }>("SELECT status FROM journeys WHERE id = 'old'"))!.status;
  await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, updated_at) VALUES ('old', 'local', 1, 2, 'pending', 1)");
  store.set({ recording: trip() });
  const later = jest.spyOn(g, 'setTimeout');
  await P.processPending();
  expect(await state()).toBe('pending');
  store.set({ recording: trip({ seg: 1 }) }); // still going
  expect(later.mock.calls.some((c) => c[1] === 60_000)).toBe(false);
  store.set({ recording: null });
  const due = later.mock.calls.filter((c) => c[1] === 60_000);
  later.mockRestore();
  expect(due).toHaveLength(1);
  (due[0][0] as () => void)();
  for (let i = 0; i < 200 && (await state()) === 'pending'; i++) await turn();
  expect(await state()).toBe('complete');
  // behind another app or with the screen off as well: a drive always comes first (more in processBehind.test.ts)
  await db.runAsync("UPDATE journeys SET status = 'pending' WHERE id = 'old'");
  store.set({ recording: trip() }); RN.AppState.currentState = 'background';
  await new Promise((r) => setTimeout(r, 20)); await P.processPending();
  expect(await state()).toBe('pending');
  store.set({ recording: null });
  for (let i = 0; i < 500 && (await state()) === 'pending'; i++) await turn();
  expect(await state()).toBe('complete');
});

test.each([['', 0], [' on a computer held up just after every pause is asked for', 4]])('saved squares of road are unpacked one at a time, with room for a press between%s', async (_, held) => {
  const R = require('../roadData') as typeof import('../roadData'); R.resetRoadMemory();
  const keys = (await (await dbm.getDb()).getAllAsync<{ key: string }>('SELECT key FROM road_tiles')).map((r) => r.key);
  await turn(); // from here a timer that is already due comes before the next setImmediate: counting by those, a busy computer looked like two at once
  const parse = JSON.parse, later = g.setTimeout; let unpacked = 0, unanswered = 0, most = 0;
  g.setTimeout = (...a: any[]) => { const t = later(...a), until = performance.now() + (held as number); while (performance.now() < until); return t; };
  // a press comes while each is being unpacked: it is answered before the next one begins (timers of the same length keep their order, however late)
  JSON.parse = ((t: string, ...a: any[]) => { if (t.length > 10_000) { unpacked++; most = Math.max(most, ++unanswered); later(() => { unanswered--; }, 0); } return (parse as any)(t, ...a); }) as any;
  try { expect((await R.loadNetwork(keys)).pieces.length).toBeGreaterThan(0); } finally { JSON.parse = parse; g.setTimeout = later; }
  expect([unpacked, most]).toEqual([9, 1]);
});

test('positions do not change what the map screen listens to; pausing and finishing do', () => {
  const { tripShape } = require('../../state/trip') as typeof import('../../state/trip');
  const a = tripShape({ recording: trip({ stop: { lastFixAt: 1 } }) as any });
  expect(tripShape({ recording: trip({ stop: { lastFixAt: 2 }, seg: 3 }) as any })).toBe(a);
  expect(tripShape({ recording: { ...trip(), state: 'paused' } })).not.toBe(a);
  expect(tripShape({ recording: null })).toBeNull();
});

test('a freeze at any time is noted, with what was going on', async () => {
  const worker = process.env.JEST_WORKER_ID; delete process.env.JEST_WORKER_ID;
  jest.useFakeTimers();
  try {
    const D = require('../diagnostics') as typeof import('../diagnostics');
    D.startTrace();
    jest.advanceTimersByTime(20 * 60_000);
    store.set({ recording: trip() });
    jest.advanceTimersByTime(30 * 60_000); noted.mockClear();
    const freeze = () => { jest.setSystemTime(Date.now() + 9000); jest.advanceTimersByTime(250); };
    freeze();
    expect(noted).toHaveBeenCalledWith('stall', { ms: 9000, d: 'during a trip; over 10 min after opening' });
    let end!: () => void; const job = D.during('widget maps', () => new Promise<void>((r) => { end = r; }));
    freeze(); end(); await job;
    expect(noted).toHaveBeenLastCalledWith('stall', { ms: 9000, d: 'widget maps; over 10 min after opening' });
    store.set({ recording: null }); jest.advanceTimersByTime(1000); freeze();
    expect(noted).toHaveBeenLastCalledWith('stall', { ms: 9000, d: 'using the app; over 10 min after opening' });
  } finally { jest.useRealTimers(); process.env.JEST_WORKER_ID = worker; }
});

test('a freeze says what ran in it, how often, and nothing that could tell where', async () => {
  const B = require('../busy') as typeof import('../busy'); let t = 0;
  const clock = jest.spyOn(performance, 'now').mockImplementation(() => t);
  try {
    B.busyReset();
    for (let i = 0; i < 3; i++) B.busy('map places', () => { t += 2000; B.busy('matching a trip', () => { t += 500; }); }, { waiting: 40 - i, things: 230, zoom: 8.6 });
    B.busy('new positions', () => { t += 20; });
    expect(B.busyWords(8000, 'using the app')).toBe('map places 6.0 s in 3, 40 waiting, 230 things, zoom 9; matching a trip 1.5 s in 3');
    expect(B.busyWords(30_000, 'using the app')).toMatch(/; using the app$/); // most of it was something without a name
    expect(() => B.busy('map places', () => { throw new Error('x'); })).toThrow('x'); // and its answer, or its error, is passed on
    B.busyReset(); expect(B.busyWords(8000, 'using the app')).toBe('using the app');
  } finally { clock.mockRestore(); }
});

test('a bad day of freezes never pushes out when trips were started and saved', async () => {
  const { note, incidents } = jest.requireActual('../incidents') as typeof import('../incidents');
  note('start'); note('finish-saved', { ms: 7700 });
  for (let i = 0; i < 200; i++) note('stall', { ms: 3000 + i });
  const all = await incidents();
  expect(all.filter((i) => i.e !== 'stall').map((i) => i.e)).toEqual(expect.arrayContaining(['start', 'finish-saved']));
  expect(all.filter((i) => i.e === 'stall')).toHaveLength(40);
  expect(all[all.length - 1].ms).toBe(3199);
});
