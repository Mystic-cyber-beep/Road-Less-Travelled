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
jest.mock('expo-router', () => ({ router: { push: (x: any) => { mockPushed.push(x); } } }));
let mockFail = false; const mockFetched: string[][] = [];
jest.mock('../roadData', () => ({
  ...jest.requireActual('../roadData'), setRoadFocus: () => {},
  ensureTiles: async (keys: string[]) => { mockFetched.push(keys); return mockFail ? keys : []; },
  loadNetwork: async () => new (jest.requireActual('../../core/roads').RoadNetwork)(mockWays),
}));
import { endGuidance, guidance, onFix, onPhone, startGuidance } from '../guidance';
import { phoneProvider, forgetPhoneRoads } from '../phoneRoutes';
import { NoRoute, getRoute, routeProvider } from '../routing';

const settle = () => new Promise((r) => setTimeout(r, 0));
const drive = (path: LonLat[], t0: number, speed = 14): NavFix[] => {
  const out: NavFix[] = []; let t = t0;
  for (let i = 1; i < path.length; i++) { const n = Math.ceil(haversine(path[i - 1], path[i]) / speed); for (let k = 1; k <= n; k++) out.push({ t: (t += 1000), lonlat: lerp(path[i - 1], path[i], k / n), acc: 8, speed, heading: bearing(path[i - 1], path[i]) }); }
  return out;
};
beforeAll(() => setUnits('km')); afterAll(() => setUnits('auto'));
beforeEach(() => { mockFail = false; mockFetched.length = 0; forgetPhoneRoads(); (globalThis as any).fetch = jest.fn(async () => { throw new Error('nothing should be asked'); }); require('expo-location').watchPositionAsync = async () => ({ remove: () => {} }); });
afterEach(() => endGuidance());

test('the phone is the route finder when no service is named', () => { expect(routeProvider()).toBe(phoneProvider); });

test('a wrong turn with no reception: a new way by itself, telling nobody, and arrival', async () => {
  const to = m(790, 600), route = await getRoute({ from: m(0, 5), to });
  expect(route).toMatchObject({ by: 'this phone', about: ['unsealed'] });
  expect(route.steps.map((s) => s.turn)).toEqual(['start', 'right', 'arrive']);
  mockFail = true; const before = mockFetched.length;
  startGuidance({ name: 'Made-up Falls', to }, route, { now: 0 });
  expect(guidance()!.auto).toBe(true); expect(onPhone()).toBe(true);
  const lines: string[] = []; let n = 0;
  // straight past the turn, then round the loop
  for (const f of drive([m(0, 5), m(0, 1200), m(800, 1200), m(800, 640), m(798, 602)], 1000)) { onFix(f, f.t); const see = () => { if (guidance()!.lines > n) { n = guidance()!.lines; lines.push(guidance()!.line!); } }; see(); await settle(); see(); }
  expect(mockFetched).toHaveLength(before); // nothing downloaded on the way
  expect(fetch).not.toHaveBeenCalled();
  expect(lines).toContain('You’re off the route. Looking for a new way.');
  const again = lines.findIndex((x) => /^New route\./.test(x));
  expect(again).toBeGreaterThan(0); expect(lines.slice(again).join(' ')).not.toMatch(/off the route|Turn around/); // round the block, not back
  expect(guidance()!.plan.route.steps.map((x) => x.turn)).toEqual(['start', 'arrive']); // corners with no other road are bends
  expect(lines[lines.length - 1]).toBe('You’re at Made-up Falls');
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
  expect(route.walk).toBe(true); expect(route.note).toMatch(/footpaths/); expect(route.limits).toEqual([]);
  expect(route.duration).toBeCloseTo(route.distance / (4.8 / 3.6), -1);
  startGuidance({ name: 'Made-up Falls', to, walk: true }, route, { now: 0 });
  const lines: string[] = []; let n = 0;
  for (const f of drive([m(4, 5), m(4, 600), m(400, 596)], 1000, 1.4)) { onFix(f, f.t); if (guidance()!.lines > n) { n = guidance()!.lines; lines.push(guidance()!.line!); } }
  expect(lines).toEqual(['In 50 metres, turn right onto Invented Avenue.', 'Turn right onto Invented Avenue.', 'In 50 metres, you arrive.', 'You’re at Made-up Falls']);
  expect(guidance()!.moving).toBe(false); // buttons stay for someone on foot
});

test('says why when it can’t', async () => {
  const why = (r: Promise<unknown>) => r.then(() => 'ok', (e) => (e as NoRoute).why);
  expect(await why(getRoute({ from: m(0, 0), to: m(0, 70_000) }))).toBe('far');
  expect(await why(getRoute({ from: m(0, 0), to: m(0, 13_000), walk: true }))).toBe('far');
  mockFail = true; expect(await why(getRoute({ from: m(0, 0), to: m(790, 600) }))).toBe('offline');
  mockFail = false; expect(await why(getRoute({ from: m(0, 0), to: m(9000, 9000) }))).toBe('none');
});

describe('“Take me there” with directions in the app', () => {
  const nav = require('../navigation') as typeof import('../navigation');
  const RN = require('react-native'), pushed = mockPushed;
  let opened: string[];
  beforeEach(async () => { opened = []; pushed.length = 0; RN.Linking.openURL = async (u: string) => { opened.push(u); }; RN.Linking.canOpenURL = async () => true; await nav.setNavApp(null); });
  const to: LonLat = [138.5, -34.9];
  test('is offered first, remembered, and changed back in Profile', async () => {
    await nav.openDirections(to, { names: ['Made-up Falls'], arrival: 'Main car park' });
    expect(nav.navAsk()).toMatchObject({ own: true, choices: ['waze', 'google'] });
    await nav.takeMeInApp(true);
    expect(pushed[0]).toEqual({ pathname: '/nav/preview', params: { lon: '138.5', lat: '-34.9', name: 'Made-up Falls', arrival: 'Main car park' } });
    await nav.openDirections(to, { walk: true }); expect(pushed[1].params).toMatchObject({ walk: '1' }); expect(nav.navAsk()).toBeNull();
    await nav.openDirections(to, { ask: true, elsewhere: true }); expect(nav.navAsk()!.own).toBeUndefined(); nav.closeNav();
    await nav.setNavApp('google'); await nav.openDirections(to); expect(opened).toHaveLength(1); expect(pushed).toHaveLength(2);
  });
  test('Waze still works from the same question, and longer trips go to a maps app', async () => {
    await nav.openDirections(to); await nav.chooseNav('waze', true); expect(opened[0]).toMatch(/waze/);
    await nav.openDirections(to); expect(opened).toHaveLength(2); expect(pushed).toEqual([]);
    await nav.setNavApp(null); await nav.openDirections(to, { waypoints: [[138.6, -34.9]] }); expect(nav.navAsk()!.own).toBeUndefined();
  });
});
