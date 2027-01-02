import { LonLat, bearing, haversine } from './geo';
import { RoadFact, Route, RouteStep, Turn } from './navigation';

/** A place to go by way of: with a name it is a stop, and is said. Without one it only keeps them on a road somebody chose, and nothing is said there. */
export interface Via { at: LonLat; name?: string }
/** Which way a road leaves its first point: by the next one that isn't the same place again. */
const leaves = (l: LonLat[]): number | null => { const n = l.find((p) => haversine(p, l[0]) > 3); return n ? bearing(l[0], n) : null; };
/** The turn from the end of one way onto the next, or null when the road just goes on. */
function corner(a: LonLat[], b: LonLat[]): Turn | null {
  const out = leaves(b), back = leaves([...a].reverse()); if (out == null || back == null) return null;
  const d = ((back + 180 - out + 540) % 360) - 180, by = Math.abs(d);
  return by < 45 ? null : by > 165 ? 'u-turn' : `${by > 130 ? 'sharp-' : ''}${d < 0 ? 'right' : 'left'}` as Turn;
}
/** Ways one after another, each beginning where the last ended, as one way. Every part keeps its turns; only arriving and setting off again in the middle go. */
export function joinRoutes(parts: Route[], via: Via[]): Route {
  const line: LonLat[] = [], steps: RouteStep[] = [], limits: NonNullable<Route['limits']> = [], stops: NonNullable<Route['stops']> = [], about = new Set<RoadFact>(), notes = new Set<string>();
  let from = 0;
  parts.forEach((r, i) => {
    const last = i === parts.length - 1;
    line.push(...(line.length && haversine(line[line.length - 1], r.line[0]) < 1 ? r.line.slice(1) : r.line));
    // a stop right on a corner: the turn there is between two parts, so neither of them has it
    const turn = i && !r.steps.some((s) => s.at < 1 && s.turn !== 'start') ? corner(parts[i - 1].line, r.line) : null;
    if (turn) steps.push({ turn, at: from, ...(r.steps[0]?.road ? { road: r.steps[0].road } : {}) });
    for (const s of r.steps) if ((i === 0 || s.turn !== 'start') && (last || s.turn !== 'arrive')) steps.push({ ...s, at: s.at + from });
    for (const l of r.limits ?? []) limits.push({ ...l, from: l.from + from, to: l.to + from });
    from += r.distance;
    if (!last) { stops.push({ ...via[i], along: from }); if (via[i].name) steps.push({ turn: 'stop', at: from, road: via[i].name }); }
    r.about?.forEach((x) => about.add(x)); if (r.note) notes.add(r.note);
  });
  const sum = (f: (r: Route) => number | undefined) => parts.reduce((n, r) => n + (f(r) ?? 0), 0), dirt = sum((r) => r.unsealed), [first] = parts;
  return { ...first, line, steps, limits, stops, distance: from, duration: sum((r) => r.duration), about: [...about], note: [...notes].join(' ') || undefined, ...(dirt ? { unsealed: dirt } : {}), ...(first.fresh != null ? { fresh: sum((r) => r.fresh) } : {}), at: parts[parts.length - 1].at };
}
const PASSED = 60; // m
/**
 * Where a new way still has to go: not what they have been to, and not a place that only shaped the way, once they are nearer to what comes after
 * it than that place is. Nobody is turned around just to go past it.
 */
export function viaLeft(stops: Route['stops'], along: number, here: LonLat, to: LonLat): Via[] {
  const left = (stops ?? []).filter((s) => s.along > along + PASSED);
  while (left.length && !left[0].name && haversine(here, left[1]?.at ?? to) < haversine(left[0].at, left[1]?.at ?? to)) left.shift();
  return left.map(({ at, name }) => ({ at, ...(name ? { name } : {}) }));
}
