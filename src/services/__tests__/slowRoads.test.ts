import { m, way } from '../../core/__tests__/helpers';
import { Way } from '../../core/roads';

/** The free road servers being slow, too busy, or out of reach: nobody is left waiting, and nothing is asked for twice. Made-up streets, made-up servers. */
process.env.EXPO_PUBLIC_NAVIGATION = '1';
const STREETS: Way[] = [
  way(1, [[0, 0], [0, 600], [0, 1200]], { nodes: [1, 2, 3], nm: 'Pretend Street' }),
  way(2, [[0, 600], [800, 600]], { nodes: [2, 5], nm: 'Invented Avenue' }),
];
const answer = { elements: STREETS.map((w) => ({ type: 'way', id: w.id, nodes: w.n, tags: { highway: 'residential', name: w.nm }, geometry: w.c.map(([lon, lat]) => ({ lon, lat })) })) };
type Server = (n: number, url: string) => { after: number; status?: number; offline?: boolean };
let server: Server, asked: { url: string; q: string; at: number }[];
let routing: typeof import('../routing'), roads: typeof import('../roadData'), guidance: typeof import('../guidance');
beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask', 'performance'] });
  jest.resetModules(); require('expo-sqlite').__resetAll(); asked = [];
  jest.doMock('expo-router', () => ({ router: { push: () => {} } }));
  (globalThis as any).fetch = (url: string, o: any) => new Promise((ok, no) => {
    const s = server(asked.length, url); asked.push({ url, q: decodeURIComponent(o.body.slice(5)), at: Date.now() });
    const t = setTimeout(() => (s.offline ? no(new TypeError('Network request failed')) : ok({ ok: !s.status, status: s.status ?? 200, headers: { get: () => null }, json: async () => answer })), s.after);
    o.signal?.addEventListener('abort', () => { clearTimeout(t); no(new Error('Aborted')); });
  });
  routing = require('../routing'); roads = require('../roadData'); guidance = require('../guidance');
});
afterEach(() => { jest.useRealTimers(); });

const trip = { from: m(0, 5), to: m(790, 600) };
/** Presses the button; says what came of it, and after how many seconds. */
const press = (ms?: number) => { const t = Date.now(), r: { out?: string; s?: number; e?: any } = {}; routing.routeInTime(trip, undefined, routing.routeProvider(), undefined, ms).then((x) => { r.out = `${x.steps.length} steps`; }, (e) => { r.out = e.why; r.e = e; }).finally(() => { r.s = Math.round((Date.now() - t) / 1000); }); return r; };
const pass = async (s: number) => { for (let i = 0; i < s; i++) await jest.advanceTimersByTimeAsync(1000); };

test('slow: after a minute it says so; the answer still on its way is kept, and trying again gets the route without asking twice', async () => {
  server = () => ({ after: 80_000 });
  const a = press(); await pass(59); expect(a.out).toBeUndefined();
  await pass(2); expect(a).toMatchObject({ out: 'slow', s: 60 });
  expect(guidance.whyNoRoute(a.e, routing.routeProvider())).toBe('No route yet. The free road map is slow to answer right now.');
  const b = press(); await pass(21); expect(b.out).toBe('3 steps'); expect(asked).toHaveLength(1); // everything in one question
  const c = press(); await pass(1); expect(c.out).toBe('3 steps'); expect(asked).toHaveLength(1);
});
test('slow, and left alone: nothing more is asked for, and the next press is instant', async () => {
  server = () => ({ after: 80_000 }); press(); await pass(200); expect(asked).toHaveLength(1);
  const b = press(); await pass(1); expect(b.out).toBe('3 steps'); expect(asked).toHaveLength(1);
});
test('no answer at all: after a minute nothing new is asked for, ever, until they press', async () => {
  server = () => ({ after: 1e9 }); const a = press(); await pass(61); expect(a.out).toBe('slow'); await pass(400); expect(asked).toHaveLength(1);
});
test('504 from both: a busy server is left alone for 30 seconds, and it is said well inside the minute', async () => {
  server = () => ({ after: 1000, status: 504 });
  const a = press(); await pass(61); expect(a.out).toBe('slow'); expect(a.s).toBeLessThan(60); expect(asked).toHaveLength(4);
  for (const url of new Set(asked.map((x) => x.url))) { const at = asked.filter((x) => x.url === url).map((x) => x.at); for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeGreaterThanOrEqual(roads.REST_MS); }
});
test('pressing “Keep trying” over and over asks a busy server no more often', async () => {
  server = () => ({ after: 100, status: 429 });
  const from = Date.now(); for (let i = 0; i < 30; i++) { press(); await pass(2); }
  expect(asked.length).toBeLessThanOrEqual(2 * (Math.ceil((Date.now() - from) / roads.REST_MS) + 1));
});
test('504, then well again: trying again gets the route', async () => {
  let ill = true; server = () => (ill ? { after: 500, status: 504 } : { after: 3000 });
  const a = press(); await pass(45); expect(a.out).toBe('slow');
  ill = false; const b = press(); await pass(40); expect(b.out).toBe('3 steps');
});
test('an earlier try’s question fails while they wait again: it is asked once more', async () => {
  server = (n) => (n === 0 ? { after: 70_000, status: 504 } : { after: 2000 });
  press(); await pass(61); const b = press(); await pass(20); expect(b.out).toBe('3 steps'); expect(asked).toHaveLength(2);
});
test('no reception: said at once, in other words, and it works when it is back', async () => {
  let off = true; server = () => (off ? { after: 10, offline: true } : { after: 1000 });
  const a = press(); await pass(10); expect(a.out).toBe('offline'); expect(guidance.whyNoRoute(a.e, routing.routeProvider())).toMatch(/Check your reception/);
  off = false; const b = press(); await pass(4); expect(b.out).toBe('3 steps');
});
test('squares the map had already queued come with the one question, and nothing in the background starts meanwhile', async () => {
  server = () => ({ after: 20_000 });
  const far = roads.tilesAround(m(60_000, 60_000), 9000), near = roads.tilesAround(trip.from, 1500);
  const bg = roads.ensureTiles([...far.slice(0, 2), ...near, ...far.slice(2)], undefined, 1, false, roads.PRIORITY.background); bg.catch(() => {});
  await pass(1); expect(asked).toHaveLength(2); // two of the far ones had begun
  const a = press(); await pass(19); expect(asked).toHaveLength(3); await pass(3); expect(a.out).toBe('3 steps'); // ours, alone
  roads.cancelBackgroundDownloads(); await pass(45); expect(await roads.missingTiles(near)).toEqual([]);
});
test('a long trip keeps the part that came, says how much, and asks only for the rest', async () => {
  const r = { from: m(0, 5), to: m(0, 110_000) };
  server = (n) => ({ after: n === 0 ? 5000 : 300_000 });
  let e: any; routing.routeInTime(r, undefined, routing.routeProvider()).catch((x) => { e = x; }); await pass(62);
  expect(e.why).toBe('slow'); expect(e.got).toBeGreaterThan(0); expect(guidance.keptWords(e)).toMatch(/^\d+ of \d+ squares/);
  const first = asked.length; expect(first).toBeLessThanOrEqual(4); await pass(100);
  server = () => ({ after: 1000 }); routing.routeInTime(r, undefined, routing.routeProvider()).catch(() => {}); await pass(3);
  const box = (q: string) => [...q.matchAll(/\(([-\d.]+,[-\d.,]+)\)/g)].map((x) => x[1]), done = new Set(box(asked[0].q));
  expect(asked.slice(first, first + 2).flatMap((x) => box(x.q)).some((b) => done.has(b))).toBe(false);
});
test('the other maps apps, with the place already filled in: Apple Maps on an iPhone only, Waze never for a walk', async () => {
  const RN = require('react-native'), nav = require('../navigation') as typeof import('../navigation'), was = [RN.Platform.OS, RN.Platform.Version], opened: string[] = [], to: [number, number] = [138.5115, -34.9803];
  RN.Linking.openURL = async (u: string) => { opened.push(decodeURIComponent(u)); }; RN.Linking.canOpenURL = async () => true;
  try {
    RN.Platform.OS = 'android'; expect(nav.mapsAppsFor(to)).toEqual(['waze', 'google']); expect(nav.mapsAppsFor(to, true)).toEqual(['google']);
    RN.Platform.OS = 'ios'; RN.Platform.Version = '26.0'; expect(nav.mapsAppsFor(to)).toEqual(['waze', 'google', 'apple']);
    for (const a of nav.mapsAppsFor(to)) await nav.openIn(a, to, { name: 'Glenelg' });
    expect(opened).toHaveLength(3); for (const u of opened) expect(u).toContain('-34.980300,138.511500'); expect(opened.map((u) => new URL(u).hostname)).toEqual(['waze.com', 'www.google.com', 'maps.apple.com']);
    expect(nav.navAsk()).toBeNull();
  } finally { [RN.Platform.OS, RN.Platform.Version] = was; }
});
