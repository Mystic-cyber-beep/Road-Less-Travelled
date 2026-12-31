import { A_FEW, Steps, straight } from './bySteps';
import { haversine } from './geo';
import { DEFAULT_MATCH, cleanSteps } from './matcher';

export interface WalkFix { lon: number; lat: number; t: number; acc: number | null }

/** A walk's fixes without poor ones, impossible jumps (over 25 km/h) or an old first fix from elsewhere. */
export const walkPoints = (fixes: WalkFix[]): WalkFix[] => straight(walkPointsSteps(fixes));
export const walkPointsSteps = (fixes: WalkFix[]) => cleanSteps(fixes, { ...DEFAULT_MATCH, minSpacing: 0, maxAccuracy: 30 }, 7) as Steps<WalkFix[]>;

/**
 * Resting isn't walking: over a few minutes GPS drifts slowly around a person who is sitting still,
 * which adds up. While every fix stays within a small circle for two minutes or more, the
 * walker counts as being in one place (the middle of it). Even a slow walk leaves the circle sooner.
 */
function* settleRests(p: WalkFix[]): Steps<WalkFix[]> {
  const R = 22, MIN = 120_000;
  const out: WalkFix[] = [];
  let i = 0, done = 0;
  while (i < p.length) {
    let lon = p[i].lon, lat = p[i].lat, n = 1, j = i + 1;
    // metres on a flat map: exact enough over a few metres, and this runs for every pair of nearby fixes
    const ky = 111_195, kx = ky * Math.cos((lat * Math.PI) / 180);
    const inside = (q: WalkFix) => {
      const x = (q.lon - lon / n) * kx, y = (q.lat - lat / n) * ky, a = 1.2 * (q.acc ?? 0);
      const r = a <= R ? R : a >= 30 ? 30 : a;
      return x * x + y * y <= r * r;
    };
    if (++done % A_FEW === 0) yield;
    while (j < p.length && inside(p[j])) { lon += p[j].lon; lat += p[j].lat; n++; j++; if (++done % A_FEW === 0) yield; }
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
export const walkDistanceOf = (clean: WalkFix[]): number => straight(walkDistanceSteps(clean));
export function* walkDistanceSteps(clean: WalkFix[]): Steps<number> {
  const ok = yield* settleRests(clean);
  // Average each fix with its neighbours to take out jitter: as many before it as after, up to 12 s each
  // way. A lopsided average at the ends pulls them in, and cut about 20 m off every walk, a quarter of a
  // one-minute one.
  const sm: { lon: number; lat: number; acc: number | null }[] = [];
  for (let i = 0; i < ok.length; i++) {
    if (i % A_FEW === A_FEW - 1) yield;
    const f = ok[i];
    let { lon, lat } = f, r = 1;
    for (; i - r >= 0 && i + r < ok.length && f.t - ok[i - r].t <= 12_000 && ok[i + r].t - f.t <= 12_000; r++) {
      lon += ok[i - r].lon + ok[i + r].lon; lat += ok[i - r].lat + ok[i + r].lat;
    }
    const n = 2 * r - 1;
    sm.push({ lon: lon / n, lat: lat / n, acc: f.acc });
  }
  // count only clear movement away from the last counted point
  let d = 0;
  let last = sm[0];
  for (let i = 1; i < sm.length; i++) {
    if (i % A_FEW === 0) yield;
    const f = sm[i];
    const s = haversine([last.lon, last.lat], [f.lon, f.lat]);
    if (s < Math.max(8, (f.acc ?? 10) * 0.7)) continue;
    d += s;
    last = f;
  }
  // and the last few metres of a walk that did go somewhere
  const end = sm[sm.length - 1];
  return d && d + haversine([last.lon, last.lat], [end.lon, end.lat]);
}

/** Mostly faster than anyone walks: probably recorded in a vehicle by mistake. */
export function looksLikeVehicle(distanceM: number, movingMs: number): boolean {
  return movingMs > 3 * 60_000 && distanceM / (movingMs / 1000) > 4.5;
}

export const WALK_COLOR = '#1F8A70';
