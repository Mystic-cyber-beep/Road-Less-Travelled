import { Steps, straight } from './bySteps';
import { metresPerPx } from './chase';
import { LonLat, bearing, haversine, lerp } from './geo';
import { CLEAR_OF, clearSteps } from './lampClear';
import { OUT, RoadLamp } from './lampsAhead';
import type { Way } from './roads';

/**
 * Street lamps on your own map: lit along the streets you have been down, off on the ones close by that you haven't. About one to a
 * thumb's width of screen, however close or far the map is. Every stretch of road has a number of its own, and the lowest in each
 * square of ground gets the lamp; the squares fit inside each other, so a lamp seen from far out is still there closer up, and
 * moving the map never moves one. Decoration only: it says nothing about real street lights (core/lamp.ts).
 */
export interface Stretch { a: LonLat; b: LonLat; /** its number */ h: number }
export interface LampView { bounds: [number, number, number, number]; zoom: number }
/** How far apart, in points, and how many at most of each. */
export const SPACE = 118, MOST_LIT = 22, MOST_OFF = 12;
/** In a suburb and closer the lit ones stand much closer together, so a street they have been down clearly has its lights on from end to end. `apart`: at least this much of SPACE between two. */
export const CLOSE = { from: 13, share: 0.25, apart: 0.44, most: 110 };
/** Lamps from this close; the ones that are off only at street level, where you could go and light one. */
export const LAMPS_IN = 9, OFF_IN = 14.5;
/** Squares of ground for thinning the roads before anything is worked out, in points: wider from far out, where a lifetime of roads is in view. */
const fine = (level: number) => (level < 13 ? 12 : 5);

/** A number that is always the same for the same stretch, and nothing like its neighbour's. */
export const numberOf = (id: number, k: number) => { let h = Math.imul((id % 2147483647) ^ 0x9e3779b1, 2654435761) ^ Math.imul(k + 1, 40503); h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13; return (h >>> 0) % 1000003; };

export interface Squares { level: number; lon: number; lat: number }
/** The size of the squares, in degrees: halved with every step closer. */
export function squaresFor(zoom: number, lat: number): Squares {
  const level = Math.floor(zoom), lon = (SPACE * 360) / (512 * 2 ** level);
  return { level, lon, lat: lon * Math.max(0.1, Math.cos((Math.round(lat / 10) * 10 * Math.PI) / 180)) };
}
export const fineOf = (s: Squares) => ({ lon: (s.lon * fine(s.level)) / SPACE, lat: (s.lat * fine(s.level)) / SPACE });
/** What is asked about: whole squares, a little past the edges, so a small move of the map asks nothing new. */
export function groundFor(v: LampView): { key: string; box: [number, number, number, number]; s: Squares } {
  const [w0, s0, e0, n0] = v.bounds, s = squaresFor(v.zoom, (s0 + n0) / 2);
  const w = Math.floor(w0 / s.lon) - 1, e = Math.ceil(e0 / s.lon) + 1, b = Math.floor(s0 / s.lat) - 1, t = Math.ceil(n0 / s.lat) + 1;
  return { key: `${Math.round(v.zoom * 2)}:${w},${b},${e},${t}`, box: [w * s.lon, b * s.lat, e * s.lon, t * s.lat], s };
}

/** Streets somebody could go down: not motorways, driveways, farm tracks or roads kept to those who live there. */
const STREET = new Set(['primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street']);
/** Spots along the streets on this phone's road map, each with its number: one about every 45 m. */
export function* streetSteps(squares: Iterable<Way[]>, box: [number, number, number, number]): Steps<Stretch[]> {
  const out: Stretch[] = []; let n = 0;
  for (const ways of squares) for (const w of ways) {
    if (++n % 100 === 0) yield;
    if (!w.nm || !STREET.has(w.h) || w.rb) continue;
    for (let i = 1; i < w.c.length; i++) {
      if (++n % 100 === 0) yield;
      const a = w.c[i - 1] as LonLat, b = w.c[i] as LonLat;
      if (Math.max(a[0], b[0]) < box[0] || Math.min(a[0], b[0]) > box[2] || Math.max(a[1], b[1]) < box[1] || Math.min(a[1], b[1]) > box[3]) continue;
      const parts = Math.max(1, Math.round(haversine(a, b) / 45));
      for (let j = 0; j < parts; j++) out.push({ a: lerp(a, b, j / parts), b: lerp(a, b, (j + 1) / parts), h: numberOf(w.id, i * 100 + j) });
    }
  }
  return out;
}
/** A walk's own line, and the ground it covers: west, south, east, north. */
export interface Walked { line: LonLat[]; box: [number, number, number, number] }
export function walked(line: LonLat[]): Walked {
  const box: Walked['box'] = [180, 90, -180, -90];
  for (const [x, y] of line) { if (x < box[0]) box[0] = x; if (y < box[1]) box[1] = y; if (x > box[2]) box[2] = x; if (y > box[3]) box[3] = y; }
  return { line, box };
}
/** The walks in a view, a stretch to each bend, thinned as the roads are: one to each small square of ground. */
export function* walkSteps(walks: Walked[], box: Walked['box'], small: { lon: number; lat: number }): Steps<Stretch[]> {
  const top = new Map<string, Stretch>(); let n = 0;
  for (const { line, box: b } of walks) {
    if (++n % 100 === 0) yield;
    if (b[2] < box[0] || b[0] > box[2] || b[3] < box[1] || b[1] > box[3]) continue;
    for (let i = 1; i < line.length; i++) {
      if (++n % 100 === 0) yield;
      const a = line[i - 1], e = line[i]; if (a[0] < box[0] || a[0] > box[2] || a[1] < box[1] || a[1] > box[3]) continue;
      const h = numberOf(Math.round(e[0] * 1e5), Math.round(e[1] * 1e5)), key = `${Math.floor(a[0] / small.lon)},${Math.floor(a[1] / small.lat)}`, had = top.get(key);
      if (!had || h < had.h) top.set(key, { a, b: e, h });
    }
  }
  return [...top.values()];
}

export const restingLamps = (...a: Parameters<typeof restingSteps>): RoadLamp[] => straight(restingSteps(...a));
/** `been`: where they have been (roads and walks). `streets`: the ones around, been down or not; empty from further out. */
export function* restingSteps(been: Stretch[], streets: Stretch[], v: LampView, s: Squares): Steps<RoadLamp[]> {
  const lat = (v.bounds[1] + v.bounds[3]) / 2, mpp = metresPerPx(Math.round(v.zoom * 2) / 2, lat), gap = SPACE * metresPerPx(v.zoom, lat), off = Math.max(7, mpp * OUT);
  const mine: LonLat[][] = []; for (const x of been) { mine.push([x.a, x.b]); if (mine.length % 500 === 0) yield; }
  const free = yield* clearSteps(mine, off * CLEAR_OF);
  const taken: LonLat[] = [], cos = Math.max(0.05, Math.cos((lat * Math.PI) / 180));
  const alone = (p: LonLat, far: number) => taken.every((q) => Math.hypot((q[0] - p[0]) * 111_320 * cos, (q[1] - p[1]) * 110_900) >= far);
  const near = v.zoom >= CLOSE.from, best = function* (list: Stretch[], k = 1): Steps<Stretch[]> {
    const top = new Map<string, Stretch>(); let n = 0;
    for (const x of list) {
      if (++n % 100 === 0) yield;
      const key = `${Math.floor((x.a[0] + x.b[0]) / 2 / (s.lon * k))},${Math.floor((x.a[1] + x.b[1]) / 2 / (s.lat * k))}`, had = top.get(key);
      if (!had || x.h < had.h) top.set(key, x);
    }
    return [...top.values()].sort((p, q) => p.h - q.h);
  };
  /** Beside the road, on one side or the other, never standing on a road they have been down. */
  const stand = (x: Stretch, lit: boolean): RoadLamp | null => {
    const on = lerp(x.a, x.b, 0.5), way = bearing(x.a, x.b);
    for (const side of x.h % 2 ? [1, -1] : [-1, 1]) {
      const r = ((way + 90 * side) * Math.PI) / 180, p: LonLat = [on[0] + (Math.sin(r) * off) / (111_320 * cos), on[1] + (Math.cos(r) * off) / 110_900];
      if (free(p)) return { id: x.h, on, p, over: (way - 90 * side + 360) % 360, lit, rank: 0, ...(lit ? {} : { small: true }) };
    }
    return null;
  };
  const out: RoadLamp[] = [];
  for (const x of yield* best(been, near ? CLOSE.share : 1)) {
    if (out.length >= (near ? CLOSE.most : MOST_LIT)) break;
    yield;
    const l = alone(lerp(x.a, x.b, 0.5), gap * (near ? CLOSE.apart : 0.62)) ? stand(x, true) : null;
    if (l) { out.push(l); taken.push(l.p); }
  }
  if (!streets.length) return out;
  yield;
  // been down: beside one of their own roads, however the road map has changed since
  const fresh = yield* clearSteps(mine, 22), dark: Stretch[] = []; let n = 0;
  for (const x of streets) { if (++n % 20 === 0) yield; if (fresh(lerp(x.a, x.b, 0.5))) dark.push(x); }
  let k = 0;
  for (const x of yield* best(dark)) {
    if (k >= MOST_OFF) break;
    yield;
    const l = alone(lerp(x.a, x.b, 0.5), gap * 0.8) ? stand(x, false) : null;
    if (l) { out.push(l); taken.push(l.p); k++; }
  }
  return out;
}
