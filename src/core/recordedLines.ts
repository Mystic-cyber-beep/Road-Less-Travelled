import { Steps, straight } from './bySteps';
import { LonLat, haversine, simplifySteps } from './geo';
import { GpsPoint, drivenDistanceOf, drivenPoints } from './matcher';
import { WalkFix, walkDistanceOf, walkPoints } from './walk';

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

type Row = GpsPoint & { seg: number };
/** The line of one recorded trip (all its fixes, in order), cleaned, broken at its gaps and thinned to `tolerance` metres. */
export const recordedLines = (fixes: Row[], walk: boolean, tolerance: number): LonLat[][] => straight(measureTrip(fixes, walk, tolerance)).lines;

/** A trip's line, as above, how far it went, and its cleaned fixes. Each stretch is cleaned once, with places to stop: a long day has 14,000 fixes. */
export function* measureTrip(fixes: Row[], walk: boolean, tolerance: number): Steps<{ lines: LonLat[][]; distance: number; clean: { lon: number; lat: number; t: number; acc?: number | null }[] }> {
  const segs = new Map<number, Row[]>(), lines: LonLat[][] = [], clean: GpsPoint[] = [];
  for (const f of fixes) { const l = segs.get(f.seg); if (l) l.push(f); else segs.set(f.seg, [f]); }
  let distance = 0;
  for (const s of segs.values()) {
    yield;
    const c = walk ? walkPoints(s as WalkFix[]) : drivenPoints(s);
    yield;
    distance += walk ? walkDistanceOf(c as WalkFix[]) : drivenDistanceOf(c);
    yield;
    for (const p of c) clean.push(p);
    for (const part of splitAtGaps<{ t: number; lon: number; lat: number }>(c)) {
      const l = yield* simplifySteps(part.map((p) => [p.lon, p.lat] as LonLat), tolerance);
      if (l.length > 1) lines.push(l);
    }
  }
  return { lines, distance, clean };
}
