import { LonLat, haversine, lineLength } from '../geo';
import { joinRoutes, viaLeft } from '../joinRoutes';
import { Route, RouteStep, newNav, planOf, stepNav, turnWords, viewNav } from '../navigation';

// made-up roads and a made-up drive
const fine = (ps: LonLat[]) => ps.flatMap((p, i) => (i ? Array.from({ length: 20 }, (_, k): LonLat => [ps[i - 1][0] + ((p[0] - ps[i - 1][0]) * (k + 1)) / 20, ps[i - 1][1] + ((p[1] - ps[i - 1][1]) * (k + 1)) / 20]) : [p]));
const A: LonLat = [138.6, -34.9], B: LonLat = [138.6, -34.89], C: LonLat = [138.611, -34.89], D: LonLat = [138.611, -34.9];
const part = (ps: LonLat[], road: string, more: RouteStep[] = []): Route => { const line = fine(ps), distance = lineLength(line); return { line, distance, duration: distance / 15, steps: [{ turn: 'start', at: 0, road }, ...more, { turn: 'arrive', at: distance }], notices: [], by: '', credit: '', at: 0 } as Route; };
const go = (ps: LonLat[], t0 = 0) => { const out = []; let t = t0; for (let i = 1; i < ps.length; i++) { const n = Math.round(haversine(ps[i - 1], ps[i]) / 15), h = (Math.atan2((ps[i][0] - ps[i - 1][0]) * Math.cos(0.61), ps[i][1] - ps[i - 1][1]) * 180 / Math.PI + 360) % 360; for (let k = 1; k <= n; k++) out.push({ t: (t += 1000), lonlat: [ps[i - 1][0] + ((ps[i][0] - ps[i - 1][0]) * k) / n, ps[i - 1][1] + ((ps[i][1] - ps[i - 1][1]) * k) / n] as LonLat, acc: 8, speed: 15, heading: h }); } return out; };

test('two parts are one way: one start, one arriving, the stop said by name, and the corner right at it still said', () => {
  const r = joinRoutes([part([A, B], 'First Road'), part([B, C], 'Second Road')], [{ at: B, name: 'The lookout' }]);
  expect(r.steps.map((s) => turnWords(s))).toEqual(['Head off on First Road', 'Your stop: The lookout', 'Turn right onto Second Road', 'Arrive']);
  expect(r.steps.map((s) => s.at)).toEqual([...r.steps.map((s) => s.at)].sort((x, y) => x - y)); expect(r.distance).toBeCloseTo(lineLength(r.line), 0);
  expect(r.stops).toEqual([{ at: B, name: 'The lookout', along: expect.any(Number) }]);
});
test('left is left, back the way they came is turning around, and a point with no name on a straight road says nothing', () => {
  const words = (a: Route, b: Route) => joinRoutes([a, b], [{ at: B }]).steps.map((s) => s.turn);
  expect(words(part([C, B], 'x'), part([B, A], 'y'))).toEqual(['start', 'left', 'arrive']);
  expect(words(part([A, B], 'x'), part([B, A], 'x'))).toEqual(['start', 'u-turn', 'arrive']);
  expect(words(part([A, B], 'x'), part([B, [138.6, -34.88]], 'x'))).toEqual(['start', 'arrive']);
});
test('a loop that ends where it began: not there already when they set off, and there when they come round', () => {
  const r = joinRoutes([part([A, B], 'a'), part([B, C], 'b'), part([C, D], 'c'), part([D, A], 'd')], [{ at: B }, { at: C }, { at: D }]), p = planOf(r, A);
  let s = stepNav(p, newNav(), { t: 0, lonlat: [138.60012, -34.9], acc: 8, speed: 0, heading: null }), first = true; // parked where the last road comes in
  expect(s).toMatchObject({ phase: 'following' }); expect(s.along).toBeLessThan(30);
  for (const f of go([A, B, C, D, A])) { s = stepNav(p, s, f); if (first) expect(s.along).toBeLessThan(100); first = false; expect(s.phase).toBe(haversine(f.lonlat, A) > 40 || f.t < 60_000 ? 'following' : 'arrived'); if (f.t === 30_000) expect(viewNav(p, s, f.t).next?.turn).toBe('right'); }
  expect(s.phase).toBe('arrived');
});
test('a new way still goes by the stops to come, not by those they have been to, and nobody is sent back to a point that only shaped the road', () => {
  const stops = [{ at: B, name: 'The lookout', along: 1100 }, { at: C, along: 2100 }];
  expect(viaLeft(stops, 500, A, D)).toEqual([{ at: B, name: 'The lookout' }, { at: C }]);
  expect(viaLeft(stops, 1080, B, D)).toEqual([{ at: C }]);
  expect(viaLeft(stops, 1500, [138.611, -34.899], D)).toEqual([]); // nearer the end than that point is
  expect(viaLeft(undefined, 0, A, D)).toEqual([]);
});
test('out to a stop and back along the same road: turning around there isn’t leaving the route; neither is a point drawn twice', () => {
  const twice = (r: Route): Route => ({ ...r, line: [r.line[0], ...r.line] }), long = (ps: LonLat[], road: string) => ({ ...part(ps, road), line: ps }); // one long straight piece each, as a country road is drawn
  const r = joinRoutes([long([A, B], 'Ridge Road'), twice(long([B, A], 'Ridge Road'))], [{ at: B, name: 'The lookout' }]), p = planOf(r, A);
  expect(r.steps.map((s) => s.turn)).toEqual(['start', 'stop', 'u-turn', 'arrive']);
  let s = newNav(); for (const f of go([A, B, A])) { s = stepNav(p, s, f); expect(s.phase).not.toBe('off'); } expect(s.phase).toBe('arrived');
  const c = joinRoutes([part([A, B], 'x'), twice(part([B, C], 'y'))], [{ at: B }]); expect(c.steps.map((x) => x.turn)).toEqual(['start', 'right', 'arrive']);
});
