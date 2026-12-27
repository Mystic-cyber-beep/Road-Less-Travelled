import { haversine } from './geo';

/**
 * Driving (or walking) time from a journey's recorded fixes, kept apart from parked time.
 *
 * - The clock runs from the first fix to the last.
 * - A stop counts as parked when the phone stays within `stopRadius` of one spot for at least
 *   `minStop` (3 min): traffic lights and queues stay part of the drive, a café stop doesn't.
 * - Where no fix arrived for longer than `gap` but the phone was somewhere else afterwards, the
 *   time and distance in between are counted as moving and reported as estimated, so a total can
 *   say honestly that part of it wasn't measured.
 *
 * Nothing here changes a journey: the numbers are computed from the points it already has.
 */
export interface DriveTime {
  /** first fix → last fix */
  spanMs: number;
  /** span minus parked stops (estimated stretches included) */
  movingMs: number;
  /** parked stops of `minStop` or longer */
  stoppedMs: number;
  /** moving time with no fixes (a GPS gap), included in movingMs */
  estMs: number;
  /** straight-line distance across those gaps */
  estM: number;
}

export const DRIVE_TIME = { minStop: 180_000, stopRadius: 60, gap: 120_000 };

type Fix = { t: number; lat: number; lon: number };

export function driveTime(points: Fix[], cfg = DRIVE_TIME): DriveTime {
  const p = points.filter((x) => Number.isFinite(x.t) && Number.isFinite(x.lat) && Number.isFinite(x.lon)).slice().sort((a, b) => a.t - b.t);
  const out: DriveTime = { spanMs: 0, movingMs: 0, stoppedMs: 0, estMs: 0, estM: 0 };
  if (p.length < 2) return out;
  out.spanMs = p[p.length - 1].t - p[0].t;
  const ll = (x: Fix): [number, number] => [x.lon, x.lat];

  // parked stops: from an anchor fix, the run of fixes that stay within stopRadius of it
  const parked: [number, number][] = [];
  let i = 0;
  while (i < p.length - 1) {
    let j = i;
    while (j + 1 < p.length && haversine(ll(p[i]), ll(p[j + 1])) <= cfg.stopRadius) j++;
    if (j > i && p[j].t - p[i].t >= cfg.minStop) {
      parked.push([p[i].t, p[j].t]);
      i = j;
    } else i++;
  }
  for (const [a, b] of parked) out.stoppedMs += b - a;

  // GPS gaps while moving (not inside a parked stop)
  const inParked = (a: number, b: number) => parked.some(([s, e]) => a >= s && b <= e);
  for (let k = 1; k < p.length; k++) {
    const dt = p[k].t - p[k - 1].t;
    if (dt <= cfg.gap || inParked(p[k - 1].t, p[k].t)) continue;
    const d = haversine(ll(p[k - 1]), ll(p[k]));
    if (d > cfg.stopRadius) { out.estMs += dt; out.estM += d; }
  }
  out.movingMs = Math.max(0, out.spanMs - out.stoppedMs);
  return out;
}

/** Totals over many journeys: moving time where it's known, and how much of it was estimated. */
export function sumDriveTime(rows: { moving_ms?: number | null; est_ms?: number | null; started_at: number; ended_at: number | null }[]) {
  let movingMs = 0, estMs = 0, unknown = 0;
  for (const r of rows) {
    if (r.moving_ms != null) { movingMs += r.moving_ms; estMs += r.est_ms ?? 0; }
    else if (r.ended_at && r.ended_at > r.started_at) { movingMs += r.ended_at - r.started_at; estMs += r.ended_at - r.started_at; unknown++; }
  }
  return { movingMs, estMs, unknown };
}
