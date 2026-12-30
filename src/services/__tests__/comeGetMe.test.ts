/** Come and get me on the waiting person's phone, in the preview (made-up people, public places). */
let watcher: ((l: any) => void) | null = null, connected = true, level = 0.8, lastKnown: any = null;
jest.mock('expo-location', () => ({ ...jest.requireActual('expo-location'), watchPositionAsync: async (o: any, cb: any) => { if (o.accuracy === 6) watcher = cb; return { remove: () => { if (watcher === cb) watcher = null; } }; }, getLastKnownPositionAsync: async () => lastKnown }), { virtual: true });
jest.mock('expo-battery', () => ({ getBatteryLevelAsync: async () => level, getBatteryStateAsync: async () => 1, BatteryState: { CHARGING: 2, FULL: 3 } }), { virtual: true });
jest.mock('@react-native-community/netinfo', () => ({ fetch: async () => ({ isConnected: connected }), addEventListener: () => () => {} }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } }));
import { isCome, spotOf } from '../../core/comeGetMe';
import { getDb } from '../../data/db';
import * as C from '../comeGetMe';
import * as L from '../live';
jest.mock('../roadData', () => ({ PRIORITY: { normal: 1 }, tilesForCorridor: () => [], ensureTiles: async () => {}, loadNetwork: async () => { throw new Error('no roads'); } }));

const at = (acc: number, north = 0, ago = 0) => ({ timestamp: Date.now() - ago, coords: { latitude: -34.92866 + north / 111_320, longitude: 138.59986, accuracy: acc, speed: 0, heading: null } });
const until = async (ok: () => boolean, ms = 8000) => { const t = Date.now(); while (!ok()) { if (Date.now() - t > ms) throw new Error(`waited too long: ${JSON.stringify(C.come())}`); await new Promise((r) => setTimeout(r, 25)); } };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const mine = () => L.liveState().sessions.find(isCome);
const access = () => mine()?.members.find((m) => m.me)?.access ?? null;
jest.setTimeout(40_000);
beforeAll(async () => { await getDb(); await L.loadLive(); });
beforeEach(() => { connected = true; level = 0.8; lastKnown = null; });
afterEach(async () => { await C.stopCome(); await L.refreshLiveSessions(); });

test('waits for a good fix, sends it with how exact it is, and sends a clearly better one', async () => {
  C.startCome('demo-alex', 'By the fountain');
  await until(() => !!watcher);
  watcher!(at(80)); await sleep(1500);
  expect(C.come().phase).toBe('finding'); expect(mine()).toBeUndefined();
  watcher!(at(14)); await until(() => C.come().phase === 'sent');
  expect(access()).toMatchObject({ acc: 14, note: 'By the fountain' }); expect(access()!.low).toBeUndefined();
  watcher!(at(5, 2)); await until(() => access()?.acc === 5);
  expect(spotOf(mine()!.members.find((m) => m.me)!, Date.now())).toMatchObject({ acc: 5, note: 'By the fountain' });
  await sleep(2500); await L.refreshLiveSessions();
  expect(mine()!.members.filter((m) => !m.me).map((m) => m.name)).toEqual(['Alex (made up)']);
});

test('with no signal it says it is not sent, starts nothing twice, and sends by itself when signal is back', async () => {
  connected = false;
  C.startCome('demo-sam');
  await until(() => !!watcher);
  watcher!(at(8)); await until(() => C.come().phase === 'unsent');
  expect(mine()).toBeUndefined(); expect(C.come().sent).toBeNull();
  connected = true;
  await until(() => C.come().phase === 'sent', 12_000);
  expect(L.liveState().sessions.filter(isCome)).toHaveLength(1);
  connected = false; C.setNote('Now by the steps');
  await until(() => C.come().behind); expect(C.come().phase).toBe('sent'); // they still have the earlier one
});

test('a flat battery sends the last known spot straight away, says so and says how old it was', async () => {
  level = 0.08; lastKnown = at(40, 0, 120_000);
  C.startCome('demo-sam');
  await until(() => C.come().phase === 'sent', 4000);
  expect(access()).toMatchObject({ acc: 40, low: true }); expect(access()!.age).toBeGreaterThanOrEqual(120);
});

test('stop is at once, from here or from the strip, and nothing is left', async () => {
  C.startCome('demo-sam'); await until(() => !!watcher); watcher!(at(8)); await until(() => C.come().phase === 'sent');
  await C.stopCome();
  expect(C.come().phase).toBe('idle'); expect(watcher).toBeNull(); expect(mine()).toBeUndefined();
  C.startCome('demo-sam'); await until(() => !!watcher); watcher!(at(8)); await until(() => C.come().phase === 'sent');
  await L.stopAll();
  await until(() => C.come().phase === 'idle'); await until(() => !mine()); expect(watcher).toBeNull();
});

test('after a restart it carries on; one that never had a spot is ended', async () => {
  C.startCome('demo-sam', 'By the fountain'); await until(() => !!watcher); watcher!(at(8)); await until(() => C.come().phase === 'sent');
  const x = mine()!; C.comeOver(); expect(C.come().phase).toBe('idle');
  C.carryOn(x); expect(C.come()).toMatchObject({ phase: 'sent', id: x.id, note: 'By the fountain' });
  C.comeOver();
  await L.setAccess(x.id, null); C.carryOn(mine()!);
  await until(() => !mine()); expect(C.come().phase).toBe('idle');
});

test('the photo goes with the spot and is gone when it ends', async () => {
  C.startCome('demo-sam'); await until(() => !!watcher); watcher!(at(8)); await until(() => C.come().phase === 'sent');
  const id = mine()!.id;
  C.setPhoto({ uri: 'file:///x.jpg', jpeg: '/9j/AAAA' }); await until(() => !!C.come().photo?.sent);
  expect(await L.readSpotPhoto(id)).toBe('/9j/AAAA');
  C.setPhoto(null); await sleep(50); expect(await L.readSpotPhoto(id)).toBeNull();
  await C.stopCome(); await expect(L.readSpotPhoto(id)).rejects.toThrow('live_ended');
});
