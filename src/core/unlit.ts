import { Steps, straight as allSteps } from './bySteps';
import { LonLat, bearing, bearingDiff, haversine, lerp, projectToSegment, simplifySteps } from './geo';
import { NewStreet, StreetLoop, StreetMode } from './newStreet';
import { Piece, RoadNetwork } from './roads';
import { sunDown } from './sun';

/**
 * "Today's unlit road": one road near here that is still dark on someone's map, the same one all day. Picked to be a
 * nice small outing, not simply the nearest. It is an invitation: nothing is counted, and passing on it costs nothing.
 */
export interface Pick {
  /** the day it is for, on this phone's calendar */ day: string;
  /** when it was picked: only going down it after this lights it */ at: number;
  mode: StreetMode; name: string;
  /** round and home, or there and back the same way */ loop: boolean;
  here: LonLat; line: LonLat[]; road: [LonLat, LonLat][]; meters: number; minutes: number;
  /** a checked place the way goes past */ past: string | null;
  /** the roads around it as a picture, in metres east and north of `here`: x, y, x, y… */
  dim: number[][]; lit: number[][];
}

export const dayKey = (t: number): string => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** Moved this far since it was picked (a flight, a long drive), it isn't near them any more. */
export const MOVED_M = 25_000;

// ───────────────────────── which one

export interface Choice { trip: StreetLoop; street: NewStreet; loop: boolean; past?: string | null }
const QUIET: Record<string, number> = { living_street: 0.3, residential: 0.25, unclassified: 0.25, road: 0.1, tertiary: 0, service: 0, track: 0.1, secondary: -0.5, primary: -1.2 };
/** Busy enough to be the way to somewhere, not the reason to go. */
export const busy = (c: Choice) => (QUIET[c.street.highway ?? ''] ?? 0) < -0.4;
/** A little different each day, and always the same on the same day. */
const luck = (day: string, name: string) => { let h = 2166136261; for (const c of day + name) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return ((h >>> 0) % 1000) / 1000; };
/** How much a road winds, 0 to 1: a bend you can't see round is more of an adventure than a ruled line. */
export function winding(road: [LonLat, LonLat][]): number {
  let turn = 0, m = 0;
  road.forEach(([a, b], i) => { m += haversine(a, b); const w = road[i - 1]; if (w && haversine(w[1], a) < 2) { const d = bearingDiff(bearing(w[0], w[1]), bearing(a, b)); if (d < 60) turn += d; } });
  return m ? Math.min(1, turn / (m / 4)) : 0;
}
export function nice(c: Choice, day: string): number {
  return Math.min(1, c.street.newM / 350) + (QUIET[c.street.highway ?? ''] ?? 0) + winding(c.street.parts ?? []) * 0.4 + (c.loop ? 0.5 : 0) + (c.past ? 0.4 : 0)
    + Math.min(1, c.trip.newM / Math.max(1, c.trip.meters)) * 0.3 - Math.max(0, c.trip.names.length - 5) * 0.06 + luck(day, c.street.name) * 0.35;
}
/** The nicest. One offered lately comes round again only when there is nothing else. */
export function chooseRoad(list: Choice[], day: string, lately: readonly string[]): Choice | null {
  const good = list.filter((c) => c.street.parts?.length), fresh = good.filter((c) => !lately.includes(c.street.name));
  return [...(fresh.length ? fresh : good)].sort((a, b) => nice(b, day) - nice(a, day) || (a.street.name < b.street.name ? -1 : 1))[0] ?? null;
}
/** Every new street in a set of loops worth being the reason to go. */
export const choicesIn = (loops: StreetLoop[], here: LonLat, loop = true): Choice[] => loops.flatMap((trip) => trip.fresh.filter((s) => s.parts?.length && clearOfStart(s.parts, here) >= 80).map((street) => ({ trip, street, loop })));

/** Evening: after sunset, not the hours before dawn, when the day is still to come. */
export const evening = (p: LonLat, now: number) => sunDown(p, new Date(now)) && new Date(now).getHours() >= 12;
/** Whether it will be dark for any of it. The map can't say where the street lights are, so a walk is then better kept for daylight. */
export const darkFor = (x: Pick, now: number) => sunDown(x.here, new Date(now)) || sunDown(x.here, new Date(now + x.minutes * 60_000));

// ───────────────────────── lighting it

/**
 * A recording can begin a little way from the door, so the road within this far of where they set out isn't asked
 * about: a street that starts at the front gate lights from the rest of it, and none is offered that has no rest.
 */
export const START_M = 70;
export const clearOfStart = (road: [LonLat, LonLat][], here: LonLat) => { let m = 0; each(road, here, (_p, _w, len) => { m += len; }); return m; };
function each(road: [LonLat, LonLat][], here: LonLat | undefined, f: (p: LonLat, way: number, len: number) => void) {
  for (const [a, b] of road) {
    const len = haversine(a, b), n = Math.max(1, Math.ceil(len / 15)), way = bearing(a, b);
    for (let k = 0; k < n; k++) { const p = lerp(a, b, (k + 0.5) / n); if (!here || haversine(p, here) > START_M) f(p, way, len / n); }
  }
}

/** How much of the road these tracks went along: beside it and going its way, so crossing it isn't enough. 0 to 1. */
export function shareTaken(road: [LonLat, LonLat][], tracks: LonLat[][], here?: LonLat): number {
  let all = 0, had = 0;
  each(road, here, (p, way, len) => {
    all += len;
    if (tracks.some((t) => t.some((q, i) => {
      if (!i) return false;
      const f = t[i - 1], far = haversine(f, q);
      if (far < 1 || far > 1000 || projectToSegment(p, f, q).dist > 25) return false;
      const off = bearingDiff(way, bearing(f, q));
      return Math.min(off, 180 - off) <= 35;
    }))) had += len;
  });
  return all ? had / all : 0;
}
/** Most of it is enough: a phone's position wanders, and so do people. */
export const LIT = 0.6;

// ───────────────────────── words

const five = (min: number) => Math.max(5, Math.ceil(min / 5) * 5);
export function timeWords(min: number): string {
  const m = five(min);
  return m < 60 ? `${m} minutes` : m === 60 ? 'an hour' : `an hour and ${m - 60} minutes`;
}
export const shortWords = (x: Pick) => { const m = five(x.minutes); return `${m < 60 ? `${m} min` : timeWords(m)} ${x.mode === 'walk' ? 'on foot' : 'by car'}`; };
export const goWords = (x: Pick) => `About ${timeWords(x.minutes)} ${x.mode === 'walk' ? 'on foot' : 'by car'}, ${x.loop ? 'out one way and home another' : 'there and back'}.`;
/** Points for a maps app: round the loop by way of the road itself, never the start, which may be somebody's front door. */
export function wayPoints(x: Pick): { via: LonLat[]; to: LonLat } {
  const mid = x.road[Math.floor(x.road.length / 2)][0];
  if (!x.loop) return { via: [], to: mid };
  const along = [0]; x.line.forEach((p, i) => { if (i) along.push(along[i - 1] + haversine(x.line[i - 1], p)); });
  const total = along[along.length - 1], at = (f: number): LonLat => { const i = Math.max(1, along.findIndex((m) => m >= total * f)); return lerp(x.line[i - 1], x.line[i], (total * f - along[i - 1]) / (along[i] - along[i - 1] || 1)); };
  let road = 0, best = Infinity;
  x.line.forEach((p, i) => { const d = haversine(p, mid); if (d < best) { best = d; road = i; } });
  // the road stands in for whichever quarter is closest to it
  const stops = [0.25, 0.5, 0.75], swap = stops.reduce((a, f, i) => (Math.abs(along[road] - total * f) < Math.abs(along[road] - total * stops[a]) ? i : a), 0);
  const pts = stops.map((f, i) => (i === swap ? { m: along[road], p: mid } : { m: total * f, p: at(f) })).sort((a, b) => a.m - b.m).map((q) => q.p);
  return { via: pts.slice(0, -1), to: pts[pts.length - 1] };
}

// ───────────────────────── the picture

export const flat = (here: LonLat, p: LonLat): [number, number] => [Math.round((p[0] - here[0]) * 111_320 * Math.cos((here[1] * Math.PI) / 180)), Math.round((p[1] - here[1]) * 110_900)];
/** The unlit road as one or more lines in metres, the longest first. */
export function runsOf(x: { here: LonLat; road: [LonLat, LonLat][]; /** a whole trip: its parts in the order they were gone */ runs?: [number, number][][] }): [number, number][][] {
  if (x.runs) return x.runs;
  const runs: [number, number][][] = []; let end = '';
  for (const [a, b] of x.road) { const p = flat(x.here, a), q = flat(x.here, b); if (p.join() !== end) runs.push([p]); runs[runs.length - 1].push(q); end = q.join(); }
  const long = (r: [number, number][]) => r.reduce((m, p, i) => (i ? m + Math.hypot(p[0] - r[i - 1][0], p[1] - r[i - 1][1]) : 0), 0);
  return runs.sort((a, b) => long(b) - long(a));
}
/** Lines plainer and plainer until they have no more than `most` points between them: each time from the lines as given, which are best thinned once already. */
export function* plainSteps<L extends { line: LonLat[]; /** how far from it the first, plainest wish may be, in metres */ off: number }>(lines: L[], most: number): Steps<L[]> {
  let k = 1, out = lines;
  while (out.reduce((n, l) => n + l.line.length, 0) > most && k < 800) {
    k *= 1.6;
    const next: L[] = [];
    for (const l of lines) next.push({ ...l, line: yield* simplifySteps(l.line, l.off * k) });
    out = next;
  }
  return out;
}
/** The roads close around the unlit one, joined into lines, nearest first. Kept with the day's road, so the picture needs no road map and no reception. */
/** A town's roads take a while to go through: written in small steps, so a page that is being looked at is never held up by it (services/pauses.ts inSteps). */
export function* aroundSteps(net: RoadNetwork, x: { here: LonLat; road: [LonLat, LonLat][]; runs?: [number, number][][] }, done: Set<string>, most = 160): Steps<{ dim: number[][]; lit: number[][] }> {
  const run = x.runs?.flat() ?? runsOf(x)[0], [cx, cy] = run[Math.floor(run.length / 2)], reach = Math.max(150, ...run.map(([a, b]) => Math.hypot(a - cx, b - cy))) * 2.4;
  const by = new Map<string, Piece[]>();
  let n = 0;
  for (const p of net.pieces) {
    if (++n % 200 === 0) yield;
    const [ax, ay] = flat(x.here, p.a);
    if (Math.hypot(ax - cx, ay - cy) > reach) continue;
    const k = `${p.wayId}${done.has(p.id) ? 'y' : 'n'}`, l = by.get(k);
    if (l) l.push(p); else by.set(k, [p]);
  }
  const out: { on: boolean; d: number; l: number[] }[] = [];
  for (const [k, list] of by) {
    if (++n % 8 === 0) yield;
    let l: number[] = [], end = '';
    const keep = () => { if (l.length >= 4) { let d = Infinity; for (let i = 0; i < l.length; i += 2) d = Math.min(d, Math.hypot(l[i] - cx, l[i + 1] - cy)); out.push({ on: k.endsWith('y'), d, l: straight(l) }); } };
    for (const p of list.sort((a, b) => a.seq - b.seq)) {
      const a = flat(x.here, p.a), b = flat(x.here, p.b);
      if (a.join() !== end) { keep(); l = [...a]; }
      l.push(...b); end = b.join();
    }
    keep();
  }
  out.sort((a, b) => a.d - b.d);
  const some = out.slice(0, most);
  return { dim: some.filter((c) => !c.on).map((c) => c.l), lit: some.filter((c) => c.on).map((c) => c.l) };
}
export const around = (...of: Parameters<typeof aroundSteps>) => allSteps(aroundSteps(...of));
/** Without the points along a straight that change nothing. */
function straight(l: number[]): number[] {
  const o = [l[0], l[1]];
  for (let i = 2; i < l.length - 2; i += 2) {
    const ax = o[o.length - 2], ay = o[o.length - 1], bx = l[i + 2], by = l[i + 3], len = Math.hypot(bx - ax, by - ay) || 1;
    if (Math.abs((bx - ax) * (ay - l[i + 1]) - (ax - l[i]) * (by - ay)) / len > 3) o.push(l[i], l[i + 1]);
  }
  return [...o, l[l.length - 2], l[l.length - 1]];
}

/** What a picture of a road needs to know. */
export type Scene = { mode: Pick['mode']; here: LonLat; road: [LonLat, LonLat][]; dim: number[][]; lit: number[][]; runs?: [number, number][][]; /** which of them were on foot */ foot?: boolean[] };
export interface Spot { x: number; y: number; /** 1 at their feet, smaller further off */ d: number }
export interface View { /** a spot on the ground to a spot on the picture; null behind whoever is looking */ at: (x: number, y: number) => Spot | null; /** metres on the ground from their feet to the far end */ deep: number }
/** Standing at the near end of the unlit road and looking along it: the road is the picture, and little else is in it. */
export function lookAlong(x: Scene, width: number, horizon: number, base: number, side = x.runs ? 0.4 : 0.34, lean = 0.3): View {
  const run = x.runs?.flat() ?? runsOf(x)[0], [sx, sy] = run[0];
  const end = run.reduce((a, p) => (Math.hypot(p[0] - sx, p[1] - sy) > Math.hypot(a[0] - sx, a[1] - sy) ? p : a), run[0]);
  // a little to one side, so it crosses the picture; the side it bends to gets the room
  const bend = run.reduce((m, p) => m + (end[0] - sx) * (p[1] - sy) - (end[1] - sy) * (p[0] - sx), 0), a = Math.atan2(end[0] - sx, end[1] - sy) + (bend > 0 ? lean : -lean), sin = Math.sin(a), cos = Math.cos(a);
  const turn = ([p, q]: [number, number]): [number, number] => [(p - sx) * cos - (q - sy) * sin, (p - sx) * sin + (q - sy) * cos], t = run.map(turn);
  const near = Math.min(...t.map((p) => p[1])), depth = (v: number) => 1 / (1 + 2.2 * v);
  let S = 40, mid = 0;
  for (; S < 60_000; S *= 1.05) {
    const f = t.map(([p, q]) => { const v = (q - near) / S; return { v, x: (p / S) * depth(v) }; }), lo = Math.min(...f.map((q) => q.x)), hi = Math.max(...f.map((q) => q.x));
    mid = (lo + hi) / 2;
    if (hi - lo <= side * 2 && f.every((q) => q.v <= 1)) break;
  }
  return { deep: S, at: (p, q) => {
    const [px, py] = turn([p, q]), v = (py - near) / S;
    if (v < -0.3) return null;
    const d = depth(v);
    return { x: width * (0.5 - mid) + (px / S) * d * width, y: horizon + (base - horizon) * d, d };
  } };
}
