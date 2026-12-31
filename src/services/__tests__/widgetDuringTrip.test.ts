/**
 * The home-screen widget is looked at when the app is NOT open. Android then runs this app's timers only while a
 * batch of positions is being handled, so nothing the widget needs may wait for a timer. Here none ever fires.
 */
const g = globalThis as any;
g.fetch = jest.fn(async () => ({ ok: false, status: 500, json: async () => ({}) }));
jest.mock('../cloud', () => ({ initCloud: async () => {}, getClient: () => null }));
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: { addEventListener: () => () => {}, fetch: async () => ({ isConnected: false }) } }), { virtual: true });
const sent: any[] = [];
jest.mock('../../widgets', () => ({ widgetsDirectory: null, updateRoadWidgets: (p: any) => sent.push(p) }));
jest.setTimeout(60_000); // how long it takes is about the computer: loading this code for the first time, and drawing four maps at the end
const RN = require('react-native');
for (const m of ['../autoTrack', '../live', '../leftRight', '../processing', '../widgets']) require(m); // loaded before, not in the middle of a drive
const FS = require('expo-file-system/legacy');
const T = require('../tracking') as typeof import('../tracking');
const { store } = require('../../state/store') as typeof import('../../state/store');
const { fmtKm } = require('../../theme') as typeof import('../../theme');
const worker = process.env.JEST_WORKER_ID;
const settle = async () => { for (let i = 0; i < 60; i++) await new Promise((r) => setImmediate(r)); };
let clock = Date.now(), n = 0;
const positions = async (count: number) => {
  const locations = Array.from({ length: count }, () => ({ timestamp: (clock += 5000), coords: { latitude: 10 + ++n * 0.0006, longitude: 100, accuracy: 6, speed: 13.3, heading: 0 } }));
  await g.__tasks.get('rlt-location-recording')({ data: { locations }, error: null });
  await settle();
};
const last = () => sent[sent.length - 1];

beforeAll(() => {
  delete process.env.JEST_WORKER_ID; // under tests the widgets are otherwise never told anything
  jest.spyOn(Date, 'now').mockImplementation(() => clock);
  const real = g.setTimeout;
  jest.spyOn(g, 'setTimeout').mockImplementation(((f: any, ms: number, ...a: any[]) => (RN.AppState.currentState === 'active' ? real(f, 0, ...a) : { unref() {} })) as any);
});
afterAll(() => { process.env.JEST_WORKER_ID = worker; jest.restoreAllMocks(); });

test('with the app left, a drive’s widget keeps its distance and Stop, says Paused, and lets go when it is saved', async () => {
  RN.AppState.currentState = 'active';
  await T.startJourney('driver'); await settle(); await new Promise((r) => setTimeout(r, 0)); await settle();
  RN.AppState.currentState = 'background';
  require('../widgets').refreshWidgetsOnLeave(); await settle();
  expect(last()).toMatchObject({ mode: 'recording', status: 'Recording', action: 'Stop', actionUrl: 'roadlesstravelled://track?action=stop' });

  for (let i = 0; i < 5; i++) {
    await positions(14); // 70 seconds
    expect(store.get().live.distance).toBeGreaterThan(500 * (i + 1));
    expect(last()).toMatchObject({ mode: 'recording', action: 'Stop', headline: fmtKm(store.get().live.distance) });
  }
  await T.pauseJourney(); await settle();
  expect(last()).toMatchObject({ mode: 'recording', status: 'Paused', action: 'Stop' });
  await T.resumeJourney(); await settle();
  expect(last()).toMatchObject({ status: 'Recording' });
  await T.finishJourney(); await settle();
  expect(last()).toMatchObject({ mode: 'idle', action: 'Start' });
});

test('two updates that overlap: whichever ends last, the widget says what is true now', async () => {
  RN.AppState.currentState = 'background';
  const W = require('../widgets') as typeof import('../widgets');
  store.set({ recording: { journeyId: 'x', state: 'recording', seg: 0, startedAt: clock, role: 'driver' } });
  // the first one is held up just as it asks for the total; the trip is saved meanwhile, and the second one is quick
  const db = await (require('../../data/db') as typeof import('../../data/db')).getDb() as any, ask = db.getFirstAsync;
  let go!: () => void, waiting = false; const held = new Promise<void>((r) => { go = r; });
  db.getFirstAsync = async (q: string, ...a: any[]) => { if (/SUM\(len\)/.test(q) && !waiting) { waiting = true; await held; } return ask.call(db, q, ...a); };
  try {
    const slow = W.updateWidgets(false);
    for (let i = 0; i < 200 && !waiting; i++) await new Promise((r) => setImmediate(r));
    expect(waiting).toBe(true);
    store.set({ recording: null });
    await W.updateWidgets(false);
    expect(last()).toMatchObject({ mode: 'idle', action: 'Start' });
    go(); await slow;
    expect(last()).toMatchObject({ mode: 'idle', action: 'Start' });
  } finally { delete db.getFirstAsync; }
});

test('a saved trip lets go of Stop before the maps are drawn, not after', async () => {
  RN.AppState.currentState = 'background'; store.set({ recording: null });
  const W = require('../widgets') as typeof import('../widgets');
  sent.length = 0; let toldFirst: any = null;
  const write = jest.spyOn(FS, 'writeAsStringAsync').mockImplementation(async () => { toldFirst ??= last() ?? 'nothing'; });
  await W.updateWidgets(true);
  expect(write).toHaveBeenCalled(); write.mockRestore();
  expect(toldFirst).toMatchObject({ mode: 'idle', action: 'Start' });
});

test('reading a finished trip’s points late never gives its distance to the next trip', async () => {
  const db = await (require('../../data/db') as typeof import('../../data/db')).getDb() as any, all = db.getAllAsync;
  const id = (await db.getFirstAsync('SELECT journey_id AS id FROM points LIMIT 1')).id;
  const rec = (journeyId: string) => ({ journeyId, state: 'recording' as const, seg: 0, startedAt: clock, role: 'driver' as const });
  const fresh = { distance: 0, fixes: 0, lastFixAt: null, speed: null, fastAt: null, track: [] };
  store.set({ recording: rec(id), live: fresh });
  let go!: () => void; const held = new Promise<void>((r) => { go = r; });
  db.getAllAsync = async (...a: any[]) => { const r = await all.apply(db, a); await held; return r; };
  try { const late = T.refreshLive(); store.set({ recording: rec('next') }); go(); await late; } finally { delete db.getAllAsync; }
  expect(store.get().live.distance).toBe(0);
  store.set({ recording: null });
});
