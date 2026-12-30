import * as fs from 'node:fs';
import { performance } from 'node:perf_hooks';
import { NavFix, awayWords, planOf, turnWords } from '../../core/navigation';
import { BBox, LonLat, bearing, bboxIntersects, bboxOf, haversine, lerp } from '../../core/geo';
import { Way, parseOverpass, tileBBox } from '../../core/roads';
import { setUnits } from '../../core/units';
import { WayGraph, readRules } from '../../core/wayGraph';
import { phoneWay } from '../../core/phoneRoute';

/**
 * The phone's own route finder on real roads. Skipped unless REAL_ROADS names a file of OpenStreetMap
 * elements as the road server gives them (`out body geom`), one to a line, covering Adelaide from about
 * Salisbury to Victor Harbor. The road server itself is played by that file, so nothing is asked of it.
 * REAL_RULES may name a second file, anywhere in the world, that has turn restrictions.
 *   REAL_ROADS=/path/adelaide.ndjson npx jest services/__tests__/realRoads
 */
process.env.EXPO_PUBLIC_NAVIGATION = '1';
const FILE = process.env.REAL_ROADS, RULES = process.env.REAL_RULES, out = (s: string) => process.stdout.write(s + '\n');
const read = (f: string): any[] => fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
/** The file has no roundabout tags. Where the name says so, put back what the map has: one way, clockwise in Australia. */
const rings = (e: any) => {
  if (!/Roundabout$/.test(e.tags.name ?? '') || e.nodes[0] !== e.nodes[e.nodes.length - 1]) return e;
  const g = e.geometry, turn = g.slice(1).reduce((a: number, p: any, i: number) => a + (p.lon - g[i].lon) * (p.lat + g[i].lat), 0);
  return { ...e, tags: { ...e.tags, junction: 'roundabout', oneway: 'yes' }, ...(turn < 0 ? { nodes: [...e.nodes].reverse(), geometry: [...g].reverse() } : {}) };
};
const mockAll: { e: any; b: BBox }[] = []; let mockWays: { w: Way; b: BBox }[] = []; const mockAsked: string[] = [];
const mockHit = (a: BBox, b: BBox) => bboxIntersects(a, b);
const mockBox = (k: string) => tileBBox(k);
jest.mock('../roadData', () => ({
  ...jest.requireActual('../roadData'), setRoadFocus: () => {}, ensureTiles: async () => [], missingTiles: async () => [],
  savedWays: async (keys: string[]) => new Map(keys.map((k) => [k, mockWays.filter((x) => mockHit(x.b, mockBox(k))).map((x) => x.w)])),
  overpassRequest: async (q: string) => {
    mockAsked.push(q);
    const parts = [...q.matchAll(/way\["highway"(?:~"\^\(|=")([^)"]*)(?:\)\$)?"\](?:\[[^\]]*\])*\(([-\d.,]+)\)/g)].map((m) => { const n = m[2].split(',').map(Number); return { kinds: new Set(m[1].split('|')), b: { minLat: n[0], minLon: n[1], maxLat: n[2], maxLon: n[3] } as BBox }; });
    return { elements: mockAll.filter((x) => parts.some((p) => p.kinds.has(x.e.tags.highway) && mockHit(x.b, p.b))).map((x) => x.e) };
  },
}));
const mockBeen = new Set<string>();
jest.mock('../stats', () => ({ ...jest.requireActual('../stats'), exploredIdSet: async () => mockBeen }));
import { endGuidance, guidance, onFix, startGuidance } from '../guidance';
import { forgetPhoneRoads, junctionAhead, pickUpSpot } from '../phoneRoutes';
import { wrongWays } from '../driveCheck';
import { getRoute } from '../routing';

const P: Record<string, LonLat> = {
  city: [138.5999, -34.9285], glenelg: [138.5115, -34.9803], hahndorf: [138.8077, -35.0291], victor: [138.6215, -35.5510], salisbury: [138.6420, -34.8000],
  willunga: [138.5530, -35.2710], lofty: [138.7088, -34.9745], semaphore: [138.4810, -34.8385], henley: [138.4945, -34.9190], stirling: [138.7160, -35.0040],
};
const passes = (l: LonLat[], p: LonLat) => l.some((x) => haversine(x, p) < 700);
/** The 50 m pieces of a route's roads, as if someone had driven it. */
const drove = (line: LonLat[]) => { const on = new Set(line.map((p) => p.map((x) => x.toFixed(6)).join())); for (const { w } of mockWays) for (let i = 1; i < w.n.length; i++) { if (!on.has(w.c[i].map((x) => x.toFixed(6)).join()) || !on.has(w.c[i - 1].map((x) => x.toFixed(6)).join())) continue; const [a, b] = [w.n[i - 1], w.n[i]].sort((x, y) => x - y); for (let k = 0; k < Math.max(1, Math.ceil(haversine(w.c[i - 1], w.c[i]) / 50)); k++) mockBeen.add(`${a}-${b}-${k}`); } };
const tell = (name: string, r: any, ms: number) => out(`\n${name}: ${(r.distance / 1000).toFixed(1)} km, ${Math.round(r.duration / 60)} min, ${r.steps.length} steps, unsealed ${Math.round(r.unsealed ?? 0)} m, never been ${r.fresh == null ? '-' : (r.fresh / 1000).toFixed(1) + ' km'}, worked out in ${Math.round(ms)} ms\n  ` + r.steps.map((s: any) => `${awayWords(s.at)} ${turnWords(s)}`).join(' | '));
const go = async (name: string, a: LonLat, b: LonLat, o: object = {}) => { const t = performance.now(), r = await getRoute({ from: a, to: b, ...o }); tell(name, r, performance.now() - t); return r; };

(FILE ? describe : describe.skip)('real Adelaide roads', () => {
  beforeAll(() => {
    setUnits('km');
    for (const e of read(FILE!).map(rings)) mockAll.push({ e, b: bboxOf(e.geometry.map((g: any) => [g.lon, g.lat])) });
    mockWays = parseOverpass({ elements: mockAll.map((x) => x.e) }).map((w) => ({ w, b: bboxOf(w.c) }));
    require('expo-location').watchPositionAsync = async () => ({ remove: () => {} });
    out(`${mockAll.length} pieces of road and path, ${mockWays.length} for cars`);
  }, 300_000);
  beforeEach(() => forgetPhoneRoads());
  afterAll(() => setUnits('auto'));

  test('ordinary trips take the ordinary way', async () => {
    const g = await go('City to Glenelg', P.city, P.glenelg); expect(g.distance).toBeGreaterThan(9000); expect(g.distance).toBeLessThan(13_500);
    const h = await go('City to Hahndorf', P.city, P.hahndorf); expect(h.distance).toBeGreaterThan(24_000); expect(h.distance).toBeLessThan(34_000); expect(passes(h.line, [138.6990, -34.9960])).toBe(true); // the freeway, by Crafers
    const s = await go('Henley to Semaphore', P.henley, P.semaphore); expect(s.distance).toBeLessThan(13_000);
    const l = await go('City to Mount Lofty', P.city, P.lofty); expect(l.distance).toBeLessThan(26_000);
  }, 300_000);
  test('messy places are said simply: only what a driver has to do', async () => {
    const spots: [string, LonLat, LonLat, number, RegExp | null][] = [
      ['Henley Square and three small islands', P.henley, P.semaphore, 6, /Semaphore Road/],
      ['Britannia roundabout, Wakefield to Kensington', [138.6190, -34.9268], [138.6420, -34.9290], 7, /At the roundabout, take exit \d onto/],
      ['Britannia roundabout, Kensington to Fullarton', [138.6290, -34.9190], [138.6240, -34.9420], 9, /At the roundabout, take exit \d onto Fullarton Road/],
      ['Past the O-Bahn entry', [138.6060, -34.9205], [138.6330, -34.9010], 6, null],
      ['A Port Road crossover', [138.5560, -34.8930], [138.5620, -34.8990], 5, /Port Road/],
      ['Across Port Road and on to South Road', [138.5480, -34.8800], [138.5700, -34.9050], 11, /South Road/],
      ['Gepps Cross, north', [138.6010, -34.8600], [138.6000, -34.8350], 5, null],
      ['Gepps Cross, east', [138.5850, -34.8450], [138.6200, -34.8420], 7, /Grand Junction Road/],
      ['Hindmarsh Square by Grenfell Street', [138.6000, -34.9225], [138.6130, -34.9260], 7, /Grenfell Street/],
      ['Hindmarsh Square by Pulteney Street', [138.6060, -34.9300], [138.6080, -34.9200], 5, /Pulteney|Frome/],
    ];
    for (const [name, a, b, most, says] of spots) { const r = await go(name, a, b), w = r.steps.map((s) => turnWords(s)); expect(r.steps.length).toBeLessThanOrEqual(most); if (says) expect(w.join()).toMatch(says); }
  }, 300_000);
  test('the wishes change the way, within the extra time', async () => {
    const [a, b]: LonLat[] = [[138.4630, -35.3920], [138.6210, -35.3500]]; // Blockers Road is dirt
    const plain = await go('Myponga to Mount Compass', a, b), dirt = await go('... dirt welcome', a, b, { prefs: { dirt: true } });
    expect(dirt.unsealed ?? 0).toBeGreaterThan(plain.unsealed ?? 0); expect(dirt.duration).toBeLessThan(plain.duration * 1.6 + 120);
    const long = await go('Hahndorf to Willunga', P.hahndorf, P.willunga); drove(long.line);
    const fresh = await go('... roads never been on, after driving that', P.hahndorf, P.willunga, { prefs: { fresh: true } }); mockBeen.clear();
    expect(fresh.fresh).toBeGreaterThan(5000); expect(fresh.duration).toBeLessThan(long.duration * 1.6 + 120);
  }, 300_000);
  test('a walk uses paths', async () => { const w = await go('A walk in the city', P.city, [138.6085, -34.9155], { walk: true }); expect(w.distance).toBeLessThan(3500); }, 300_000);

  test('a simulated drive with a wrong turn: a new way, then arrival', async () => {
    const r = await getRoute({ from: P.city, to: P.glenelg });
    startGuidance({ name: 'Glenelg', to: P.glenelg }, r, { now: 0 });
    let t = 0, n = 0, routes = 1, off = 0, plan = guidance()!.plan, slow = 0; const lines: string[] = [];
    const turnAt = r.steps.filter((s) => /left|right/.test(s.turn))[2].at + 5; // drive the wrong way at the third turn: straight on
    const fix = async (at: LonLat, head: number, speed: number) => {
      const f: NavFix = { t: (t += 1000), lonlat: [at[0] + Math.sin(t) * 3e-5, at[1] + Math.cos(t * 1.7) * 3e-5], acc: 9, speed, heading: head };
      const a = performance.now(); onFix(f, t); slow = Math.max(slow, performance.now() - a);
      for (let i = 0; i < 400 && guidance()!.again === 'asking'; i++) await new Promise((x) => setTimeout(x, 5));
      const g = guidance()!; if (g.lines > n) { n = g.lines; lines.push(g.line!); } if (g.view.phase === 'off') off++; if (g.plan !== plan) { plan = g.plan; routes++; }
    };
    const follow = async (line: LonLat[], stop: () => boolean) => { let left = 0; for (let i = 1; i < line.length && !stop(); i++) { const d = haversine(line[i - 1], line[i]); for (; left < d && !stop(); left += 14) await fix(lerp(line[i - 1], line[i], left / d), bearing(line[i - 1], line[i]), 14); left -= d; } };
    await follow(r.line, () => guidance()!.nav.along >= turnAt - 5);
    // keep going the way the car was facing, along whatever road is there, until there's a new route
    const i = plan.along.findIndex((x) => x >= turnAt - 5), a = r.line[Math.max(0, i - 1)], b = r.line[i], head = bearing(a, b), before = plan;
    let at = b; for (let k = 0; k < 60 && plan === before; k++) { at = [at[0] + (Math.sin((head * Math.PI) / 180) * 14) / 91_000, at[1] + (Math.cos((head * Math.PI) / 180) * 14) / 111_000]; await fix(at, head, 14); }
    expect(plan).not.toBe(before);
    await follow(plan.route.line, () => guidance()!.view.phase === 'arrived');
    out(`\nWrong-turn drive: ${routes} routes, ${off} s off the route, slowest reading ${slow.toFixed(1)} ms\n  ` + lines.join('\n  '));
    expect(guidance()!.view.phase).toBe('arrived'); expect(routes).toBeLessThanOrEqual(3); expect(off).toBeLessThan(40);
    endGuidance();
  }, 300_000);

  test('the walkthrough finds wrong turns to take (services/driveCheck.ts)', async () => {
    const r = await getRoute({ from: P.city, to: P.glenelg }), ways = await wrongWays(planOf(r, P.glenelg));
    out(`\nWrong turns to take: ${ways.map((w) => `${Math.round(w.at)} m in, ${w.line.length} points, ends ${Math.round(Math.min(...r.line.map((x) => haversine(x, w.line[w.line.length - 1]))))} m from the route`).join('; ')}`);
    expect(ways.length).toBeGreaterThan(3); expect(haversine(ways[0].line[0], r.line[r.line.length - 1])).toBeGreaterThan(1500);
  }, 120_000);

  test('the next choice of road, and a kerb to stop at', async () => {
    const t = performance.now(), j = (await junctionAhead([138.5986, -34.9155], 0))!, ms = performance.now() - t; out(`\nNext junction (${Math.round(ms)} ms): ${JSON.stringify(j)}`); expect(j.choices.length).toBeGreaterThan(1);
    const k = await pickUpSpot([138.5995, -34.9200]); out(`Kerb: ${JSON.stringify(k)}`); expect(k!.away).toBeLessThan(200);
  }, 120_000);

  test('the longest trips: time and memory', async () => {
    const mem = () => { (globalThis as any).gc?.(); return process.memoryUsage(); };
    mockAsked.length = 0;
    const v = await go('Salisbury to Victor Harbor (first time)', P.salisbury, P.victor); out(`  requests to the road server: ${mockAsked.length} for main roads, plus the squares at the two ends`);
    expect(v.distance).toBeLessThan(120_000);
    await go('Salisbury to Victor Harbor (again)', P.salisbury, P.victor, { again: true });
    // as heavy as a trip can be: every street of the whole area, twice over, joined by one road
    const shift = 0.8, copy = mockWays.map(({ w }) => ({ ...w, id: w.id + 1e9, n: w.n.map((x) => x + 1e15), c: w.c.map(([x, y]): LonLat => [x, y + shift]) })), all = mockWays.map((x) => x.w);
    const m0 = mem(), t0 = performance.now(), g = new WayGraph([...all, ...copy]), t1 = performance.now(), m1 = mem();
    const f = phoneWay(g, P.victor, P.salisbury, {}), t2 = performance.now();
    out(`\nEvery street, two Adelaides: ${g.edges} stretches, built in ${Math.round(t1 - t0)} ms, ${(((m1.heapUsed + m1.arrayBuffers) - (m0.heapUsed + m0.arrayBuffers)) / 1e6).toFixed(0)} MB on top of the roads themselves; an 85 km search over them ${Math.round(t2 - t1)} ms`);
    expect(f).not.toBeNull();
  }, 600_000);
});

(RULES ? describe : describe.skip)('real banned turns', () => {
  test('no route breaks one', () => {
    const els = read(RULES!), rules = readRules({ elements: els }), ways = parseOverpass({ elements: els }), g = new WayGraph(ways, rules), plain = new WayGraph(ways);
    let broke = 0, kept = 0, tried = 0;
    const ends = ways.filter((_, i) => i % Math.ceil(ways.length / 40) === 0).map((w) => w.c[0]);
    const breaks = (r: ReturnType<WayGraph['find']>, on: WayGraph) => !!r && r.legs.some((l, i) => i > 0 && !g.allowed(r.legs[i - 1].d, l.d) && on.allowed(r.legs[i - 1].d, l.d));
    for (const a of ends) for (const b of ends) { if (a === b) continue; tried++; const r = g.find(a, b); if (r?.legs.some((l, i) => i > 0 && !g.allowed(r.legs[i - 1].d, l.d))) broke++; if (breaks(plain.find(a, b), plain)) kept++; }
    out(`\n${rules.turns.length} banned turns, ${tried} trips: ${broke} break one; ${kept} would have without them`);
    expect(broke).toBe(0); expect(rules.turns.length).toBeGreaterThan(0);
  }, 300_000);
});
