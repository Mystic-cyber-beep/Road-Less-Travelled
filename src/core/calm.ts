import { LonLat, bearing, haversine } from './geo';
import type { ChasePath } from './chase';
import { metresPerPx, placeAt, runAt } from './chase';
import type { Play, Speed, Timeline } from './tripStory';

/**
 * How things move when a journey is watched back, in the app and in the film: slowly enough to sit back and
 * enjoy. Nothing recorded is changed; only how fast the view and the vehicle's picture turn, and how gently
 * they start and stop. One place for it, so the replay and the film feel the same.
 */
export interface Turn { deg: number; rate: number }
/** `most`: degrees a second. `gain`: how fast that may change, degrees a second each second. `ease`: seconds it likes to take. */
export interface Limits { most: number; gain: number; ease: number }
export const CAMERA: Limits = { most: 6, gain: 3, ease: 2.4 };
export const CAR: Limits = { most: 22, gain: 20, ease: 0.9 };
/** Following the road in directions: quick enough for a real corner, still without a jerk. */
export const GUIDE: Limits = { most: 40, gain: 60, ease: 0.9 };
/** The car in the first chase view was 92 points long: far too much. Then 37, and Kara asked for "just that little bit smaller". */
export const CAR_SIZE = 29;
/** In the replay it is smaller again, and smallest when it zooms: "just like a little car, like zooming around". `near`: on the map that leans back; else on the flat one. */
export const replayCar = (speed: Speed, near = true): number => (near ? (speed >= 50 ? 24 : 26) : speed >= 50 ? 46 : 50);

const STEP = 0.05;
/**
 * Turn towards `to`, speeding up and slowing down gently and never faster than allowed. `to` null: nothing to
 * turn to, so come to rest. The answer isn't wrapped to 0..360: gliding to it never goes the long way round.
 */
export function turnTo(was: Turn, to: number | null, ms: number, l: Limits, /** `to` says by itself which way round */ counted = false): Turn {
  let { deg, rate } = was;
  const goal = to == null ? null : counted ? to : deg + ((((to - deg) % 360) + 540) % 360) - 180;
  for (let left = Math.min(2000, ms) / 1000; left > 1e-6; left -= STEP) {
    const dt = Math.min(STEP, left), d = goal == null ? 0 : goal - deg;
    // never faster than it can still slow down from
    const want = Math.sign(d) * Math.min(l.most, Math.abs(d) / l.ease, Math.sqrt(2 * l.gain * Math.abs(d)));
    rate += Math.max(-l.gain * dt, Math.min(l.gain * dt, want - rate));
    deg += rate * dt;
  }
  return { deg, rate };
}

/** The general way the road goes: from a few seconds back to several seconds on, as watched. Null where it only doubles back. */
export function longWay(p: ChasePath, m: number, zoom: number, back = 140, on = 320): number | null {
  const mpp = metresPerPx(zoom, p.mid[1]), a = placeAt(p, m - mpp * back), b = placeAt(p, m + mpp * on), d = haversine(a, b);
  return d < Math.min(mpp * (back + on) * 0.3, p.run[p.run.length - 1] * 0.3) || d < 2 ? null : bearing(a, b);
}
/** The way the vehicle itself points: the road just around it, so it starts into a bend a little before it. */
export const nearWay = (p: ChasePath, m: number, zoom: number) => longWay(p, m, zoom, 24, 52);

/** The way the road goes, all along it, without ever starting again at north: left is always down and right always up, so what follows it turns back the way it came and never round and round. */
interface Course { run: number[]; way: number[]; sum: number[] }
const courses = new WeakMap<ChasePath, Course>();
function courseOf(p: ChasePath): Course {
  const had = courses.get(p);
  if (had) return had;
  const run = [0], way: number[] = [], sum = [0];
  for (let i = 1; i < p.line.length; i++) { // the line as drawn: what the phone wandered while it stood still isn't on it
    const m = p.run[p.idx[i]], a = bearing(p.line[i - 1], p.line[i]), was = way[way.length - 1];
    if (m <= run[run.length - 1]) continue;
    way.push(was == null ? a : was + ((((a - was) % 360) + 540) % 360) - 180);
    sum.push(sum[sum.length - 1] + way[way.length - 1] * (m - run[run.length - 1])); run.push(m);
  }
  const out = { run, way, sum }; courses.set(p, out);
  return out;
}
/** The way the road goes on the whole from `r` metres back to `r` metres on, in the turning of its `Course`. Null: it goes nowhere. */
export function wayAround(p: ChasePath, m: number, r: number): number | null {
  const { run, way, sum } = courseOf(p), n = way.length;
  if (!n) return null;
  const upTo = (x: number) => {
    if (x <= 0) return x * way[0];
    if (x >= run[n]) return sum[n] + (x - run[n]) * way[n - 1];
    let lo = 0, hi = n; while (lo < hi - 1) { const k = (lo + hi) >> 1; if (run[k] <= x) lo = k; else hi = k; }
    return sum[lo] + way[lo] * (x - run[lo]);
  };
  return (upTo(m + r) - upTo(m - r)) / (2 * r);
}
/** How many seconds of road, each way, a vehicle's heading is made of, and how far ahead of it that looks. At ten times and under it stays true to each corner. */
const LOOK = { fast: { r: 1.8, on: 0.3 }, slow: { r: 0.7, on: 0.2 } };
const aSecondOf = (p: ChasePath, speed: Speed) => (p.run[p.run.length - 1] / Math.max(1, p.item.len / 1000)) * speed;
/** Which way to point it on the flat map, where nothing leans or turns: above ten times the road as a whole, else what was recorded. */
export const facing = (p: ChasePath | null, o: number, speed: Speed, recorded: number | null): number | null => {
  const d = p && speed > 10 && recorded != null ? wayAround(p, runAt(p, o), Math.max(1, aSecondOf(p, speed) * LOOK.fast.r)) : null;
  return d == null ? recorded : ((d % 360) + 360) % 360;
};
/** `add`: whole turns between the car's own turning and its road's. */
export interface Steering extends Turn { of: ChasePath; add: number }
/** Faster than a big car turns, so it is never left facing back down the road; slow enough to be followed by eye. */
export const LITTLE: Limits = { most: 60, gain: 150, ease: 0.3 };
/**
 * Which way the vehicle points in a replay: the way the road goes as it is seen from this height, not at each kink. It looks the same few
 * seconds back and on at every speed (never less than 30 points on the screen), and a little ahead, so it leans into a bend as it comes.
 * It used to chase the two nearest points of the road, was left behind by every hairpin, and then took the short way to the next: round and round.
 */
export function steer(was: Turn | Steering | null, p: ChasePath, m: number, zoom: number, speed: Speed, ms: number): Steering {
  const px = metresPerPx(zoom, p.mid[1]), aSecond = aSecondOf(p, speed), look = speed > 10 ? LOOK.fast : LOOK.slow;
  const to = wayAround(p, m + aSecond * look.on, Math.max(px * 30, aSecond * look.r));
  if (!was) return { deg: to ?? 0, rate: 0, of: p, add: 0 };
  if (to == null) return { ...turnTo(was, null, ms, LITTLE), of: p, add: 'add' in was ? was.add : 0 };
  // another part of the road: the nearest way to face it. On the same one, the turns it has made are its own
  let add = 'of' in was && was.of === p ? was.add : Math.round((was.deg - to) / 360) * 360;
  if (Math.abs(to + add - was.deg) > 270) add = Math.round((was.deg - to) / 360) * 360;
  return { ...turnTo(was, to + add, ms, LITTLE, true), of: p, add };
}
/** Where to draw the vehicle's picture: on its road, without shaking at every small kink. Never further off the line than the picture itself covers. */
export const glidePlace = (p: ChasePath, m: number, zoom: number): LonLat => calmPlace(p, m, metresPerPx(zoom, p.mid[1]) * 14);

/**
 * What to centre the view on: the middle of the road from `reach` metres back to `reach` metres on, so a kink
 * moves the vehicle a little on the screen instead of shaking the whole map. The vehicle stays on its true line.
 */
export function calmPlace(p: ChasePath, m: number, reach: number): LonLat {
  const all = p.run[p.run.length - 1], w = Math.max(0, Math.min(reach, m, all - m)), c = placeAt(p, m);
  let x = 0, y = 0, sum = 0;
  if (w) for (let i = -8; i <= 8; i++) {
    const q = placeAt(p, m + (w * i) / 9), k = 1 - Math.abs(i) / 9;
    x += k * (((((q[0] - c[0] + 180) % 360) + 360) % 360) - 180); y += k * (q[1] - c[1]); sum += k;
  }
  return sum ? [((((c[0] + x / sum + 180) % 360) + 360) % 360) - 180, c[1] + y / sum] : c;
}

/**
 * Where to show the traveller when `o` has been played: the same road, with the recording's own stops and
 * starts spread over a second or so. At 30 times real speed a set of traffic lights is otherwise a jolt.
 */
export function calmAt(p: ChasePath, o: number, speed: number): number {
  const { pts, len } = p.item, w = Math.min(700 * speed, o, len - o);
  if (!(w > 0)) return Math.max(0, Math.min(len, o));
  let m = 0;
  for (let i = -6; i <= 6; i++) m += runAt(p, o + (w * i) / 6) / 13;
  let lo = 0, hi = p.run.length - 1;
  while (lo < hi) { const k = (lo + hi) >> 1; if (p.run[k] < m) lo = k + 1; else hi = k; }
  if (!lo) return pts[0].o;
  const d = p.run[lo] - p.run[lo - 1];
  return pts[lo - 1].o + (pts[lo].o - pts[lo - 1].o) * (d > 0 ? (m - p.run[lo - 1]) / d : 1);
}

/** 0 to 1: how fast to play, this far from a start and from a stop. Speed builds evenly over about a second and a half. */
export function easedRate(played: number, length: number, speed: number, over = 900): number {
  const k = Math.min(played, length - played) / (over * speed);
  return Math.max(0.2, Math.sqrt(Math.max(0, Math.min(1, k))));
}
/** The same, from where a replay is now: gentle away from a stop and into the next one. */
export function paceNow(tl: Timeline, s: Play, speed: Speed): number {
  const i = tl.items.findIndex((x) => s.pos >= x.at && s.pos < x.at + x.len), it = tl.items[i];
  if (it?.kind !== 'move') return 1; // a flight or a gap is timed for watching already
  const from = Math.max(tl.stops[s.next - 1]?.at ?? 0, tl.items[i - 1]?.kind === 'move' ? 0 : it.at);
  const to = Math.min(tl.stops[s.next]?.at ?? tl.total, tl.items[i + 1]?.kind === 'move' ? Infinity : it.at + it.len);
  return easedRate(s.pos - from, to - from, speed);
}
/** Where the trail ends while it plays. The phone takes a frame or two to begin each glide, and that is allowed for: a little short, under the vehicle, rather than ever in front of it. */
export function trailAt(tl: Timeline, s: Play, speed: Speed): number {
  const it = tl.items.find((x) => s.pos >= x.at && s.pos < x.at + x.len);
  return it?.kind === 'move' ? Math.max(it.at, s.pos - (speed >= 200 ? 44 : 22) * speed * paceNow(tl, s, speed)) : s.pos;
}
