import { A_FEW, Steps, straight } from './bySteps';
import { LonLat, haversine, simplifySteps } from './geo';
import { GpsPoint, drivenDistanceSteps, drivenPointsSteps } from './matcher';
import { WalkFix, walkDistanceSteps, walkPointsSteps } from './walk';

/** No fix for this long and this far, or a jump this far: nobody knows the way that was taken. */
const LOST = { ms: 5 * 60_000, m: 200, jump: 2000 };

/** A trip's recorded line, in pieces: broken where it was paused or the recording lost its way, so a gap is never drawn as a road that was taken. */
export const splitAtGaps = <P extends { t: number; lon: number; lat: number }>(points: P[]): P[][] => straight(splitSteps(points));
/** The same with places to stop: a whole day's drive has tens of thousands of positions. */
function* splitSteps<P extends { t: number; lon: number; lat: number }>(points: P[]): Steps<P[][]> {
  const out: P[][] = [];
  let cur: P[] = [], n = 0;
  for (const p of points) {
    if (++n % (A_FEW * 5) === 0) yield;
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
    const c: (GpsPoint | WalkFix)[] = walk ? yield* walkPointsSteps(s as WalkFix[]) : yield* drivenPointsSteps(s);
    yield;
    distance += walk ? yield* walkDistanceSteps(c as WalkFix[]) : yield* drivenDistanceSteps(c as GpsPoint[]);
    yield;
    for (const p of c) clean.push(p as GpsPoint);
    for (const part of yield* splitSteps<{ t: number; lon: number; lat: number }>(c)) {
      const l = yield* simplifySteps(part.map((p) => [p.lon, p.lat] as LonLat), tolerance);
      if (l.length > 1) lines.push(l);
    }
  }
  return { lines, distance, clean };
}

/** A trip still being recorded: how far so far, measured as the saved one will be, and the way so far. `from`: when its own fixes begin. */
export function* measureSoFar(fixes: (Omit<GpsPoint, 'heading'> & { seg: number })[], from: number, walk: boolean): Steps<{ distance: number; track: LonLat[] }> {
  const segs = new Map<number, GpsPoint[]>(), track: LonLat[] = [];
  let n = 0, distance = 0;
  for (const r of fixes) {
    if (++n % (A_FEW * 5) === 0) yield;
    if (r.t < from) continue;
    const l = segs.get(r.seg) ?? [];
    if (!l.length) segs.set(r.seg, l);
    l.push({ lon: r.lon, lat: r.lat, t: r.t, acc: r.acc, speed: r.speed, heading: null });
  }
  for (const s of segs.values()) {
    // cleaned once, then measured and drawn from the same fixes
    const c: (GpsPoint | WalkFix)[] = walk ? yield* walkPointsSteps(s as WalkFix[]) : yield* drivenPointsSteps(s);
    distance += walk ? yield* walkDistanceSteps(c as WalkFix[]) : yield* drivenDistanceSteps(c as GpsPoint[]);
    for (const p of c) { if (++n % (A_FEW * 5) === 0) yield; track.push([p.lon, p.lat]); }
  }
  return { distance, track };
}
