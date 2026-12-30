import { Cam, PITCH, easeBearing } from './chase';
import { LonLat, bearing, haversine } from './geo';
import { NavState, NavView, RoutePlan } from './navigation';

/** Where the leaning map looks while someone is guided: from behind them, along the road they're on. Pure; the lean and the turning are the chase view's own (core/chase.ts). */

/** The place this many metres along the route. */
export function placeOn(p: RoutePlan, m: number): LonLat {
  const { along } = p, line = p.route.line, x = Math.max(0, Math.min(along[along.length - 1], m));
  let lo = 0, hi = along.length - 1;
  while (lo < hi) { const k = (lo + hi + 1) >> 1; if (along[k] <= x) lo = k; else hi = k - 1; }
  const i = Math.min(line.length - 2, lo), d = along[i + 1] - along[i], k = d > 0 ? Math.min(1, (x - along[i]) / d) : 0;
  return [line[i][0] + (line[i + 1][0] - line[i][0]) * k, line[i][1] + (line[i + 1][1] - line[i][1]) * k];
}
/** Closer when slow, on foot, or with a turn coming up. */
export function guideZoom(speed: number, toNext: number | null, walk: boolean): number {
  if (walk) return 18.2;
  const v = Math.max(0, Math.min(31, speed)), cruise = 17.3 - (v / 31) * 2.1;
  return toNext != null && toNext < 250 ? Math.max(cruise, 16.9) : cruise;
}
export function guideCam(p: RoutePlan, s: NavState, v: NavView, me: { at: LonLat; speed: number | null; heading: number | null }, prev: Cam | null, ms: number, walk: boolean): Cam {
  const on = v.phase === 'following', speed = me.speed ?? 0;
  const center = on ? placeOn(p, s.along) : me.at, reach = walk ? 25 : Math.max(45, speed * 4);
  const a = placeOn(p, s.along - reach * 0.3), b = placeOn(p, s.along + reach);
  const way = on ? (haversine(a, b) > 4 ? bearing(a, b) : null) : speed > (walk ? 0.7 : 3) ? me.heading : null;
  return { center, zoom: guideZoom(speed, v.toNext, walk), pitch: walk ? 50 : PITCH, bearing: prev ? easeBearing(prev.bearing, way, ms, walk) : way ?? 0 };
}
/** The road just travelled, for drawing it faded: only the last stretch, so a long trip costs no more than a short one. */
export function justDone(p: RoutePlan, along: number, m = 1500): LonLat[] {
  const from = Math.max(0, along - m), out: LonLat[] = [placeOn(p, from)];
  for (let i = 0; i < p.along.length; i++) if (p.along[i] > from && p.along[i] < along) out.push(p.route.line[i]);
  out.push(placeOn(p, along));
  return out;
}
