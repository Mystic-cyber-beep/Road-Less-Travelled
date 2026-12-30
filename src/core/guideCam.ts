import { Moving, followCam } from './chase';
import { LonLat, bearing, haversine } from './geo';
import { NavState, NavView, RoutePlan } from './navigation';
import { Look, contrast, grounds, mix } from './posterMap';

/** Where the leaning map looks while someone is guided: from behind them, along the road they're on. Pure; the lean and the turning are the chase view's own (core/chase.ts). */

/** The place this many metres along the route. */
export function placeOn(p: RoutePlan, m: number): LonLat {
  const { along } = p, line = p.route.line, x = Math.max(0, Math.min(along[along.length - 1], m));
  let lo = 0, hi = along.length - 1;
  while (lo < hi) { const k = (lo + hi + 1) >> 1; if (along[k] <= x) lo = k; else hi = k - 1; }
  const i = Math.min(line.length - 2, lo), d = along[i + 1] - along[i], k = d > 0 ? Math.min(1, (x - along[i]) / d) : 0;
  return [line[i][0] + (line[i + 1][0] - line[i][0]) * k, line[i][1] + (line[i + 1][1] - line[i][1]) * k];
}
/** The camera: the poster maps' own follow camera, told which way the road goes next so it turns before the bend, not after. */
export function guideCam(p: RoutePlan, s: NavState, v: NavView, me: { at: LonLat; speed: number | null; heading: number | null }, prev: Moving | null, ms: number, walk: boolean, width: number): Moving {
  const on = v.phase === 'following', speed = Math.max(0, me.speed ?? 0), reach = walk ? 25 : Math.max(45, speed * 4);
  const a = placeOn(p, s.along - reach * 0.3), b = placeOn(p, s.along + reach);
  const heading = on ? (haversine(a, b) > 4 ? bearing(a, b) : null) : speed > (walk ? 0.7 : 3) ? me.heading : null;
  // close to a turn, closer still
  const near = on && !walk && v.toNext != null && v.toNext < 250;
  return followCam({ at: on ? placeOn(p, s.along) : me.at, heading, metresPerSecond: near ? Math.min(speed, 8) : speed, onFoot: walk, width, prev, ms });
}
/** The road just travelled, for drawing it faded: only the last stretch, so a long trip costs no more than a short one. */
export function justDone(p: RoutePlan, along: number, m = 1500): LonLat[] {
  const from = Math.max(0, along - m), out: LonLat[] = [placeOn(p, from)];
  for (let i = 0; i < p.along.length; i++) if (p.along[i] > from && p.along[i] < along) out.push(p.route.line[i]);
  out.push(placeOn(p, along));
  return out;
}

/**
 * A poster made for a glance: every look keeps its own colours, but where the words sit on the sky it is deepened
 * until they are as readable as print (4.5 to 1), however low they run. Only Red Earth's sunset needs it.
 */
export function glanceLook(l: Look): Look {
  const at = (sky: Look['sky'], k: number) => (k < 0.55 ? mix(sky[0], sky[1], k / 0.55) : mix(sky[1], sky[2], (k - 0.55) / 0.45));
  for (let k = 0; k <= 1; k += 0.04) {
    const sky: Look['sky'] = k ? [l.sky[0], mix(l.sky[1], l.sky[0], k), mix(l.sky[2], l.sky[0], k)] : l.sky;
    if ([0, 0.2, 0.4, 0.55, 0.7, 0.8, 0.9].every((x) => contrast(l.skyText, at(sky, x)) >= 4.5)) return k ? { ...l, sky } : l;
  }
  return l;
}
/** The way to go stands out from everything a road runs over, and from its own edge. */
export const wayStandsOut = (l: Look, walk = false): boolean => { const c = walk ? l.travel.walking : l.travel.driving; return contrast(c, l.travelEdge) >= 4.5 && grounds(l).every((g) => contrast(c, g) >= 3); };
