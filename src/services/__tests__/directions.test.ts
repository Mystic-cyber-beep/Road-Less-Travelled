import * as fs from 'fs';
import * as path from 'path';
import { LonLat, compassWord, encodePolyline, haversine } from '../../core/geo';
import { NavFix, NavState, RoutePlan, asked, awayWords, newNav, planOf, rerouted, stepNav, trueHeading, turnWords, viewNav, wantsRoute } from '../../core/navigation';
import { routeConfig } from '../../config/routing';
import { askAgain, canAsk, carryOn, clock, closedByPhone, endGuidance, guidance, leaveIt, offerAt, onFix, startGuidance, tick, unfinished, addStop } from '../guidance';
import { phoneWay } from '../../core/phoneRoute';
import { WayGraph } from '../../core/wayGraph';
import { heardNothing, nextWords, spokenAway, warnAt } from '../../core/navVoice';
import { factWords, limitWords, noticeWords, unanswered } from '../../core/navigation';
import { NoRoute, RouteProvider, believable, getRoute, providerFor, readLimits, readValhalla } from '../routing';

import { setUnits } from '../../core/units';
beforeAll(() => setUnits('km'));
afterAll(() => setUnits('auto'));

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

describe('a wrong turn is plain in a few seconds', () => {
  const p = plan(), corner = P[1], a = drive(P.slice(0, 2)), t0 = a.at(-1)!.t, s0 = run(p, a);
  /** Seconds after the corner until it says so. */
  const until = (to: LonLat, o: Partial<NavFix> = {}) => { let s = s0; for (const f of drive([corner, to], t0, o)) { s = stepNav(p, s, f); if (s.phase === 'off') return (f.t - t0) / 1000; } return null; };
  test('straight past it, or the wrong way at it', () => {
    expect(until([138.6, -34.88])).toBeLessThanOrEqual(4); // straight on
    expect(until([138.589, -34.89])).toBeLessThanOrEqual(4); // left, not right
    let s = s0; const on = drive([corner, [138.6, -34.88]], t0); for (const f of on) { s = stepNav(p, s, f); if (f.t - t0 > 4000) expect(s.phase).toBe('off'); } // and it stays off: nearer than 40 m isn't back on
  });
  test('the right way, a wide corner, a jump, or a vague or slow reading says nothing sooner', () => {
    expect(until(P[2])).toBeNull();
    expect(until([138.6, -34.88], { acc: 35 })).toBeGreaterThan(5); expect(until([138.6, -34.88], { heading: null })).toBeGreaterThan(5);
    // 18 m wide of the corner, then round it
    let s = s0; for (const f of [...drive([corner, [138.6, -34.88984]], t0), ...drive([[138.6, -34.88984], [138.604, -34.88984]], t0 + 1000)]) { s = stepNav(p, s, f); expect(s.phase).toBe('following'); }
    // two readings that jump away and back
    const b = drive([corner, P[2]], t0); s = s0; b.forEach((f, i) => { s = stepNav(p, s, i === 4 || i === 5 ? { ...f, lonlat: [f.lonlat[0], f.lonlat[1] + 0.0006 * (i - 3)], heading: 0 } : f); expect(s.phase).toBe('following'); });
  });
});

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
    expect(r.limits).toEqual([]); // the same answer has no limits in it
    expect(f).toHaveBeenCalledTimes(2);
    // the second question is only the line they gave, no new place
    expect(Object.keys(JSON.parse((f.mock.calls[1] as any)[1].body))).toEqual(['encoded_polyline', 'shape_match', 'costing', 'filters']);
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
  const go = (by: RouteProvider | null) => startGuidance({ name: 'Made-up Falls', to: TO }, plan().route, { by, auto: true, now: 0 });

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
  test('stopped in a queue, a new route is still asked for the way the car was pointing', async () => {
    const asks: any[] = [];
    go({ name: 'x', route: async (r) => { asks.push(r); throw new NoRoute('offline'); } });
    const a = drive([P[0], P[1], [138.6, -34.886]]); for (const f of a) { onFix(f, f.t); await settle(); }
    const end = a.at(-1)!; for (let t = end.t + 1000; t < end.t + 60_000; t += 1000) { onFix({ ...end, t, speed: 0, heading: null }, t); await settle(); }
    expect(asks.length).toBeGreaterThan(1);
    for (const r of asks) expect(r.heading).toEqual(expect.any(Number));
    for (const r of asks) expect(Math.min(r.heading, 360 - r.heading)).toBeLessThan(40); // north, give or take the made-up GPS
  });
  test.each([['standing still', 0], ['with a little made-up speed', 4]])('in a queue on a divided road the phone gives the wrong direction, %s: still on their own side, and never “turn around”', async (_, speed) => {
    // north on this side, south 14 m away, joined at both ends; the place is back south, so the other side would be the short way
    const road = (id: number, n: number[], c: LonLat[], ow?: 1) => ({ id, n, c, h: 'primary', nm: 'Made-up Highway', ms: 80, ow }), W = 138.6, E = 138.60015;
    const graph = new WayGraph([road(1, [1, 2], [[W, -34.9], [W, -34.87]], 1), road(2, [3, 4], [[E, -34.87], [E, -34.9]], 1), road(3, [2, 3], [[W, -34.87], [E, -34.87]]), road(4, [4, 5], [[E, -34.9], [138.611, -34.9]])], { turns: [], round: [] });
    const made: any[] = [], asks: any[] = [], back: LonLat = [138.611, -34.9];
    startGuidance({ name: 'Made-up Falls', to: back }, planOf(readValhalla(ANSWER, 'made-up service', 0), back).route, { auto: true, now: 0, by: { name: 'x', route: async (r) => { asks.push(r); made.push(phoneWay(graph, r.from, r.to, { heading: r.heading })); throw new NoRoute('offline'); } } });
    const a = drive([P[0], P[1], [138.6, -34.886]]); for (const f of a) { onFix(f, f.t); await settle(); }
    const end = a.at(-1)!, was = asks.length; for (let t = end.t + 1000; t < end.t + 90_000; t += 1000) { onFix({ ...end, t, lonlat: [end.lonlat[0], end.lonlat[1] + (t % 3000 ? 1e-5 : 0)], speed, heading: 180 }, t); await settle(); }
    expect(asks.length).toBeGreaterThan(was);
    for (const w of made) { expect(w.steps[0].turn).toBe('start'); expect(w.line[1][1]).toBeGreaterThan(w.line[0][1]); expect(w.distance).toBeGreaterThan(4500); }
  });
  test('with no service, off the route asks nobody', async () => {
    const f = ((globalThis as any).fetch = jest.fn());
    go(null);
    for (const x of drive([P[0], P[1], [138.6, -34.884]])) onFix(x, x.t);
    await settle(); tick(200_000);
    expect(f).not.toHaveBeenCalled(); expect(guidance()!.view.phase).toBe('off'); expect(guidance()!.view.gps).toBe('stale');
  });
});

describe('no reception on the way', () => {
  const settle = () => new Promise((r) => setTimeout(r, 0));
  const L = require('expo-location');
  beforeEach(() => { L.watchPositionAsync = async () => ({ remove: () => {} }); });
  afterEach(() => endGuidance());
  const lost: LonLat = [138.6, -34.8895];
  const away = (t: number): NavFix => ({ t, lonlat: [138.6, -34.886], acc: 8, speed: 0, heading: null });
  const begin = (o: Parameters<typeof startGuidance>[2]) => { startGuidance({ name: 'Made-up Falls', to: TO }, plan().route, { now: 0, ...o }); for (const f of drive([P[0], P[1], [138.6, -34.886]])) onFix(f, f.t); };

  test('on the route it goes on with no connection at all: turns, distance and arrival', async () => {
    const f = ((globalThis as any).fetch = jest.fn(async () => { throw new Error('offline'); }));
    startGuidance({ name: 'Made-up Falls', to: TO }, plan().route, { by: { name: 'x', route: async () => { throw new NoRoute('offline'); } }, auto: true, now: 0 });
    const lines: string[] = []; let n = 0;
    for (const x of drive(P)) { onFix(x, x.t); await settle(); if (guidance()!.lines > n) { n = guidance()!.lines; lines.push(guidance()!.line!); } }
    expect(f).not.toHaveBeenCalled();
    expect(guidance()!.view.phase).toBe('arrived');
    expect(lines).toEqual([
      'Starting. Head off on Made-up Road.',
      'In 800 metres, turn right onto Pretend Street.', 'In 300 metres, turn right onto Pretend Street.', 'Turn right onto Pretend Street.',
      'In 800 metres, at the roundabout, take exit 2 onto Invented Avenue.', 'In 350 metres, at the roundabout, take exit 2 onto Invented Avenue.', 'At the roundabout, take exit 2 onto Invented Avenue.',
      'In 300 metres, you arrive.', 'You’re at Made-up Falls',
    ]);
  });
  test('off the route with none for an hour: it keeps trying, further apart, says so once, and works when it comes back', async () => {
    let up = false; const asks: number[] = []; let now = 0;
    const by: RouteProvider = { name: 'x', route: async (r) => { asks.push(now); if (!up) throw new NoRoute('offline'); return { ...plan().route, line: fine([r.from, [138.6, -34.88], [138.611, -34.88], TO]), distance: haversine(r.from, [138.6, -34.88]) + 1003 + 556, steps: [] }; } };
    begin({ by, auto: true }); await settle();
    const at = guidance()!.nav.fixAt!; asks.length = 0;
    const said = new Set<string>();
    for (now = at + 1000; now < at + 3_600_000; now += 1000) { onFix(away(now), now); if (asking() ) await settle(); said.add(guidance()!.line!); }
    expect(guidance()).toMatchObject({ again: 'failed', offline: true });
    expect(asks.length).toBeGreaterThan(10); expect(asks.length).toBeLessThan(20);
    expect(asks[asks.length - 1] - asks[asks.length - 2]).toBeGreaterThanOrEqual(300_000);
    expect([...said].filter((x) => /No reception/.test(x))).toHaveLength(1);
    up = true;
    for (const end = now + 400_000; now < end && guidance()!.view.phase === 'off'; now += 1000) { onFix(away(now), now); await settle(); }
    expect(guidance()!.view.phase).toBe('following');
    expect(guidance()!.line).toMatch(/^New route\./);
  });
  const asking = () => guidance()!.again === 'asking';
  test('without a yes before leaving, nobody is told where the car is until the button', async () => {
    const route = jest.fn(async (r: any) => ({ ...plan().route, line: fine([r.from, [138.6, -34.88], [138.611, -34.88], TO]), distance: haversine(r.from, [138.6, -34.88]) + 1003 + 556, steps: [] }));
    begin({ by: { name: 'x', route } }); await settle();
    const at = guidance()!.nav.fixAt!;
    expect(guidance()!.view.phase).toBe('off'); expect(route).not.toHaveBeenCalled();
    expect(guidance()!.line).toBe('You’re off the route. It’s still on the map.');
    expect(canAsk(guidance()!, at + 120_000)).toBe(false); // the position is old
    expect(canAsk(guidance()!, at)).toBe(true);
    askAgain(at); await settle();
    expect(route).toHaveBeenCalledTimes(1);
    expect(guidance()!.view.phase).toBe('following');
  });
  test('finding the old road again by itself says so, and isn’t called a new route', async () => {
    begin({ by: null });
    const t = guidance()!.nav.fixAt!;
    const said: string[] = [];
    for (const f of drive([[138.605, -34.89], [138.608, -34.89]], t)) { onFix(f, f.t); said.push(guidance()!.line!); }
    expect(guidance()!.view.phase).toBe('following');
    expect(said.some((x) => /^Back on the route\./.test(x))).toBe(true); expect(said.join()).not.toMatch(/New route/);
  });
  test('a try with no connection doesn’t use one up', () => {
    const s = unanswered(asked({ ...newNav(), phase: 'off', goodAt: 0 }, 0), 0);
    expect(s).toMatchObject({ asks: [], missed: 1, retryAt: 15_000 });
    expect(wantsRoute({ ...s, goodAt: 14_000 }, 14_000)).toBe(false); expect(wantsRoute({ ...s, goodAt: 15_000 }, 15_000)).toBe(true);
  });
});

/**
 * GPS in the form this app records it (seg, t, lat, lon, acc, speed: core/tripStory.ts), still made up:
 * uneven gaps, a wait at lights with the position wandering, a tunnel, and a vague stretch.
 */
describe('a made-up drive in the recorder’s own format', () => {
  const t0 = Date.UTC(2026, 11, 30, 1);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);
  const rows = (() => {
    const out: { seg: number; t: number; lat: number; lon: number; acc: number; speed: number }[] = []; let t = t0;
    drive(P).forEach((f, i) => {
      t += i % 7 === 3 ? 3000 : 1000;
      if (i > 90 && i < 118) return; // a tunnel
      const vague = i > 125 && i < 132;
      out.push({ seg: 0, t, lat: f.lonlat[1] + rnd() * (vague ? 2e-3 : 8e-5), lon: f.lonlat[0] + rnd() * (vague ? 2e-3 : 8e-5), acc: vague ? 90 : 9, speed: 15 });
      if (i === 70) for (let k = 0; k < 40; k++) out.push({ seg: 0, t: (t += 1000), lat: f.lonlat[1] + rnd() * 2e-4, lon: f.lonlat[0] + rnd() * 2e-4, acc: 14, speed: 0.2 });
    });
    return out;
  })();
  test('never says off the route, says the signal went, and arrives', () => {
    const p = plan(); let s = newNav(), h = heardNothing(); const phases = new Set<string>(), said: string[] = [];
    let i = 0;
    for (let now = t0; now <= rows[rows.length - 1].t; now += 1000) {
      for (; i < rows.length && rows[i].t <= now; i++) { const r = rows[i]; s = stepNav(p, s, { t: r.t, lonlat: [r.lon, r.lat], acc: r.acc, speed: r.speed, heading: null }); phases.add(s.phase); }
      const n = nextWords(viewNav(p, s, now), 15, h, { again: 'no', there: 'You’re there', auto: false, offline: false }); h = n.heard; if (n.text) said.push(n.text);
    }
    expect([...phases]).toEqual(['following', 'arrived']);
    expect(said.filter((x) => /signal is weak/.test(x)).length).toBeGreaterThanOrEqual(1);
    expect(said.filter((x) => /signal is weak/.test(x)).length).toBeLessThanOrEqual(2); // the tunnel, the vague stretch
    expect(said.filter((x) => /GPS is back/.test(x)).length).toBeGreaterThanOrEqual(1);
    expect(said[said.length - 1]).toBe('You’re there');
    expect(new Set(said.filter((x) => /Pretend Street/.test(x))).size).toBe(3); // well ahead, coming up, and at the turn
  });
});

describe('what a voice would say', () => {
  const v = (o: any) => ({ phase: 'following', next: { turn: 'left', at: 5000, road: 'Pretend Street;B34' }, toNext: 1900, then: null, left: 9000, leftSec: 600, gps: 'good', age: 0, ahead: [], limit: null, ...o }) as any;
  const o = { again: 'no' as const, there: 'There', auto: false, offline: false };
  test('earlier when faster, each warning once', () => {
    let h = heardNothing(); const said: string[] = [];
    for (let d = 2500; d > 0; d -= 25) { const r = nextWords(v({ toNext: d }), 27, h, o); h = r.heard; if (r.text) said.push(r.text); }
    expect(said).toEqual(['In 2 kilometres, turn left onto Pretend Street.', 'In 600 metres, turn left onto Pretend Street.', 'Turn left onto Pretend Street.']);
    expect(warnAt(8)).toEqual({ far: 0, near: 176, now: 48 });
  });
  test('two turns close together are said together', () => {
    expect(nextWords(v({ toNext: 150, then: { turn: 'right', at: 5080, road: 'Invented Avenue' } }), 10, heardNothing(), o).text).toBe('In 150 metres, turn left onto Pretend Street, then turn right onto Invented Avenue.');
  });
  test('whole words, never "m" or "km"', () => {
    expect([40, 320, 960, 1400, 2100].map(spokenAway)).toEqual(['50 metres', '300 metres', '1 kilometre', '1.5 kilometres', '2 kilometres']);
  });
  test('in miles where the signs are', () => {
    setUnits('mi');
    expect([100, 805, 1609].map(spokenAway)).toEqual(['350 feet', '0.5 miles', '1 mile']); expect(limitWords(80)).toBe('50 mph');
    setUnits('km');
  });
  test('weak GPS is said once, not every second, and no turn is called from an old position', () => {
    let h = heardNothing(); const said: string[] = [];
    for (let k = 0; k < 20; k++) { const r = nextWords(v({ toNext: 100, gps: 'stale' }), 15, h, o); h = r.heard; if (r.text) said.push(r.text); }
    expect(said).toEqual(['The GPS signal is weak. Follow the road and its signs.']);
  });
});

describe('what the map and road authorities say', () => {
  test('a limit is shown only where the map has one and the position is good', () => {
    const edges = [{ begin_shape_index: 0, end_shape_index: 10, speed_limit: 60 }, { begin_shape_index: 10, end_shape_index: 15 }, { begin_shape_index: 15, end_shape_index: 20, speed_limit: 'unlimited' }, { begin_shape_index: 20, end_shape_index: 25, speed_limit: 80 }, { begin_shape_index: 25, end_shape_index: 30, speed_limit: 80 }, { begin_shape_index: 28, end_shape_index: 99, speed_limit: 50 }];
    const limits = readLimits({ units: 'kilometers', edges }, LINE);
    expect(limits.map((l) => l.kmh)).toEqual([60, 80]);
    const p = planOf({ ...plan().route, limits }, TO), all = drive(P), at = (n: number, wait = 0) => viewNav(p, run(p, all.slice(0, n)), all[n - 1].t + wait).limit;
    expect([at(20), at(100), at(160)]).toEqual([60, null, 80]);
    expect(at(20, 30_000)).toBeNull();
    expect(readLimits(null, LINE)).toEqual([]);
    expect(limitWords(80)).toBe('80 km/h');
  });
  test('unsealed roads, gates, tolls and ferries are told before leaving', () => {
    const j = JSON.parse(JSON.stringify(ANSWER)); expect(factWords(readValhalla(j, 'x'))).toBeNull();
    j.trip.legs[0].maneuvers[2].rough = true; j.trip.legs[0].maneuvers[3].ferry = true;
    expect(factWords(readValhalla(j, 'x'))).toBe('Part of it is unsealed. It takes a ferry, says the map.');
  });
  test('a report shows its source and age, only ahead, and not once it is old', () => {
    const now = 100 * 3_600_000, n = (y: number, at: number) => ({ kind: 'roadworks' as const, lonlat: [138.6, y] as LonLat, text: 'one lane closed', source: 'a made-up authority', at });
    const p = planOf({ ...plan().route, notices: [n(-34.893, now - 40 * 60_000), n(-34.892, now - 7 * 3_600_000), n(-34.8995, now)] }, TO);
    const s = run(p, drive(P).slice(0, 20)), v = viewNav(p, s, now);
    expect(v.ahead).toHaveLength(1);
    expect(noticeWords(v.ahead[0], now)).toBe('Roadworks in 500 m: one lane closed (a made-up authority, 40 min ago)');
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
    const code = ['src/services/guidance.ts', 'src/services/routing.ts', 'src/core/navigation.ts', 'src/core/navVoice.ts', 'src/app/nav/preview.tsx', 'src/app/nav/guide.tsx'].map(read).join('\n');
    expect(code).not.toMatch(/services\/(tracking|autoTrack|startTrip|processing)|startRecording|stopRecording/);
    expect(/RoadNotice \{ kind: ([^;]+);/.exec(code)![1]).toBe("'congestion' | 'roadworks' | 'closure' | 'hazard'");
    const said = code.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
    expect(said).not.toMatch(/police|camera|breath|checkpoint|\brbt\b|enforcement/i);
    // the preview says who is told what, and looking for a new way by itself starts switched off
    expect(read('src/app/nav/preview.tsx')).toMatch(/\[auto, setAuto\] = useState\(false\)/);
  });
});

test('the phone’s clock put back an hour on the way: readings still count', async () => {
  let give: (l: any) => void = () => {}; const real = Date.now;
  require('expo-location').watchPositionAsync = async (_: unknown, f: typeof give) => { give = f; return { remove: () => {} }; };
  startGuidance({ name: 'Made-up Falls', to: TO }, plan().route, { by: null });
  const at = (p: LonLat, stamp: number) => give({ timestamp: stamp, coords: { longitude: p[0], latitude: p[1], accuracy: 5, speed: 10, heading: 0 } });
  const [a, b] = drive(P); at(a.lonlat, Date.now()); const first = guidance()!.nav.fixAt!;
  await new Promise((r) => setTimeout(r, 15));
  Date.now = () => real() - 3_600_000;
  try { at(b.lonlat, Date.now()); } finally { Date.now = real; }
  expect(guidance()!.nav.fixAt!).toBeGreaterThan(first); expect(guidance()!.nav.fixAt! - first).toBeLessThan(5000); expect(guidance()!.view.gps).toBe('good');
  endGuidance();
});

describe('somebody who likes to wander', () => {
  test('ten turns off the route in ten minutes: each gets a new way in seconds, when the phone works it out itself', async () => {
    require('expo-location').watchPositionAsync = async () => ({ remove: () => {} });
    const END: LonLat = [138.62, -34.9], north = (from: LonLat) => { const mid: LonLat = [138.62, from[1] + 1e-5]; return { ...plan().route, line: fine([from, mid, END]), distance: haversine(from, mid) + haversine(mid, END), steps: [] }; }; // always off to the east, and they always go on north
    let asked = 0; const by: RouteProvider = { name: 'this phone', onPhone: true, route: async (r) => { asked++; return north(r.from); } };
    startGuidance({ name: 'Made-up Falls', to: END }, north([138.6, -34.9]), { by, now: 0 });
    let t = 0, off = 0, longest = 0;
    for (; t < 600_000; ) { t += 1000; onFix({ t, lonlat: [138.6, -34.9 + (t / 1000) * 1.3e-4], acc: 8, speed: 14, heading: 0 }, t); await new Promise((r) => setTimeout(r, 0)); off = guidance()!.view.phase === 'off' ? off + 1 : 0; longest = Math.max(longest, off); }
    expect(asked).toBeGreaterThan(20); expect(longest).toBeLessThan(10);
    endGuidance();
  });
  test('with no way to be found it isn’t worked out over and over', async () => {
    let asked = 0; const by: RouteProvider = { name: 'this phone', onPhone: true, route: async () => { asked++; throw new NoRoute('none'); } };
    startGuidance({ name: 'Made-up Falls', to: TO }, plan().route, { by, now: 0 });
    let t = 0; for (const x of drive([P[0], P[1], [138.6, -34.8]])) { t = x.t; onFix(x, t); await new Promise((r) => setTimeout(r, 0)); }
    expect(t).toBeGreaterThan(600_000); expect(asked).toBeGreaterThan(1); expect(asked).toBeLessThan(9); endGuidance();
  });
});

describe('the app closed on the way, and opened again', () => {
  beforeEach(() => { require('expo-location').watchPositionAsync = async () => ({ remove: () => {} }); });
  const begin = () => startGuidance({ name: 'Made-up Falls', to: TO, helper: true }, plan().route, { by: null });
  test('it offers to carry on, with the same way, from where they are now', async () => {
    begin(); await closedByPhone(); expect(guidance()).toBeNull();
    const k = (await unfinished())!; expect(k.trip).toMatchObject({ name: 'Made-up Falls', helper: true }); expect(k.route.line).toHaveLength(LINE.length);
    carryOn(k); const on = drive(P).slice(40, 50), now = clock(); on.forEach((f, i) => onFix({ ...f, t: now + 1000 * (i + 1) }, now + 1000 * (i + 1)));
    expect(guidance()!.view).toMatchObject({ phase: 'following', next: { road: 'Pretend Street' } }); expect(guidance()!.nav.along).toBeGreaterThan(550);
    endGuidance(); expect(await unfinished()).toBeNull();
  });
  test('not once they have arrived or said no, nor long after, nor for whoever signs in next', async () => {
    begin(); const now = clock(); drive(P).forEach((f) => onFix({ ...f, t: now + f.t }, now + f.t)); expect(guidance()!.view.phase).toBe('arrived'); await closedByPhone(); expect(await unfinished()).toBeNull();
    begin(); await closedByPhone(); expect(await unfinished()).not.toBeNull(); leaveIt(); expect(await unfinished()).toBeNull();
    begin(); await closedByPhone(); const real = Date.now; Date.now = () => real() + 3 * 3_600_000; try { expect(await unfinished()).toBeNull(); } finally { Date.now = real; }
    begin(); await closedByPhone(); (require('../../state/forget') as typeof import('../../state/forget')).forgetWhere(); expect(await unfinished()).toBeNull();
  });
  test('it is offered on the map only, in a build with directions, and never to a driver on the move', () => {
    const read = (p: string) => fs.readFileSync(path.join(__dirname, '../../', p), 'utf8');
    expect(read('app/(tabs)/index.tsx')).toMatch(/NAVIGATION && !under && !layersOpen \? <CarryOn/); expect(read('components/CarryOn.tsx')).toMatch(/locked \? <T[^>]*>[^<]*<\/T> : \(\s*<Row/);
  });
});

test('there is a way out the whole time, moving or not: End, the voice, Back and Done; and no speed limit is claimed', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../app/nav/guide.tsx'), 'utf8'), made = src.slice(src.indexOf('function MadeIt'));
  // Kara, parked behind a building with readings that never looked still: "there was no button to press like stop or finished"
  const page = src.slice(0, src.indexOf('function MadeIt')), moving = page.slice(page.indexOf('pressable && !g.beside ? <>'), page.indexOf('</> : null}', page.indexOf('pressable && !g.beside ? <>')));
  expect(moving).toContain('mapsAppsFor('); for (const x of ['title="End"', 'setMuted(!muted)']) { expect(page).toContain(x); expect(moving).not.toContain(x); }
  expect(page.indexOf('title="End"')).toBeGreaterThan(page.indexOf('pressable && !g.beside ? <>')); // the last row, so it stays where it is as the others come and go
  expect(made).toMatch(/\) : <Button title="Done"/); expect(made).not.toMatch(/moving[^\n]*\? null/); expect(made.match(/offer && still \?/g)).toHaveLength(3);
  expect(page).toMatch(/if \(going && rough && !sure\) setSure\(true\); else end\(\); return true;/);
  expect(src).not.toMatch(/limit/i);
});

describe('a phone whose direction is wrong', () => {
  // run 114: on the route the whole time, the practice phone gave a direction more than 100 degrees out, and it said "off the route, turn around" three times
  const south: LonLat[] = [[138.6, -34.88], [138.6, -34.89], [138.611, -34.89]];
  test.each([['stuck', 300], ['none at all', null]] as [string, number | null][])('%s: still on the route, and no new way is looked for', async (_, heading) => {
    require('expo-location').watchPositionAsync = async () => ({ remove: () => {} });
    const asked: any[] = [], line = fine(south), route = { ...plan().route, line, distance: 2000, steps: [] };
    startGuidance({ name: 'Made-up Falls', to: south[2] }, route, { by: { name: 'this phone', onPhone: true, route: async (r) => { asked.push(r); return route; } }, now: 0 });
    for (const f of drive(south, 0, { heading })) { onFix(f, f.t); await new Promise((r) => setTimeout(r, 0)); if (f.t > 10_000) expect(guidance()!.view.phase).not.toBe('off'); }
    expect(asked).toEqual([]); expect(guidance()!.view.phase).toBe('arrived'); endGuidance();
  });
  test('only when they have plainly gone straight another way: not at a stop, round a corner, or turning back', () => {
    const at = (t: number, x: number, y: number, heading: number | null, acc = 8): NavFix => ({ t: t * 1000, lonlat: [138.6 + x / 91_290, -34.9 + y / 111_195], acc, speed: 10, heading });
    expect(trueHeading([at(0, 0, 0, 300), at(1, 0, -10, 300)], at(2, 0, -20, 300))).toBeCloseTo(180, 0);
    expect(trueHeading([at(0, 0, 0, 170), at(1, 0, -10, 170)], at(2, 0, -20, 170))).toBe(170); // near enough: the phone's own
    expect(trueHeading([at(0, 0, 0, 10), at(1, 2, 3, 10)], at(2, 1, 1, 10))).toBe(10); // standing still
    expect(trueHeading([at(0, 0, 0, 0), at(1, 0, 15, 0), at(2, 0, 25, 0)], at(3, 0, 8, 180))).toBe(180); // turned back
    expect(trueHeading([at(0, 0, 0, 0), at(1, 0, 15, 0)], at(2, 0, 40, 200, 60))).toBe(200); // a vague place says nothing
    expect(trueHeading([at(0, 0, 0, 0)], at(9, 0, -90, 0))).toBe(0); // too long ago
  });
});

describe('with a stop on the way', () => {
  const straight = (r: { from: LonLat; to: LonLat }) => { const line = fine([r.from, r.to]); return { ...plan().route, line, distance: haversine(r.from, r.to), duration: 60, steps: [{ turn: 'start' as const, at: 0 }, { turn: 'arrive' as const, at: haversine(r.from, r.to) }] }; };
  test('each part is found from where the last ended, facing the way it was going; the service is never told of a stop as such', async () => {
    const asked: any[] = [], by: RouteProvider = { name: 'x', route: async (r) => { asked.push(r); return straight(r); } };
    const r = await getRoute({ from: P[0], to: P[2], via: [{ at: P[1], name: 'The lookout' }], heading: 90 }, undefined, by);
    expect(asked.map((x) => [x.from, x.to, x.via])).toEqual([[P[0], P[1], undefined], [P[1], P[2], undefined]]); expect(asked[0].heading).toBe(90); expect(Math.round(asked[1].heading) % 360).toBe(0);
    expect(r.steps.map((s) => turnWords(s))).toEqual(['Head off', 'Your stop: The lookout', 'Turn right', 'Arrive']);
  });
  test('off the route before it, the new way still goes by it; after it, straight to the place', async () => {
    require('expo-location').watchPositionAsync = async () => ({ remove: () => {} });
    for (const [off, want] of [[[P[0], [138.6, -34.895], [138.59, -34.895]], 2], [[P[0], P[1], [138.6, -34.88]], 1]] as [LonLat[], number][]) {
      const asked: LonLat[] = [], by: RouteProvider = { name: 'this phone', onPhone: true, route: async (r) => { asked.push(r.to); return straight(r); } };
      const r = await getRoute({ from: P[0], to: P[2], via: [{ at: P[1], name: 'The lookout' }] }, undefined, by); asked.length = 0;
      startGuidance({ name: 'Made-up Falls', to: P[2], via: [{ at: P[1], name: 'The lookout' }] }, r, { by, now: 0 });
      for (const f of drive(off)) { onFix(f, f.t); await new Promise((x) => setTimeout(x, 0)); if (asked.length) break; }
      await new Promise((x) => setTimeout(x, 5)); expect(asked).toHaveLength(want); expect(asked.at(-1)).toEqual(P[2]); endGuidance();
    }
  });
});

describe('on arriving', () => {
  const at = (short: number, trip: object = {}) => ({ nav: { ...newNav(), short }, trip: { name: 'There', to: TO, ...trip } }) as any;
  const place = { id: 'osm:n1', kind: 'reserve', name: 'There', lonlat: TO, source: 'osm', info: {} };
  test('one thing worth doing: the rest on foot, else a postcard, else a photo; nothing when meeting somebody', () => {
    expect(offerAt(at(130, { place }), true)).toBe('walk'); expect(offerAt(at(130, { place, walk: true }), true)).toBe('postcard');
    expect(offerAt(at(0, { place }), true)).toBe('postcard'); expect(offerAt(at(0, { place }), false)).toBe('photo'); expect(offerAt(at(0), true)).toBe('photo');
    expect(offerAt(at(0, { person: true }), true)).toBeNull(); expect(offerAt(at(90, { person: true }), true)).toBe('walk');
    expect(offerAt(at(20_000), true)).toBeNull(); // a long way short isn't a walk
  });
  test('which way it is, in a word', () => { expect([0, 44, 95, 225, 338, -90].map(compassWord)).toEqual(['north', 'north-east', 'east', 'south-west', 'north', 'west']); });
  test('somewhere closed says so before any way there', () => {
    const src = fs.readFileSync(path.join(__dirname, '../../app/nav/preview.tsx'), 'utf8');
    expect(src.indexOf('<ClosedNote')).toBeGreaterThan(0); expect(src.indexOf('<ClosedNote')).toBeLessThan(src.indexOf('problem ? \'Try again\''));
    for (const x of ['{shut || instead ? null : (', '{shut ? null : <Row']) expect(src).toContain(x);
  });
});

describe('a stop asked for on the way', () => {
  const end: LonLat = TO, stop: LonLat = [138.605, -34.888];
  const by = (answer: () => Promise<any>) => { const asked: any[] = []; return { asked, p: { name: 'made-up', onPhone: true, route: async (r: any) => { asked.push(r); return answer(); } } as RouteProvider }; };
  afterEach(() => endGuidance());
  test('goes by it and keeps the end, and says so to whoever comes back to it', async () => {
    const route = readValhalla(ANSWER, 'made-up service', 0), b = by(async () => ({ ...route, stops: [{ at: stop, name: 'Made-up Toilets', along: 1500 }] }));
    startGuidance({ name: 'The end', to: end }, route, { by: b.p }); expect(await addStop({ at: stop, name: 'Made-up Toilets' })).toBe(false); // nowhere to set out from yet
    drive(P.slice(0, 2), clock() - 90_000).slice(0, 30).forEach((f) => onFix(f, f.t));
    expect(await addStop({ at: stop, name: 'Made-up Toilets' })).toBe(true);
    expect(b.asked.map((r) => r.to)).toEqual([stop, end]); expect(guidance()!.trip).toMatchObject({ name: 'The end', to: end, via: [{ at: stop }] }); expect(guidance()!.plan.route.stops!.map((x) => x.name)).toEqual(['Made-up Toilets']);
    // and another keeps the first
    await addStop({ at: P[2], name: 'Coffee' }); expect(b.asked.slice(2).map((r) => r.to)).toEqual([P[2], stop, end]);
  });
  test('no way by it: the way they had stays', async () => {
    const route = readValhalla(ANSWER, 'made-up service', 0), b = by(async () => { throw new NoRoute('none'); });
    startGuidance({ name: 'The end', to: end }, route, { by: b.p }); drive(P.slice(0, 2), clock() - 90_000).slice(0, 30).forEach((f) => onFix(f, f.t)); const was = guidance()!.plan;
    expect(await addStop({ at: stop })).toBe(false); expect(guidance()!.plan).toBe(was); expect(guidance()!.trip.via).toBeUndefined();
  });
});
