import { haversine, LonLat } from './geo';
import { Place, PlaceKind } from './places';

/**
 * Adventure Planner scoring (Wanderer): given places near you, how long you have and what you
 * feel like, pick a few good destinations, preferring areas you haven't explored yet.
 *
 * The older single-destination scorer. The planner screen now uses whole outings with a flexible
 * time budget in minutes (core/outings.ts: budgetShape, buildOutings); these fixed presets remain
 * only for this scorer and for reading searches cached under their names.
 */
export type TimeBudget = 'short' | 'half' | 'day';
export type Mood = 'any' | 'coast' | 'views' | 'water' | 'bush' | 'picnic' | 'history';

export const TIME_BUDGETS: Record<TimeBudget, { label: string; detail: string; minKm: number; maxKm: number; idealKm: number }> = {
  short: { label: 'An hour or two', detail: 'Up to about 25 km away', minKm: 3, maxKm: 25, idealKm: 12 },
  half: { label: 'Half a day', detail: '15–60 km away', minKm: 12, maxKm: 60, idealKm: 35 },
  day: { label: 'A whole day', detail: '40–120 km away', minKm: 35, maxKm: 120, idealKm: 75 },
};

export const MOODS: Record<Mood, { label: string; icon: string; kinds: PlaceKind[] }> = {
  any: { label: 'Surprise me', icon: 'shuffle', kinds: ['lookout', 'waterfall', 'beach', 'reserve', 'picnic', 'camp', 'garden', 'heritage'] },
  coast: { label: 'Coast', icon: 'umbrella', kinds: ['beach'] },
  views: { label: 'Lookouts', icon: 'eye', kinds: ['lookout'] },
  water: { label: 'Waterfalls', icon: 'water', kinds: ['waterfall'] },
  bush: { label: 'Bush & parks', icon: 'leaf', kinds: ['reserve', 'camp'] },
  picnic: { label: 'Picnic', icon: 'restaurant', kinds: ['picnic', 'reserve', 'garden'] },
  history: { label: 'History', icon: 'library', kinds: ['heritage'] },
};

export interface Candidate extends Place { distanceKm: number; exploredKmNear: number }
export interface Plan extends Candidate { score: number; reasons: string[]; driveMinutes: number }

/** Rough driving time: roads wind, so 1.35× the straight line at about 60 km/h. */
export const driveMinutes = (km: number) => Math.round(((km * 1.35) / 60) * 60 / 5) * 5;

export function scoreCandidate(c: Candidate, budget: TimeBudget, mood: Mood, jitter = 0): Plan {
  const b = TIME_BUDGETS[budget];
  const d = c.distanceKm;
  const fit = d < b.minKm ? d / b.minKm : d > b.maxKm ? Math.max(0, 1 - (d - b.maxKm) / b.maxKm) : 1 - 0.4 * Math.abs(d - b.idealKm) / b.maxKm;
  const fresh = 1 / (1 + c.exploredKmNear / 1.5);
  const kindBonus = MOODS[mood].kinds.includes(c.kind) ? 0.3 : 0;
  const infoBonus = (c.info.description ? 0.1 : 0) + (c.info.website ? 0.05 : 0);
  const score = fit * 1.2 + fresh * 1.0 + kindBonus + infoBonus + jitter * 0.35;
  const reasons: string[] = [];
  if (c.exploredKmNear < 0.2) reasons.push('Roads you’ve never driven');
  else if (fresh > 0.5) reasons.push('Mostly new roads for you');
  else reasons.push('Some roads you know');
  if (c.info.fee === 'no') reasons.push('Free entry');
  return { ...c, score, reasons, driveMinutes: driveMinutes(d) };
}

/** The best few, spread out (no two within 4 km of each other, mixed kinds when possible). */
export function pickPlans(cands: Candidate[], budget: TimeBudget, mood: Mood, n = 3, seed = 1): Plan[] {
  let s = seed >>> 0 || 1;
  const rand = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
  const b = TIME_BUDGETS[budget];
  const scored = cands
    .filter((c) => c.name && MOODS[mood].kinds.includes(c.kind) && c.distanceKm >= b.minKm * 0.5 && c.distanceKm <= b.maxKm * 1.25)
    .map((c) => scoreCandidate(c, budget, mood, rand()))
    .sort((x, y) => y.score - x.score);
  const out: Plan[] = [];
  for (const p of scored) {
    if (out.some((o) => haversine(o.lonlat, p.lonlat) < 4000)) continue;
    if (mood === 'any' && out.some((o) => o.kind === p.kind) && scored.some((q) => !out.some((o) => o.kind === q.kind) && q.score > p.score - 0.3)) continue;
    out.push(p);
    if (out.length >= n) break;
  }
  return out;
}

export function distanceKm(a: LonLat, b: LonLat) {
  return haversine(a, b) / 1000;
}
