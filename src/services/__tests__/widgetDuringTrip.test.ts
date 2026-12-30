/**
 * The home-screen widget is looked at when the app is NOT open. Android then runs this app's timers only while a
 * batch of positions is being handled, so nothing the widget needs may wait for a timer. Here none ever fires.
 */
const g = globalThis as any;
g.fetch = jest.fn(async () => ({ ok: false, status: 500, json: async () => ({}) }));
jest.mock('../cloud', () => ({ initCloud: async () => {}, getClient: () => null }));
const sent: any[] = [];
jest.mock('../../widgets', () => ({ widgetsDirectory: null, updateRoadWidgets: (p: any) => sent.push(p) }));
const RN = require('react-native');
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
