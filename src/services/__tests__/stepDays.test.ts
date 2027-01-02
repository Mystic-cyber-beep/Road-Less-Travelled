/** Steps all day: the switch, whose steps they are, and what happens to them. */
const mockPhone = { allowed: true, play: 'ok', on: false, asked: 0, since: Infinity, walks: [] as [number, number][], spans: [] as [number, number][] };
const mockIn = (a: number, b: number) => mockPhone.walks.reduce((n, [x, y]) => n + Math.max(0, Math.round((Math.min(b, y) - Math.max(a, x)) / 1000)), 0);
jest.mock('../../../modules/rlt-motion', () => ({
  motionAvailable: () => true, motionPermission: () => mockPhone.allowed, motionOn: () => false, startMotion: async () => 'ok', stopMotion: async () => {}, motionEventsRaw: () => '[]', appExitsRaw: () => '[]', stepWatch: () => 'ok', stepReadings: async () => [],
  // like Google's: nothing from before it was asked, and nothing at all once it is told to stop
  daySteps: async (on: boolean) => { if (mockPhone.play !== 'ok') return mockPhone.play; mockPhone.on = on; if (on) { mockPhone.asked++; mockPhone.since = Date.now(); } return 'ok'; },
  dayStepsIn: async (s: [number, number][]) => { mockPhone.spans.push(...s); return s.map(([a, b]) => (mockPhone.on ? mockIn(Math.max(a, mockPhone.since), b) : null)); },
}));
jest.mock('expo-sensors', () => ({ Pedometer: {
  isAvailableAsync: async () => true, requestPermissionsAsync: async () => ({ granted: mockPhone.allowed }), getPermissionsAsync: async () => ({ granted: mockPhone.allowed }),
  getStepCountAsync: async (a: Date, b: Date) => { mockPhone.spans.push([+a, +b]); return { steps: mockIn(+a, +b) }; }, watchStepCount: () => ({ remove() {} }),
} }), { virtual: true });
jest.mock('../cloud', () => ({ initCloud: async () => {}, getClient: () => null, signOut: async () => {}, deleteAccountRemote: async () => {} }));
jest.mock('@maplibre/maplibre-react-native', () => ({ OfflineManager: {} }), { virtual: true });
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: { addEventListener: () => () => {}, fetch: async () => ({ isConnected: false }) } }), { virtual: true });

const H = 3600_000, at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
let m: { days: typeof import('../stepDays'); steps: typeof import('../steps'); db: typeof import('../../data/db'); store: typeof import('../../state/store').store };
let clock: jest.SpyInstance;
const go = (t: number) => { clock.mockImplementation(() => t); };
const shown = async (d: number) => { const { stepWords } = require('../../core/stepDays'), x = (await m.days.stepDays())[`2026-12-${d}`]; return stepWords(x, Date.now()); };
function open(os: string) {
  jest.resetModules(); require('react-native').Platform.OS = os;
  m = { days: require('../stepDays'), steps: require('../steps'), db: require('../../data/db'), store: require('../../state/store').store };
}
beforeEach(() => {
  require('expo-sqlite').__resetAll(); clock = jest.spyOn(Date, 'now');
  Object.assign(mockPhone, { allowed: true, play: 'ok', on: false, asked: 0, since: Infinity, walks: [], spans: [] });
  go(at(20, 14)); open('android');
});
afterEach(() => clock.mockRestore());

test('off: the phone is asked for nothing. On: from then, with the app closed too, and old days stay', async () => {
  mockPhone.walks = [[at(20, 9), at(20, 10)], [at(20, 15), at(20, 16)], [at(21, 9), at(21, 10)]];
  await m.days.syncStepDays(); expect([mockPhone.asked, mockPhone.spans.length]).toEqual([0, 0]);
  expect(await m.steps.enableSteps()).toEqual({ ok: true }); expect(mockPhone.asked).toBe(1);
  go(at(20, 17)); await m.days.syncStepDays(); expect(await shown(20)).toBe('at least 3,600 steps');
  go(at(22, 8)); open('android'); await m.days.syncStepDays();
  expect([await shown(21), await shown(22), mockPhone.asked]).toEqual(['3,600 steps', '', 1]); // not asked again: that could begin its record afresh
  go(at(31, 8)); await m.days.syncStepDays(); expect(await shown(21)).toBe('3,600 steps');
});

test('somebody who counted steps on walks already has the days too, without doing anything', async () => {
  await m.db.kvSet('walk:steps', true); mockPhone.walks = [[at(21, 9), at(21, 10)]];
  await m.days.syncStepDays(); go(at(22, 9)); await m.days.syncStepDays();
  expect(await shown(21)).toBe('3,600 steps');
});

test('turned off: what is written down stays, the phone stops, and on again begins again', async () => {
  mockPhone.walks = [[at(20, 15), at(20, 16)], [at(20, 17), at(20, 18)], [at(20, 19), at(20, 20)]];
  await m.steps.enableSteps(); go(at(20, 16, 30)); await m.steps.disableSteps(); expect(mockPhone.on).toBe(false);
  go(at(20, 18, 30)); await m.days.syncStepDays(); expect(await shown(20)).toBe('at least 3,600 steps');
  await m.steps.enableSteps(); go(at(20, 21)); await m.days.syncStepDays();
  expect(await shown(20)).toBe('at least 7,200 steps');
});

test('Play services missing or too old, or the permission taken away: no number, said plainly, and it comes back', async () => {
  mockPhone.play = 'old'; mockPhone.walks = [[at(20, 15), at(20, 16)], [at(21, 9), at(21, 10)], [at(22, 9), at(22, 10)]];
  await m.steps.enableSteps(); go(at(20, 17)); expect(await m.days.stepsNote()).toMatch(/Google Play services/);
  expect(await m.days.stepDays()).toEqual({});
  mockPhone.play = 'ok'; expect(await m.days.stepsNote()).toBe('');
  go(at(21, 8)); await m.days.syncStepDays(); mockPhone.allowed = false; go(at(21, 11)); expect(await m.days.stepsNote()).toMatch(/Physical activity/);
  mockPhone.allowed = true; go(at(22, 8)); await m.days.syncStepDays(); go(at(22, 12)); await m.days.syncStepDays();
  expect([await shown(21), await shown(22)]).toEqual(['', 'at least 3,600 steps']);
});

test('Play services stopped keeping them: it is asked again, and the gap isn’t called a whole day', async () => {
  await m.steps.enableSteps(); mockPhone.on = false; mockPhone.walks = [[at(21, 9), at(21, 10)], [at(21, 15), at(21, 16)]];
  go(at(21, 12)); await m.days.syncStepDays(); expect(mockPhone.asked).toBe(2);
  go(at(21, 17)); await m.days.syncStepDays(); expect(await shown(21)).toBe('at least 3,600 steps');
});

test('iPhone: the days it still has come at once, whole ones only; then each day is kept', async () => {
  open('ios'); mockPhone.walks = [[at(12, 9), at(12, 10)], [at(18, 9), at(18, 11)], [at(20, 9), at(20, 10)]];
  await m.steps.enableSteps();
  expect([await shown(12), await shown(18), await shown(20)]).toEqual(['', '7,200 steps', '3,600 steps']);
  expect(Math.min(...mockPhone.spans.map((x) => x[0]))).toBeGreaterThanOrEqual(at(13, 14));
});

test.each(['android', 'ios'])('%s: another person signs in on the phone: nobody gets the other’s steps', async (os) => {
  open(os); m.store.set({ me: { ...m.store.get().me, id: 'ada' } });
  await m.db.kvSet('walk:steps', true); mockPhone.walks = [[at(20, 15), at(20, 16)], [at(21, 9), at(21, 10)], [at(21, 15), at(21, 16)]];
  await m.days.syncStepDays(); go(at(21, 12)); await m.days.syncStepDays(); const ada = await m.days.stepDays();
  const { changeHands } = require('../../data/accountThings'), db = await m.db.getDb();
  await changeHands(db, 'ada', 'ben'); m.store.set({ me: { ...m.store.get().me, id: 'ben' } });
  expect(await m.days.stepDays()).toEqual({});
  await m.days.syncStepDays(); go(at(21, 17)); await m.days.syncStepDays();
  expect(Object.keys(await m.days.stepDays())).toEqual(['2026-12-21']); expect(await shown(21)).toBe('at least 3,600 steps');
  await changeHands(db, 'ben', 'ada'); m.store.set({ me: { ...m.store.get().me, id: 'ada' } });
  await m.days.syncStepDays(); expect((await m.days.stepDays())['2026-12-21'].n).toBe(ada['2026-12-21'].n);
});

test.each(['android', 'ios'])('%s: in the file of one’s own things, and back from it; "Delete everything" takes them, and the phone stops', async (os) => {
  open(os); await m.steps.enableSteps(); mockPhone.walks = [[at(20, 15), at(20, 16)]]; go(at(20, 17)); await m.days.syncStepDays();
  const ex = require('../dataExport') as typeof import('../dataExport'), { data } = await ex.exportData();
  expect(Object.keys(data.stepDays)).toEqual(['2026-12-20']);
  const backup = require('fs').readFileSync(require('path').join(__dirname, '../sync.ts'), 'utf8'); expect(backup).not.toMatch(/stepDays|steps:days/);
  await ex.deleteEverything();
  expect(mockPhone.on).toBe(false); expect(await m.days.stepDays()).toEqual({}); expect(await m.steps.stepsEnabled()).toBe(false);
  // the next one to count steps on it begins then, with none of the last week's
  await m.db.newStart?.(); go(at(20, 18)); await m.steps.enableSteps(); expect(await m.days.stepDays()).toEqual({});
  await m.days.restoreStepDays(data.stepDays); expect((await m.days.stepDays())['2026-12-20'].n).toBe(data.stepDays['2026-12-20'].n);
}, 30_000);

test('what the top of Journeys is told: off, on and since when, not allowed, too old, and what they don’t want to hear again', async () => {
  const how = async () => { await m.days.syncStepDays(); const n = await m.days.stepsNow(); return [n.how, n.since]; };
  expect(await how()).toEqual(['off', null]); await m.days.quietSteps('off'); expect((await m.days.stepsNow()).quiet).toEqual(['off']);
  await m.days.tellSteps(); await m.steps.enableSteps(); expect(await how()).toEqual(['on', at(20, 14)]); expect((await m.days.stepsNow()).quiet).toEqual([]);
  mockPhone.allowed = false; expect(await how()).toEqual(['blocked', null]); mockPhone.allowed = true; go(at(20, 16)); expect(await how()).toEqual(['on', at(20, 16)]);
  await m.steps.disableSteps(); expect(await how()).toEqual(['off', null]);
  mockPhone.play = 'old'; await m.steps.enableSteps(); expect(await how()).toEqual(['old', null]); mockPhone.play = 'unavailable'; expect(await how()).toEqual(['no', null]);
});
test('switched off and on in one day with steps from before: no "since", because some of them are older', async () => {
  await m.steps.enableSteps(); mockPhone.walks = [[at(20, 15), at(20, 16)]]; go(at(20, 17)); await m.days.syncStepDays(); await m.steps.disableSteps();
  go(at(20, 18)); await m.steps.enableSteps(); expect((await m.days.stepsNow()).since).toBeNull(); expect(await shown(20)).toBe('at least 3,600 steps');
});
