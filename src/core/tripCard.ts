import { newMetres, newRoadWords } from './newRoad';
import { A_FEW, Steps, straight } from './bySteps';
import { LonLat, haversine, lengthSteps, projectToSegment, simplifySteps } from './geo';
import { clearPartsSteps, homeZones } from './homeArea';
import { MapSize, StampView } from './postcard';
import { effectivePurpose } from './purpose';
import { fmtKm } from './units';

/**
 * The new-roads postcard: what it may show of somebody's own trip. Everything here is pure, and it is the only
 * way a trip's line reaches a card, so a card can't be handed the whole recording.
 *
 * Left out of every card: where the trip began and ended, home, work, and anywhere they often start or finish.
 * The hole that leaves isn't centred on the place itself, and is the same hole every time.
 */
export const HIDE_M = 1000; // the same rule as everything else shared (core/homeArea.ts), twice as wide
const SHORTEST_M = 400, JUMP_M = 1500, CLOSE_M = 40, SLACK_M = 30; // the drawn line may stray this far from the real one
export type Hole = { c: LonLat; r: number };

/** Places somebody starts or finishes at again and again (three times or more, within 250 m), whether or not they ever told us they live there. */
export function often(ends: LonLat[]): LonLat[] {
  const near: { p: LonLat; n: number }[] = [];
  for (const p of ends) { const g = near.find((x) => haversine(x.p, p) < 250); if (g) g.n++; else near.push({ p, n: 1 }); }
  return near.filter((g) => g.n >= 3).map((g) => g.p);
}
export const holes = (o: { /** each recording's first and last point, of this trip */ ends: LonLat[]; /** home and work, when they were set */ own?: LonLat[]; /** the ends of other trips */ others?: LonLat[] }): Hole[] =>
  homeZones([...o.ends, ...(o.own ?? []), ...often([...(o.others ?? []), ...o.ends])], HIDE_M + SLACK_M);

const inside = (p: LonLat, hs: Hole[]) => hs.some((h) => haversine(p, h.c) < h.r);
const lengthOf = (l: LonLat[]) => { let m = 0; for (let i = 1; i < l.length; i++) m += haversine(l[i - 1], l[i]); return m; };

/** Is there a stretch in it too long to say, from the line alone, whether it was a straight road or a gap? A saved line keeps only its bends (services/processing.ts). */
export const longStraight = (lines: LonLat[][]) => lines.some((l) => l.some((p, i) => i > 0 && haversine(l[i - 1], p) > JUMP_M));
/** A saved line keeps only its bends, so one step can be a kilometre of straight road. One that goes through a hole gets points along it, and loses what is in the hole, not the whole road. */
function* closerSteps(line: LonLat[], hs: Hole[]): Steps<LonLat[]> {
  const out: LonLat[] = [];
  let n = 0;
  for (const p of line) {
    if (++n % Math.max(1, Math.ceil(A_FEW / (hs.length + 1))) === 0) yield;
    const a = out[out.length - 1], m = a ? haversine(a, p) : 0;
    if (m > CLOSE_M && hs.some((h) => projectToSegment(h.c, a, p).dist < h.r)) for (let k = 1, of = Math.ceil(m / CLOSE_M); k < of; k++) { if (k % A_FEW === 0) yield; out.push([a[0] + ((p[0] - a[0]) * k) / of, a[1] + ((p[1] - a[1]) * k) / of]); }
    out.push(p);
  }
  return out;
}

/** The lines with the holes cut out of them, each piece by itself. A jump where nothing was recorded is a gap, not a straight road. */
export const cutOut = (lines: LonLat[][], hs: Hole[], shortest = SHORTEST_M): LonLat[][] => straight(cutOutSteps(lines, hs, shortest));
/** The same with places to stop: hours of driving are long to go through. */
export function* cutOutSteps(lines: LonLat[][], hs: Hole[], shortest = SHORTEST_M): Steps<LonLat[][]> {
  const runs: LonLat[][] = [], out: LonLat[][] = [];
  let n = 0;
  for (const l of lines) { let run: LonLat[] = []; for (const p of l) { if (++n % A_FEW === 0) yield; if (run.length && haversine(run[run.length - 1], p) > JUMP_M) { runs.push(run); run = []; } run.push(p); } runs.push(run); }
  for (const r of runs) for (const part of yield* clearPartsSteps(yield* closerSteps(r, hs), hs)) if ((yield* lengthSteps(part)) >= shortest) out.push(yield* simplifySteps(part, 15));
  return out;
}
/**
 * The same lines with no more than `most` points in all, for keeping with a post. Each plainer line is made from the last, so a long one is
 * not gone through whole every time. A plainer line can cut a corner through a hole, so the holes are cut again every time.
 */
export const thin = (lines: LonLat[][], hs: Hole[], most: number): LonLat[][] => straight(thinSteps(lines, hs, most));
export function* thinSteps(lines: LonLat[][], hs: Hole[], most: number): Steps<LonLat[][]> {
  let out = lines;
  for (let t = 25; ; t *= 1.6) {
    const next: LonLat[][] = [];
    for (const l of out) next.push(...yield* clearPartsSteps(yield* simplifySteps(l, t), hs));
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
