import { Moving, followCam } from './chase';
import { LonLat, bearing, bearingDiff, haversine, projectToSegment } from './geo';
import { RoadLamp, lampBeside } from './lampsAhead';
import { NavState, NavView, RoutePlan } from './navigation';
import { GOLD } from './litMap';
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
/** Which way the route goes here. */
export const wayOn = (p: RoutePlan, m: number): number => bearing(placeOn(p, m - 8), placeOn(p, m + 8));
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

/** Street lamps along the way already gone: this far apart (only a short stretch behind the car is on the screen), and the nearest this far behind. */
const LAMPS = { drive: { apart: 35, behind: 20 }, walk: { apart: 20, behind: 7 }, most: 5 };
/**
 * The street lights come on behind them: one more each time a place for one is passed. Never one ahead, and none that would
 * stand on or in front of the way still to go (a U-turn, a roundabout, a road doubling back), so neither the turn nor the
 * road is ever covered. Each keeps its place, so nothing jumps; on a faster road every second or fourth, so they never flicker
 * by. `facing`: which way the map looks.
 */
export function lampsGone(p: RoutePlan, along: number, facing: number, walk: boolean, speed = 0): RoadLamp[] {
  const { apart: a, behind } = walk ? LAMPS.walk : LAMPS.drive, some = walk || speed < 18 ? 1 : speed < 25 ? 2 : 4, apart = a * some, me = placeOn(p, along), out: RoadLamp[] = [], line = p.route.line;
  const next: LonLat[] = [me];
  for (let i = 1; i < p.along.length && p.along[i - 1] < along + 400; i++) if (p.along[i] > along) next.push(line[i]);
  for (let k = Math.floor((along - behind) / apart); k > 0 && out.length < LAMPS.most; k--) {
    const m = k * apart, at = placeOn(p, m), l = lampBeside(k * some, at, bearing(placeOn(p, m - 8), placeOn(p, m + 8)), walk, true);
    if (haversine(me, l.p) < behind * 0.7 || bearingDiff(bearing(me, l.p), facing) < 100) continue;
    if (next.some((q, i) => i > 0 && projectToSegment(l.p, next[i - 1], q).dist < (i === 1 ? 6 : 16))) continue;
    out.push(l);
  }
  return out.reverse();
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
/**
 * The way still to go: by day the look's own strong colour; on a dark map a pale street that nobody has lit yet, for what is behind them
 * turns gold, and the two must never be taken for each other.
 */
export const wayAhead = (l: Look, walk = false): { line: string; edge: string } => (l.night ? { line: '#FFF6E2', edge: GOLD.edge } : { line: walk ? l.travel.walking : l.travel.driving, edge: l.travelEdge });
/** It stands out from everything a road runs over, and from its own edge. */
export const wayStandsOut = (l: Look, walk = false): boolean => { const { line, edge } = wayAhead(l, walk); return contrast(line, edge) >= 4.5 && grounds(l).every((g) => contrast(line, g) >= 3); };
