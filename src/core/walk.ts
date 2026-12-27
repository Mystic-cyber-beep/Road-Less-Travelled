import { haversine } from './geo';
import { DEFAULT_MATCH, cleanPoints } from './matcher';

export interface WalkFix { lon: number; lat: number; t: number; acc: number | null }

/** A walk's fixes without poor ones, impossible jumps (over 25 km/h) or an old first fix from elsewhere. */
export const walkPoints = (fixes: WalkFix[]): WalkFix[] =>
  cleanPoints(fixes, { ...DEFAULT_MATCH, minSpacing: 0, maxAccuracy: 30 }, 7) as WalkFix[];

/**
 * Distance walked. On foot GPS noise is as large as the movement itself, so a fix only
 * counts once it has moved clearly away from the last counted one (a person standing still
 * for ten minutes doesn't "walk" 300 m of jitter), and impossible jumps are dropped.
 */
export function walkDistance(fixes: WalkFix[]): number {
  // drop poor fixes and impossible jumps first
  const ok = walkPoints(fixes);
  // average each fix with its neighbours (within 20 s) to take out jitter
  const W = 4;
  const sm = ok.map((f, i) => {
    let lon = 0, lat = 0, n = 0;
    for (let k = Math.max(0, i - W); k <= Math.min(ok.length - 1, i + W); k++) {
      if (Math.abs(ok[k].t - f.t) > 20_000) continue;
      lon += ok[k].lon; lat += ok[k].lat; n++;
    }
    return { lon: lon / n, lat: lat / n, acc: f.acc };
  });
  // count only clear movement away from the last counted point
  let d = 0;
  let last = sm[0];
  for (const f of sm.slice(1)) {
    const s = haversine([last.lon, last.lat], [f.lon, f.lat]);
    if (s < Math.max(8, (f.acc ?? 10) * 0.7)) continue;
    d += s;
    last = f;
  }
  return d;
}

/** Mostly faster than anyone walks: probably recorded in a vehicle by mistake. */
export function looksLikeVehicle(distanceM: number, movingMs: number): boolean {
  return movingMs > 3 * 60_000 && distanceM / (movingMs / 1000) > 4.5;
}

export const WALK_COLOR = '#1F8A70';
