import * as fs from 'fs';
import * as path from 'path';
import { LonLat, encodePolyline, haversine } from '../../core/geo';
import { NavFix, NavState, RoutePlan, asked, awayWords, newNav, planOf, rerouted, stepNav, turnWords, viewNav, wantsRoute } from '../../core/navigation';
import { routeConfig } from '../../config/routing';
import { endGuidance, guidance, onFix, startGuidance, tick } from '../guidance';
import { NoRoute, RouteProvider, believable, getRoute, providerFor, readValhalla } from '../routing';

/**
 * EVERYTHING HERE IS MADE UP: the roads, the answer (written by hand in Valhalla's format, never fetched)
 * and the GPS. It shows the rules work, not that they work in a car.
 */
const P: LonLat[] = [[138.6, -34.9], [138.6, -34.89], [138.611, -34.89], [138.611, -34.885]]; // north 1.1 km, right 1 km, left 0.56 km
const fine = (ps: LonLat[]) => ps.flatMap((p, i) => (i ? Array.from({ length: 10 }, (_, k): LonLat => [ps[i - 1][0] + ((p[0] - ps[i - 1][0]) * (k + 1)) / 10, ps[i - 1][1] + ((p[1] - ps[i - 1][1]) * (k + 1)) / 10]) : [p]));
const LINE = fine(P), KM = LINE.slice(1).reduce((d, p, i) => d + haversine(LINE[i], p), 0) / 1000;
const ANSWER = { trip: { units: 'kilometers', legs: [{ shape: encodePolyline(LINE, 6), summary: { length: KM, time: 200 }, maneuvers: [
  { type: 1, begin_shape_index: 0, street_names: ['Made-up Road'] }, { type: 7, begin_shape_index: 5, street_names: ['Made-up Road North'] },
  { type: 10, begin_shape_index: 10, street_names: ['Pretend Street'] }, { type: 26, begin_shape_index: 20, street_names: ['Invented Avenue'], roundabout_exit_count: 2 }, { type: 4, begin_shape_index: 30 },
] }] } };
const FROM = P[0], TO = P[3];
const plan = (to = TO): RoutePlan => planOf(readValhalla(ANSWER, 'made-up service', 0), to);

/** A pretend drive: a reading a second at 15 m/s, each about 5 m out. */
function drive(ps: LonLat[], t0 = 0, o: Partial<NavFix> = {}): NavFix[] {
  const out: NavFix[] = [];
  let t = t0;
  for (let i = 1; i < ps.length; i++) {
    const d = haversine(ps[i - 1], ps[i]), n = Math.max(1, Math.round(d / 15));
    const heading = (Math.atan2((ps[i][0] - ps[i - 1][0]) * Math.cos(0.61), ps[i][1] - ps[i - 1][1]) * 180) / Math.PI;
    for (let k = 1; k <= n; k++) out.push({ t: (t += 1000), lonlat: [ps[i - 1][0] + ((ps[i][0] - ps[i - 1][0]) * k) / n + (k % 2 ? 4e-5 : -4e-5), ps[i - 1][1] + ((ps[i][1] - ps[i - 1][1]) * k) / n], acc: 8, speed: 15, heading: (heading + 360) % 360, ...o });
  }
  return out;
}
const run = (p: RoutePlan, fixes: NavFix[], s: NavState = newNav()) => fixes.reduce((x, f) => stepNav(p, x, f), s);

describe('who works out routes', () => {
  test('nobody by default, and never a free demonstration server', () => {
    expect(routeConfig(undefined, undefined)).toEqual({ kind: 'none' });
    for (const u of ['https://router.project-osrm.org', 'https://valhalla1.openstreetmap.de', 'https://valhalla.openstreetmap.de/', 'https://routing.openstreetmap.de/routed-car', 'http://routes.example.com', 'https://localhost', 'https://a.example.com?key=x', '']) expect(routeConfig('valhalla', u)).toEqual({ kind: 'none' });
    expect(routeConfig('osrm', 'https://routes.example.com').kind).toBe('none');
    expect(routeConfig('valhalla', 'https://routes.example.com/')).toEqual({ kind: 'valhalla', url: 'https://routes.example.com', name: 'routes.example.com' });
    expect(providerFor({ kind: 'none' })).toBeNull();
  });
  test('with nobody chosen there is no route and nothing is asked', async () => {
    const f = ((globalThis as any).fetch = jest.fn());
    await expect(getRoute({ from: FROM, to: TO })).rejects.toMatchObject({ why: 'nobody' });
    expect(f).not.toHaveBeenCalled();
  });
  test('a Valhalla answer is read; what is sent is only two points and the direction', async () => {
    const f = ((globalThis as any).fetch = jest.fn(async () => ({ ok: true, status: 200, json: async () => ANSWER })));
    const r = await getRoute({ from: FROM, to: TO, heading: 12.3 }, undefined, providerFor(routeConfig('valhalla', 'https://routes.example.com')));
    expect(r.steps.map((s) => s.turn)).toEqual(['start', 'right', 'roundabout', 'arrive']);
    expect(r.distance).toBeCloseTo(KM * 1000, 0);
    const [url, o] = f.mock.calls[0] as any;
    expect(url).toBe('https://routes.example.com/route');
    expect(JSON.parse(o.body)).toEqual({ locations: [{ lat: -34.9, lon: 138.6, heading: 12 }, { lat: -34.885, lon: 138.611 }], costing: 'auto', units: 'kilometers' });
  });
  test('no road, no signal and nonsense are told apart; a straight line is never a route', async () => {
    const by = providerFor(routeConfig('valhalla', 'https://routes.example.com')), g = globalThis as any;
    g.fetch = async () => ({ ok: false, status: 400 }); await expect(getRoute({ from: FROM, to: TO }, undefined, by)).rejects.toMatchObject({ why: 'none' });
    g.fetch = async () => { throw new Error('x'); }; await expect(getRoute({ from: FROM, to: TO }, undefined, by)).rejects.toMatchObject({ why: 'offline' });
    const good = plan().route, direct = { ...good, line: [FROM, TO], distance: haversine(FROM, TO) };
    expect(believable(good, { from: FROM, to: TO })).toBe(true);
    expect(believable(direct, { from: FROM, to: TO })).toBe(false);
    expect(believable(good, { from: FROM, to: [139.5, -34.9] })).toBe(false);
    await expect(getRoute({ from: FROM, to: TO }, undefined, { name: 'x', route: async () => direct })).rejects.toMatchObject({ why: 'bad' });
  });
});

describe('following a made-up route with made-up GPS', () => {
  test('the next turn and the distance to it count down, then the one after', () => {
    const p = plan(), all = drive(P);
    const at = (n: number) => { const s = run(p, all.slice(0, n)); return viewNav(p, s, all[n - 1].t); };
    expect(at(10).next).toMatchObject({ turn: 'right', road: 'Pretend Street' });
    expect(at(40).toNext!).toBeLessThan(at(10).toNext! - 400);
    expect(at(85).next!.turn).toBe('roundabout');
    expect(at(85).left).toBeLessThan(at(40).left);
    expect(at(40).gps).toBe('good');
    // never off the route on the whole pretend drive, and it ends at the place
    let s = newNav(); const phases = new Set<string>();
    for (const f of all) { s = stepNav(p, s, f); phases.add(s.phase); }
    expect([...phases]).toEqual(['following', 'arrived']);
  });
  test('one wild reading is not a wrong turn; carrying straight on is', () => {
    const p = plan(), a = drive(P).slice(0, 30);
    let s = stepNav(p, run(p, a), { ...a[29], t: 31_000, lonlat: [138.61, -34.8955] });
    expect(s.phase).toBe('following');
    s = run(p, drive([P[0], P[1], [138.6, -34.88]]));
    expect(s.phase).toBe('off');
    expect(viewNav(p, s, s.fixAt!).gps).toBe('good');
  });
  test('turning around on the same road is off the route', () => {
    const p = plan(), out = drive([P[0], [138.6, -34.893]]), back = drive([[138.6, -34.893], P[0]], out[out.length - 1].t);
    expect(run(p, [...out, ...back.slice(0, 15)]).phase).toBe('off');
  });
  test('coming back to the route picks it up again further on', () => {
    const p = plan(), s0 = run(p, drive([P[0], P[1], [138.6, -34.885]]));
    expect(s0.phase).toBe('off');
    const s = run(p, drive([[138.605, -34.89], P[2]], s0.fixAt!), s0);
    expect(s.phase).toBe('following');
    expect(viewNav(p, s, s.fixAt!).next!.turn).toBe('arrive');
  });
  test('weak or missing GPS is said, and moves nothing', () => {
    const p = plan(), a = drive(P).slice(0, 30), s = run(p, a), weak = run(p, drive([[138.65, -34.95], [138.66, -34.95]], 30_000, { acc: 120 }), s);
    expect(weak.along).toBe(s.along); expect(weak.phase).toBe('following');
    expect(viewNav(p, weak, weak.fixAt!).gps).toBe('poor');
    expect(viewNav(p, s, 30_000 + 25_000)).toMatchObject({ gps: 'stale', age: 25 });
    expect(viewNav(p, newNav(), 5).gps).toBe('none');
    expect(stepNav(p, s, { ...a[5] })).toBe(s); // a late reading changes nothing
  });
  test('parked off the road before leaving is waiting, not lost', () => {
    const p = plan(), s = run(p, Array.from({ length: 20 }, (_, i) => ({ t: i * 1000, lonlat: [138.601, -34.901] as LonLat, acc: 10, speed: 0, heading: null })));
    expect(s.phase).toBe('waiting');
  });
  test('arrival is at the checked car park, and says when the road stops short of it', () => {
    const near: LonLat = [138.6112, -34.885], far: LonLat = [138.6135, -34.885];
    expect(run(plan(near), drive(P))).toMatchObject({ phase: 'arrived', short: 0 });
    const s = run(plan(far), drive(P));
    expect(s.phase).toBe('arrived'); expect(s.short).toBeGreaterThan(150);
    // passing close by the place early on a longer way round isn't arriving
    const loop = planOf({ ...plan().route, line: fine([P[0], P[1], P[2], [138.611, -34.9], [138.6005, -34.9]]) }, [138.6003, -34.8965]);
    expect(run(loop, drive([P[0], P[1]])).phase).toBe('following');
  });
  test('asking for a new way: only when off, sure and current, slower each time, and six at most', () => {
    const off = { ...newNav(), phase: 'off' as const, goodAt: 1_000_000, fixAt: 1_000_000 };
    expect(wantsRoute({ ...off, phase: 'following' }, 1_000_000)).toBe(false);
    expect(wantsRoute({ ...off, poor: true }, 1_000_000)).toBe(false);
    expect(wantsRoute(off, 1_020_000)).toBe(false); // the reading is old
    let s: NavState = off, n = 0; const times: number[] = [];
    for (let t = 1_000_000; t < 1_000_000 + 3_600_000; t += 1000) { s = { ...s, goodAt: t }; if (wantsRoute(s, t)) { s = asked(s, t); times.push(t); n++; } }
    expect(n).toBe(6);
    expect(times.slice(1).map((t, i) => (t - times[i]) / 1000)).toEqual([15, 30, 60, 120, 240]);
    expect(rerouted(s, times[5] + 1000).asks.length).toBeGreaterThan(0);
  });
  test('the words', () => {
    expect(turnWords({ turn: 'right', at: 0, road: 'Pretend Street' })).toBe('Turn right onto Pretend Street');
    expect(turnWords({ turn: 'roundabout', at: 0, exit: 2, road: 'Invented Avenue' })).toBe('At the roundabout, take exit 2 onto Invented Avenue');
    expect(turnWords({ turn: 'straight', at: 0, road: 'Made-up Road' })).toBe('Continue on Made-up Road');
    expect(awayWords(12)).toBe('Now');
  });
});

describe('a trip being followed', () => {
  const settle = () => new Promise((r) => setTimeout(r, 0));
  const L = require('expo-location');
  beforeEach(() => { L.watchPositionAsync = async () => ({ remove: () => {} }); });
  afterEach(() => endGuidance());
  const go = (by: RouteProvider | null) => startGuidance({ name: 'Made-up Falls', to: TO }, plan().route, by, 0);

  test('the buttons go while moving and come back after stopping', () => {
    go(null);
    const a = drive(P).slice(0, 10);
    for (const f of a) onFix(f, f.t);
    expect(guidance()!.moving).toBe(true);
    for (let t = 11_000; t < 30_000; t += 1000) onFix({ ...a[9], t, speed: 0 }, t);
    expect(guidance()!.moving).toBe(false);
  });
  test('off the route with no signal: the route stays, and it says so', async () => {
    const route = jest.fn(async () => { throw new NoRoute('offline'); });
    go({ name: 'x', route });
    for (const f of drive([P[0], P[1], [138.6, -34.884]])) { onFix(f, f.t); await settle(); }
    expect(route.mock.calls.length).toBeGreaterThan(0); expect(route.mock.calls.length).toBeLessThan(4);
    expect(guidance()).toMatchObject({ again: 'failed', view: { phase: 'off' } });
    expect(guidance()!.plan.route.line).toHaveLength(LINE.length);
  });
  test('a new route from where the car is replaces the old one', async () => {
    const here: LonLat = [138.6, -34.886], route = jest.fn(async (r: any) => ({ ...plan().route, line: fine([r.from, [138.6, -34.88], [138.611, -34.88], TO]), distance: haversine(r.from, [138.6, -34.88]) + 1003 + 556, steps: [] }));
    go({ name: 'x', route });
    for (const f of drive([P[0], P[1], here])) { onFix(f, f.t); await settle(); }
    expect(route).toHaveBeenCalledTimes(1);
    expect(guidance()!.view.phase).toBe('following');
  });
  test('with no service, off the route asks nobody', async () => {
    const f = ((globalThis as any).fetch = jest.fn());
    go(null);
    for (const x of drive([P[0], P[1], [138.6, -34.884]])) onFix(x, x.t);
    await settle(); tick(200_000);
    expect(f).not.toHaveBeenCalled(); expect(guidance()!.view.phase).toBe('off'); expect(guidance()!.view.gps).toBe('stale');
  });
});

describe('kept apart from everything else', () => {
  const read = (p: string) => fs.readFileSync(path.join(__dirname, '../../..', p), 'utf8');
  test('off unless a test build asks for it, and never in one for the stores', () => {
    const load = (nav?: string, store?: string) => {
      const was = { ...process.env }; delete process.env.EXPO_PUBLIC_NAVIGATION; delete process.env.EXPO_PUBLIC_STORE;
      if (nav) process.env.EXPO_PUBLIC_NAVIGATION = nav; if (store) process.env.EXPO_PUBLIC_STORE = store;
      let on = false; jest.isolateModules(() => { on = require('../../config/release').NAVIGATION; });
      process.env = was; return on;
    };
    expect([load(), load('1'), load('1', '1')]).toEqual([false, true, false]);
    const closed = /guard=\{NAVIGATION\}>([\s\S]*?)<\/Stack\.Protected>/.exec(read('src/app/_layout.tsx'))![1];
    for (const f of fs.readdirSync(path.join(__dirname, '../../app/nav'))) expect(closed).toContain(`name="nav/${f.replace('.tsx', '')}"`);
  });
  test('it never touches recording, and has no kind of notice for police or testing', () => {
    const code = ['src/services/guidance.ts', 'src/services/routing.ts', 'src/core/navigation.ts', 'src/app/nav/preview.tsx', 'src/app/nav/guide.tsx'].map(read).join('\n');
    expect(code).not.toMatch(/services\/(tracking|autoTrack|startTrip|processing)|startRecording|stopRecording/);
    expect(/RoadNotice \{ kind: ([^;]+);/.exec(code)![1]).toBe("'congestion' | 'roadworks' | 'closure' | 'hazard'");
  });
});
