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

const STEP = 0.05;
/**
 * Turn towards `to`, speeding up and slowing down gently and never faster than allowed. `to` null: nothing to
 * turn to, so come to rest. The answer isn't wrapped to 0..360: gliding to it never goes the long way round.
 */
export function turnTo(was: Turn, to: number | null, ms: number, l: Limits): Turn {
  let { deg, rate } = was;
  const goal = to == null ? null : deg + ((((to - deg) % 360) + 540) % 360) - 180;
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
