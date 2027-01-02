import { straight } from '../bySteps';
import { MoveItem, metresPerPx, pathOf, placeAt } from '../chase';
import { LonLat, haversine, projectToSegment } from '../geo';
import { ONE_ROAD, Painted, allOf, cutOut, paintSteps } from '../roadPaint';
import { linesOf } from '../replayLamps';
import { IN_SIGHT, KEPT, NEAREST, Row, inSight, rowSteps, tall, viewOfChase } from '../standingLamps';
import { StoryLeg, StoryStop, Timeline, TrackPoint, buildTimeline } from '../tripStory';
import { demoStory } from '../../data/tripDemo';

/** A road gone down more than once: one row of dashes, and its lamps still standing on the way home (run 149). Made-up roads. */
type XY = [number, number];
const M = 1 / 110_900, LAT = -34.98, LON = 138.7, E = 1 / (111_320 * Math.cos((LAT * Math.PI) / 180)), T0 = Date.UTC(2026, 5, 1);
/** As a phone records it: drifting a few metres to one side or the other, never the same way twice. */
const drift = (xy: XY[], seed: number, most: number): XY[] => { let r = seed, a = 0, b = 0; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647 - 0.5; return xy.map(([x, y]) => { a = a * 0.96 + rnd() * most * 0.5; b = b * 0.96 + rnd() * most * 0.5; return [x + Math.max(-most, Math.min(most, a)), y + Math.max(-most, Math.min(most, b))]; }); };
const leg = (k: number, xy: XY[], mode = 'car') => { const points = xy.map(([x, y], i) => ({ t: T0 + k * 7_200_000 + i * 2000, lat: LAT + y * M, lon: LON + x * E, seg: 0, acc: 6 }) as TrackPoint); return { id: `l${k}`, ord: k, source: 'recorded', status: 'completed', role: 'driver', startTz: 'Australia/Adelaide', endTz: 'Australia/Adelaide', meters: 1000, movingMs: 1, mode, points, start: points[0].t, end: points[points.length - 1].t, title: null, journeyId: `j${k}` } as unknown as StoryLeg; };
const trip = (...l: StoryLeg[]) => buildTimeline(l, [], { legs: true, fine: true, open: true });
const bendy: XY[] = Array.from({ length: 300 }, (_, i) => [i * 25, 260 * Math.sin(i / 22)]), moves = (tl: Timeline) => tl.items.flatMap((i, n) => (i.kind === 'move' ? [{ n, p: pathOf(i) }] : []));
const long = (l: Painted[]) => l.reduce((s, x) => s + x.m[x.m.length - 1] - x.m[0], 0), whole = (p: ReturnType<typeof pathOf>) => p.run[p.run.length - 1];
const away = (q: LonLat, l: Painted[]) => Math.min(...l.flatMap((x) => x.line.slice(1).map((b, i) => projectToSegment(q, x.line[i], b).dist)));

test('there, home and there again, each recorded a few metres off: one row of dashes, and every metre of the road still has them', () => {
  const tl = trip(leg(0, drift(bendy, 11, 7)), leg(1, drift([...bendy].reverse(), 23, 7)), leg(2, drift(bendy, 37, 7))), w = moves(tl), paint = straight(paintSteps(tl)); expect(w).toHaveLength(3);
  expect(long(paint.get(w[0].n)!)).toBeCloseTo(whole(w[0].p), 0);
  for (const x of w.slice(1)) expect(long(paint.get(x.n)!)).toBeLessThan(whole(x.p) * 0.05);
  expect(JSON.stringify(linesOf(tl))).toBe(JSON.stringify(w.map((x) => x.p.line))); // the lines themselves are untouched
});
test('there and back in one recording is the same', () => {
  const tl = trip(leg(0, [...drift(bendy, 11, 6), ...drift([...bendy].reverse(), 23, 6)])), [w] = moves(tl), got = long(straight(paintSteps(tl)).get(w.n)!); expect(got / whole(w.p)).toBeGreaterThan(0.47); expect(got / whole(w.p)).toBeLessThan(0.55);
});
test('a road that only crosses, a street over, a bend, a walk: nothing goes missing', () => {
  const across: XY[] = Array.from({ length: 200 }, (_, i) => [1500 + 10 * Math.sin(i), -2500 + i * 25]), over = bendy.map(([x, y]): XY => [x, y + 70]), hairpins: XY[] = Array.from({ length: 400 }, (_, i) => [140 * Math.sin(i / 9), i * 5]);
  const tl = trip(leg(0, bendy), leg(1, across), leg(2, over), leg(3, hairpins.map(([x, y]) => [x + 9000, y]))), paint = straight(paintSteps(tl)); for (const x of moves(tl)) expect(long(paint.get(x.n)!) / whole(x.p)).toBeGreaterThan(0.97);
  const foot = trip(leg(0, bendy.slice(0, 40), 'walk')); expect(straight(paintSteps(foot)).size).toBe(0);
});
test('only part of the way again: just the new part is painted', () => {
  const on: XY[] = Array.from({ length: 100 }, (_, i) => [3750 + (i + 1) * 4, 260 * Math.sin(150 / 22) - (i + 1) * 25]), tl = trip(leg(0, bendy), leg(1, drift([...bendy.slice(0, 151), ...on], 5, 5))), w = moves(tl), got = straight(paintSteps(tl)).get(w[1].n)!;
  expect(Math.abs(long(got) - 2530)).toBeLessThan(150); for (const g of got) expect(g.m[0]).toBeGreaterThan(3000); expect(ONE_ROAD).toBeLessThan(30);
});
test('cut to what has been gone down: the same spots, no more and no less', () => {
  const p = moves(trip(leg(0, bendy)))[0].p, all = whole(p), a = cutOut(allOf(p), 0, 1234), b = cutOut(allOf(p), 1234, all);
  expect(long(a)).toBeCloseTo(1234, 3); expect(long(a) + long(b)).toBeCloseTo(all, 3); expect(haversine(a[0].line[a[0].line.length - 1], placeAt(p, 1234))).toBeLessThan(5) /* as close as the line is thinned */; expect(cutOut(allOf(p), 5, 5)).toEqual([]); expect(cutOut([], 0, 9)).toEqual([]);
});

// ───────────────────────── the lamps of the road behind
const demo = () => { const s = demoStory() as { legs: StoryLeg[]; stops: StoryStop[] }; return buildTimeline(s.legs, s.stops, { fine: true, open: true }); };
const rowFor = (tl: Timeline, n: number, speed: 2 | 30 = 2, was: Row | null = null) => { const p = pathOf(tl.items[n] as MoveItem); return straight(rowSteps(tl, n, p, viewOfChase(p, speed, 402, null), { stops: tl.stops.flatMap((s) => (s.stop.lonlat ? [s.stop.lonlat] : [])), lines: linesOf(tl), was })); };
test('the start of Day 3 in the demo, where there was not one: lamps in sight, apart from each other, and not too many', () => {
  const tl = demo(), n = tl.items.length - 1, p = pathOf(tl.items[n] as MoveItem), mpp = (r: Row) => metresPerPx(r.zoom, p.mid[1]);
  for (const speed of [2, 30] as const) {
    const r = rowFor(tl, n, speed), here = placeAt(p, 0), l = inSight(r, 0, here); expect([speed, l.length >= 4, l.length <= KEPT]).toEqual([speed, true, true]);
    for (const x of l) expect(haversine(x.p, here)).toBeLessThan(IN_SIGHT * mpp(r) * 1.02);
    l.forEach((a, i) => l.slice(i + 1).forEach((b) => expect(haversine(a.p, b.p) / mpp(r)).toBeGreaterThan(NEAREST * 0.8))); expect(tall(r.zoom)).toBeGreaterThan(0);
    for (let m = 0; m < whole(p); m += 500) { const k = inSight(r, r.posts.filter((x) => x.m <= m).length, placeAt(p, m)); expect([speed, m, k.length > 0, k.length <= KEPT * 2]).toEqual([speed, m, true, true]); }
  }
});
test('a new part begins: those that stood stay exactly where they were, and a road new to the trip has none ahead', () => {
  const one: XY[] = bendy, two: XY[] = Array.from({ length: 300 }, (_, i) => [7475, 260 * Math.sin(299 / 22) + (i + 1) * 25]), tl = trip(leg(0, one), leg(1, two)), [a, b] = moves(tl), first = rowFor(tl, a.n); expect(first.been).toEqual([]); expect(inSight(first, 0, placeAt(a.p, 0))).toEqual([]);
  const next = rowFor(tl, b.n, 2, first), end = inSight(first, first.posts.length, placeAt(a.p, whole(a.p))).filter((x) => haversine(x.p, placeAt(b.p, 0)) < 300); expect(end.length).toBeGreaterThan(1);
  if (Math.abs(first.zoom - next.zoom) < 0.01) for (const x of end) expect(next.been).toContain(x);
  const mpp = metresPerPx(next.zoom, LAT); for (const x of next.been) expect(away(x.p, allOf(a.p))).toBeLessThan(mpp * 60 + 30);
});
test('the newest one passed is always the last, so that is the one that pops up', () => {
  const r = rowFor(demo(), demo().items.length - 1), some: Row = { ...r, posts: r.been.slice(0, 5), been: r.been.slice(5, 9) }; expect(r.been.length).toBeGreaterThan(8);
  const p = some.posts[2].p; expect(inSight(some, 3, p).slice(-1)[0]).toBe(some.posts[2]); expect(inSight(some, 3, p)).not.toContain(some.posts[3]);
});
