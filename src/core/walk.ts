import { haversine } from './geo';
import { DEFAULT_MATCH, cleanPoints } from './matcher';

export interface WalkFix { lon: number; lat: number; t: number; acc: number | null }

/** A walk's fixes without poor ones, impossible jumps (over 25 km/h) or an old first fix from elsewhere. */
export const walkPoints = (fixes: WalkFix[]): WalkFix[] =>
  cleanPoints(fixes, { ...DEFAULT_MATCH, minSpacing: 0, maxAccuracy: 30 }, 7) as WalkFix[];

/**
 * Resting isn't walking: over a few minutes GPS drifts slowly around a person who is sitting still,
 * which adds up. While every fix stays within a small circle for two minutes or more, the
 * walker counts as being in one place (the middle of it). Even a slow walk leaves the circle sooner.
 */
function settleRests(p: WalkFix[]): WalkFix[] {
  const R = 22, MIN = 120_000;
  const out: WalkFix[] = [];
  let i = 0;
  while (i < p.length) {
    let lon = p[i].lon, lat = p[i].lat, n = 1, j = i + 1;
    // metres on a flat map: exact enough over a few metres, and this runs for every pair of nearby fixes
    const ky = 111_195, kx = ky * Math.cos((lat * Math.PI) / 180);
    const inside = (q: WalkFix) => {
      const x = (q.lon - lon / n) * kx, y = (q.lat - lat / n) * ky, a = 1.2 * (q.acc ?? 0);
      const r = a <= R ? R : a >= 30 ? 30 : a;
      return x * x + y * y <= r * r;
    };
    while (j < p.length && inside(p[j])) { lon += p[j].lon; lat += p[j].lat; n++; j++; }
    if (p[j - 1].t - p[i].t >= MIN) {
      const c = { lon: lon / n, lat: lat / n, acc: p[i].acc };
      out.push({ ...c, t: p[i].t }, { ...c, t: p[j - 1].t });
      i = j;
    } else out.push(p[i++]);
  }
  return out;
}

/**
 * Distance walked. On foot GPS noise is as large as the movement itself, so a fix only
 * counts once it has moved clearly away from the last counted one (a person standing still
 * for ten minutes doesn't "walk" 300 m of jitter), and impossible jumps are dropped.
 */
export const walkDistance = (fixes: WalkFix[]): number => walkDistanceOf(walkPoints(fixes)); // poor fixes and impossible jumps dropped first

/** The same, for fixes `walkPoints` has already cleaned. */
export function walkDistanceOf(clean: WalkFix[]): number {
  const ok = settleRests(clean);
  // average each fix with its neighbours (within 20 s) to take out jitter
  const W = 4;
  const sm = ok.map((f, i) => {
    let lon = 0, lat = 0, n = 0;
    const to = Math.min(ok.length - 1, i + W);
    for (let k = Math.max(0, i - W); k <= to; k++) {
      const dt = ok[k].t - f.t;
      if (dt > 20_000 || dt < -20_000) continue;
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
