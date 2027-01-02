import { A_FEW, Steps, straight } from './bySteps';
import { LonLat, bearing, haversine, lengthSteps } from './geo';
import { MarkerId } from './vehicleMarkers';
import { dayAt, toUtc } from './tripTime';

/**
 * Trip Story: a named trip played back on the map. Everything here is pure; storage is in
 * services/tripStories.ts and the originals (journeys, points) are only ever read.
 *
 * What it promises:
 *  - a line is drawn only where the phone recorded one. A gap stays a gap, with its length said;
 *  - a flight entered by hand is a dashed curve called an illustration, with no positions or times on it;
 *  - a stop is found only from steady fixes in one spot, never from silence;
 *  - the same stretch of time counts once, and driving is kept apart from being a passenger.
 */

// ───────────────────────── how somebody travelled
export const MODES = ['car', '4wd', 'motorbike', 'campervan', 'caravan', 'truck', 'taxi', 'bus', 'train', 'ferry', 'bicycle', 'walk', 'flight'] as const;
export type Mode = (typeof MODES)[number];
export const isMode = (x: unknown): x is Mode => MODES.includes(x as Mode);
export type Travel = 'driving' | 'passenger' | 'walking' | 'cycling' | 'flying';
export const TRAVEL_LABEL: Record<Travel, string> = { driving: 'Driving', passenger: 'As a passenger', walking: 'On foot', cycling: 'Cycling', flying: 'Flying' };
/** The miniatures of the map, and two only a story needs: nobody drives a train. */
export type StorySprite = Exclude<MarkerId, 'dot'> | 'train' | 'ferry';
/** The label, the miniature that is drawn for it (null: an icon instead) and its icon. */
export const MODE_INFO: Record<Mode, { label: string; sprite: StorySprite | null; icon: string }> = {
  car: { label: 'Car', sprite: 'car', icon: 'car' }, '4wd': { label: '4WD', sprite: '4wd', icon: 'car-sport' }, motorbike: { label: 'Motorbike', sprite: 'motorbike', icon: 'speedometer' },
  campervan: { label: 'Campervan', sprite: 'campervan', icon: 'car' }, caravan: { label: 'Towing a caravan', sprite: 'caravan', icon: 'car' }, truck: { label: 'Truck', sprite: 'truck', icon: 'bus' },
  taxi: { label: 'Taxi or ride', sprite: 'car', icon: 'car' }, bus: { label: 'Bus', sprite: 'truck', icon: 'bus' }, train: { label: 'Train', sprite: 'train', icon: 'train' },
  ferry: { label: 'Ferry', sprite: 'ferry', icon: 'boat' }, bicycle: { label: 'Bicycle', sprite: 'bicycle', icon: 'bicycle' }, walk: { label: 'Walk', sprite: 'walk', icon: 'walk' }, flight: { label: 'Flight', sprite: null, icon: 'airplane' },
};
const ALWAYS_PASSENGER: Mode[] = ['taxi', 'bus', 'train', 'ferry'];
export function travelOf(mode: Mode, role: 'driver' | 'passenger'): Travel {
  if (mode === 'walk') return 'walking';
  if (mode === 'bicycle') return 'cycling';
  if (mode === 'flight') return 'flying';
  return role === 'passenger' || ALWAYS_PASSENGER.includes(mode) ? 'passenger' : 'driving';
}
/** Somebody else at the wheel: ways to travel that can be marked on just a part of a recording. */
export const RIDES = ['bus', 'train', 'ferry', 'taxi'] as const satisfies readonly Mode[];
const ON: Partial<Record<Mode, string>> = { bus: 'On a bus', train: 'On a train', ferry: 'On a ferry', taxi: 'In a taxi or ride' };
/** "On a train", "Car · As a passenger", "Walk · On foot" */
export const howWords = (mode: Mode, role: 'driver' | 'passenger'): string => ON[mode] ?? `${MODE_INFO[mode].label} · ${TRAVEL_LABEL[travelOf(mode, role)]}`;
/** What a recorded journey says about itself: on foot, or a car with its driver or a passenger. Never more. */
export const recordedMode = (activity: string | null | undefined): Mode => (activity === 'walk' ? 'walk' : 'car');

// ───────────────────────── what goes in
export interface TrackPoint { seg: number; t: number; lat: number; lon: number; acc?: number | null; speed?: number | null }
export interface Spot { name: string; lonlat: LonLat | null }
/**
 * Where a leg comes from: `recorded` GPS; `restored` from a backup file (its simplified route, without
 * the time at each point); `manual`, typed in by the person; `demo`, made up.
 */
export type Source = 'recorded' | 'restored' | 'manual' | 'demo';
export interface StoryLeg {
  id: string; ord: number; source: Source; status: 'planned' | 'completed';
  mode: Mode; role: 'driver' | 'passenger'; title: string;
  /** UTC; null when it was never entered */
  start: number | null; end: number | null; startTz: string; endTz: string;
  points: TrackPoint[];
  /** restored legs: the route without times */
  lines?: LonLat[][];
  from?: Spot | null; to?: Spot | null;
  /** measured by the journey itself; 0 when typed in */
  meters: number; movingMs: number;
  journeyId?: string | null; note?: string | null; flightNo?: string | null;
  /** the journey it pointed to was deleted: kept so it can be said, never played */
  missing?: boolean;
  /** tagged Work in Journeys */
  work?: boolean;
  /** stretches the person says were travelled another way. Where two overlap, the later one counts. */
  parts?: LegPart[];
}
export interface LegPart { id: string; start: number; end: number; mode: Mode; role: 'driver' | 'passenger'; title?: string | null }
export interface Media {
  id: string; kind: 'photo' | 'video';
  /** a file on this phone, or (demo only) a picture that comes with the app */
  uri: string | number | null;
  /** when it was put in the story: always known */
  importedAt: number;
  /** when it was taken: only when the picture itself says so */
  takenAt: number | null;
  /** the picture gave a time but no zone, so the trip's zone was assumed */
  takenZoneAssumed?: boolean;
  caption?: string | null; credit?: string | null; creditUrl?: string | null; missing?: boolean;
  /** videos: how long, and a still from its start when one could be made */
  durationMs?: number | null; poster?: string | number | null;
}
export interface StoryStop {
  id: string; ord: number; start: number | null; end: number | null; tz: string; lonlat: LonLat | null;
  name: string | null; note?: string | null;
  /** `found` in the recording, `manual` by the person, `demo` made up */
  source: 'found' | 'manual' | 'demo';
  journeyId?: string | null; media: Media[]; hidden?: boolean;
  /** the time between this journey's end and the next one's start: `here` when the next began at the same spot, `away` when it began somewhere else */
  parked?: 'here' | 'away';
}

// ───────────────────────── the recording, cleaned
const MAX_MS: Partial<Record<Mode, number>> = { walk: 12, bicycle: 30, train: 110 };
const topSpeed = (m: Mode) => MAX_MS[m] ?? 70; // m/s: faster than this isn't the vehicle, it's a bad fix
export const REPLAY = { acc: 100, gapMs: 5 * 60_000, gapM: 2000, stopRadius: 60, stopAcc: 50, silent: 5 * 60_000, away: 60_000 };

/** Fixes good enough to draw, in time order: poor ones, repeats and single wild jumps are left out. */
export const goodPoints = (points: TrackPoint[], mode: Mode): TrackPoint[] => straight(goodSteps(points, mode));
/** The same with places to stop: every step of a long day is measured. */
export function* goodSteps(points: TrackPoint[], mode: Mode): Steps<TrackPoint[]> {
  const p = points.filter((x) => [x.t, x.lat, x.lon].every(Number.isFinite) && Math.abs(x.lat) <= 90 && Math.abs(x.lon) <= 180 && (x.acc ?? 0) <= REPLAY.acc).slice().sort((a, b) => a.t - b.t);
  const top = topSpeed(mode), out: TrackPoint[] = [];
  const v = (a: TrackPoint, b: TrackPoint) => haversine([a.lon, a.lat], [b.lon, b.lat]) / Math.max(0.5, (b.t - a.t) / 1000);
  for (let i = 0; i < p.length; i++) {
    if (i % A_FEW === 0) yield;
    const prev = out[out.length - 1], next = p[i + 1];
    if (prev && p[i].t <= prev.t) continue;
    if (prev && next && v(prev, p[i]) > top && v(p[i], next) > top && v(prev, next) <= top) continue;
    out.push(p[i]);
  }
  return out;
}
const at = (p: TrackPoint): LonLat => [p.lon, p.lat];
/** A pause starts a new segment: always a break, however short, and never travelled across. */
const isGap = (a: TrackPoint, b: TrackPoint, mode: Mode) => {
  const dt = b.t - a.t, d = haversine(at(a), at(b));
  return a.seg !== b.seg || dt > REPLAY.gapMs || d > REPLAY.gapM || (d > 200 && d / Math.max(0.5, dt / 1000) > topSpeed(mode));
};

/** Walking about counts as moving however small the space: laps of a garden aren't a stop. Only when the phone itself measured the speed. */
function onTheMove(run: TrackPoint[]): boolean {
  const known = run.filter((x) => x.speed != null && x.speed >= 0);
  if (known.length < Math.max(3, run.length / 2) || known.filter((x) => x.speed! >= 0.4).length < known.length * 0.6) return false;
  // the places must bear the speeds out: a stale speed on a parked phone isn't walking
  let went = 0, said = 0;
  for (let i = 1; i < run.length; i++) { const s = (run[i].t - run[i - 1].t) / 1000; if (s <= 30) { went += haversine(at(run[i - 1]), at(run[i])); said += Math.max(0, run[i].speed ?? 0) * s; } }
  return said > 0 && went >= said * 0.4;
}

export interface FoundStop { start: number; end: number; lonlat: LonLat; fixes: number }
/**
 * Stops of at least `minMs`: the phone stayed within 60 m and kept reporting (never silent for over
 * five minutes, never paused). A phone that went quiet and woke in the same place proves nothing, so it isn't a stop.
 */
export const findStops = (points: TrackPoint[], minMs: number, mode: Mode = 'car'): FoundStop[] => straight(findStopsSteps(points, minMs, mode));
/** The same with places to stop. */
export function* findStopsSteps(points: TrackPoint[], minMs: number, mode: Mode = 'car'): Steps<FoundStop[]> {
  const p = (yield* goodSteps(points, mode)).filter((x) => (x.acc ?? 0) <= REPLAY.stopAcc);
  const out: FoundStop[] = [];
  let i = 0, done = 0;
  while (i < p.length - 1) {
    let last = i;
    for (let j = i + 1; j < p.length && p[j].seg === p[i].seg && p[j].t - p[j - 1].t <= REPLAY.silent; j++) {
      if (++done % A_FEW === 0) yield;
      if (haversine(at(p[i]), at(p[j])) <= REPLAY.stopRadius) last = j;
      else if (p[j].t - p[last].t > REPLAY.away) break; // really left (a stray fix comes straight back)
    }
    if (p[last].t - p[i].t >= minMs) {
      const run = p.slice(i, last + 1);
      if (onTheMove(run)) { i += Math.max(1, Math.floor(run.length / 50)); continue; }
      const mid = (f: (x: TrackPoint) => number) => run.map(f).sort((a, b) => a - b)[run.length >> 1];
      out.push({ start: p[i].t, end: p[last].t, lonlat: [mid((x) => x.lon), mid((x) => x.lat)], fixes: run.length });
      i = last;
    } else i++;
  }
  return out;
}

/** Near enough to be the same car park. */
const SAME_SPOT = 300;
/**
 * Between two journeys of one day: where the first ended, until the next began. The phone wasn't recording,
 * so it says no more than that. Nothing for a short break, another day, or a time the person already has a stop for.
 */
export function parkedAfter(leg: { end: number | null; tz: string; at: LonLat | null }, next: { start: number | null; at: LonLat | null } | null, minMs: number, kept: { start: number | null; end: number | null }[]): { start: number; end: number; lonlat: LonLat; parked: 'here' | 'away' } | null {
  if (leg.end == null || !leg.at || next?.start == null || next.start - leg.end < minMs || dayAt(leg.end, leg.tz) !== dayAt(next.start, leg.tz)) return null;
  const from = leg.end, to = next.start;
  if (kept.some((k) => k.start != null && k.start < to && (k.end ?? k.start) > from - 2 * 60_000)) return null;
  return { start: from, end: to, lonlat: leg.at, parked: parkedHow(leg.at, next.at) };
}
export const parkedHow = (a: LonLat | null, b: LonLat | null | undefined): 'here' | 'away' => (a && b && haversine(a, b) <= SAME_SPOT ? 'here' : 'away');

// ───────────────────────── order, and counting once
/** By time. Something without a time stays after whatever it was put after. */
export function inOrder<E extends { ord: number; start: number | null }>(events: E[]): E[] {
  const byOrd = events.slice().sort((a, b) => a.ord - b.ord);
  const after = new Map<E | null, E[]>();
  let prev: E | null = null;
  for (const e of byOrd) { if (e.start == null) after.set(prev, [...(after.get(prev) ?? []), e]); else prev = e; }
  const out = [...(after.get(null) ?? [])];
  for (const e of byOrd.filter((x) => x.start != null).sort((a, b) => a.start! - b.start! || a.ord - b.ord)) out.push(e, ...(after.get(e) ?? []));
  return out;
}

/**
 * A recording with stretches marked as another way of travelling, as one leg for each stretch. They meet at
 * the same fix, so nothing is added or lost: the distances and times still add up to what was measured.
 */
export const byPart = (leg: StoryLeg): StoryLeg[] => straight(partSteps(leg));
/** The same with places to stop. */
export function* partSteps(leg: StoryLeg): Steps<StoryLeg[]> {
  const pts = leg.points;
  if (!leg.parts?.length || pts.length < 2 || leg.start == null || leg.end == null) return [leg];
  const partAt = (t: number) => leg.parts!.filter((p) => t >= p.start && t < p.end).pop() ?? null;
  const runs: { from: number; to: number; part: LegPart | null }[] = [];
  for (let i = 1; i < pts.length; i++) {
    const part = partAt((pts[i - 1].t + pts[i].t) / 2), last = runs[runs.length - 1];
    if (last && last.part === part) last.to = i; else runs.push({ from: i - 1, to: i, part });
  }
  // under a minute is a slip of the clock, not a ride: it stays with what it is beside
  for (let i = 0; i < runs.length && runs.length > 1; ) {
    if (pts[runs[i].to].t - pts[runs[i].from].t >= 60_000) { i++; continue; }
    if (i) runs[i - 1].to = runs[i].to; else runs[1].from = runs[0].from;
    runs.splice(i, 1);
    if (i && runs[i] && runs[i].part === runs[i - 1].part) { runs[i - 1].to = runs[i].to; runs.splice(i, 1); }
  }
  const size = function* (a: number, b: number): Steps<{ m: number; ms: number }> { let m = 0, ms = 0; for (let i = a + 1; i <= b; i++) { if (i % A_FEW === 0) yield; if (!isGap(pts[i - 1], pts[i], leg.mode)) { m += haversine(at(pts[i - 1]), at(pts[i])); ms += pts[i].t - pts[i - 1].t; } } return { m, ms }; };
  const all = yield* size(0, pts.length - 1), out: StoryLeg[] = [];
  for (const [k, r] of runs.entries()) {
    const s = yield* size(r.from, r.to);
    out.push({ ...leg, parts: undefined, id: `${leg.id}#${k}`, points: pts.slice(r.from, r.to + 1), start: k ? pts[r.from].t : leg.start, end: k < runs.length - 1 ? pts[r.to].t : leg.end,
      meters: all.m ? (leg.meters * s.m) / all.m : 0, movingMs: all.ms ? (leg.movingMs * s.ms) / all.ms : 0, ...(r.part ? { mode: r.part.mode, role: r.part.role, title: r.part.title || howWords(r.part.mode, r.part.role) } : null) });
  }
  return out;
}
/** The stretch around a moment, between the nearest stops, breaks and parts already marked. Only offered: the person says what it was. */
export function stretchAt(leg: StoryLeg, stops: Pick<StoryStop, 'start' | 'end' | 'hidden'>[], t: number): [number, number] | null {
  if (leg.start == null || leg.end == null) return null;
  const p = leg.points, edges = [leg.start, leg.end, ...stops.filter((s) => !s.hidden).flatMap((s) => [s.start, s.end ?? s.start]), ...(leg.parts ?? []).flatMap((x) => [x.start, x.end])];
  for (let i = 1; i < p.length; i++) if (isGap(p[i - 1], p[i], leg.mode)) edges.push(p[i - 1].t, p[i].t);
  const e = edges.filter((x): x is number => x != null && x >= leg.start! && x <= leg.end!);
  return [Math.max(...e.filter((x) => x <= t), leg.start), Math.min(...e.filter((x) => x > t), leg.end)];
}

export interface KeptLeg { leg: StoryLeg; from: number | null; to: number | null; share: number }
/**
 * The same drive recorded twice (or on two phones) is played and counted once: the longer recording
 * wins, and the other keeps only the time that was its own.
 */
export function countedOnce(legs: StoryLeg[]): { kept: KeptLeg[]; repeated: string[] } {
  const done = legs.filter((l) => l.status === 'completed' && !l.missing);
  const taken: [number, number][] = [], kept: KeptLeg[] = [], repeated: string[] = [];
  const timed = done.filter((l) => l.source !== 'manual' && l.start != null && l.end != null && l.end > l.start);
  for (const l of done) if (!timed.includes(l)) kept.push({ leg: l, from: l.start, to: l.end, share: 1 });
  for (const leg of timed.slice().sort((a, b) => b.meters - a.meters || a.start! - b.start!)) {
    let free: [number, number][] = [[leg.start!, leg.end!]];
    for (const [s, e] of taken) free = free.flatMap(([a, b]): [number, number][] => (e <= a || s >= b ? [[a, b]] : [[a, Math.max(a, s)], [Math.min(b, e), b]])).filter(([a, b]) => b > a);
    const best = free.sort((x, y) => y[1] - y[0] - (x[1] - x[0]))[0];
    const share = best ? (best[1] - best[0]) / (leg.end! - leg.start!) : 0;
    if (!best || best[1] - best[0] < 60_000) { repeated.push(leg.id); continue; }
    taken.push(best);
    kept.push({ leg, from: best[0], to: best[1], share });
  }
  return { kept, repeated };
}

export interface Totals { meters: Record<Travel, number>; ms: Record<Travel, number>; gapMs: number; pausedMs: number; handLegs: number }
const zero = (): Record<Travel, number> => ({ driving: 0, passenger: 0, walking: 0, cycling: 0, flying: 0 });
/** Measured distance and time, by how you travelled. A leg typed in by hand adds its entered time only, never a distance. */
export const totals = (legs: StoryLeg[]): Totals => straight(totalsSteps(legs));
/** The same with places to stop. */
export function* totalsSteps(legs: StoryLeg[]): Steps<Totals> {
  const o: Totals = { meters: zero(), ms: zero(), gapMs: 0, pausedMs: 0, handLegs: 0 };
  const all: StoryLeg[] = [];
  for (const l of legs) all.push(...yield* partSteps(l));
  for (const { leg, share } of countedOnce(all).kept) {
    const k = travelOf(leg.mode, leg.role);
    if (leg.source === 'manual' || leg.mode === 'flight') { o.handLegs++; if (leg.start != null && leg.end != null) o.ms[k] += Math.max(0, leg.end - leg.start); continue; }
    o.meters[k] += leg.meters * share; o.ms[k] += leg.movingMs * share;
    const p = yield* goodSteps(leg.points, leg.mode);
    for (let i = 1; i < p.length; i++) { if (i % A_FEW === 0) yield; if (isGap(p[i - 1], p[i], leg.mode)) o[p[i].seg !== p[i - 1].seg ? 'pausedMs' : 'gapMs'] += p[i].t - p[i - 1].t; }
  }
  return o;
}

// ───────────────────────── maps and the date line
const wrap = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180;
/** The short way round from one longitude to another. */
const dLon = (a: number, b: number) => wrap(b - a);
export const between = (a: LonLat, b: LonLat, k: number): LonLat => [wrap(a[0] + dLon(a[0], b[0]) * k), a[1] + (b[1] - a[1]) * k];

/** A line that crosses the date line becomes two that stop at the map's edges, instead of one right across the world. */
export function splitAtDateLine(line: LonLat[]): LonLat[][] {
  const out: LonLat[][] = [];
  let cur: LonLat[] = [];
  line.forEach((p, i) => {
    const q = line[i - 1];
    if (q && Math.abs(p[0] - q[0]) > 180) {
      const side = q[0] > 0 ? 180 : -180, d = dLon(q[0], p[0]), k = d ? (side - q[0]) / d : 0, lat = q[1] + (p[1] - q[1]) * k;
      cur.push([side, lat]);
      if (cur.length > 1) out.push(cur);
      cur = [[-side, lat]];
    }
    cur.push(p);
  });
  if (cur.length > 1) out.push(cur);
  return out;
}
/** The shortest curve over the globe between two airports. An illustration: no aeroplane was followed. */
export function flightArc(a: LonLat, b: LonLat, n = 64): LonLat[] {
  const r = Math.PI / 180, v = ([lon, lat]: LonLat) => [Math.cos(lat * r) * Math.cos(lon * r), Math.cos(lat * r) * Math.sin(lon * r), Math.sin(lat * r)];
  const x = v(a), y = v(b), w = Math.acos(Math.max(-1, Math.min(1, x[0] * y[0] + x[1] * y[1] + x[2] * y[2])));
  if (w < 1e-6) return [a, b];
  if (Math.PI - w < 1e-3) return Array.from({ length: n + 1 }, (_, i) => between(a, b, i / n)); // exactly opposite: every way is as short
  return Array.from({ length: n + 1 }, (_, i): LonLat => {
    if (i === 0) return a;
    if (i === n) return b;
    const k = i / n, s = Math.sin((1 - k) * w) / Math.sin(w), e = Math.sin(k * w) / Math.sin(w), p = [0, 1, 2].map((j) => s * x[j] + e * y[j]);
    return [Math.atan2(p[1], p[0]) / r, Math.atan2(p[2], Math.hypot(p[0], p[1])) / r];
  });
}
/** Where to look, and from how far, to see all of these at once (right across the date line too). */
export function viewOf(points: LonLat[], size: { width: number; height: number }, pad = 60, max = 15): { center: LonLat; zoom: number } | null {
  if (!points.length) return null;
  const o = points[0][0];
  let w = 0, e = 0, s = 90, n = -90, x = 0, prev = o;
  for (const [lon, lat] of points) { x += dLon(prev, lon); prev = lon; w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, lat); n = Math.max(n, lat); }
  const y = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (Math.max(-85, Math.min(85, lat)) * Math.PI) / 360));
  const fit = (px: number, part: number) => (part > 0 ? Math.log2(Math.max(40, px - pad * 2) / 512 / part) : max);
  const mid = (y(n) + y(s)) / 2;
  return { center: [wrap(o + (w + e) / 2), (Math.atan(Math.exp(mid)) * 360) / Math.PI - 90], zoom: Math.max(0.5, Math.min(max, fit(size.width, (e - w) / 360), fit(size.height, (y(n) - y(s)) / (2 * Math.PI)))) };
}

// ───────────────────────── the timeline
/** `acc`: how sure the phone was, in metres, when it said */
export interface MovePoint { o: number; t: number | null; p: LonLat; acc?: number | null }
interface Base { at: number; len: number; leg: StoryLeg; start: number | null; end: number | null }
export type Item =
  /** really recorded: `o` is how far into the item each point is played */
  | (Base & { kind: 'move'; pts: MovePoint[] })
  /** entered by hand: a curve, not a track */
  | (Base & { kind: 'flight'; line: LonLat[] })
  /** nothing was recorded here: `why` lost reception, paused by the person, travelled between recordings, or a leg typed in by hand */
  | (Base & { kind: 'gap'; why: 'lost' | 'paused' | 'between' | 'hand' | /* a recording with too few points to draw */ 'thin'; from: LonLat | null; to: LonLat | null; ms: number | null });
export interface StopMark { at: number; stop: StoryStop }
export interface Chapter { kind: 'day' | 'leg' | 'stop'; at: number; label: string; legId?: string; day?: string; n?: number; stopIndex?: number }
export interface Timeline { items: Item[]; stops: StopMark[]; chapters: Chapter[]; total: number; repeated: string[]; planned: number; /** long open roads go by quicker than the rest */ quick?: boolean }

const IDLE = { ms: 60_000, m: 25, shown: 10_000 };
/** Play time for each point: real time, except that standing about is shortened (the clock on screen still tells the truth). */
function* offsets(p: TrackPoint[], near = IDLE.m): Steps<MovePoint[]> {
  const out: MovePoint[] = [];
  let o = 0, i = 0, done = 0;
  while (i < p.length) {
    let j = i;
    if (++done % A_FEW === 0) yield;
    while (j + 1 < p.length && haversine(at(p[i]), at(p[j + 1])) <= near) { j++; if (++done % A_FEW === 0) yield; }
    const span = p[j].t - p[i].t, k = span > IDLE.ms && !onTheMove(p.slice(i, j + 1)) ? IDLE.shown / span : 1;
    for (let x = i; x <= j; x++) out.push({ o: o + (p[x].t - p[i].t) * k, t: p[x].t, p: at(p[x]), acc: p[x].acc ?? null });
    o += span * k;
    if (j + 1 < p.length) o += p[j + 1].t - p[j].t;
    i = j + 1;
  }
  return out;
}

/**
 * A long drive is mostly open road. Where it was fast and straight for a while it is played up to twice as
 * quickly, easing in and out, so towns, hills and corners keep the time they need. Only the play time
 * changes: the clock, the line and the distances are as recorded.
 */
export const OPEN = { from: 25 * 60_000, speed: 22, straight: 0.97, look: 45_000, ease: 60_000, rate: 0.5 };
export const openRoad = (m: MovePoint[]): MovePoint[] => straight(openSteps(m));
export function* openSteps(m: MovePoint[]): Steps<MovePoint[]> {
  const n = m.length, run = [0];
  if (n < 3 || m.some((x) => x.t == null)) return m;
  for (let i = 1; i < n; i++) { if (i % A_FEW === 0) yield; run.push(run[i - 1] + haversine(m[i - 1].p, m[i].p)); }
  const near = function* (ms: number, f: (a: number, b: number, i: number) => number): Steps<number[]> { let a = 0, b = 0; const out: number[] = []; for (const [i, x] of m.entries()) { if (i % A_FEW === 0) yield; while (m[a].t! < x.t! - ms) a++; while (b < n - 1 && m[b + 1].t! <= x.t! + ms) b++; out.push(f(a, b, i)); } return out; };
  const rate = yield* near(OPEN.look, (a, b) => { const far = run[b] - run[a], s = (m[b].t! - m[a].t!) / 1000; return s > 0 && far / s >= OPEN.speed && haversine(m[a].p, m[b].p) >= far * OPEN.straight ? OPEN.rate : 1; });
  const sum = [0]; for (const r of rate) sum.push(sum[sum.length - 1] + r);
  const eased = yield* near(OPEN.ease, (a, b) => (sum[b + 1] - sum[a]) / (b - a + 1));
  let o = 0;
  return m.map((x, i) => { if (i) o += (x.o - m[i - 1].o) * ((eased[i - 1] + eased[i]) / 2); return { ...x, o }; });
}

/**
 * How small a movement on foot still counts as walking. Laps of a garden are a walk, not standing about: the
 * phone measures speed apart from place, so when it says somebody was walking even small steps count.
 * Without that, wandering inside the phone's own uncertainty doesn't.
 */
export const stepping = (p: TrackPoint[]): boolean => { const v = p.filter((x) => x.speed != null && x.speed >= 0); return v.length >= 3 && v.filter((x) => x.speed! >= 0.4).length >= v.length / 2; };
export const footNear = (p: TrackPoint[]): number => {
  if (stepping(p)) return 8;
  const a = p.map((x) => x.acc).filter((x): x is number => x != null).sort((x, y) => x - y);
  return Math.max(8, Math.min(IDLE.m, a.length ? a[a.length >> 1] : IDLE.m));
};

/** `legs`: name each journey as a chapter too (a day out: there and back). `fine`: play short walks step by step (the chase view). `open`: the open road of a long drive goes by quicker. */
export interface Told { legs?: boolean; fine?: boolean; open?: boolean }
export const buildTimeline = (allLegs: StoryLeg[], allStops: StoryStop[], opt: Told = {}): Timeline => straight(timelineSteps(allLegs, allStops, opt));
/** The same with places to stop: a page never builds a day's driving in one go (services/longTrip.ts). */
export function* timelineSteps(allLegs: StoryLeg[], allStops: StoryStop[], opt: Told = {}): Steps<Timeline> {
  const parts: StoryLeg[] = [];
  for (const l of allLegs) parts.push(...yield* partSteps(l));
  const { kept, repeated } = countedOnce(parts);
  const stops = allStops.filter((s) => !s.hidden);
  const inside = new Map<string, StoryStop[]>(), loose: StoryStop[] = [];
  for (const s of stops) {
    const l = s.start == null ? null : kept.find((k) => k.leg.source !== 'manual' && k.leg.points.length && k.from != null && k.to != null && s.start! >= k.from - 1000 && s.start! <= k.to + 1000 && (!s.journeyId || s.journeyId === k.leg.journeyId));
    if (l) inside.set(l.leg.id, [...(inside.get(l.leg.id) ?? []), s]); else loose.push(s);
  }
  type Raw = { it: Omit<Extract<Item, { kind: 'move' }>, 'at'> | Omit<Extract<Item, { kind: 'flight' }>, 'at'> | Omit<Extract<Item, { kind: 'gap' }>, 'at'> } | { stop: StoryStop };
  const raw: Raw[] = [];
  let here: LonLat | null = null, lastEnd: number | null = null;
  const arrive = (p: LonLat | null, leg: StoryLeg, start: number | null) => {
    if (here && p && haversine(here, p) > 500) raw.push({ it: { kind: 'gap', why: 'between', leg, len: 0, from: here, to: p, start: lastEnd, end: start, ms: lastEnd != null && start != null && start > lastEnd ? start - lastEnd : null } });
  };
  const track = function* (leg: StoryLeg, pts: TrackPoint[]): Steps<void> {
    let from = 0;
    for (let i = 1; i <= pts.length; i++) {
      if (i % A_FEW === 0) yield;
      if (i < pts.length && !isGap(pts[i - 1], pts[i], leg.mode)) continue;
      const piece = pts.slice(from, i);
      if (piece.length > 1) { const m = yield* offsets(piece, opt.fine && leg.mode === 'walk' ? footNear(piece) : IDLE.m); raw.push({ it: { kind: 'move', leg, len: m[m.length - 1].o, pts: m, start: piece[0].t, end: piece[piece.length - 1].t } }); }
      if (i < pts.length) raw.push({ it: { kind: 'gap', why: pts[i - 1].seg !== pts[i].seg ? 'paused' : 'lost', leg, len: 0, from: at(pts[i - 1]), to: at(pts[i]), start: pts[i - 1].t, end: pts[i].t, ms: pts[i].t - pts[i - 1].t } });
      from = i;
    }
  };
  type Ev = { ord: number; start: number | null; k?: KeptLeg; s?: StoryStop };
  const evs: Ev[] = [...kept.map((k): Ev => ({ ord: k.leg.ord, start: k.from, k })), ...loose.map((s): Ev => ({ ord: s.ord, start: s.start, s }))];
  for (const e of inOrder(evs)) {
    if (e.s) { raw.push({ stop: e.s }); continue; }
    const { leg, from, to } = e.k!;
    if (leg.points.length > 1) {
      const good = yield* goodSteps(leg.points, leg.mode);
      let pts = good.filter((p) => (from == null || p.t >= from) && (to == null || p.t <= to));
      if (pts.length) arrive(at(pts[0]), leg, pts[0].t);
      for (const s of (inside.get(leg.id) ?? []).sort((a, b) => a.start! - b.start!)) {
        const end = Math.max(s.start!, s.end ?? s.start!);
        yield* track(leg, pts.filter((p) => p.t <= s.start!));
        raw.push({ stop: s });
        const rest = pts.filter((p) => p.t >= end), was = pts.filter((p) => p.t <= s.start!).pop();
        if (rest.length && was && (was.seg !== rest[0].seg || haversine(at(was), at(rest[0])) > 500)) raw.push({ it: { kind: 'gap', why: was.seg !== rest[0].seg ? 'paused' : 'lost', leg, len: 0, from: at(was), to: at(rest[0]), start: was.t, end: rest[0].t, ms: rest[0].t - was.t } });
        // a stop without an end carries on from exactly where it was
        pts = rest.length && was && was.seg === rest[0].seg && rest[0].t !== was.t && end === s.start ? [was, ...rest] : rest;
      }
      yield* track(leg, pts);
      const lastPt = good.filter((p) => to == null || p.t <= to).pop();
      if (lastPt) { here = at(lastPt); lastEnd = lastPt.t; }
    } else if (leg.lines?.some((l) => l.length > 1)) {
      const lines = leg.lines.filter((l) => l.length > 1), m: number[] = [];
      for (const l of lines) m.push(yield* lengthSteps(l));
      const all = m.reduce((a, b) => a + b, 0) || 1;
      const ms = leg.movingMs || (from != null && to != null ? to - from : 0) || (all / 12) * 1000;
      arrive(lines[0][0], leg, from);
      for (const [i, l] of lines.entries()) {
        if (i) raw.push({ it: { kind: 'gap', why: 'lost', leg, len: 0, from: lines[i - 1][lines[i - 1].length - 1], to: l[0], start: null, end: null, ms: null } });
        let run = 0;
        const pts: MovePoint[] = [];
        for (const [j, p] of l.entries()) { if (j % A_FEW === 0) yield; if (j) run += haversine(l[j - 1], p); pts.push({ o: (run / all) * ms, t: null, p }); }
        raw.push({ it: { kind: 'move', leg, len: pts[pts.length - 1].o, pts, start: i ? null : from, end: null } });
      }
      const end = lines[lines.length - 1];
      here = end[end.length - 1]; lastEnd = to;
    } else {
      const a = leg.from?.lonlat ?? null, b = leg.to?.lonlat ?? null;
      if (a) arrive(a, leg, from);
      raw.push({ it: leg.mode === 'flight' && a && b ? { kind: 'flight', leg, len: 0, line: flightArc(a, b), start: from, end: to }
        : { kind: 'gap', why: leg.source === 'manual' ? 'hand' : 'thin', leg, len: 0, from: a, to: b, start: from, end: to, ms: from != null && to != null ? Math.max(0, to - from) : null } });
      here = b ?? here; lastEnd = to ?? lastEnd;
    }
  }
  let quick = false;
  if (opt.open && raw.reduce((s, r) => s + ('it' in r && r.it.kind === 'move' ? r.it.len : 0), 0) > OPEN.from) for (const r of raw) {
    if (!('it' in r) || r.it.kind !== 'move' || r.it.leg.mode === 'walk' || r.it.leg.mode === 'bicycle') continue;
    const pts = yield* openSteps(r.it.pts), len = pts[pts.length - 1].o;
    if (len < r.it.len * 0.97) { r.it = { ...r.it, pts, len }; quick = true; }
  }
  // things that aren't played in real time get a share of the bar big enough to see and touch
  const real = raw.reduce((s, r) => s + ('it' in r ? r.it.len : 0), 0) || 60_000;
  const items: Item[] = [], marks: StopMark[] = [];
  let pos = 0;
  for (const r of raw) {
    if ('stop' in r) { marks.push({ at: pos, stop: r.stop }); continue; }
    const len = r.it.kind === 'flight' ? Math.max(real * 0.08, 20_000) : r.it.kind === 'gap' ? Math.max(real * 0.015, 5_000) : Math.max(1, r.it.len);
    items.push({ ...r.it, at: pos, len } as Item);
    const it = items[items.length - 1];
    if (it.kind === 'move') far.set(it, yield* lengthSteps(it.pts.map((x) => x.p)));
    pos += len;
  }
  return { items, stops: marks, total: pos, repeated, ...(quick ? { quick } : null), planned: allLegs.filter((l) => l.status === 'planned').length, chapters: chaptersOf(items, marks, !!opt.legs) };
}

/** How long each part's line is: asked again at every step of a replay. */
const far = new WeakMap<Item, number>();
function chaptersOf(items: Item[], marks: StopMark[], byLeg: boolean): Chapter[] {
  const out: Chapter[] = [];
  let day = '', n = 0, leg = '';
  const see = (at: number, t: number | null, tz: string) => { if (t == null) return; const d = dayAt(t, tz); if (d !== day) { day = d; out.push({ kind: 'day', at, day: d, n: ++n, label: `Day ${n}` }); } };
  const all = [...items.map((i) => ({ at: i.at, i })), ...marks.map((m, k) => ({ at: m.at, m, k }))].sort((a, b) => a.at - b.at || ('m' in a ? 0 : 1) - ('m' in b ? 0 : 1));
  for (const e of all) {
    if ('m' in e) { see(e.at, e.m.stop.start, e.m.stop.tz); out.push({ kind: 'stop', at: e.at, stopIndex: e.k, label: e.m.stop.name ?? 'A stop' }); continue; }
    const it = e.i;
    see(it.at, it.start, it.leg.startTz);
    if (byLeg && it.leg.id !== leg && !(it.kind === 'gap' && it.why === 'between')) { leg = it.leg.id; out.push({ kind: 'leg', at: it.at, legId: leg, label: it.leg.title || MODE_INFO[it.leg.mode].label }); }
    if (it.kind === 'move' && it.end != null && dayAt(it.end, it.leg.startTz) !== day) { // past midnight on the road
      let a = 0, b = it.pts.length - 1;
      while (b - a > 1) { const m = (a + b) >> 1; if (it.pts[m].t != null && dayAt(it.pts[m].t!, it.leg.startTz) === day) a = m; else b = m; }
      see(it.at + it.pts[b].o, it.pts[b].t, it.leg.startTz);
    }
  }
  return out;
}

// ───────────────────────── playing it
export const SPEEDS = [2, 10, 30, 50, 100, 200] as const;
export type Speed = (typeof SPEEDS)[number];
/** `stop`: the stop whose card is open; `next`: the first stop still to come. Nothing else is needed to carry on exactly. */
export interface Play { pos: number; stop: number | null; next: number }
export const START: Play = { pos: 0, stop: null, next: 0 };
/** How long a flight or a gap takes to watch: these have no real speed to multiply. */
const WATCH = { flight: { 2: 12_000, 10: 8_000, 30: 5_000, 50: 4_000, 100: 3_200, 200: 2_600 }, gap: { 2: 3_500, 10: 2_500, 30: 1_800, 50: 1_500, 100: 1_400, 200: 1_300 /* still long enough to read what isn't known */ } };
/** How long it takes to watch at this speed, not counting the stops. */
export const watchMs = (tl: Timeline, speed: Speed): number => tl.items.reduce((s, i) => s + (i.kind === 'move' ? i.len / speed : WATCH[i.kind][speed]), 0);
/**
 * About as long as a song: a journey somebody will sit through without touching the speed. A few minutes on
 * foot stay at twice real time, and only a drive of over an hour starts at fifty. Nothing starts faster than that: those are for asking for.
 */
export const SITTING = 150_000;
export const firstSpeed = (tl: Timeline): Speed => SPEEDS.find((s) => s <= 50 && watchMs(tl, s) <= SITTING) ?? 50;
export const itemAt = (tl: Timeline, pos: number): number => {
  let a = 0, b = tl.items.length - 1;
  while (a < b) { const m = (a + b + 1) >> 1; if (tl.items[m].at <= pos) a = m; else b = m - 1; }
  return Math.max(0, a);
};
/** Move on by `ms` of watching. Always halts at a stop, whatever the speed, until `resume`. */
export function advance(tl: Timeline, s: Play, ms: number, speed: Speed): Play {
  if (s.stop != null || !(ms > 0)) return s;
  const halt = tl.stops[s.next];
  let pos = s.pos, left = ms;
  while (left > 0 && pos < tl.total && !(halt && pos >= halt.at)) {
    const it = tl.items[itemAt(tl, pos)];
    const rate = it.kind === 'move' ? speed : it.len / WATCH[it.kind][speed];
    const end = Math.min(it.at + it.len, halt?.at ?? Infinity), need = (end - pos) / rate;
    if (need > left) { pos += left * rate; left = 0; } else { pos = end; left -= need; }
  }
  return halt && pos >= halt.at ? { pos: halt.at, stop: s.next, next: s.next } : { ...s, pos: Math.min(pos, tl.total) };
}
/** When a step has come out of a gap or a flight onto a road: the very start of that road. Else null. */
export function arrives(tl: Timeline, was: Play, now: Play): Play | null {
  const a = itemAt(tl, was.pos), b = itemAt(tl, now.pos);
  return b > a && now.stop == null && tl.items[b].kind === 'move' && tl.items[b - 1].kind !== 'move' ? { ...now, pos: tl.items[b].at } : null;
}
export const resume = (s: Play): Play => (s.stop == null ? s : { pos: s.pos, stop: null, next: s.stop + 1 });
export function seek(tl: Timeline, pos: number): Play {
  const p = Math.max(0, Math.min(tl.total, pos)), n = tl.stops.findIndex((x) => x.at >= p);
  return { pos: p, stop: null, next: n < 0 ? tl.stops.length : n };
}
export const openStop = (tl: Timeline, i: number): Play => ({ pos: tl.stops[i].at, stop: i, next: i });
export const ended = (tl: Timeline, s: Play) => s.stop == null && s.pos >= tl.total && s.next >= tl.stops.length;
/** The chapter before or after where it is now (going back first returns to the start of this one). */
export function chapterFrom(tl: Timeline, s: Play, by: 1 | -1): Chapter | null {
  const c = tl.chapters, eps = tl.total * 0.004;
  if (by > 0) return c.find((x) => x.at > s.pos + 1 || (x.kind === 'stop' && x.at >= s.pos && x.stopIndex! >= s.next && s.stop !== x.stopIndex)) ?? null;
  const before = c.filter((x) => (s.stop != null && x.kind === 'stop' ? x.stopIndex! < s.stop : x.at < s.pos - eps));
  return before[before.length - 1] ?? null;
}
export const goTo = (tl: Timeline, c: Chapter): Play => (c.kind === 'stop' ? openStop(tl, c.stopIndex!) : seek(tl, c.at));

export interface Frame { item: Item; p: LonLat | null; heading: number | null; t: number | null; tz: string; moving: boolean; k: number }
/** What to show at this moment. In a gap there is no position, because nobody knows it. */
export function frameAt(tl: Timeline, pos: number): Frame | null {
  if (!tl.items.length) return null;
  const item = tl.items[itemAt(tl, pos)], o = Math.max(0, Math.min(item.len, pos - item.at)), k = o / item.len;
  if (item.kind === 'gap') return { item, p: null, heading: null, t: null, tz: item.leg.startTz, moving: false, k };
  if (item.kind === 'flight') {
    const x = k * (item.line.length - 1), i = Math.min(item.line.length - 2, Math.floor(x));
    return { item, p: between(item.line[i], item.line[i + 1], x - i), heading: bearing(item.line[i], item.line[i + 1]), t: null, tz: item.leg.startTz, moving: k < 1, k };
  }
  const pts = item.pts;
  let a = 0, b = pts.length - 1;
  while (b - a > 1) { const m = (a + b) >> 1; if (pts[m].o <= o) a = m; else b = m; }
  const A = pts[a], B = pts[b], f = B.o > A.o ? Math.max(0, Math.min(1, (o - A.o) / (B.o - A.o))) : 1;
  let i = a, j = b; // far enough apart that GPS wobble doesn't spin the picture
  while (haversine(pts[i].p, pts[j].p) < 12 && (i > 0 || j < pts.length - 1)) { if (j < pts.length - 1) j++; if (haversine(pts[i].p, pts[j].p) < 12 && i > 0) i--; }
  const d = haversine(pts[i].p, pts[j].p);
  return { item, p: between(A.p, B.p, f), heading: d >= 3 ? bearing(pts[i].p, pts[j].p) : null, t: A.t == null || B.t == null ? null : A.t + (B.t - A.t) * f, tz: item.leg.startTz, moving: haversine(A.p, B.p) > 0.5 && k < 1, k };
}
/** The part of a recorded item already played. */
export function playedOf(item: Extract<Item, { kind: 'move' }>, pos: number, here: LonLat): LonLat[] {
  const o = pos - item.at;
  let a = 0, b = item.pts.length;
  while (a < b) { const m = (a + b) >> 1; if (item.pts[m].o <= o) a = m + 1; else b = m; }
  return [...item.pts.slice(0, a).map((x) => x.p), here];
}
/** How fast the road goes by on the screen, in points a second, on a drive. With the height it is seen from it has to grow: when it was the same at every speed, fifty times looked just like thirty. */
export const onScreenPace = (speed: Speed): number => ({ 2: 46, 10: 46, 30: 46, 50: 56, 100: 76, 200: 104 })[speed];
/** How close to look, so the miniature crosses the screen at a pace the eye can follow at this speed. */
export function followZoom(item: Item, speed: Speed): number {
  if (item.kind !== 'move') return 12;
  let m = far.get(item);
  if (m == null) far.set(item, (m = straight(lengthSteps(item.pts.map((x) => x.p)))));
  const v = (m / Math.max(1, item.len / 1000)) * speed, lat = item.pts[0].p[1];
  return Math.max(9.5, Math.min(item.leg.mode === 'walk' ? 18 : 16, // close enough to see laps of a garden
    Math.log2((78_271.5 * Math.cos((lat * Math.PI) / 180) * 55 * (onScreenPace(speed) / 46)) / Math.max(0.5, v))));
}

// ───────────────────────── photos and stops
/** Which stop a photo's own time falls in (within ten minutes). Only ever a suggestion: the person decides. */
export function suggestStop<S extends StoryStop>(takenAt: number | null, stops: S[], slack = 10 * 60_000): S | null {
  if (takenAt == null) return null;
  const hit = stops.filter((s) => !s.hidden && s.start != null && takenAt >= s.start - slack && takenAt <= (s.end ?? s.start) + slack);
  return hit.length === 1 ? hit[0] : null;
}
/** Found stops, less any time already covered by a stop the person has kept, changed or hidden on that journey. */
export const notKept = <F extends { start: number; end: number }>(found: F[], kept: { journeyId?: string | null; start: number | null; end: number | null }[], journeyId: string): F[] =>
  found.filter((f) => !kept.some((k) => k.journeyId === journeyId && k.start != null && k.start < f.end && (k.end ?? k.start) > f.start - 1));

/** A picture's own date ("2027:06:04 17:05:00", with "+08:00" when the camera noted it). Its place is never read. */
export function takenFrom(exif: Record<string, unknown> | null | undefined, zone: string): { at: number; assumed: boolean } | null {
  const m = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2})/.exec(String(exif?.DateTimeOriginal ?? ''));
  if (!m) return null;
  const o = /^([+-])(\d{2}):(\d{2})$/.exec(String(exif?.OffsetTimeOriginal ?? ''));
  const t = toUtc(`${m[1]}-${m[2]}-${m[3]}`, `${m[4]}:${m[5]}`, o ? 'UTC' : zone);
  if (t == null) return null;
  return o ? { at: t - (o[1] === '-' ? -1 : 1) * (+o[2] * 60 + +o[3]) * 60_000, assumed: false } : { at: t, assumed: true };
}

/** Where on a map that looks straight down, north up, a place is drawn: points from its top left. */
export function mapPoint(p: LonLat, view: { center: LonLat; zoom: number }, size: { width: number; height: number }): [number, number] {
  const world = 512 * 2 ** view.zoom, y = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (Math.max(-85, Math.min(85, lat)) * Math.PI) / 360));
  return [size.width / 2 + (dLon(view.center[0], p[0]) / 360) * world, size.height / 2 - ((y(p[1]) - y(view.center[1])) / (2 * Math.PI)) * world];
}

/** Where to centre the map so that `p` sits `up` pixels above and `right` pixels right of the middle of the screen (controls cover the rest). North is up. */
export function centreFor(p: LonLat, zoom: number, up: number, right = 0): LonLat {
  const world = 512 * 2 ** zoom, lat = Math.max(-85, Math.min(85, p[1])) * Math.PI / 180;
  const y = Math.log(Math.tan(Math.PI / 4 + lat / 2)) - (up / world) * 2 * Math.PI;
  return [right ? wrap(p[0] - (right / world) * 360) : p[0], Math.max(-85, Math.min(85, (2 * Math.atan(Math.exp(y)) - Math.PI / 2) * 180 / Math.PI))];
}
