import fs from 'fs';
import { paceNow } from '../calm';
import { GLIDE, Moving, MoveItem, PITCH, calmCam, chaseZoom, glideOf, metresPerPx, onScreen, pathOf, placeAt, runAt, tickOf } from '../chase';
import { straight } from '../bySteps';
import { linesOf, reached } from '../replayLamps';
import { ARM, KEPT, NEAREST, POP, StandingLamp, grownBy, justOne, halfWide, passedBy, popAt, standSteps, standWholeSteps, tall, viewOfChase } from '../standingLamps';
import { Mode, SPEEDS, Speed, StoryLeg, TrackPoint, buildTimeline } from '../tripStory';

/** Kara: 'I want them to look elegantly good, cute'. Evenly along one side, never over the trail, and none ahead. */
const M = 1 / 111_320, LAT = -34.98, LON = 138.7, E = M / Math.cos((LAT * Math.PI) / 180), T0 = Date.UTC(2026, 5, 1);
type XY = [number, number];
/** A made-up road, another for every seed. `twist`: how tight its hairpins are. */
function road(seed: number, minutes: number, twist = 1): XY[] {
  let x = 0, y = 0, h = seed * 37, r = seed * 7919 + 7, side = 1; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647, out: XY[] = [[0, 0]];
  const go = (m: number, turn: number, v: number) => { const n = Math.max(1, Math.round(m / v)); for (let i = 0; i < n; i++) { h += turn / n; x += (Math.sin((h * Math.PI) / 180) * m) / n; y += (Math.cos((h * Math.PI) / 180) * m) / n; out.push([x, y]); } };
  while (out.length < minutes * 60) {
    for (let k = 0; k < 3 + rnd() * 4; k++) { go(150 + rnd() * 250, (rnd() - 0.5) * 60, 13); go(60 / twist, side * (150 + rnd() * 40), 7); side = -side; }
    for (let k = 0; k < 4 + rnd() * 8; k++) go(120 + rnd() * 300, (rnd() - 0.5) * 130, 14);
    go(600 + rnd() * 2000, (rnd() - 0.5) * 50, 17);
  }
  return out;
}
const story = (xy: XY[], mode: Mode = 'car', every = 3) => {
  const points = xy.filter((_, i) => i % every === 0).map(([x, y], i) => ({ t: T0 + i * every * 1000, lat: LAT + y * M, lon: LON + x * E, seg: 0, acc: 5 }) as TrackPoint);
  return buildTimeline([{ id: 'l', ord: 0, source: 'recorded', status: 'completed', role: 'driver', startTz: 'Australia/Adelaide', endTz: 'Australia/Adelaide', meters: 1000, movingMs: 1, mode, points, start: points[0].t, end: points[points.length - 1].t, title: null, journeyId: 'j' } as unknown as StoryLeg], [], { legs: true, fine: true, open: true });
};
const H = 560, W = 390;
/** Watch it as the page does, and look at every lamp in sight each half second. */
function look(tl: ReturnType<typeof story>, speed: Speed) {
  const item = tl.items.find((i) => i.kind === 'move') as MoveItem, p = pathOf(item), zoom = chaseZoom(p, speed, W), mpp = metresPerPx(zoom, p.mid[1]), view = viewOfChase(p, speed, W, null), l = straight(standSteps(p, view, { lines: linesOf(tl) })) as StandingLamp[];
  const h = tall(zoom), half = halfWide(zoom), out = { lamps: l.length, seen: 0, over: 0, near: 0, least: Infinity, ahead: 0, apart: [] as number[], most: 0, empty: 0, frames: 0 };
  let cam: Moving | null = null; const step = tickOf(speed), every = Math.round(500 / step), ticks = Math.floor(item.len / (step * speed));
  for (let k = 0; k < ticks; k++) {
    const o = k * step * speed, s = { pos: item.at + o, stop: null, next: 0 }, m = runAt(p, Math.min(item.len, o + glideOf(speed) * speed * paceNow(tl, s, speed)));
    cam = calmCam(p, m, speed, W, cam, step); if (k % every) continue;
    const now = runAt(p, o), lit = l.slice(0, reached(l, now - passedBy(zoom, mpp))).slice(-KEPT), c = cam, on = lit.map((x) => ({ x, q: onScreen(c, H, x.p) })).filter(({ q }) => Math.abs(q.x) < W / 2 && Math.abs(q.y) < H / 2 && (q.x || q.y));
    // the trail as it is on the screen round here
    const t: XY[] = []; for (let d = 0; d < 900; d += 3) { if (now - d * mpp < 0) break; const q = onScreen(c, H, placeAt(p, now - d * mpp)); if (Math.abs(q.x) < W && Math.abs(q.y) < H) t.push([q.x, q.y]); }
    for (const { x, q } of on) {
      out.seen++; if (x.m > now) out.ahead++;
      // does the middle of the trail cross its post or its light
      if (t.some(([a, b], i) => i && Math.hypot(a - t[i - 1][0], b - t[i - 1][1]) < 12 && ((Math.abs(a - q.x) < 2 && b < q.y && b > q.y - h * 0.9) || Math.hypot(a - q.x - x.lean * h * ARM, b - q.y + h * 0.94) < 3))) out.over++;
    }
    on.forEach((a, i) => on.slice(i + 1).forEach((b) => { const d = Math.hypot(a.q.x - b.q.x, a.q.y - b.q.y); out.least = Math.min(out.least, d); out.apart.push(d); if (d < NEAREST * 0.8) out.near++; }));
    out.most = Math.max(out.most, on.length); out.frames++; if (!on.length && now > mpp * 300) out.empty++;
  }
  return out;
}
const note = (s: string) => { if (process.env.LAMP_NOTE) fs.appendFileSync(process.env.LAMP_NOTE, `${s}\n`); };

test('over forty made-up twisty roads at every speed: spaced as they are seen, off the trail, none ahead, and hardly ever none at all', () => {
  const all: Record<number, ReturnType<typeof look>[]> = {}, fails: unknown[] = [];
  for (let seed = 1; seed <= 40; seed++) { const tl = story(road(seed, 25, seed % 4 === 0 ? 2 : 1)); for (const s of SPEEDS) if (s > 2 || seed % 8 === 0) (all[s] ??= []).push(look(tl, s)); }
  for (const s of SPEEDS) {
    const a = all[s], sum = (k: 'seen' | 'over' | 'near' | 'ahead' | 'empty' | 'frames') => a.reduce((x, y) => x + y[k], 0), least = Math.min(...a.map((x) => x.least)), pairs = a.flatMap((x) => x.apart).length;
    note(`${s}x seen ${sum('seen')} over ${((100 * sum('over')) / sum('seen')).toFixed(2)}% least ${least.toFixed(0)} nearer than ${Math.round(NEAREST * 0.8)}: ${((100 * sum('near')) / pairs).toFixed(2)}% ahead ${sum('ahead')} none in sight ${((100 * sum('empty')) / sum('frames')).toFixed(1)}% on average ${(sum('seen') / sum('frames')).toFixed(1)} most ${Math.max(...a.map((x) => x.most))}`);
    fails.push([s, sum('ahead'), sum('over') / sum('seen') < 0.03, sum('near') / pairs < 0.04, sum('empty') / sum('frames') < 0.05, Math.max(...a.map((x) => x.most)) <= KEPT]);
  }
  // only on hairpins one after another is a post ever over the trail, and then mostly one long gone by
  expect(fails).toEqual(SPEEDS.map((s) => [s, 0, true, true, true, true]));
});
test('on an easy road they keep to one side, evenly', () => {
  const tl = story(Array.from({ length: 1800 }, (_, i): XY => [400 * Math.sin(i / 200), i * 14])), p = pathOf(tl.items[0] as MoveItem), l = straight(standSteps(p, viewOfChase(p, 50, W, null)));
  expect(l.length).toBeGreaterThan(10); expect(l.slice(1).filter((x, i) => x.lean !== l[i].lean).length).toBeLessThan(6);
  const gaps = l.slice(1).map((x, i) => x.m - l[i].m); expect(Math.max(...gaps) / Math.min(...gaps)).toBeLessThan(1.25);
});
test('none near a stop, over water or on rails; out and back along one road has one row', () => {
  const tl = story(Array.from({ length: 1200 }, (_, i): XY => [0, i * 14])), p = pathOf(tl.items[0] as MoveItem), v = viewOfChase(p, 50, W, null), stop = placeAt(p, 8000), mpp = metresPerPx(v.zoom, LAT);
  const l = straight(standSteps(p, v, { stops: [stop] })); for (const x of l) expect(Math.abs(x.m - 8000)).toBeGreaterThan(mpp * 40);
  const train = story(Array.from({ length: 1200 }, (_, i): XY => [0, i * 14]), 'train'), q = pathOf(train.items[0] as MoveItem); expect(straight(standSteps(q, viewOfChase(q, 50, W, null)))).toEqual([]);
  const back = story([...Array.from({ length: 900 }, (_, i): XY => [0, i * 14]), ...Array.from({ length: 900 }, (_, i): XY => [0, (899 - i) * 14])]), b = pathOf(back.items[0] as MoveItem), all = b.run[b.run.length - 1];
  expect(straight(standSteps(b, viewOfChase(b, 50, W, null))).filter((x) => x.m > all / 2 + mpp * 120).length).toBeLessThan(3);
});
test('the end, and the flat view: a few all along, clear of each other', () => {
  const tl = story(road(5, 60)), p = pathOf(tl.items[0] as MoveItem), zoom = 10.4, l = straight(standWholeSteps(tl, { zoom, pitch: 48, facing: () => 30 }, linesOf(tl)));
  expect(l.length).toBeGreaterThan(3); expect(l.length).toBeLessThanOrEqual(18); expect(new Set(l.map((x) => x.id)).size).toBe(l.length);
  const flat = viewOfChase(p, 50, W, 12); expect([flat.pitch, flat.facing(0)]).toEqual([0, 0]); expect(PITCH).toBe(60); expect(straight(standSteps(p, flat)).length).toBeGreaterThan(5); expect(GLIDE).toBeGreaterThan(0);
});
test('popping up: quickly, a little too big, then just right, and settled for good', () => {
  const k = Array.from({ length: 39 }, (_, i) => popAt(i * 10)); expect(k[0].k).toBeLessThan(0.4); expect(Math.max(...k.map((x) => x.k))).toBeCloseTo(1.18, 1); expect(Math.max(...k.map((x) => x.glow))).toBeLessThan(1.6); expect(popAt(POP)).toEqual({ k: 1, glow: 1 }); expect(popAt(9999)).toEqual({ k: 1, glow: 1 });
  for (let i = 1; i < k.length; i++) expect(Math.abs(k[i].k - k[i - 1].k)).toBeLessThan(0.1);
});
test('only the newest pops up, and only when they drove past it; none at all yet is no trouble', () => {
  const [a, b, c] = [1, 2, 3].map((id) => ({ id }) as StandingLamp);
  expect(grownBy(null, undefined, justOne(undefined, []))).toBe(POP);
  expect(justOne(undefined, [a])).toBe(true); expect(justOne(a, [a, b])).toBe(true); expect(justOne(b, [a, b])).toBe(false); expect(justOne(b, [a])).toBe(false); expect(justOne(a, [a, b, c])).toBe(false); expect(justOne(a, [])).toBe(false);
  expect(grownBy(null, b, true)).toBe(0); expect(grownBy({ of: b, ms: 95 }, b, false)).toBe(95); expect(grownBy({ of: a, ms: 95 }, b, false)).toBe(POP);
});
