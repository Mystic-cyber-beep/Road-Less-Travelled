import { LonLat } from '../core/geo';
import { Candidate, MOODS, Mood, Plan, TIME_BUDGETS, TimeBudget, distanceKm, pickPlans } from '../core/planner';
import { Place, PlaceKind, namedPlacesQuery, parsePlaces } from '../core/places';
import { getDb, kvGet, kvSet } from '../data/db';
import { mapState } from '../state/mapState';
import { store } from '../state/store';
import { getHere, noLocationReason } from './exploreActions';
import { boxAround, cachedPlaces } from './places';
import { overpassRequest } from './roadData';

/**
 * Adventure Planner (Wanderer preview). Only the rough area is sent to OpenStreetMap's public
 * server (like any map); your explored roads never leave the phone: freshness is worked out here.
 */
const TTL = 7 * 24 * 3600 * 1000;

/**
 * Search radii (km) for a time budget's reach: rounded up so nearby budgets share one cached search.
 * Never less than 20 km, so a short budget with nothing in reach can still name the nearest good outing.
 */
const RADII = [20, 35, 50, 70, 100, 150];
export const searchRadiusKm = (maxKm: number) => RADII.find((r) => r >= maxKm) ?? RADII[RADII.length - 1];

/** At least `radiusKm` around a point, but the same box for everyone in the same tenth of a degree. */
export function wideArea(p: LonLat, radiusKm: number): [number, number, number, number] {
  const tenth = (v: number) => Math.round(v * 10) / 10;
  const [w, s, e, n] = boxAround([tenth(p[0]), tenth(p[1])], radiusKm + 5.6); // the rounding moves the middle by up to 5.6 km
  return [Math.floor(w * 10) / 10, Math.floor(s * 10) / 10, Math.ceil(e * 10) / 10, Math.ceil(n * 10) / 10];
}

/**
 * Places to plan from: within an old preset's distance, or within `maxKm` (a time budget's reach).
 * `savedOnly`: the server just failed, so don't make anyone wait for it again.
 */
export async function placesFor(center: LonLat, budget: TimeBudget | { maxKm: number }, mood: Mood, onProgress: (m: string) => void, kindsOverride?: PlaceKind[], savedOnly = false): Promise<{ places: Place[]; offline: boolean }> {
  const radius = typeof budget === 'string' ? TIME_BUDGETS[budget].maxKm : searchRadiusKm(budget.maxKm);
  // the map server is told a wide area in whole tenths of a degree (about 11 km), never one centred on where the
  // person is: the middle of such a box is their front door. Answers were already kept by the same tenths.
  const box = wideArea(center, radius);
  const kinds = kindsOverride ?? MOODS[mood].kinds;
  const key = typeof budget === 'string'
    ? `planner:v1:${center[0].toFixed(1)}:${center[1].toFixed(1)}:${budget}:${kinds.join(',')}`
    : `planner:v1:${center[0].toFixed(1)}:${center[1].toFixed(1)}:r${radius}:${kinds.join(',')}`;
  const cached = await kvGet<{ at: number; places: Place[] } | null>(key, null).catch(() => null);
  if (cached && Date.now() - cached.at < TTL) return { places: cached.places, offline: false };
  if (savedOnly) return { places: cached?.places ?? cachedPlaces(box, true), offline: true };
  onProgress(radius >= 100 ? 'Searching a wide area for places worth the drive… this can take a minute or so.' : 'Looking for places worth the drive…');
  try {
    const places = parsePlaces(await overpassRequest(namedPlacesQuery(box, kinds), 45_000, 75_000));
    kvSet(key, { at: Date.now(), places }).catch(() => {});
    return { places, offline: false };
  } catch {
    // no reception or the free server is busy: use places already saved on the phone
    return { places: cached?.places ?? cachedPlaces(box, true), offline: true };
  }
}

export async function exploredNear(p: LonLat, userIds: string[]): Promise<number> {
  const db = await getDb();
  const dLat = 0.03, dLon = 0.03 / Math.max(0.2, Math.cos((p[1] * Math.PI) / 180));
  const q = `SELECT COALESCE(SUM(len), 0) AS m FROM explored WHERE user_id IN (${userIds.map(() => '?').join(',')}) AND lat1 BETWEEN ? AND ? AND lon1 BETWEEN ? AND ?`;
  const r = await db.getFirstAsync<{ m: number }>(q, ...userIds, p[1] - dLat, p[1] + dLat, p[0] - dLon, p[0] + dLon);
  return (r?.m ?? 0) / 1000;
}

export async function planAdventures(budget: TimeBudget, mood: Mood, onProgress: (m: string) => void, again = 0): Promise<{ plans: Plan[]; from: LonLat; exact: boolean; offline: boolean; searched: number }> {
  onProgress('Finding where you are…');
  const here = await getHere().catch(() => null);
  const from = here ?? (mapState.zoom >= 8 ? mapState.center : null);
  if (!from) throw new Error(`${await noLocationReason()} Open the area you want to explore on the map first.`);
  const { places, offline } = await placesFor(from, budget, mood, onProgress);
  onProgress('Checking which areas you’ve already explored…');
  const b = TIME_BUDGETS[budget];
  const near = places
    .map((p) => ({ ...p, distanceKm: distanceKm(from, p.lonlat) }))
    .filter((p) => p.name && p.distanceKm >= b.minKm * 0.5 && p.distanceKm <= b.maxKm * 1.25)
    .sort((x, y) => Math.abs(x.distanceKm - b.idealKm) - Math.abs(y.distanceKm - b.idealKm))
    .slice(0, 160);
  const me = store.get().me.id;
  const cands: Candidate[] = [];
  for (const p of near) cands.push({ ...p, exploredKmNear: await exploredNear(p.lonlat, [me, 'local']) });
  const seed = Math.floor(Date.now() / 3_600_000) * 31 + again * 7919;
  return { plans: pickPlans(cands, budget, mood, 3, seed), from, exact: !!here, offline, searched: near.length };
}
