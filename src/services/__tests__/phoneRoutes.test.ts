import { m, way } from '../../core/__tests__/helpers';
import { NavFix } from '../../core/navigation';
import { LonLat, bearing, haversine, lerp } from '../../core/geo';
import { setUnits } from '../../core/units';

/** Directions with no route service at all. Made-up streets, made-up GPS; nobody has driven with it. */
process.env.EXPO_PUBLIC_NAVIGATION = '1';
const mockWays = [
  way(1, [[0, 0], [0, 600], [0, 1200]], { nodes: [1, 2, 3], nm: 'Pretend Street' }),
  way(2, [[0, 600], [800, 600]], { nodes: [2, 5], nm: 'Invented Avenue', us: 1 }),
  way(3, [[0, 1200], [800, 1200], [800, 600]], { nodes: [3, 6, 5], nm: 'Loop Road' }),
];
const mockPushed: any[] = [];
let mockOnline = true;
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: { fetch: async () => ({ isConnected: mockOnline }) } }));
jest.mock('expo-router', () => ({ router: { push: (x: any) => { mockPushed.push(x); } } }));
const mockRaw = (w: any) => ({ type: 'way', id: w.id, nodes: w.n, tags: { highway: 'residential' }, geometry: w.c.map(([lon, lat]: number[]) => ({ lon, lat })) });
let mockFail = false; const mockFetched: string[][] = [];
jest.mock('../roadData', () => ({
  ...jest.requireActual('../roadData'), setRoadFocus: () => {},
  ensureTiles: async (keys: string[]) => { mockFetched.push(keys); return mockFail ? keys : []; },
  missingTiles: async (keys: string[]) => keys.filter((k) => !mockHave.has(k)), saveTiles: async (_: unknown, keys: string[]) => { for (const k of keys) mockHave.add(k); },
  savedWays: async (keys: string[]) => new Map([[keys[0], [...mockWays]]]),
  overpassRequest: async (q: string) => { mockAsked.push(q); if (mockFail) throw new Error('no reception'); return { elements: [...(/residential/.test(q) ? mockWays.map(mockRaw) : []), ...mockRules(q)] }; },
}));
const mockAsked: string[] = [], mockHave = new Set<string>(); let mockElements: any[] = [];
const mockRules = (q: string) => mockElements.filter((e) => (e.type === 'relation' ? q.includes('restriction') : !/type"="restriction/.test(q) || q.includes('^(motorway')));
import { endGuidance, guidance, moveTo, onFix, onPhone, startGuidance } from '../guidance';
import { phoneProvider, forgetPhoneRoads, junctionAhead, keptDrive, keptRoads, pickUpSpot, streetsBeside } from '../phoneRoutes';
import { NoRoute, getRoute, routeProvider } from '../routing';

const settle = () => new Promise((r) => setTimeout(r, 0));
const drive = (path: LonLat[], t0: number, speed = 14): NavFix[] => {
  const out: NavFix[] = []; let t = t0;
  for (let i = 1; i < path.length; i++) { const n = Math.ceil(haversine(path[i - 1], path[i]) / speed); for (let k = 1; k <= n; k++) out.push({ t: (t += 1000), lonlat: lerp(path[i - 1], path[i], k / n), acc: 8, speed, heading: bearing(path[i - 1], path[i]) }); }
  return out;
};
beforeAll(() => setUnits('km')); afterAll(() => setUnits('auto'));
beforeEach(() => { mockFail = false; mockFetched.length = 0; mockAsked.length = 0; mockElements = []; forgetPhoneRoads(); (globalThis as any).fetch = jest.fn(async () => { throw new Error('nothing should be asked'); }); require('expo-location').watchPositionAsync = async () => ({ remove: () => {} }); });
afterEach(() => endGuidance());

test('the phone is the route finder when no service is named', () => { expect(routeProvider()).toBe(phoneProvider); });

test('a planned trip’s road comes only from squares already here: nothing is asked, and a route somebody is on keeps its map', async () => {
  mockHave.clear(); await (await (require('../../data/db') as typeof import('../../data/db')).getDb()).execAsync('DROP TABLE IF EXISTS nav_squares');
  const a = m(0, 5), b = m(790, 600), asked = () => [mockAsked.length, mockFetched.length];
  expect(await keptDrive(a, b)).toBeNull(); expect(asked()).toEqual([0, 0]);
  await getRoute({ from: a, to: b }); const now = asked(), map = keptRoads(), way = await keptDrive(a, b);
  expect(way!.line.length).toBeGreaterThan(2); expect(way!.distance).toBeGreaterThan(1200); expect(asked()).toEqual(now); expect(keptRoads()).toBe(map); expect(fetch).not.toHaveBeenCalled();
});

test('a wrong turn with no reception: a new way by itself, telling nobody, and arrival', async () => {
  const to = m(790, 600), route = await getRoute({ from: m(0, 5), to });
  expect(route).toMatchObject({ by: 'this phone', about: ['unsealed'] });
  expect(route.steps.map((s) => s.turn)).toEqual(['start', 'right', 'arrive']);
  mockFail = true; const before = mockFetched.length + mockAsked.length;
  startGuidance({ name: 'Made-up Falls', to }, route, { now: 0 });
  expect(guidance()!.auto).toBe(true); expect(onPhone()).toBe(true);
  const lines: string[] = []; let n = 0;
  // straight past the turn, then round the loop
  for (const f of drive([m(0, 5), m(0, 1200), m(800, 1200), m(800, 640), m(798, 602)], 1000)) { onFix(f, f.t); const see = () => { if (guidance()!.lines > n) { n = guidance()!.lines; lines.push(guidance()!.line!); } }; see(); await settle(); see(); }
  expect(mockFetched.length + mockAsked.length).toBe(before); // nothing downloaded on the way
  expect(fetch).not.toHaveBeenCalled();
  expect(lines).toContain('You’re off the route. Looking for a new way.');
  const again = lines.findIndex((x) => /^New route\./.test(x));
  expect(again).toBeGreaterThan(0); expect(lines.slice(again).join(' ')).not.toMatch(/off the route|Turn around/); // round the block, not back
  expect(guidance()!.plan.route.steps.map((x) => x.turn)).toEqual(['start', 'right', 'right', 'arrive']); // a square corner into another street is said
  expect(lines[lines.length - 1]).toBe('You’re at Made-up Falls');
});

test('somebody being picked up walks on: a new way to them, asking and fetching nothing', async () => {
  const route = await getRoute({ from: m(0, 5), to: m(790, 600) });
  startGuidance({ name: 'Someone', to: m(790, 600) }, route, { now: 0 });
  for (const f of drive([m(0, 5), m(0, 100)], 1000)) onFix(f, f.t);
  const asked = mockAsked.length, fetched = mockFetched.length;
  expect(moveTo(m(800, 610), 9000)).toBe(false); // a few steps isn't a move
  expect(moveTo(m(400, 1200), 9000)).toBe(true); await settle(); await settle();
  expect(guidance()!.trip.to).toEqual(m(400, 1200)); expect(guidance()!.plan.to).toEqual(m(400, 1200)); expect(guidance()!.plan.route.steps.map((s) => s.road)).toContain('Loop Road');
  expect([mockAsked.length, mockFetched.length]).toEqual([asked, fetched]);
});

test('nothing for it but to turn round: that is what is said', async () => {
  const to = m(-1, 100), route = await getRoute({ from: m(0, 400), to });
  startGuidance({ name: 'Made-up Falls', to }, { ...route, line: [m(0, 400), m(300, 400)], steps: [] }, { now: 0 });
  const only = mockWays.splice(1, 2); forgetPhoneRoads();
  const lines: string[] = []; let n = 0;
  for (const f of drive([m(0, 400), m(0, 560)], 1000, 8)) { onFix(f, f.t); await settle(); if (guidance()!.lines > n) { n = guidance()!.lines; lines.push(guidance()!.line!); } }
  mockWays.push(...only);
  expect(lines).toContain('New route. Turn around when it’s safe and allowed.');
});

test('a walk: walking pace, warnings close to the turn, its own words', async () => {
  const to = m(400, 600), route = await getRoute({ from: m(0, 5), to, walk: true });
  expect(route.walk).toBe(true); expect(route.note).toBeUndefined(); expect(route.limits).toEqual([]);
  expect(route.duration).toBeCloseTo(route.distance / (4.8 / 3.6), -1);
  startGuidance({ name: 'Made-up Falls', to, walk: true }, route, { now: 0 });
  const lines: string[] = []; let n = 0;
  for (const f of drive([m(4, 5), m(4, 600), m(400, 596)], 1000, 1.4)) { onFix(f, f.t); if (guidance()!.lines > n) { n = guidance()!.lines; lines.push(guidance()!.line!); } }
  expect(lines).toEqual(['Starting. Head off on Pretend Street.', 'In 50 metres, turn right onto Invented Avenue.', 'Turn right onto Invented Avenue.', 'In 50 metres, you arrive.', 'You’re at Made-up Falls']);
  expect(guidance()!.moving).toBe(false); // buttons stay for someone on foot
});

test('says why when it can’t', async () => {
  const why = (r: Promise<unknown>) => r.then(() => 'ok', (e) => (e as NoRoute).why);
  expect(await why(getRoute({ from: m(0, 0), to: m(0, 160_000) }))).toBe('far');
  expect(await why(getRoute({ from: m(0, 0), to: m(0, 13_000), walk: true }))).toBe('far');
  await wipe(); mockFail = true; expect(await why(getRoute({ from: m(0, 0), to: m(790, 600) }))).toBe('offline');
  mockFail = false; expect(await why(getRoute({ from: m(0, 0), to: m(9000, 9000) }))).toBe('none');
});

const wipe = async () => { await (await (require('../../data/db') as typeof import('../../data/db')).getDb()).execAsync('DROP TABLE IF EXISTS nav_squares'); mockHave.clear(); };
test('a banned turn is kept to, and the question about them is asked once', async () => {
  await wipe();
  mockElements = [{ type: 'relation', id: 9, tags: { type: 'restriction', restriction: 'no_right_turn' }, members: [{ type: 'way', role: 'from', ref: 1 }, { type: 'node', role: 'via', ref: 2 }, { type: 'way', role: 'to', ref: 2 }] }];
  const go = () => getRoute({ from: m(0, 5), to: m(790, 600) });
  expect((await go()).steps.map((s) => s.road)).toEqual(['Pretend Street', 'Loop Road', 'Invented Avenue', undefined]);
  const n = mockAsked.length; expect(n).toBe(1); // the streets and the banned turns, in one question
  forgetPhoneRoads(); await go(); expect(mockAsked).toHaveLength(n);
});
test('without the banned turns, it says so', async () => {
  await wipe(); await getRoute({ from: m(0, 5), to: m(790, 600) }); const have = [...mockHave];
  await wipe(); for (const k of have) mockHave.add(k); // the streets are here from looking at the map, the turns aren't
  mockFail = true; expect((await getRoute({ from: m(0, 5), to: m(790, 600) })).note).toMatch(/[Bb]anned turns/); await wipe();
});
test('footpaths are only asked for by a walk, and are used', async () => {
  await wipe();
  mockElements = [{ type: 'way', id: 50, nodes: [1, 70, 5], tags: { highway: 'path', name: 'Made-up Trail' }, geometry: [m(0, 0), m(400, 300), m(800, 600)].map(([lon, lat]) => ({ lon, lat })) }];
  await getRoute({ from: m(0, 5), to: m(790, 600) }); expect(mockAsked.some((q) => /footway/.test(q))).toBe(false);
  const w = await getRoute({ from: m(0, 5), to: m(790, 600), walk: true });
  expect(mockAsked.some((q) => /footway/.test(q))).toBe(true); expect(w.steps[0]).toMatchObject({ road: 'Made-up Trail' }); expect(w.distance).toBeLessThan(1050);
  await wipe();
});
test('a long trip asks for main roads between its ends, not every street', async () => {
  await wipe();
  await getRoute({ from: m(0, 5), to: m(0, 60_000) }).catch(() => {});
  // the big roads first; there are none in this made-up place, so then the smaller ones too: a question or two each time
  expect(mockAsked.length).toBeLessThanOrEqual(5); expect(mockAsked[0]).toMatch(/residential/); expect(mockAsked[0]).toMatch(/restriction/);
  expect((mockAsked[0].match(/residential/g) ?? []).length).toBeLessThanOrEqual(4); // every street only at the two ends
  expect(mockAsked.join()).toMatch(/"\^\(motorway\|motorway_link\|trunk\|trunk_link\|primary\|primary_link\|secondary\|secondary_link\)\$"/);
  await wipe();
});
test('once there is a way, the streets beside it are added, so a wrong turn later knows them', async () => {
  await wipe(); mockWays.push(way(80, [[0, 1200], [0, 22_000]], { nodes: [3, 81], nm: 'Long Road' }));
  const to = m(0, 21_990), r = await getRoute({ from: m(0, 5), to }); expect(mockAsked).toHaveLength(1);
  mockWays.push(way(77, [[0, 1200], [-400, 1200]], { nodes: [3, 91], nm: 'Side Street' }));
  await streetsBeside(r.line); expect(mockFetched).toHaveLength(1); expect(mockFetched[0].length).toBeLessThanOrEqual(12);
  const n = mockAsked.length; mockFail = true;
  expect((await getRoute({ from: m(-390, 1200), to, again: true })).steps[0].road).toBe('Side Street'); mockWays.splice(-2); expect(mockAsked).toHaveLength(n); await wipe();
});
test('for the other screens: the next choice of road, and where a car can stop', async () => {
  const j = (await junctionAhead(m(2, 100), 0))!;
  expect(j.away).toBeCloseTo(500, -2); expect(j.choices.map((c) => [c.turn, c.road, c.dirt, c.fresh])).toEqual([['straight', 'Pretend Street', false, 1], ['right', 'Invented Avenue', true, 1]]);
  expect(await pickUpSpot(m(30, 300))).toMatchObject({ road: 'Pretend Street' }); expect((await pickUpSpot(m(30, 300)))!.away).toBeCloseTo(30, 0);
  expect(mockFetched).toEqual([]); expect(mockAsked).toEqual([]);
});

describe('“Take me there” with directions in the app', () => {
  const nav = require('../navigation') as typeof import('../navigation');
  const RN = require('react-native'), pushed = mockPushed;
  let opened: string[];
  beforeEach(async () => { opened = []; pushed.length = 0; RN.Linking.openURL = async (u: string) => { opened.push(u); }; RN.Linking.canOpenURL = async () => true; await nav.setNavApp(null); });
  const to: LonLat = [138.5, -34.9];
  test('comes first, with nothing asked, and changed back in Profile', async () => {
    await nav.openDirections(to, { names: ['Made-up Falls'], arrival: 'Main car park' });
    expect(nav.navAsk()).toBeNull();
    expect(pushed[0]).toEqual({ pathname: '/nav/preview', params: { lon: '138.5', lat: '-34.9', name: 'Made-up Falls', arrival: 'Main car park' } });
    await nav.openDirections(to, { walk: true }); expect(pushed[1].params).toMatchObject({ walk: '1' }); expect(nav.navAsk()).toBeNull();
    await nav.openDirections(to, { ask: true, elsewhere: true }); expect(nav.navAsk()!.own).toBeUndefined(); nav.closeNav();
    await nav.setNavApp('google'); await nav.openDirections(to); expect(opened).toHaveLength(1); expect(pushed).toHaveLength(2);
  });
  test('Waze still works from the same question, stops go along in ours, and a trip from somewhere else goes to a maps app', async () => {
    await nav.openDirections(to, { ask: true }); expect(nav.navAsk()).toMatchObject({ own: true, choices: ['waze', 'google'] }); await nav.chooseNav('waze', true); expect(opened[0]).toMatch(/waze/);
    await nav.openDirections(to); expect(opened).toHaveLength(2); expect(pushed).toEqual([]);
    await nav.setNavApp(null); await nav.openDirections(to, { waypoints: [[138.6, -34.9]] }); expect(nav.navAsk()).toBeNull(); expect(pushed).toHaveLength(1);
    await nav.openDirections(to, { origin: [138.6, -34.9] }); expect(nav.navAsk()!.own).toBeUndefined(); expect(pushed).toHaveLength(1);
  });
});

test('with no connection at all it says so at once, and asks nobody', async () => {
  mockOnline = false;
  try { mockFail = false; await expect(require('../phoneRoutes').phoneProvider.route({ from: [140.5, -33.5], to: [140.52, -33.51] })).rejects.toMatchObject({ why: 'offline' }); } finally { mockOnline = true; }
  expect(mockAsked).toEqual([]); expect(mockFetched).toEqual([]);
});
