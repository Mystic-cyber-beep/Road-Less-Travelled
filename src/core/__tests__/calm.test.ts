import { CAMERA, CAR, Turn, calmAt, calmPlace, easedRate, glidePlace, nearWay, paceNow, turnTo } from '../calm';
import { GLIDE, Moving, TICK, calmCam, onScreen, pathOf, placeAt, runAt, MoveItem } from '../chase';
import { haversine } from '../geo';
import { Speed, StoryLeg, StoryStop, TrackPoint, advance, buildTimeline, frameAt, resume, seek } from '../tripStory';

const T0 = Date.UTC(2026, 5, 1), M = 1 / 111_320, LAT = -34.98, LON = 138.6, E = M / Math.cos((LAT * Math.PI) / 180);
type XY = [number, number];
const leg = (xy: XY[], mode: 'car' | 'walk' = 'car'): StoryLeg => {
  const points = xy.map(([x, y], i) => ({ t: T0 + i * 4000, lat: LAT + y * M, lon: LON + x * E, seg: 0, acc: 5 } as TrackPoint));
  return { id: 'l', ord: 0, source: 'recorded', status: 'completed', role: 'driver', startTz: 'Australia/Adelaide', endTz: 'Australia/Adelaide', meters: 1000, movingMs: 1, mode, points, start: points[0].t, end: points[points.length - 1].t, title: 'A drive', journeyId: 'j' } as unknown as StoryLeg;
};
/** Joins corners into a point every `step` metres. */
const along = (corners: XY[], step = 55): XY[] => corners.slice(1).flatMap((b, i) => { const a = corners[i], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); return Array.from({ length: n }, (_, k): XY => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); });
const roads: Record<string, XY[]> = {
  hills: Array.from({ length: 420 }, (_, i) => [i * 38 + 90 * Math.sin(i / 3), 420 * Math.sin(i / 17) + 110 * Math.cos(i / 2.6)]),
  grid: along([[0, 0], [600, 0], [600, 500], [1300, 500], [1300, 1200], [900, 1200], [900, 2000], [2400, 2000]]),
  'U-turn': along([[0, 0], [4000, 0], [4010, 15], [0, 15]]),
  roundabout: [...along([[0, 0], [2000, 0]]), ...Array.from({ length: 10 }, (_, i): XY => [2020 + 20 * Math.cos(Math.PI + (i * Math.PI) / 9), -20 * Math.sin((i * Math.PI) / 9)]), ...along([[2045, 0], [4500, 0]])],
  'traffic lights': [...along([[0, 0], [2500, 0]]), ...Array.from({ length: 25 }, (): XY => [2500, 0]), ...along([[2500, 0], [5000, 0]])],
};
/** Plays it as the app does: a step four times a second, and the phone gliding evenly between, seen at every frame. */
function watch(xy: XY[], speed: Speed) {
  const l = leg(xy), tl = buildTimeline([l], [], { legs: true, fine: true, open: true }), item = tl.items.find((x) => x.kind === 'move') as MoveItem, p = pathOf(item);
  let s = seek(tl, 0), cam: Moving | null = null, car: Turn | null = null, glide: { from: number[]; to: number[] } | null = null, now: number[] = [];
  const frames: number[][] = [], steps: { cam: Moving; car: Turn; m: number; x: number; y: number }[] = [];
  while (s.pos < tl.total) {
    const ahead = advance(tl, s, (GLIDE) * paceNow(tl, s, speed), speed), m = runAt(p, calmAt(p, ahead.pos - item.at, speed));
    cam = calmCam(p, m, speed, 390, cam, TICK, tl.total - s.pos < 2200 * speed);
    const way = nearWay(p, m, cam.zoom);
    car = car ? turnTo(car, way, TICK, CAR) : { deg: way ?? cam.bearing, rate: 0 };
    steps.push({ cam, car, m, ...onScreen(cam, 600, glidePlace(p, m, cam.zoom)) });
    const to = [cam.bearing, cam.zoom, car.deg, m];
    glide = { from: now.length ? now : to, to };
    for (let t = 0; t < TICK; t += 1000 / 60) { const k = t / (GLIDE); now = glide.from.map((a, i) => a + (glide!.to[i] - a) * k); frames.push(now); }
    s = advance(tl, s, TICK * paceNow(tl, s, speed), speed);
  }
  return { p, frames, steps };
}

/** Town, a long open road at 100 km/h, bends in the hills, open road again, and a town with its lights: about an hour and a half. */
roads['a long drive'] = (() => {
  const town = (x: number, y: number): XY[] => along([[x, y], [x + 700, y], [x + 700, y + 600], [x + 1500, y + 600], [x + 1500, y + 1300]], 45), out = town(0, 0);
  const go = (n: number, step: number, f: (i: number) => number) => { const [x, y] = out[out.length - 1]; for (let i = 1; i <= n; i++) out.push([x + i * step, y + f(i)]); };
  go(450, 111, (i) => 300 * Math.sin(i / 60)); go(260, 60, (i) => 260 * Math.sin(i / 7)); go(450, 111, () => 0);
  const [x, y] = out[out.length - 1]; out.push(...Array.from({ length: 12 }, (): XY => [x, y]), ...town(x + 40, y));
  return out;
})();

describe.each(Object.keys(roads))('watching back: %s', (name) => {
  it.each([2, 10, 30, 50] as Speed[])('at %d times, nothing whips round, jumps or lurches', (speed) => {
    const { p, steps, frames } = watch(roads[name], speed);
    expect(steps.length).toBeGreaterThan(8);
    for (let i = 1; i < steps.length; i++) {
      const a = steps[i - 1], b = steps[i], s = TICK / 1000;
      expect(Math.abs(b.cam.bearing - a.cam.bearing) / s).toBeLessThanOrEqual(CAMERA.most + 0.01);
      expect(Math.abs(b.cam.rate - a.cam.rate) / s).toBeLessThanOrEqual(CAMERA.gain + 0.01); // builds up, never jerks
      expect(Math.abs(b.car.deg - a.car.deg) / s).toBeLessThanOrEqual(CAR.most + 0.01);
      expect(Math.abs(b.cam.zoom - a.cam.zoom)).toBeLessThan(0.02);
      expect(b.m).toBeGreaterThanOrEqual(a.m - 0.01); // never backwards
    }
    // the car stays well on the screen, and the drawn view turns no faster than it was told to (plus what it is catching up)
    for (const x of steps) { expect(Math.abs(x.x)).toBeLessThan(60); expect(Math.abs(x.y)).toBeLessThan(60); }
    for (let i = 1; i < frames.length; i++) expect(Math.abs(frames[i][0] - frames[i - 1][0]) * 60).toBeLessThanOrEqual(CAMERA.most * 1.1);
    // the pace on the screen changes gently from one step to the next, once under way
    const v = steps.slice(1).map((x, i) => x.m - steps[i].m), top = Math.max(...v);
    for (let i = 1; i < v.length; i++) expect(Math.abs(v[i] - v[i - 1]) / top).toBeLessThan(0.36);
    expect(steps[steps.length - 1].m).toBeGreaterThan(p.run[p.run.length - 1] * 0.97);
  });
});

it('turns the short way past north, and comes to rest when there is nothing to turn to', () => {
  let t: Turn = { deg: 350, rate: 0 };
  for (let i = 0; i < 60; i++) t = turnTo(t, 10, TICK, CAMERA);
  expect(t.deg).toBeCloseTo(370, 0); expect(Math.abs(t.rate)).toBeLessThan(0.2);
  t = { deg: 20, rate: CAMERA.most };
  for (let i = 0; i < 12; i++) t = turnTo(t, null, TICK, CAMERA);
  expect(t.rate).toBe(0); expect(t.deg).toBeLessThan(30);
});

it('centres on the middle of a kink, but exactly on the place at both ends', () => {
  const p = pathOf(buildTimeline([leg(roads.hills)], [], { legs: true, fine: true }).items.find((x) => x.kind === 'move') as MoveItem), all = p.run[p.run.length - 1];
  expect(calmPlace(p, 0, 300)).toEqual(placeAt(p, 0)); expect(calmPlace(p, all, 300)).toEqual(placeAt(p, all));
  expect(haversine(calmPlace(p, all / 2, 300), placeAt(p, all / 2))).toBeLessThan(300);
});

it('starts gently away from a stop and slows into the next, and always gets there', () => {
  expect(easedRate(0, 1e6, 10)).toBe(0.2); expect(easedRate(5e5, 1e6, 10)).toBe(1); expect(easedRate(1e6, 1e6, 10)).toBe(0.2);
  const l = leg(along([[0, 0], [9000, 0]])), stop = { id: 's', ord: 0, name: 'Halfway', lonlat: [LON + 4500 * E, LAT], start: T0 + 82 * 4000, end: T0 + 82 * 4000, tz: 'Australia/Adelaide', media: [] } as unknown as StoryStop;
  const tl = buildTimeline([l], [stop], { legs: true, fine: true });
  let s = seek(tl, 0), n = 0;
  while (s.pos < tl.total && n++ < 5000) { if (s.stop != null) s = resume(s); s = advance(tl, s, TICK * paceNow(tl, s, 10), 10); }
  expect(s.pos).toBe(tl.total);
});

it('open road goes by up to twice as fast, towns and bends as before, and the clock still tells the truth', () => {
  const l = leg(roads['a long drive']), was = buildTimeline([l], []), tl = buildTimeline([l], [], { open: true });
  const item = tl.items[0] as MoveItem, old = was.items[0] as MoveItem, rate = (i: number) => (item.pts[i + 5].o - item.pts[i].o) / (old.pts[i + 5].o - old.pts[i].o);
  expect(tl.quick).toBe(true); expect(was.quick).toBeUndefined();
  expect(item.pts.map((x) => [x.t, ...x.p])).toEqual(old.pts.map((x) => [x.t, ...x.p]));
  expect(rate(10)).toBe(1); expect(rate(300)).toBeCloseTo(0.5); expect(rate(620)).toBe(1);
  expect(item.pts.every((x, i) => !i || x.o >= item.pts[i - 1].o)).toBe(true);
  expect(frameAt(tl, item.pts[300].o)!.t).toBeCloseTo(item.pts[300].t!, -1);
  // a short drive is left alone
  expect(buildTimeline([leg(roads['a long drive'].slice(0, 300))], [], { open: true }).quick).toBeUndefined();
});
