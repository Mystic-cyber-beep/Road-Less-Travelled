import { Steps, straight } from './bySteps';
import { ChasePath, pathOf, pathSteps, placeAt } from './chase';
import { LonLat, bearing, haversine } from './geo';
import { CLEAR_OF, clearSteps } from './lampClear';
import type { RoadLamp } from './lampsAhead';
import type { Item, Mode, Timeline } from './tripStory';

/**
 * Street lamps along a trip being watched back: off ahead, each on as it is reached. Worked out once for each part of the trip and
 * each closeness of the view. They stand evenly on the screen rather than on the ground, so one comes on every few seconds
 * whether it is watched at twice or fifty times the real speed. Decoration only (core/lamp.ts).
 */
export interface WayLamp extends RoadLamp { /** how far along its part of the trip */ m: number }
/** At least this far apart and this far from the middle of the way, in points; and this clear of a stop, where a photo may stand. */
export const APART = 54, OFF = 18, CLEAR = 46;
/** Lit ones kept in sight behind, and waiting ones ahead. */
export const BEHIND = 50, WAITING = 9;
/** In a video, which draws its own. */
export const AHEAD = 6;
/** Lit this many points before they are level with it. */
export const LIT_BEFORE = 14;
/** How close the view has to be for them, in the map's own zoom. Watching never goes further out than 10.5 (a motorway at fifty times the speed); the end, with all of it in view, does. */
export const LAMPS_FROM = 7;
/** At most this many over the whole way, at the end. */
export const AT_END = 18;
/** How far apart they are then, in points. */
const END_APART = 30;
/** Along roads and paths. Not over water, on rails or in the air. */
export const lampMode = (m: Mode) => m !== 'train' && m !== 'ferry' && m !== 'flight';

/** Doubling, so another speed keeps every second one where it was instead of moving them all. */
const spacing = (foot: boolean, mpp: number, apart: number) => { const least = foot ? 30 : 110; return least * 2 ** Math.max(0, Math.ceil(Math.log2((mpp * apart) / least))); };
/** `mpp`: metres a point, at the height it is seen from. `from`, `to`: only this stretch of the way, in metres; each stands where it would have anyway. `step`: just this far apart, in metres. `clear`: how far from the middle of the way, in points. */
export const lampsAlong = (...a: Parameters<typeof lampsSteps>): WayLamp[] => straight(lampsSteps(...a));
/** The same with places to stop, for a long way. */
export function* lampsSteps(path: ChasePath, mpp: number, stops: LonLat[] = [], { apart = APART, clear = OFF, step: exact, from = 0, to = Infinity, lines = [path.line] }: { apart?: number; clear?: number; step?: number; from?: number; to?: number; /** every line drawn on that map: none stands in the middle of any */ lines?: LonLat[][] } = {}): Steps<WayLamp[]> {
  const { onFoot } = path, all = path.run[path.run.length - 1], step = exact ?? spacing(onFoot, mpp, apart), off = Math.max(onFoot ? 5 : 9, mpp * clear), reach = Math.max(6, mpp * 20), out: WayLamp[] = [];
  if (!lampMode(path.item.leg.mode)) return out;
  const free = yield* clearSteps(lines, off * CLEAR_OF);
  // the last one well before the end: that is where the footprints or the car come to rest
  for (let m = step * 0.75, k = 0; m < Math.min(to, all - mpp * OFF); m += step, k++) {
    if (m < from) continue;
    if (k % 10 === 0) yield;
    const way = bearing(placeAt(path, m - reach), placeAt(path, m + reach)), q = placeAt(path, m);
    for (const side of k % 2 ? [-1, 1] : [1, -1]) {
      const a = ((way + 90 * side) * Math.PI) / 180, p: LonLat = [q[0] + (Math.sin(a) * off) / (111_320 * Math.max(0.05, Math.cos((q[1] * Math.PI) / 180))), q[1] + (Math.cos(a) * off) / 110_900];
      if (!free(p)) continue;
      // out and back along one road has one row of them, already lit on the way home
      if (stops.some((s) => haversine(s, p) < mpp * CLEAR) || out.slice(exact ? -40 : -80).some((l) => haversine(l.p, p) < step * 0.55)) continue;
      out.push({ id: Math.round((m / step - 0.75) * (exact ? 1 : step / (onFoot ? 30 : 110))), p, over: (way - 90 * side + 360) % 360, lit: false, rank: 0, m }); // already far enough apart for how it is seen: none needs leaving out (lampsAhead.ts rank)
      break;
    }
  }
  return out;
}
/** Every line a trip draws on the map. */
export const linesOf = (tl: Timeline): LonLat[][] => (tl.items as Item[]).flatMap((i) => (i.kind === 'move' && i.pts.length > 1 ? [pathOf(i).line] : []));
/** How many have been reached: they are in order. */
export const reached = (l: WayLamp[], m: number) => { let lo = 0, hi = l.length; while (lo < hi) { const k = (lo + hi) >> 1; if (l[k].m <= m) lo = k + 1; else hi = k; } return lo; };
/** What the map is given: the newest lit ones, and the next few waiting. */
export const lampsNow = (l: WayLamp[], lit: number): RoadLamp[] => l.slice(Math.max(0, lit - BEHIND), lit + WAITING).map((x, i) => ({ id: x.id, p: x.p, over: x.over, rank: x.rank, lit: i < lit - Math.max(0, lit - BEHIND) }));
/** The end, with everywhere they went in view: evenly along all of it, all lit. */
export const lampsWhole = (tl: Timeline, mpp: number): RoadLamp[] => straight(lampsWholeSteps(tl, mpp));
export function* lampsWholeSteps(tl: Timeline, mpp: number): Steps<RoadLamp[]> {
  const stops = tl.stops.flatMap((s) => (s.stop.lonlat ? [s.stop.lonlat] : [])), lines = linesOf(tl), out: RoadLamp[] = [];
  for (const i of tl.items as Item[]) if (i.kind === 'move' && i.pts.length > 1) for (const l of yield* lampsSteps(yield* pathSteps(i), mpp, stops, { step: Math.max(30, mpp * END_APART), clear: 27 /* the line is wider there */, lines })) if (out.every((o) => haversine(o.p, l.p) > mpp * 26)) out.push({ id: out.length, p: l.p, over: l.over, lit: true, rank: 0 });
  return out.length <= AT_END ? out : Array.from({ length: AT_END }, (_, k) => out[Math.round((k * (out.length - 1)) / (AT_END - 1))]);
}
