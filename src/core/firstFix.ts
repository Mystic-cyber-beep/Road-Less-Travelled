import { haversine } from './geo';
import { GpsPoint } from './matcher';

/** As many repeats of the old place as a phone gives before its first real one. */
const LONE = 5;
/** Later than this after it, anyone could have driven or walked there: the first place is believed. */
const SOON = 60_000;
const TOP = { drive: 70, walk: 7 }; // m/s, the most `cleanPoints` believes

/**
 * A phone often answers a new recording with the last place it knew, dated now. The time from which the fixes are the
 * trip's own, or null when that is from the first one.
 *
 * The first place gives way only if nobody could have come from it: the car would have had to brake harder than cars can
 * to be doing the speed the fixes after it show. (Its own speed proves nothing: a phone says 0 when it doesn't know.)
 * Anything possible, such as a tunnel, no reception after pulling out or a motorway on-ramp, stays part of the trip.
 */
export function ownFrom(fixes: GpsPoint[], walk: boolean): number | null {
  const ok = fixes.filter((p) => isFinite(p.lat) && isFinite(p.lon) && (p.acc == null || p.acc <= (walk ? 30 : 50)));
  const first = ok[0], far = (a: GpsPoint, b: GpsPoint) => haversine([a.lon, a.lat], [b.lon, b.lat]);
  if (!first) return null;
  let i = 1;
  while (i <= LONE && i < ok.length && far(first, ok[i]) <= 30) i++;
  const next = ok.slice(i, i + 4), was = ok[i - 1], now = next[0];
  if (i > LONE || next.length < 4) return null;
  // the fixes after it have to agree with each other
  let v = 0;
  for (let k = 1; k < next.length; k++) {
    const s = far(next[k - 1], next[k]) / Math.max(1, (next[k].t - next[k - 1].t) / 1000);
    if (next[k].t <= next[k - 1].t || s > (walk ? TOP.walk : TOP.drive)) return null;
    v = Math.max(v, s, next[k].speed ?? 0, next[k - 1].speed ?? 0);
  }
  const jump = far(was, now), dt = now.t - was.t, s = Math.max(1, dt / 1000), unsure = Math.max(50, 2 * ((was.acc ?? 0) + (now.acc ?? 0)));
  if (dt < 0 || dt > SOON) return null;
  const could = walk ? Math.min(TOP.walk, Math.max(4, v * 2.5)) * s : Math.min(TOP.drive, v + 3 * s) * s; // braking at 6 m/s², twice an ordinary hard stop
  if (jump <= could + unsure) return null;
  // back at the first place soon after: it was real, and the ones between were not
  return ok.slice(i, i + 12).some((p) => far(was, p) < jump / 2) ? null : now.t;
}
