import { A_FEW, Steps } from './bySteps';
import { CAMERA, Turn, longWay, turnTo } from './calm';
import { ChasePath, MoveItem, PITCH, PITCH_SMALL, TICK, chaseZoom, isSmall, pathSteps, placeAt, runAt } from './chase';
import { LonLat, bearing } from './geo';
import { SHAPE } from './lamp';
import { WayLamp, lampMode } from './replayLamps';
import { Speed, Timeline, onScreenPace } from './tripStory';

/**
 * Where the street lamps of a replay stand. They keep to one side of the road, right at its edge, and change sides only where a
 * post would be drawn over the trail from there (a road leaning that way, or running across the view: then they stand behind it). Spaced as they are seen, leaning view and all. There are none
 * ahead on a road that is new to the trip: each pops up as it is passed. Roads earlier parts went down have theirs already (`beenSteps`). Worked out once for a part of the trip and a height. Decoration only (core/lamp.ts).
 */
export interface StandingLamp extends WayLamp { /** on the screen: 1 right, -1 left */ lean: 1 | -1 }
/** At least this far from each other on the screen, in points, and this clear of a stop, where a photo may stand. */
export const NEAREST = 54, FROM_STOP = 46;
/** The tall of the picture (tools/lamps/pack.py), and how tall they are drawn at each of the map's zooms. */
export const PICTURE = 28, TALL: [number, number][] = [[13, 16.5], [16, 24], [18, 30]];
/** Half the widest the trail is ever drawn (PosterTripMap `street` and `byDay`), edge and all. */
const HALF: [number, number][] = [[6, 3.3], [10, 3.8], [14, 4.5], [16, 6.5], [18, 17], [19, 27]];
const at = (t: [number, number][], z: number) => { let i = 0; while (i < t.length - 1 && t[i + 1][0] < z) i++; const a = t[i], b = t[Math.min(t.length - 1, i + 1)]; return b[0] === a[0] ? a[1] : a[1] + (b[1] - a[1]) * Math.max(0, Math.min(1, (z - a[0]) / (b[0] - a[0]))); };
export const tall = (zoom: number) => at(TALL, zoom);
export const halfWide = (zoom: number) => at(HALF, zoom);
/** How high the light is and how big, as parts of the height (core/lamp.ts); and how far a foot keeps from the edge of the trail, the same for every lamp. */
export const { light: LIGHT, head: HEAD } = SHAPE.onMap, KEEP = 0.324;
/** Newest ones kept lit behind. They are soon out of sight. */
export const KEPT = 24;

/** The view they are seen in. `facing`: which way it looks, once they are `m` metres along. */
export interface View { zoom: number; pitch: number; facing: (m: number) => number }
/** The view following a trip at this speed. `flat`: nothing leans (less movement). */
export const viewOfChase = (p: ChasePath, speed: Speed, width: number, flat: number | null): View => {
  if (flat != null) return { zoom: flat, pitch: 0, facing: () => 0 };
  const zoom = chaseZoom(p, speed, width), far = onScreenPace(speed) / 46;
  if (isSmall(p)) return { zoom, pitch: PITCH_SMALL, facing: () => 0 };
  // the camera turns slowly, and long after a bend (chase.ts calmCam): gone through ahead of time, a step at a time and only as far as is asked
  const way = (m: number) => longWay(p, m, zoom, 140 * far, 320 * far), ms = [0], deg = [way(0) ?? 0]; let t: Turn = { deg: deg[0], rate: 0 }, o = 0;
  return { zoom, pitch: PITCH, facing: (m) => {
    while (o < p.item.len && ms[ms.length - 1] < m) { o += TICK * speed; const x = runAt(p, o); t = turnTo(t, way(x), TICK, CAMERA); ms.push(x); deg.push(t.deg); }
    let a = 0, b = ms.length - 1; while (a < b) { const k = (a + b) >> 1; if (ms[k] < m) a = k + 1; else b = k; }
    return deg[a];
  } };
};

/** Points of the screen, were the whole world laid out flat at this zoom. */
const flatten = (zoom: number) => {
  const w = 512 * 2 ** zoom, k = Math.PI / 180;
  return { xy: (p: LonLat): [number, number] => [((p[0] + 180) / 360) * w, (Math.log(Math.tan(Math.PI / 4 + (p[1] * k) / 2)) / (2 * Math.PI)) * w], back: (x: number, y: number): LonLat => [((((x / w) * 360) % 360) + 360) % 360 - 180, (2 * Math.atan(Math.exp((y / w) * 2 * Math.PI)) - Math.PI / 2) / k], w };
};
const STEP = 4, CELL = 48, /** how far past one they are while it is still in sight, in points */ SIGHT = [20, 90, 180, 280, 420, 600, 800];
class Near { // what is near a spot, without going over all of it
  private cells = new Map<string, number[]>();
  constructor(private cell = CELL) {}
  add(x: number, y: number) { const k = `${Math.floor(x / this.cell)},${Math.floor(y / this.cell)}`, had = this.cells.get(k); if (had) had.push(x, y); else this.cells.set(k, [x, y]); }
  *within(x: number, y: number, r: number): Generator<[number, number]> {
    const { cell } = this; for (let i = Math.floor((x - r) / cell); i <= Math.floor((x + r) / cell); i++) for (let j = Math.floor((y - r) / cell); j <= Math.floor((y + r) / cell); j++) { const c = this.cells.get(`${i},${j}`); if (c) for (let n = 0; n < c.length; n += 2) yield [c[n], c[n + 1]]; }
  }
}
/** The lines of a trip, as spots a few points apart. */
function* groundOf(lines: LonLat[][], zoom: number): Steps<Near> {
  const { xy, w } = flatten(zoom), out = new Near(); let done = 0;
  for (const l of lines) for (let i = 0; i < l.length; i++) {
    const b = xy(l[i]), a = i ? xy(l[i - 1]) : b, d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = d > w / 2 ? 1 : Math.max(1, Math.ceil(d / STEP));
    for (let k = 1; k <= n; k++) { if (++done % A_FEW === 0) yield; const f = k / n; out.add(d > w / 2 ? b[0] : a[0] + (b[0] - a[0]) * f, d > w / 2 ? b[1] : a[1] + (b[1] - a[1]) * f); }
  }
  return out;
}
/** Does nothing of the trail lie under a lamp standing here, seen this way? Its post rises straight up the screen, which is some way on over the ground where the view leans. */
function clear(ground: Near, x: number, y: number, h: number, half: number, squash: number, up: [number, number]): boolean {
  const long = h / squash, hx = x + up[0] * long * LIGHT, hy = y + up[1] * long * LIGHT, r = half + 1.5, rh = half + h * HEAD * 0.6;
  for (const [a, b] of ground.within(x + (up[0] * long) / 2, y + (up[1] * long) / 2, long / 2 + half + h * 0.4)) {
    const t = Math.max(0, Math.min(long, (a - x) * up[0] + (b - y) * up[1]));
    if (Math.hypot(a - x - up[0] * t, b - y - up[1] * t) < r || Math.hypot(a - hx, b - hy) < rh) return false;
  }
  return true;
}

/** `placed`: those of other parts already standing, when several parts are seen at once. */
export function* standSteps(path: ChasePath, view: View, o: { stops?: LonLat[]; lines?: LonLat[][]; placed?: StandingLamp[]; ground?: Near } = {}): Steps<StandingLamp[]> {
  const out: StandingLamp[] = [], { zoom, pitch } = view, k = Math.PI / 180;
  if (!lampMode(path.item.leg.mode)) return out;
  const ground = o.ground ?? (yield* groundOf(o.lines ?? [path.line], zoom)), { xy, back, w } = flatten(zoom), h = tall(zoom), half = halfWide(zoom), squash = Math.cos(pitch * k);
  const mpp = (40_075_016.7 * Math.cos(path.mid[1] * k)) / w, all = path.run[path.run.length - 1], off = half + h * KEEP, stops = (o.stops ?? []).map(xy), wideOf = NEAREST / squash, stood = new Near(Math.max(CELL, wideOf));
  for (const l of o.placed ?? []) stood.add(...xy(l.p));
  let ups: [number, number][] = [], asked = -Infinity, n = 0, side = 1, last = 0, heavy = false; // most spots cost next to nothing; one that is looked at closely is a step by itself
  const end = all - mpp * 18;
  for (let m = mpp * 30; m < end; m += mpp * STEP) {
    if (++n % 40 === 0 || heavy) { heavy = false; yield; }
    // every way it will be seen from, until it has gone by: the view goes on turning
    if (m - asked > mpp * 12) { asked = m; ups = SIGHT.map((q) => view.facing(m + q * mpp)).filter((f, i, all) => !i || Math.abs(f - all[i - 1]) > 2).map((f): [number, number] => [Math.sin(f * k), Math.cos(f * k)]); }
    const up = ups[0], [x, y] = xy(placeAt(path, m));
    // as it is seen: what lies up the screen is pressed together
    const apart = (dx: number, dy: number) => { let d = Infinity; for (const u of ups) d = Math.min(d, Math.hypot(dx * u[1] - dy * u[0], (dx * u[0] + dy * u[1]) * squash)); return d; }, seen = (a: number, b: number) => apart(a - x, b - y);
    let least = Infinity; for (const q of stood.within(x, y, wideOf)) least = Math.min(least, seen(q[0], q[1]));
    if (least < NEAREST) { m += mpp * Math.max(0, NEAREST - least - STEP); continue; } // nowhere nearer can do
    if (stops.some((s) => Math.hypot(s[0] - x, s[1] - y) < FROM_STOP)) continue;
    heavy = true;
    const go = bearing(placeAt(path, m - mpp * 20), placeAt(path, m + mpp * 20)) * k, right: [number, number] = [Math.cos(go), -Math.sin(go)];
    const since = m - last, late = since > mpp * NEAREST * 1.8; // a tangle of bends: as good as can be had there
    for (const s of [side, -side]) {
      if (s !== side) yield;
      const a = x + right[0] * off * s, b = y + right[1] * off * s, lean: 1 | -1 = (right[0] * up[1] - right[1] * up[0]) * s > 0 ? -1 : 1;
      if (!(late ? ups.slice(0, 5) : ups).every((u) => clear(ground, a, b, h, half, squash, u))) continue;
      let close = false; for (const q of stood.within(a, b, wideOf)) if (apart(q[0] - a, q[1] - b) < NEAREST - 6) { close = true; break; }
      if (close) continue;
      out.push({ id: out.length, p: back(a, b), over: ((go / k + 90 * s + 180) % 360 + 360) % 360, lit: true, rank: 0, m, lean }); stood.add(a, b); side = s; last = m;
      break;
    }
  }
  return out;
}
/** As far over the ground as the leaning view is looked into for roads gone down before, in points. Further off a lamp is a speck. */
export const IN_SIGHT = 640;
/** What is standing while this part is watched: on the roads earlier parts went down, and its own. */
export interface Row { road: ChasePath; index: number; zoom: number; been: StandingLamp[]; posts: StandingLamp[] }
/**
 * The lamps of one part of a trip, and those of every earlier part wherever this one comes in sight of it: after a stop the road behind is still
 * the road behind, and on the way home the lamps are there already. `was`: what stood a moment ago; seen from the same height they stay where they were.
 */
export function* rowSteps(tl: Timeline, index: number, road: ChasePath, view: View, o: { stops: LonLat[]; lines: LonLat[][]; was?: Row | null }): Steps<Row> {
  const { stops, lines, was } = o, ground = yield* groundOf(lines, view.zoom), been = yield* beenSteps(tl, index, road, view, { stops, ground, was });
  return { road, index, zoom: view.zoom, been, posts: yield* standSteps(road, view, { stops, ground, placed: been }) };
}
function* beenSteps(tl: Timeline, index: number, road: ChasePath, view: View, { stops, ground, was }: { stops: LonLat[]; ground: Near; was?: Row | null }): Steps<StandingLamp[]> {
  const before = tl.items.slice(0, index).filter((i): i is MoveItem => i.kind === 'move' && i.pts.length > 1 && lampMode(i.leg.mode)), out: StandingLamp[] = []; if (!before.length) return out;
  const { xy, w } = flatten(view.zoom), mpp = (40_075_016.7 * Math.cos((road.mid[1] * Math.PI) / 180)) / w, all = road.run[road.run.length - 1], APART = 80, cells = new Map<string, number[]>(), cellOf = (x: number, y: number) => `${Math.floor(x / IN_SIGHT)},${Math.floor(y / IN_SIGHT)}`; let n = 0;
  for (let m = 0; ; m = Math.min(all, m + mpp * APART)) { if (++n % A_FEW === 0) yield; const [x, y] = xy(placeAt(road, m)), k = cellOf(x, y), had = cells.get(k); if (had) had.push(x, y, m); else cells.set(k, [x, y, m]); if (m >= all) break; }
  /** how far along this part is nearest to there, or null when it never comes in sight of it */
  const from = (p: LonLat): number | null => { const [x, y] = xy(p); let best = IN_SIGHT, m: number | null = null; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const c = cells.get(cellOf(x + i * IN_SIGHT, y + j * IN_SIGHT)); if (c) for (let k = 0; k < c.length; k += 3) { const d = Math.hypot(c[k] - x, c[k + 1] - y); if (d < best) { best = d; m = c[k + 2]; } } } return m; };
  if (was && was.index < index && Math.abs(was.zoom - view.zoom) < 0.01) for (const l of [...was.been, ...was.posts]) { if (++n % 20 === 0) yield; if (from(l.p) != null) out.push(l); }
  // the stretches of them that come in sight
  const runs: { mode: MoveItem['leg']['mode']; pts: LonLat[] }[] = [];
  for (const i of before) {
    const { line } = yield* pathSteps(i); let run: LonLat[] | null = null;
    for (let k = 1; k < line.length; k++) {
      const a = xy(line[k - 1]), b = xy(line[k]), d = Math.hypot(b[0] - a[0], b[1] - a[1]), some = d > w / 2 ? 1 : Math.max(1, Math.ceil(d / 160));
      for (let j = 1; j <= some; j++) {
        if (++n % 20 === 0) yield;
        const f = (j - 1) / some, g = j / some, p = (t: number): LonLat => [line[k - 1][0] + (line[k][0] - line[k - 1][0]) * t, line[k - 1][1] + (line[k][1] - line[k - 1][1]) * t];
        if (d > w / 2 || from(p(g)) == null) { run = null; continue; }
        if (!run) runs.push({ mode: i.leg.mode, pts: (run = [p(f)]) }); run.push(p(g));
      }
    }
  }
  if (!runs.length) return out;
  // which way the view looks is worked out from the beginning, so not all of it at once
  for (let m = 0; m < all; m += all / Math.max(1, Math.ceil(road.item.len / 20_000))) { view.facing(m); yield; }
  for (const r of runs) {
    const path = yield* pathSteps({ kind: 'move', leg: { mode: r.mode }, at: 0, len: 1, pts: r.pts.map((p, o) => ({ o, t: null, p, acc: null })) } as unknown as MoveItem);
    for (const l of yield* standSteps(path, { ...view, facing: (m) => view.facing(from(placeAt(path, m)) ?? 0) }, { stops, ground, placed: out })) out.push(l);
  }
  return out;
}
/** Those to draw now, the newest last: the last few passed, and any other already lit that is in sight of `here`. Not more than the map can have at once. */
export function inSight({ been, posts, zoom }: Row, lit: number, here: LonLat): StandingLamp[] {
  const mpp = (40_075_016.7 * Math.cos((here[1] * Math.PI) / 180)) / (512 * 2 ** zoom), k = Math.cos((here[1] * Math.PI) / 180), last = Math.max(0, lit - KEPT);
  const old = [...been, ...posts.slice(0, last)].map((l) => ({ l, d: Math.hypot((l.p[0] - here[0]) * k, l.p[1] - here[1]) * 111_320 })).filter((x) => x.d < IN_SIGHT * mpp);
  const near = old.length <= KEPT ? old : [...old].sort((a, b) => a.d - b.d).slice(0, KEPT);
  return [...near.map((x) => x.l), ...posts.slice(last, lit)];
}
/** The end, with everywhere they went in view: spread over all of it, never more than `most`. */
export function* standWholeSteps(tl: Timeline, view: View, lines: LonLat[][], most = 18): Steps<StandingLamp[]> {
  const stops = tl.stops.flatMap((s) => (s.stop.lonlat ? [s.stop.lonlat] : [])), ground = yield* groundOf(lines, view.zoom), out: StandingLamp[] = [];
  for (const i of tl.items) if (i.kind === 'move' && i.pts.length > 1) out.push(...(yield* standSteps(yield* pathSteps(i as MoveItem), view, { stops, placed: out.slice(), ground })));
  return (out.length <= most ? out : Array.from({ length: most }, (_, k) => out[Math.round((k * (out.length - 1)) / (most - 1))])).map((l, id) => ({ ...l, id }));
}
/** Along a drive looked at by itself: the same, over all of it that is in sight (west, south, east, north; a little past the edges, so a small move finds them standing). */
export function* standAlongSteps(parts: LonLat[][], zoom: number, sight: readonly number[] | null, most = 18): Steps<StandingLamp[]> {
  const lines: LonLat[][] = []; let n = 0;
  const [W, S, E, N] = sight ?? [-Infinity, -Infinity, Infinity, Infinity], wide = sight ? (E - W) / 4 : 0, high = sight ? (N - S) / 4 : 0;
  const near = (a: LonLat, b: LonLat) => Math.max(a[0], b[0]) > W - wide && Math.min(a[0], b[0]) < E + wide && Math.max(a[1], b[1]) > S - high && Math.min(a[1], b[1]) < N + high;
  for (const l of parts) { let run: LonLat[] = []; for (let i = 1; i < l.length; i++) { if (++n % A_FEW === 0) yield; if (near(l[i - 1], l[i])) { if (!run.length) lines.push((run = [l[i - 1]])); run.push(l[i]); } else run = []; } }
  const items = lines.map((l) => ({ kind: 'move', leg: { mode: 'car' }, pts: l.map((p, o) => ({ o, t: null /* a line, not a recording: nothing in it is a phone standing still */, p, acc: null })) }));
  return yield* standWholeSteps({ items, stops: [] } as unknown as Timeline, { zoom, pitch: 0, facing: () => 0 }, lines, most);
}
/** How far past one they are as it comes on, in metres: it pops up beside them, never in front. */
export const passedBy = (zoom: number, mpp: number) => tall(zoom) * 0.7 * mpp;

/** How long one takes to pop up, and how big it and its glow are on the way: up quickly, a little too big, and settled. */
export const POP = 380;
export function popAt(ms: number): { k: number; glow: number } {
  const t = Math.max(0, Math.min(1, ms / POP));
  if (t >= 1) return { k: 1, glow: 1 };
  const k = t < 0.5 ? 0.3 + 0.88 * Math.sin((t / 0.5) * (Math.PI / 2)) : 1 + 0.18 * (0.5 + 0.5 * Math.cos(((t - 0.5) / 0.5) * Math.PI));
  return { k, glow: t < 0.5 ? k : 1 + (k - 1) * 2.6 };
}
/** One more than a moment ago, on the same road: that one pops up. After a leap along the trip, or another height, they are all simply there. */
export const justOne = (had: StandingLamp | undefined, lamps: StandingLamp[]) => lamps.length > 0 && lamps[lamps.length - 1] !== had && lamps[lamps.length - 2] === had;
/** How long the newest has been popping up, in ms. */
export const grownBy = (pop: { of: StandingLamp; ms: number } | null, newest: StandingLamp | undefined, fresh: boolean) => (pop && pop.of === newest ? pop.ms : fresh ? 0 : POP);
