import { LonLat, haversine, simplify } from './geo';
import { GpsPoint, drivenPoints } from './matcher';
import { WalkFix, walkPoints } from './walk';

/** No fix for this long and this far, or a jump this far: nobody knows the way that was taken. */
const LOST = { ms: 5 * 60_000, m: 200, jump: 2000 };

/** A trip's recorded line, in pieces: broken where it was paused or the recording lost its way, so a gap is never drawn as a road that was taken. */
export function splitAtGaps<P extends { t: number; lon: number; lat: number }>(points: P[]): P[][] {
  const out: P[][] = [];
  let cur: P[] = [];
  for (const p of points) {
    const was = cur[cur.length - 1];
    if (was) {
      const m = haversine([was.lon, was.lat], [p.lon, p.lat]);
      if (m > LOST.jump || (m > LOST.m && p.t - was.t > LOST.ms)) { out.push(cur); cur = []; }
    }
    cur.push(p);
  }
  if (cur.length) out.push(cur);
  return out.filter((s) => s.length > 1);
}

/** The line of one recorded trip (all its fixes, in order), cleaned, broken at its gaps and thinned to `tolerance` metres. */
export function recordedLines(fixes: (GpsPoint & { seg: number })[], walk: boolean, tolerance: number): LonLat[][] {
  const segs = new Map<number, (GpsPoint & { seg: number })[]>();
  for (const f of fixes) { const l = segs.get(f.seg); if (l) l.push(f); else segs.set(f.seg, [f]); }
  return [...segs.values()].flatMap((s) => splitAtGaps<{ t: number; lon: number; lat: number }>(walk ? walkPoints(s as WalkFix[]) : drivenPoints(s)))
    .map((s) => simplify(s.map((p) => [p.lon, p.lat] as LonLat), tolerance)).filter((s) => s.length > 1);
}
