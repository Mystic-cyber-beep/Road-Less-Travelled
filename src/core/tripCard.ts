import { newMetres, newRoadWords } from './newRoad';
import { A_FEW, Steps, straight } from './bySteps';
import { LonLat, haversine, lengthSteps, simplifySteps } from './geo';
import { JOIN_M, areaOf, outsideSteps } from './hidden';
import { apartSteps, homeZones } from './homeArea';
import { nearIndex } from './nearIndex';
import { MapSize, StampView } from './postcard';
import { effectivePurpose } from './purpose';
import { fmtKm } from './units';

/**
 * The new-roads postcard: what it may show of somebody's own trip. Everything here is pure, and it is the only
 * way a trip's line reaches a card, so a card can't be handed the whole recording.
 *
 * Left out of every card: where the trip began and ended, home, work, and anywhere they often start or finish.
 * The hole that leaves isn't centred on the place itself, is the same hole every time, and every square of the ground it touches is
 * left out whole; a road that ran into it stops at its last turn before that (core/hidden.ts).
 */
export const HIDE_M = 1000; // the same rule as everything else shared (core/homeArea.ts), twice as wide
export const SLACK_M = 30;
const SHORTEST_M = 400; // the drawn line may stray this far from the real one
export type Hole = { c: LonLat; r: number };

/** Places somebody starts or finishes at again and again (three times or more, within 250 m), whether or not they ever told us they live there. */
export const often = (ends: LonLat[]): LonLat[] => straight(oftenSteps(ends));
export function* oftenSteps(ends: LonLat[]): Steps<LonLat[]> {
  const near: { p: LonLat; n: number }[] = [], by = nearIndex<number>(250);
  let done = 0;
  for (const p of ends) { if (++done % 20 === 0) yield; let g = Infinity; for (const i of by.about(p)) if (i < g && haversine(near[i].p, p) < 250) g = i; if (g < Infinity) near[g].n++; else { by.add(p, near.length); near.push({ p, n: 1 }); } }
  return near.filter((g) => g.n >= 3).map((g) => g.p);
}
export const holes = (o: { /** each recording's first and last point, of this trip */ ends: LonLat[]; /** home and work, when they were set */ own?: LonLat[]; /** the ends of other trips */ others?: LonLat[]; /** what `often` said of them all, when it was worked out in steps before */ usual?: LonLat[]; /** this phone's own number (services/hideSecret.ts) */ secret: string }): Hole[] =>
  homeZones([...o.ends, ...(o.own ?? []), ...(o.usual ?? often([...(o.others ?? []), ...o.ends]))], HIDE_M + SLACK_M, o.secret);

const areas = new WeakMap<Hole[], ReturnType<typeof areaOf>>(), areaIn = (hs: Hole[]) => { let a = areas.get(hs); if (!a) areas.set(hs, (a = areaOf(hs))); return a; };
const inside = (p: LonLat, hs: Hole[]) => areaIn(hs).has(p);
const lengthOf = (l: LonLat[]) => { let m = 0; for (let i = 1; i < l.length; i++) m += haversine(l[i - 1], l[i]); return m; };

/** A saved line keeps only its bends (services/processing.ts): with a step this long in it, it can't say whether that was a straight road or a gap, and the recorded positions are asked. */
export const longStraight = (lines: LonLat[][]) => lines.some((l) => l.some((p, i) => i > 0 && haversine(l[i - 1], p) > JOIN_M));

/** The lines with the holes cut out of them, each piece by itself. A jump where nothing was recorded is a gap, not a straight road. They are recorded positions, or a saved line with no step longer than JOIN_M. */
export const cutOut = (lines: LonLat[][], hs: Hole[], shortest = SHORTEST_M): LonLat[][] => straight(cutOutSteps(lines, hs, shortest));
/** The same with places to stop: hours of driving are long to go through. */
export function* cutOutSteps(lines: LonLat[][], hs: Hole[], shortest = SHORTEST_M): Steps<LonLat[][]> {
  const out: LonLat[][] = [];
  for (const part of yield* apartSteps(lines, hs)) if ((yield* lengthSteps(part)) >= shortest) out.push(yield* simplifySteps(part, 15));
  return out;
}
/** Of these new roads, only what lies along the way that is drawn: a piece of one beyond the end of it would show which way it came from. */
export function* alongSteps(fresh: LonLat[][], way: LonLat[][], shortest = 60): Steps<LonLat[][]> {
  const by = nearIndex<LonLat>(WIDE_M), out: LonLat[][] = [], tips = way.flatMap((l) => [l[0], l[l.length - 1]]);
  if (!fresh.length) return out;
  let n = 0;
  const every = function* (l: LonLat[], step: number): Steps<LonLat[]> { const o = [l[0]]; for (let i = 1; i < l.length; i++) { const a = l[i - 1], b = l[i], k = Math.max(1, Math.ceil(haversine(a, b) / step)); for (let x = 1; x <= k; x++) { if (++n % A_FEW === 0) yield; o.push(x === k ? b : [a[0] + ((b[0] - a[0]) * x) / k, a[1] + ((b[1] - a[1]) * x) / k]); } } return o; };
  for (const l of way) for (const p of yield* every(l, 25)) { if (++n % A_FEW === 0) yield; by.add(p, p); }
  for (const l of fresh) {
    let run: LonLat[] = [];
    const end = function* (): Steps<void> { if (run.length > 1 && (yield* lengthSteps(run)) >= shortest) out.push(yield* simplifySteps(run, 4)); run = []; };
    for (const p of yield* every(l, 25)) {
      if (++n % A_FEW === 0) yield;
      let on = !tips.some((t) => haversine(t, p) < TIP_M);
      if (on) { on = false; for (const q of by.about(p)) if (haversine(q, p) < WIDE_M) { on = true; break; } }
      if (on) run.push(p); else yield* end();
    }
    yield* end();
  }
  return out;
}
/** A road as it is on the map lies this near to where the phone was on it, at most. */
const WIDE_M = 60, TIP_M = 80;
/**
 * The same lines with no more than `most` points in all, for keeping with a post. Each plainer line is made from the last, so a long one is
 * not gone through whole every time. A plainer line can cut a corner through a hole, so the holes are cut again every time.
 */
export const thin = (lines: LonLat[][], hs: Hole[], most: number): LonLat[][] => straight(thinSteps(lines, hs, most));
export function* thinSteps(lines: LonLat[][], hs: Hole[], most: number): Steps<LonLat[][]> {
  let out = lines;
  for (let t = 25; ; t *= 1.6) {
    const next: LonLat[][] = [];
    for (const l of out) next.push(...(yield* outsideSteps(yield* simplifySteps(l, t), areaIn(hs))).map((x) => x.line));
    out = next;
    if (out.reduce((n, l) => n + l.length, 0) <= most || t > 5000) return out;
  }
}

export interface TripRow { status: string; activity: string | null; purpose: string | null; distance_m: number; new_m: number; ended_at: number | null }
/**
 * "11 km", exactly as the trip's own page says it, or null while the roads haven't been matched yet, and for walks and
 * all-familiar drives. Never a guess.
 */
export function newRoad(j: TripRow): string | null {
  if (j.status !== 'complete' || j.activity === 'walk') return null;
  const m = newMetres(j);
  return m >= 500 ? newRoadWords(m) : null;
}
/** How far the app's memory of somebody's roads goes back: what was "new" in the first weeks is mostly just new to the app. */
export interface Before { drives: number; days: number }
/**
 * The figure and the words after it, no surer than the trip's own page. "Never driven before" is only said once there
 * have been enough drives here to know; until then it is what the page calls it, new road. A walk says how far was walked.
 */
export function figureOf(j: TripRow, passenger: boolean, before: Before): { figure: string; tail: string } | null {
  if (j.activity === 'walk') return j.status === 'complete' && j.distance_m >= 50 ? { figure: fmtKm(j.distance_m), tail: 'walked' } : null;
  const figure = newRoad(j);
  return figure ? { figure, tail: before.drives < 20 || before.days < 30 ? 'of new road' : passenger ? 'I’d never been down before' : 'I’d never driven before' } : null;
}
/** Never a work trip: where somebody works, and who for, isn't theirs alone to show. */
export const mayShow = (j: TripRow) => !!j.ended_at && j.status !== 'recording' && j.status !== 'paused' && effectivePurpose(j).purpose !== 'work';
export const worthACard = (j: TripRow, photos: number) => mayShow(j) && (photos > 0 || newRoad(j) != null || (j.activity === 'walk' && j.status === 'complete' && j.distance_m >= 3000)); // a shorter walk has no map left once its ends are hidden

/** How many photos a trip's row holds. */
export const photoCount = (x: string | null | undefined): number => { try { return JSON.parse(x || '[]').length; } catch { return 0; } };

/** The towns on the way, in order, without the first and the last. */
export const middleTowns = (towns: string[]) => { const ends = new Set([towns[0], towns[towns.length - 1]]); return towns.slice(1, -1).filter((x) => !ends.has(x)); };
/**
 * What to call it: a public place they stopped at, else a town they passed through. Never the first or last town (that
 * is where they live, as often as not) and never the trip's own title, which is made from those.
 */
export function tripName(stops: { name: string | null; lonlat: LonLat }[], towns: string[], hs: Hole[]): string | null {
  const stop = stops.find((s) => s.name && !inside(s.lonlat, hs));
  if (stop) return stop.name;
  const mid = middleTowns(towns);
  return mid[Math.floor(mid.length / 2)] ?? null;
}

/** The window that puts these points inside the clear part of the map, between what lies over it (all in the map's own units). */
export function clearView(points: LonLat[], size: MapSize, clear: { top: number; right: number; bottom: number; left: number }): StampView {
  const cw = size.w - clear.left - clear.right, ch = size.h - clear.top - clear.bottom;
  for (let z = 10; ; z--) { // never closer than z 10: a square asked for is some 30 km across, so asking says little about where
    const n = 2 ** z, xs = points.map((p) => ((p[0] + 180) / 360) * n), ys = points.map((p) => { const q = Math.sin((Math.max(-85, Math.min(85, p[1])) * Math.PI) / 180); return (0.5 - Math.log((1 + q) / (1 - q)) / (4 * Math.PI)) * n; });
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const k = Math.max(0.24 / size.w, (x1 - x0) / cw, (y1 - y0) / ch), w = k * size.w; // map squares per unit
    if (w <= 1.6 || z <= 1) return { z, w, h: k * size.h, x: (x0 + x1) / 2 - k * (clear.left + cw / 2), y: (y0 + y1) / 2 - k * (clear.top + ch / 2) };
  }
}
/** The longest of them, for a post's own route. */
export function longest(lines: LonLat[][]): LonLat[] | null {
  const l = [...lines].sort((a, b) => lengthOf(b) - lengthOf(a))[0];
  return l && lengthOf(l) >= 1500 ? l : null;
}
