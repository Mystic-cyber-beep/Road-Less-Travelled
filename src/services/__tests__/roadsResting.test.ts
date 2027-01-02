import { m, way } from '../../core/__tests__/helpers';

/**
 * A trip that ends while the only road server is too busy: it is saved at once, and its roads are coloured by themselves once the
 * server's rest is over, also after the app was closed. Nobody asks that server sooner than it said. Made-up streets and server.
 */
process.env.EXPO_PUBLIC_STORE = '1'; // one server, as in the shops
const ROAD = way(1, Array.from({ length: 41 }, (_, i) => [i * 50, 0] as [number, number]), { nodes: Array.from({ length: 41 }, (_, i) => i + 1), nm: 'Pretend Street' });
const answer = { elements: [{ type: 'way', id: 1, nodes: ROAD.n, tags: { highway: 'residential', name: 'Pretend Street' }, geometry: ROAD.c.map(([lon, lat]) => ({ lon, lat })) }] };
const g = globalThis as any;
let asked: number[], busyUntil: number, after: string | null;
let roads: typeof import('../roadData'), P: typeof import('../processing'), store: typeof import('../../state/store').store, db: any;
/** the app opened, with whatever the phone had kept */
const open = async () => {
  jest.resetModules();
  jest.doMock('@react-native-community/netinfo', () => ({ fetch: async () => ({ isConnected: true, isInternetReachable: true }), addEventListener: () => () => {} }));
  roads = require('../roadData'); P = require('../processing'); store = require('../../state/store').store;
  (require('../geocode') as typeof import('../geocode')).pace.ms = 0;
  db = await (require('../../data/db') as typeof import('../../data/db')).getDb();
};
beforeEach(async () => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask', 'performance'] });
  asked = []; busyUntil = Infinity; after = '90';
  g.fetch = async (url: string) => {
    if (!/overpass/.test(url)) return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ address: { town: 'Sampleton', state: 'SA' } }) };
    asked.push(Date.now());
    return Date.now() < busyUntil ? { ok: false, status: 429, headers: { get: () => after } } : { ok: true, status: 200, headers: { get: () => null }, json: async () => answer };
  };
  require('expo-sqlite').__resetAll(); await open();
});
afterEach(() => { jest.clearAllTimers(); jest.useRealTimers(); });
const pass = async (s: number) => { for (let i = 0; i < s; i++) await jest.advanceTimersByTimeAsync(1000); };
/** The moments anything was asked: two squares can be on their way together, before the first answer says it is busy. */
const when = () => [...new Set(asked)];
let n = 0;
const trip = async () => {
  const id = `trip${++n}`, t0 = Date.now() - 300_000;
  await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, updated_at) VALUES (?, ?, ?, ?, 'processing', 1)", id, store.get().me.id, t0, t0 + 200_000);
  for (let i = 0; i <= 200; i++) { const p = m(i * 10, 1); await db.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed, heading) VALUES (?, 0, ?, ?, ?, 5, 10, 90)', id, t0 + i * 1000, p[1], p[0]); }
  return id;
};
const state = async (id: string) => (await db.getFirstAsync('SELECT status FROM journeys WHERE id = ?', id)).status as string;
const lit = async () => (await db.getFirstAsync('SELECT COUNT(*) AS n FROM explored')).n as number;
/** Works it through, and says how many seconds that took. */
const work = async (id: string) => { const t = Date.now(); let out: string | null = null; P.processJourney(id).then((r) => { out = r; }); for (let i = 0; i < 100 && !out; i++) await jest.advanceTimersByTimeAsync(100); return [out, (Date.now() - t) / 1000 < 2]; };

test('the trip is done with at once, and coloured by itself when the rest is over, not before', async () => {
  const id = await trip(), t = Date.now(); busyUntil = t + 80_000;
  expect(await work(id)).toEqual(['pending', true]); expect(when()).toHaveLength(1);
  await pass(85); expect([when().length, await state(id)]).toEqual([1, 'pending']);
  await pass(12); expect([await state(id), (await lit()) > 20]).toEqual(['complete', true]);
  expect(when()[1] - when()[0]).toBeGreaterThanOrEqual(90_000);
});

test('closed meanwhile: opened again during the rest nothing is asked, and it is coloured by itself afterwards', async () => {
  const id = await trip(); busyUntil = Date.now() + 80_000; await work(id); jest.clearAllTimers();
  await pass(20); await open(); P.processPending().catch(() => {}); await pass(60);
  expect([when().length, await state(id)]).toEqual([1, 'pending']);
  await pass(20); expect(await state(id)).toBe('complete'); expect(when()[1] - when()[0]).toBeGreaterThanOrEqual(90_000);
});

test('closed until long after: opening the app is enough', async () => {
  const id = await trip(); busyUntil = Date.now() + 80_000; await work(id); jest.clearAllTimers();
  await pass(200); await open(); P.processPending().catch(() => {}); await pass(5); expect(await state(id)).toBe('complete');
});

test('a trip being recorded when the rest ends comes first; the earlier one is coloured after it', async () => {
  const id = await trip(); busyUntil = Date.now() + 80_000; await work(id);
  store.set({ recording: { journeyId: 'now', state: 'recording', startedAt: Date.now(), role: 'driver', seg: 0, activity: 'drive' } as any });
  await pass(300); expect([when().length, await state(id)]).toEqual([1, 'pending']);
  store.set({ recording: null }); await pass(70); expect(await state(id)).toBe('complete');
});

test('busy for hours: asked less and less often, never sooner than it says, and coloured in the end', async () => {
  after = null; const id = await trip(), t = Date.now(); busyUntil = t + 3 * 3600_000; await work(id); await pass(3 * 3600);
  const at = when(); for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeGreaterThanOrEqual(roads.REST_MS);
  expect(at.length).toBeGreaterThan(5); expect(at.length).toBeLessThan(20);
  await pass(1000); expect(await state(id)).toBe('complete');
});

test('a rest of days, asked for by mistake: an hour at most, also after closing the app', async () => {
  for (const said of ['604800', new Date(Date.now() + 9 * 86_400_000).toUTCString()]) {
    after = said; await roads.overpassRequest('q', 40_000).catch(() => {}); expect(await roads.roadsRest()).toBeLessThanOrEqual(roads.REST_MAX); expect(await roads.roadsRest()).toBeGreaterThan(roads.REST_MAX - 60_000);
    await pass(5); await open(); expect(await roads.roadsRest()).toBeLessThanOrEqual(roads.REST_MAX); await pass(3600);
  }
  // one an earlier version kept
  await (require('../../data/db') as typeof import('../../data/db')).kvSet('roads:rests', { [Object.keys(await (require('../../data/db') as typeof import('../../data/db')).kvGet<any>('roads:rests', {}))[0]]: [Date.now(), Date.now() + 9e8] });
  await open(); expect(await roads.roadsRest()).toBeLessThanOrEqual(roads.REST_MAX);
});

test('the server is busy: a new street and a route along new roads say that, and don’t blame reception', async () => {
  const L = require('expo-location'), at = m(0, 0), where = { timestamp: Date.now(), coords: { longitude: at[0], latitude: at[1], accuracy: 5 } };
  for (const f of ['getLastKnownPositionAsync', 'getCurrentPositionAsync']) jest.spyOn(L, f).mockImplementation(async () => where); jest.spyOn(L, 'getForegroundPermissionsAsync').mockImplementation(async () => ({ granted: true, status: 'granted' }));
  const ask = async (f: () => Promise<any>) => { let r: any; f().then((x) => { r = x; }, (e) => { r = e; }); await pass(30); return r; };
  const street = () => (require('../newStreets') as typeof import('../newStreets')).newStreetsNear('walk'), route = () => (require('../exploreActions') as typeof import('../exploreActions')).explorationRoute(m(2000, 0), () => {}), surprise = () => (require('../exploreActions') as typeof import('../exploreActions')).surpriseMe(() => {}, false, () => false);
  for (let i = 0; i < 2; i++) { expect((await ask(street)).text).toBe(roads.ROADS_BUSY); expect((await ask(route)).reason).toBe(roads.ROADS_BUSY); expect((await ask(surprise)).message).toBe(roads.ROADS_BUSY); } // while it rests too
  await pass(120); g.fetch = async () => { throw new TypeError('Network request failed'); };
  expect((await ask(street)).text).toMatch(/reception/); expect((await ask(route)).reason).toMatch(/reception/); expect((await ask(surprise)).message).toBe('offline');
});

test('anything but directions says busy at once, while the server rests and when it turns busy', async () => {
  const t = Date.now(); let said = 0;
  for (let i = 0; i < 3; i++) roads.overpassRequest('q', 40_000).catch((e) => { if (e instanceof roads.RoadsBusy) said++; });
  await pass(1); expect(said).toBe(3); expect(Date.now() - t).toBeLessThan(1500);
  roads.overpassRequest('q', 40_000).catch(() => { said++; }); await pass(1); expect([said, asked.length]).toEqual([4, 3]);
});
