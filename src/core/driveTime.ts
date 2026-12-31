import { A_FEW, Steps, straight } from './bySteps';
import { haversine } from './geo';
import { countOnce } from './overlap';

/**
 * Driving (or walking) time from a journey's recorded fixes, kept apart from parked time.
 *
 * - The clock runs from the first fix to the last.
 * - A stop counts as parked when the phone stays within `stopRadius` of one spot for at least
 *   `minStop` (3 min): traffic lights and queues stay part of the drive, a café stop doesn't.
 * - Where no fix arrived for longer than `gap` but the phone was somewhere else afterwards, the
 *   time and distance in between are counted as moving and reported as estimated, so a total can
 *   say honestly that part of it wasn't measured.
 * - Each Pause and Resume starts a new recording segment. The time between two segments is paused
 *   time: not driving, not stopped, not estimated, and no distance is counted across it.
 *
 * Nothing here changes a journey: the numbers are computed from the points it already has.
 */
export interface DriveTime {
  /** first fix → last fix */
  spanMs: number;
  /** span minus parked stops and paused time (estimated stretches included) */
  movingMs: number;
  /** parked stops of `minStop` or longer */
  stoppedMs: number;
  /** moving time with no fixes (a GPS gap), included in movingMs */
  estMs: number;
  /** straight-line distance across those gaps */
  estM: number;
  /** between one recording segment and the next: the person had pressed Pause */
  pausedMs: number;
}

export const DRIVE_TIME = { minStop: 180_000, stopRadius: 60, gap: 120_000 };

type Fix = { t: number; lat: number; lon: number; seg?: number };

/** Usable fixes in time order, split where the recording was paused. */
export function stretches(points: Fix[]): Fix[][] {
  const p = points.filter((x) => Number.isFinite(x.t) && Number.isFinite(x.lat) && Number.isFinite(x.lon)).sort((a, b) => a.t - b.t);
  const out: Fix[][] = [];
  p.forEach((x, i) => { if (i && x.seg === p[i - 1].seg) out[out.length - 1].push(x); else out.push([x]); });
  return out;
}

/** Parked stops as [first, last] positions in `p`: from an anchor fix, the run that stays within stopRadius of it. */
export const parkedRuns = (p: Fix[], cfg = DRIVE_TIME): [number, number][] => straight(parkedSteps(p, cfg));
export function* parkedSteps(p: Fix[], cfg = DRIVE_TIME): Steps<[number, number][]> {
  const ll = (x: Fix): [number, number] => [x.lon, x.lat];
  const parked: [number, number][] = [];
  let i = 0, done = 0;
  while (i < p.length - 1) {
    let j = i;
    if (++done % A_FEW === 0) yield;
    while (j + 1 < p.length && haversine(ll(p[i]), ll(p[j + 1])) <= cfg.stopRadius) { j++; if (++done % A_FEW === 0) yield; }
    if (j > i && p[j].t - p[i].t >= cfg.minStop) {
      parked.push([i, j]);
      i = j;
    } else i++;
  }
  return parked;
}

export const driveTime = (points: Fix[], cfg = DRIVE_TIME): DriveTime => straight(driveTimeSteps(points, cfg));
/** The same, with places to stop (services/pauses.ts): a long day parked here and there took a phone seconds in one go. */
export function* driveTimeSteps(points: Fix[], cfg = DRIVE_TIME): Steps<DriveTime> {
  const out: DriveTime = { spanMs: 0, movingMs: 0, stoppedMs: 0, estMs: 0, estM: 0, pausedMs: 0 };
  let last: Fix | null = null;
  for (const p of stretches(points)) {
    if (last) out.pausedMs += p[0].t - last.t;
    last = p[p.length - 1];
    yield;
    yield* addStretch(out, p, cfg);
  }
  out.spanMs = out.movingMs + out.stoppedMs + out.pausedMs;
  return out;
}

/** One stretch of recording without a pause in it, added to `out`. */
function* addStretch(out: DriveTime, p: Fix[], cfg: typeof DRIVE_TIME): Steps<void> {
  const ll = (x: Fix): [number, number] => [x.lon, x.lat];

  const parked = (yield* parkedSteps(p, cfg)).map(([a, b]): [number, number] => [p[a].t, p[b].t]);
  const stopped = parked.reduce((s, [a, b]) => s + b - a, 0);

  // GPS gaps while moving (not inside a parked stop)
  const inParked = (a: number, b: number) => parked.some(([s, e]) => a >= s && b <= e);
  for (let k = 1; k < p.length; k++) {
    if (k % (A_FEW * 5) === 0) yield;
    const dt = p[k].t - p[k - 1].t;
    if (dt <= cfg.gap || inParked(p[k - 1].t, p[k].t)) continue;
    const d = haversine(ll(p[k - 1]), ll(p[k]));
    if (d > cfg.stopRadius) { out.estMs += dt; out.estM += d; }
  }
  out.stoppedMs += stopped;
  out.movingMs += p[p.length - 1].t - p[0].t - stopped;
}

/** Totals over many journeys: moving time where it's known, and how much of it was estimated. Overlapping recordings count once. */
export function sumDriveTime(rows: { moving_ms?: number | null; est_ms?: number | null; started_at: number; ended_at: number | null }[]) {
  const span = (r: (typeof rows)[number]) => (r.ended_at && r.ended_at > r.started_at ? r.ended_at - r.started_at : 0);
  const moving = countOnce(rows, (r) => r.moving_ms ?? span(r), 0);
  const est = countOnce(rows, (r) => (r.moving_ms != null ? r.est_ms ?? 0 : span(r)), 0);
  return {
    movingMs: Math.round(moving.total),
    estMs: Math.round(Math.min(est.total, moving.total)),
    unknown: rows.filter((r) => r.moving_ms == null && span(r)).length,
    overlapping: moving.overlapping,
  };
}

/**
 * One drive between stops, and how long the stop after it lasted (null when the recording ended or
 * was paused with it). `pausedMs`: the recording was then paused for this long.
 */
export interface Leg { from: number; to: number; meters: number; stopMs: number | null; pausedMs?: number }

/** The drives between an outing's stops, from its own fixes. One leg means there was no real stop. */
export const legs = (points: Fix[], cfg = DRIVE_TIME): Leg[] => straight(legsSteps(points, cfg));
/** The same with places to stop. */
export function* legsSteps(points: Fix[], cfg = DRIVE_TIME): Steps<Leg[]> {
  const out: Leg[] = [];
  let last: Fix | null = null;
  for (const p of stretches(points)) {
    if (last && out.length) out[out.length - 1].pausedMs = (out[out.length - 1].pausedMs ?? 0) + p[0].t - last.t;
    last = p[p.length - 1];
    yield* addLegs(out, p, cfg);
  }
  return out;
}

function* addLegs(out: Leg[], p: Fix[], cfg: typeof DRIVE_TIME): Steps<void> {
  const add = function* (a: number, b: number, stopMs: number | null): Steps<void> {
    let meters = 0;
    for (let k = a + 1; k <= b; k++) { if (k % A_FEW === 0) yield; meters += haversine([p[k - 1].lon, p[k - 1].lat], [p[k].lon, p[k].lat]); }
    // shuffling about where the phone was parked isn't a leg: its time belongs to the stop
    if (meters < 200) { if (out.length && stopMs != null) out[out.length - 1].stopMs = (out[out.length - 1].stopMs ?? 0) + stopMs + (p[b].t - p[a].t); return; }
    out.push({ from: p[a].t, to: p[b].t, meters, stopMs });
  };
  let at = 0;
  for (const [a, b] of yield* parkedSteps(p, cfg)) { yield* add(at, a, p[b].t - p[a].t); at = b; }
  yield* add(at, p.length - 1, null);
}
