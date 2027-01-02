import fs from 'fs';
import { straight } from '../bySteps';
import { Steering, calmAt, glidePlace, paceNow, steer } from '../calm';
import { Cam, Moving, MoveItem, calmCam, glideOf, heldStill, metresPerPx, onScreen, pathOf, runAt, stepMs, tickOf } from '../chase';
import { Speed, StoryLeg, TrackPoint, advance, buildTimeline, seek, ended, resume } from '../tripStory';

/** A made-up drive in the middle of nowhere, as a real phone would have kept it: a place a second, each a few metres out and leaning the same wrong way for a while, two sets of lights where it wanders on the spot, and a junction. */
const M = 1 / 111_320, LAT = -31, LON = 136, E = M / Math.cos((LAT * Math.PI) / 180), T0 = Date.UTC(2026, 5, 1), F = 1000 / 60, W = 390, H = 560;
type XY = [number, number];
const random = (seed: number) => { let r = seed; return () => (r = (r * 16807) % 2147483647) / 2147483647; };
/** where it truly was, second by second */
function truth(): XY[] {
  const out: XY[] = [[0, 0]]; let x = 0, y = 0, h = 0, v = 0;
  const go = (m: number, top: number, turn = 0) => { let left = m; while (left > 0.5) { v = Math.max(1.2, Math.min(top, v + 2, Math.sqrt(2 * 2.2 * left) + 1.2)); const d = Math.min(left, v); h += (turn * d) / m; x += Math.sin(h) * d; y += Math.cos(h) * d; left -= d; out.push([x, y]); } };
  const stand = (s: number) => { v = 0; for (let i = 0; i < s; i++) out.push([x, y]); };
  const q = Math.PI / 2;
  for (let k = 0; k < 5; k++) { go(900, 16); stand(38); go(14, 6, q); go(1400, 17); go(260, 12, q * 0.7); go(700, 16); stand(22); go(600, 16); go(14, 6, -q); go(3000, 27, 0.5); go(16, 6, -q); go(500, 14); }
  return out;
}
/** the same car on a road as straight as a ruler, with eight sets of lights: whatever moves sideways or turns here is the phone's doing */
function ruler(): XY[] { const o: XY[] = []; let y = 0, v = 0; for (let k = 0; k < 9; k++) { let left = 1500; while (left > 0.5) { v = Math.max(1.2, Math.min(16, v + 2, Math.sqrt(4.4 * left) + 1.2)); const d = Math.min(v, left); y += d; left -= d; o.push([0, y]); } v = 0; for (let i = 0; i < 40; i++) o.push([0, y]); } return o; }
const TOWN = truth(), RULER = ruler();
function phone(road: XY[], seed: number): TrackPoint[] {
  const r = random(seed), g = () => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r()); let a = 0, b = 0;
  return road.flatMap(([x, y], i) => {
    a = a * 0.96 + g() * 1.3; b = b * 0.96 + g() * 1.3; // leaning one way for half a minute or so, about 4.5 m of it
    const bad = r() < 0.012 ? 50 : 0 /* one reading well off the road, and the phone says so */, late = r() < 0.05;
    return late ? [] : [{ t: T0 + i * 1000 + Math.round(r() * 120), lat: LAT + (y + b + g() * (1.2 + bad)) * M, lon: LON + (x + a + g() * (1.2 + bad)) * E, seg: 0, acc: bad ? 60 : 6 } as TrackPoint];
  });
}
const leg = (p: TrackPoint[]) => ({ id: 'l', ord: 0, source: 'recorded', status: 'completed', role: 'driver', startTz: 'Australia/Adelaide', endTz: 'Australia/Adelaide', meters: 1000, movingMs: 1, mode: 'car', points: p, start: p[0].t, end: p[p.length - 1].t, title: 'A drive', journeyId: 'j' }) as unknown as StoryLeg;
/** the ground under a point of the screen: onScreen the other way round */
function under(c: Cam, s: { x: number; y: number }): XY {
  const k = Math.PI / 180, far = 1.5 * H, cos = Math.cos(c.pitch * k), sin = Math.sin(c.pitch * k), up = (-s.y * far) / (cos * far + s.y * sin), x = (s.x * (far + up * sin)) / far, b = c.bearing * k, mpp = metresPerPx(c.zoom, c.center[1]);
  const e = (x * Math.cos(b) + up * Math.sin(b)) * mpp, n = (-x * Math.sin(b) + up * Math.cos(b)) * mpp;
  return [(c.center[0] - LON) / E + e, (c.center[1] - LAT) / M + n];
}
/** Plays it as the page does, on a phone whose steps come late now and then, and notes what is on the screen sixty times a second. */
function watch(road: XY[], speed: Speed, seed: number, lateness: number[]) {
  const tl = buildTimeline([leg(phone(road, seed))], [], { legs: true, fine: true, open: true }), r = random(seed + 7);
  let s = seek(tl, 0), cam: Moving | null = null, car: Steering | null = null, of: unknown = null;
  let from: number[] = [], to: number[] = [], now: number[] = []; const out: { car: XY; view: XY; at: number[]; mpp: number; way: number }[] = [];
  while (!ended(tl, s)) {
    if (s.stop != null) { s = resume(s); continue; }
    const item = tl.items.find((i) => s.pos >= i.at && s.pos < i.at + i.len)!; if (item.kind !== 'move') { s = advance(tl, s, 50, speed); cam = null; continue; }
    const p = pathOf(item as MoveItem), pace = paceNow(tl, s, speed), ahead = Math.min(item.len, advance(tl, s, glideOf(speed) * pace, speed).pos - item.at), m = runAt(p, calmAt(p, ahead, speed));
    if (of !== item) { of = item; cam = null; car = null; now = []; }
    cam = calmCam(p, m, speed, W, cam, tickOf(speed), tl.total - s.pos < 2200 * speed); car = steer(car, p, m, cam.zoom, speed, tickOf(speed));
    const o = onScreen(cam, H, glidePlace(p, m, cam.zoom)); to = [...cam.center, cam.zoom, cam.bearing, o.x, o.y, car.deg - cam.bearing]; from = now.length ? now : to;
    const took = tickOf(speed) * lateness[Math.floor(r() * lateness.length)];
    for (let t = F; t <= took; t += F) {
      const k = Math.min(1, t / glideOf(speed)); now = from.map((a, i) => a + (to[i] - a) * k);
      const c = { center: [now[0], now[1]], zoom: now[2], bearing: now[3], pitch: cam.pitch } as Cam;
      out.push({ car: under(c, { x: now[4], y: now[5] }), view: [(now[0] - LON) / E, (now[1] - LAT) / M], at: now, mpp: metresPerPx(now[2], LAT), way: now[6] + now[3] });
    }
    s = advance(tl, s, stepMs(took, speed) * pace, speed);
  }
  return out;
}
/** The furthest it ever went back on the way it had been going for half a second, in points of the screen. */
function back(out: ReturnType<typeof watch>, k: 'car' | 'view') {
  let most = 0;
  for (let i = 30; i < out.length - 30; i++) {
    const a = out[i - 30][k], b = out[i][k], c = out[i + 12][k], m = out[i].mpp, l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l / m >= 1) most = Math.max(most, -((c[0] - b[0]) * (b[0] - a[0]) + (c[1] - b[1]) * (b[1] - a[1])) / l / m);
  }
  return most;
}
const SPEEDS: Speed[] = [10, 30, 50, 100, 200], LATE = [[1], [1, 2, 4]], SEEDS = [3, 11, 29], wrap = (d: number) => ((((d % 360) + 540) % 360) - 180);
const say = (x: object) => { if (process.env.NOTE) fs.appendFileSync(process.env.NOTE, JSON.stringify(x, (_, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)) + '\n'); };

test.each(SPEEDS)('at %d times, lights and a straight road: the car points down it throughout, never spins at the lights, never hops aside or back, and the view is as still', (speed) => {
  for (const seed of SEEDS) for (const late of LATE) {
    const w = watch(RULER, speed, seed, late).slice(30, -30), turns = w.map((x) => wrap(x.way)), view = w.map((x) => Math.abs(wrap(x.at[3]))), spun = Math.max(...w.map((x) => x.way)) - Math.min(...w.map((x) => x.way));
    const aside = Math.max(...w.slice(6).map((x, i) => (Math.abs(x.car[0] - w[i].car[0]) / x.mpp) * 10)), r = { speed, seed, late, off: Math.max(...turns.map(Math.abs)), spun, view: Math.max(...view), aside, back: back(w, 'car'), viewBack: back(w, 'view') };
    say(r);
    expect([speed, seed, r.off < 15, r.spun < 25, r.view < 4, r.aside < 12, r.back < 0.3, r.viewBack < 0.3]).toEqual([speed, seed, true, true, true, true, true, true]);
  }
});
test.each(SPEEDS)('at %d times, through town and round its junctions: never back the way it came', (speed) => {
  for (const seed of SEEDS) for (const late of LATE) { const w = watch(TOWN, speed, seed, late), r = { town: speed, seed, late, back: back(w, 'car'), viewBack: back(w, 'view') }; say(r); expect([speed, seed, r.back < 0.6, r.viewBack < 0.6]).toEqual([speed, seed, true, true]); }
});
test('only what is shown: a hairpin keeps its corner, crawling keeps moving, and the recording itself is not touched', () => {
  const at = (xy: XY[], acc = 5) => xy.map(([x, y], i) => ({ o: i * 1000, t: T0 + i * 1000, p: [LON + x * E, LAT + y * M] as [number, number], acc })), held = (xy: XY[]) => straight(heldStill(at(xy)));
  const pin: XY[] = [...Array.from({ length: 12 }, (_, i): XY => [0, i * 7]), [4, 82], [9, 82], ...Array.from({ length: 12 }, (_, i): XY => [13, 77 - i * 7])]; expect(held(pin)).toEqual(at(pin).map((x) => x.p));
  const crawl = Array.from({ length: 20 }, (_, i): XY => [0, i * 2]); expect(held(crawl)).toEqual(at(crawl).map((x) => x.p));
  const light = at(Array.from({ length: 30 }, (_, i): XY => [Math.sin(i) * 5, Math.cos(i * 1.7) * 5])), was = JSON.stringify(light), still = straight(heldStill(light)); expect(new Set(still.map(String)).size).toBe(1); expect(JSON.stringify(light)).toBe(was);
  expect(straight(heldStill(light.map((x) => ({ ...x, t: null }))))).toEqual(light.map((x) => x.p)); // from a backup, without its times
});
