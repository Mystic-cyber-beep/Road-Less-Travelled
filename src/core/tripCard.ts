import { LonLat, haversine, simplify } from './geo';
import { MapSize, StampView, onStamp } from './postcard';
import { effectivePurpose } from './purpose';
import { fmtKm } from './units';

/**
 * The new-roads postcard: what it may show of somebody's own trip. Everything here is pure, and it is the only
 * way a trip's line reaches a card, so a card can't be handed the whole recording.
 *
 * Left out of every card: where the trip began and ended, home, work, and anywhere they often start or finish.
 * The hole that leaves isn't centred on the place itself, and is the same hole every time, so neither one card nor a
 * hundred of them point at the door in the middle.
 */
export const HIDE_M = 1000;
const HOLE_M = 1500, SHIFT_M = 450, SHORTEST_M = 400, STEP_M = 30, JUMP_M = 1500;
export interface Hole { at: LonLat; r: number }

/** The same small shift for the same place, whichever way the GPS wobbled: worked out from its 200 m square. */
function hole(p: LonLat): Hole {
  const kLat = 111_320, kLon = kLat * Math.max(0.05, Math.cos((p[1] * Math.PI) / 180));
  const gx = Math.round((p[0] * kLon) / 200), gy = Math.round((p[1] * kLat) / 200);
  let n = Math.imul(gx, 73856093) ^ Math.imul(gy, 19349663); n = Math.imul(n ^ (n >>> 13), 1274126177); n ^= n >>> 16;
  const turn = ((n >>> 0) % 3600) / 3600 * 2 * Math.PI, far = 150 + ((n >>> 0) % (SHIFT_M - 150));
  return { at: [p[0] + (Math.cos(turn) * far) / kLon, p[1] + (Math.sin(turn) * far) / kLat], r: HOLE_M };
}
/** Places somebody starts or finishes at again and again (three times or more, within 250 m), whether or not they ever told us they live there. */
export function often(ends: LonLat[]): LonLat[] {
  const near: { p: LonLat; n: number }[] = [];
  for (const p of ends) { const g = near.find((x) => haversine(x.p, p) < 250); if (g) g.n++; else near.push({ p, n: 1 }); }
  return near.filter((g) => g.n >= 3).map((g) => g.p);
}
export const holes = (o: { /** each recording's first and last point, of this trip */ ends: LonLat[]; /** home and work, when they were set */ own?: LonLat[]; /** the ends of other trips */ others?: LonLat[] }): Hole[] =>
  [...o.ends, ...(o.own ?? []), ...often([...(o.others ?? []), ...o.ends])].map(hole);

const inside = (p: LonLat, hs: Hole[]) => hs.some((h) => haversine(p, h.at) < h.r);
const lengthOf = (l: LonLat[]) => { let m = 0; for (let i = 1; i < l.length; i++) m += haversine(l[i - 1], l[i]); return m; };

/** The lines with the holes cut out of them. A jump where nothing was recorded is a gap, not a straight road. */
export function cutOut(lines: LonLat[][], hs: Hole[], shortest = SHORTEST_M): LonLat[][] {
  const out: LonLat[][] = [];
  for (const l of lines) {
    let run: LonLat[] = [];
    const end = () => { if (run.length > 1 && lengthOf(run) >= shortest) out.push(simplify(run, 15)); run = []; };
    l.forEach((p, i) => {
      const from = l[i - 1], d = from ? haversine(from, p) : 0;
      if (d > JUMP_M) end();
      else if (d > STEP_M) for (let k = 1, n = Math.ceil(d / STEP_M); k < n; k++) { // a long straight can cross a hole between its two ends
        const q: LonLat = [from[0] + ((p[0] - from[0]) * k) / n, from[1] + ((p[1] - from[1]) * k) / n];
        if (inside(q, hs)) end(); else run.push(q);
      }
      if (inside(p, hs)) end(); else run.push(p);
    });
    end();
  }
  return out;
}

export interface TripRow { status: string; activity: string | null; purpose: string | null; distance_m: number; new_m: number; ended_at: number | null }
/**
 * "11 km", exactly as the trip's own page says it, or null while the roads haven't been matched yet, and for walks and
 * all-familiar drives. Never a guess.
 */
export function newRoad(j: TripRow): string | null {
  if (j.status !== 'complete' || j.activity === 'walk') return null;
  const m = Math.min(j.new_m, j.distance_m);
  return m >= 500 ? fmtKm(m) : null;
}
/** Never a work trip: where somebody works, and who for, isn't theirs alone to show. */
export const mayShow = (j: TripRow) => !!j.ended_at && j.status !== 'recording' && j.status !== 'paused' && effectivePurpose(j).purpose !== 'work';
export const worthACard = (j: TripRow, photos: number) => mayShow(j) && (photos > 0 || newRoad(j) != null);

/**
 * What to call it: a public place they stopped at, else a town they passed through. Never the first or last town (that
 * is where they live, as often as not) and never the trip's own title, which is made from those.
 */
export function tripName(stops: { name: string | null; lonlat: LonLat }[], towns: string[], hs: Hole[]): string | null {
  const stop = stops.find((s) => s.name && !inside(s.lonlat, hs));
  if (stop) return stop.name;
  const ends = new Set([towns[0], towns[towns.length - 1]]), mid = towns.slice(1, -1).filter((x) => !ends.has(x));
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
/** A piece of road for a post: the longest one left after the cuts, thinned to what a post may carry. */
export function longest(lines: LonLat[][], most = 400): LonLat[] | null {
  const l = [...lines].sort((a, b) => lengthOf(b) - lengthOf(a))[0];
  if (!l || lengthOf(l) < 1500) return null;
  for (let t = 25; ; t *= 2) { const s = simplify(l, t); if (s.length <= most) return s; }
}
/** The lines as they are drawn on the picture. */
export const drawnPath = (lines: LonLat[][], view: StampView, size: MapSize) => lines.map((l) => `M${l.map((p) => onStamp(view, p, size).join(' ')).join('L')}`).join('');
