import { needsBoat, waterBetween } from '../core/closer';
import { useEffect, useState } from 'react';
import { LonLat, haversine } from '../core/geo';
import { INTERESTS, Outing, OutingCandidate, OutingPrefs, OutingResult, OutingStop, THEMED_INTERESTS, VISIT_MIN, budgetMinutes, budgetShapeAt, buildOutings, legEstimate, recompute } from '../core/outings';
import { PLACE_KINDS, Place, PlaceKind, THEMED_KINDS, isChain, isSuggestable, mergeSamePlaces, placeLabel, withContext } from '../core/places';
import { accessRead, asPlace, catalogueIn, visitStay, visitWalk } from './catalogue';
import { boxAround } from './places';
import { SCENIC_DRIVES } from '../data/scenicDrives';
import { hasKnownPhoto, goodPhotos } from './placeGallery';
import { curatedFor, arrivalFor, curatedNear, plannerNote } from './curation';
import { getDb, kvGet, kvSet } from '../data/db';
import { mapState } from '../state/mapState';
import { bumpData, news, store, useApp } from '../state/store';
import { getHere, lastKnownPlace, noLocationReason } from './exploreActions';
import { exploredNear, placesFor } from './planner';
import { loadReports } from './placeReports';
import { recommendOnly } from './recommend';
import { onAccountChange } from '../state/accountChange';

/**
 * A+ Adventure Planner (Wanderer preview): plan, save, adjust and follow whole outings.
 * Only the rough area goes to OpenStreetMap's public server to find places (like any map); which
 * roads you've explored is worked out on the phone. Saved outings stay on the phone.
 */
const ALL_KINDS: PlaceKind[] = ['lookout', 'waterfall', 'beach', 'picnic', 'reserve', 'camp', 'garden', 'heritage'];

/** The reviewed scenic drives, as places the planner can use (its start is where it sits on the map). */
export function scenicPlaces(): Place[] {
  return SCENIC_DRIVES.map((d) => ({
    id: d.id, kind: 'scenic' as const, name: d.name, lonlat: d.from, source: 'curated' as const,
    info: { description: d.why },
    route: { to: d.to, via: d.via, km: d.km, terrain: d.terrain, sealed: !d.unsealed },
  }));
}

/** A start or finish for a plan: a named point (your location, a searched town or place, a map point). */
export interface PlanEnd { lonlat: LonLat; name: string; kind?: 'here' | 'place' | 'map' }
/** Where a plan starts and ends. No start: where you are. No finish: back to the start. */
export interface PlanEnds { start?: PlanEnd | null; finish?: PlanEnd | null }

export const loadPlanEnds = () => kvGet<PlanEnds>('outings:ends', {});
export const savePlanEnds = (e: PlanEnds) => kvSet('outings:ends', e);

/** Points to search around: the start, or for a one-way trip the start, the finish and points between. */
function searchPoints(from: LonLat, to: LonLat | null): LonLat[] {
  if (!to) return [from];
  const km = haversine(from, to) / 1000;
  const n = Math.min(6, Math.max(1, Math.ceil(km / 40)));
  return Array.from({ length: n + 1 }, (_, i) => [from[0] + ((to[0] - from[0]) * i) / n, from[1] + ((to[1] - from[1]) * i) / n] as LonLat);
}

/** Distance (m) from p to the segment a–b (the straight line between start and finish). */
function toSegment(a: LonLat, b: LonLat, p: LonLat): number {
  const lat0 = (a[1] * Math.PI) / 180;
  const x = (q: LonLat) => [(q[0] - a[0]) * Math.cos(lat0) * 111_320, (q[1] - a[1]) * 110_570];
  const [bx, by] = x(b), [px, py] = x(p);
  const L2 = bx * bx + by * by || 1;
  const t = Math.max(0, Math.min(1, (px * bx + py * by) / L2));
  return Math.hypot(px - t * bx, py - t * by);
}

function mapArrival(p: Place, sealedOnly?: boolean): [number, number] | null {
  const a = arrivalFor(p);
  return a && (!sealedOnly || a.vehicle === '2wd') ? a.lonlat : null;
}

export async function planOutings(prefs: OutingPrefs, onProgress: (m: string) => void, again = 0, ends: PlanEnds = {}):
  Promise<OutingResult & { from: LonLat; exact: boolean; measuredFrom: string | null; offline: boolean; start: PlanEnd; finish: PlanEnd | null }> {
  let from: LonLat | null = ends.start?.lonlat ?? null;
  let here: LonLat | null = null, old = false;
  if (!from) {
    onProgress('Finding where you are…');
    here = await getHere().catch(() => null);
    from = here ?? (mapState.zoom >= 8 ? mapState.center : null);
    if (!from) { from = await lastKnownPlace(); old = !!from; }
  }
  if (!from) throw new Error(`${await noLocationReason()} Choose a start above, or open the area you want to explore on the map first.`);
  const start: PlanEnd = ends.start ?? { lonlat: from, name: here ? 'Your location' : old ? 'Where your phone last knew you were' : 'The middle of the map', kind: here ? 'here' : 'map' };
  const to = ends.finish && haversine(from, ends.finish.lonlat) > 1500 ? ends.finish.lonlat : null;
  const finish = to ? ends.finish! : null;
  const budget = budgetMinutes(prefs);
  // how far to look follows the time you have: around the start for a round trip; for a one-way trip,
  // a corridor around the way there, as wide as the spare time allows
  const spareMin = to ? Math.max(0, budget - legEstimate(from, to).min) : budget;
  const reach = to ? { maxKm: Math.min(60, Math.max(8, spareMin * 0.35)) } : { maxKm: budgetShapeAt(budget, from).maxKm };
  const points = searchPoints(from, to);
  const themedKinds = [...new Set(prefs.interests.filter((i) => THEMED_INTERESTS.includes(i)).flatMap((i) => INTERESTS[i].kinds))];
  const places: Place[] = [];
  const themedLive: Place[] = [];
  let offline = false;
  for (const [i, pt] of points.entries()) {
    if (points.length > 1) onProgress(`Looking along the way (${i + 1} of ${points.length})…`);
    const r = await placesFor(pt, reach, 'any', points.length > 1 ? () => {} : onProgress, ALL_KINDS, offline);
    places.push(...r.places); offline = offline || r.offline;
    // themed days: op shops, markets, farm gates and cafés, in their own (larger) search
    if (themedKinds.length) themedLive.push(...(await placesFor(pt, reach, 'any', () => {}, themedKinds, offline)).places);
  }
  // the bundled catalogue too (works offline, carries checked facts): its entries lead when merged
  const wide = to ? reach.maxKm + haversine(from, to) / 2000 : 150;
  const mid: LonLat = to ? [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2] : from;
  const inCorridor = (p: Place) => !to || toSegment(from!, to, p.lonlat) <= reach.maxKm * 1000;
  const cat = catalogueIn(boxAround(mid, wide)).map(asPlace).filter(inCorridor);
  const themed = [...cat.filter((p) => themedKinds.includes(p.kind)), ...themedLive].filter((p) => !isChain(p));
  places.unshift(...cat.filter((p) => !THEMED_KINDS.includes(p.kind)));
  // curated, reviewed destinations lead (they fold into the same card as their map record)
  const curated = curatedNear(mid, wide).filter(inCorridor);
  places.unshift(...curated.filter((p) => !THEMED_KINDS.includes(p.kind)));
  themed.unshift(...curated.filter((p) => themedKinds.includes(p.kind)));
  onProgress('Choosing places worth the trip and checking which roads you know…');
  // the recommendation gate: destinations and stops are verified or type-confirmed places only
  await loadReports().catch(() => []);
  // the reviewed scenic drives in reach (either end), not every drive in the world
  const drives = scenicPlaces().filter((d) => [d.lonlat, d.route!.to].some((e) => (to ? toSegment(from!, to, e) <= reach.maxKm * 1000 : haversine(from!, e) <= wide * 1000)));
  const usable = recommendOnly(withContext([...mergeSamePlaces(places.filter((p) => p.name && isSuggestable(p)), haversine), ...drives], haversine));
  const me = store.get().me.id;
  // the explored check runs only for places that could be part of an outing (nearest first)
  const nearest = (list: Place[], n: number) => list.map((p) => ({ p, d: to ? toSegment(from!, to, p.lonlat) : haversine(from!, p.lonlat) })).sort((a, b) => a.d - b.d).slice(0, n);
  const near = [...nearest(usable, 400), ...nearest(recommendOnly(mergeSamePlaces(themed.filter((p) => p.name && isSuggestable(p)), haversine), { themedAllowed: true }), 400)];
  const cands: OutingCandidate[] = [];
  for (const { p } of near) {
    // nowhere a car can't get to: a plan is a drive, not a ferry timetable
    if (!to && (waterBetween(from, p.lonlat) || needsBoat(`${accessRead(p) ?? ''} ${p.info.description ?? ''}`))) continue;
    const cur = curatedFor(p), park = cur ? null : mapArrival(p, prefs.sealedOnly), walk = cur ? undefined : visitWalk(p), stay = cur ? undefined : visitStay(p);
    cands.push({
      ...p, ...(cur && !p.info.description ? { info: { ...p.info, description: cur.curation.why } } : {}),
      photo: hasKnownPhoto(p) || !!cur, pictured: goodPhotos(p).length > 0,
      // the reviewed walk counts in the time there; a checked car park is where the drive goes
      ...(cur ? { curated: { ...plannerNote(cur), ...(cur.curation.walk ? { walkMin: cur.curation.walk.min } : {}), ...(cur.curation.arrival && (!prefs.sealedOnly || cur.curation.arrival.vehicle === '2wd') ? { arrival: cur.curation.arrival.lonlat } : {}) } } : {}),
      // no curated record: a public car park found on the map near the confirmed place, and the walk its official page gives
      ...(park || walk || stay ? { curated: { access: '', ...(park ? { arrival: park } : {}), ...(walk ? { walkMin: walk } : {}), ...(stay ? { stayMin: stay } : {}) } } : {}),
      exploredKmNear: prefs.newRoads ? await exploredNear(p.lonlat, [me, 'local']) : 0,
    });
  }
  const seed = Math.floor(Date.now() / 3_600_000) * 31 + again * 7919;
  const res = buildOutings(from, cands, prefs, 3, seed, to ?? undefined);
  // the plan carries its own ends, so a saved plan reopens, replans and gives directions with them
  const outings = res.outings.map((o) => ({ ...o, ...(ends.start ? { startName: start.name } : {}), ...(finish ? { finish: { lonlat: finish.lonlat, name: finish.name } } : {}) }));
  return { ...res, outings, from, exact: !!ends.start || !!here, measuredFrom: ends.start || here ? null : old ? 'where your phone last knew you were' : 'the middle of the map', offline, start, finish };
}

/** A saved outing: the plan as it was made, your changes, and which stops you've been to. */
export interface SavedOuting {
  id: string;
  savedAt: number;
  from: LonLat;
  outing: Outing;
  visited: Record<string, number>; // stop place id → when (from your recorded trips, or ticked by hand)
  completedAt?: number;
  /** the recorded journeys that reached its stops (shown on the outing, linked to Journeys) */
  trips?: string[];
}

const KEY = 'outings:saved';
export const savedOutings = () => kvGet<SavedOuting[]>(KEY, []);
const store_ = async (list: SavedOuting[]) => { await kvSet(KEY, list); bumpData(); };

export async function saveOuting(from: LonLat, outing: Outing): Promise<SavedOuting> {
  const list = await savedOutings();
  const existing = list.find((s) => s.outing.id === outing.id && !s.completedAt);
  if (existing) return existing;
  const s: SavedOuting = { id: `${outing.id}@${Date.now()}`, savedAt: Date.now(), from, outing, visited: {} };
  await store_([s, ...list]);
  return s;
}

export async function updateOuting(id: string, f: (s: SavedOuting) => SavedOuting) {
  await store_((await savedOutings()).map((s) => (s.id === id ? f(s) : s)));
}

export async function deleteOuting(id: string) {
  await store_((await savedOutings()).filter((s) => s.id !== id));
}

/** Skip a stop (never the destination) and re-estimate. */
export const skipStop = (id: string, placeId: string) =>
  updateOuting(id, (s) => ({ ...s, outing: { ...s.outing, ...recompute(s.from, s.outing.stops.filter((x) => x.main || x.place.id !== placeId), s.outing.finish?.lonlat) } }));

/** Move a stop earlier or later and re-estimate. */
export const moveStop = (id: string, placeId: string, by: -1 | 1) =>
  updateOuting(id, (s) => {
    const stops = [...s.outing.stops];
    const i = stops.findIndex((x) => x.place.id === placeId);
    const j = i + by;
    if (i < 0 || j < 0 || j >= stops.length) return s;
    [stops[i], stops[j]] = [stops[j], stops[i]];
    return { ...s, outing: { ...s.outing, ...recompute(s.from, stops, s.outing.finish?.lonlat) } };
  });

/** Tick a stop off by hand. Ticking the destination completes the outing. */
export async function markVisited(id: string, placeId: string, on: boolean) {
  let finished: SavedOuting | null = null;
  await updateOuting(id, (s) => {
    const visited = { ...s.visited };
    if (on) visited[placeId] = Date.now(); else delete visited[placeId];
    const main = s.outing.stops.find((x) => x.main);
    if (on && !s.completedAt && main?.place.id === placeId) {
      finished = { ...s, visited, completedAt: Date.now() };
      return finished;
    }
    return { ...s, visited };
  });
  if (finished) {
    await rememberPlaces(finished);
    news(`Outing complete: ${(finished as SavedOuting).outing.title}. Its places are in Discoveries.`, 'ribbon');
  }
}

/**
 * A finished outing's places go into Discoveries as "Been there" (private, like any place you save):
 * a place already on your wishlist moves to Been there; one you already have is left alone.
 */
async function rememberPlaces(s: SavedOuting) {
  const { listDiscoveries, saveDiscovery } = require('./discoveries') as typeof import('./discoveries');
  const mine = (await listDiscoveries()).filter((d) => d.mine);
  for (const st of s.outing.stops) {
    const at = s.visited[st.place.id];
    if (!at) continue;
    const near = mine.find((d) => haversine([d.lon, d.lat], st.place.lonlat) <= 150);
    if (near && !near.wish) continue;
    await saveDiscovery({
      ...(near ? { id: near.id, note: near.note, photos: near.photos, shared: near.shared } : { note: `On the outing “${s.outing.title}”`, photos: [], shared: false }),
      title: near?.title ?? placeLabel(st.place),
      category: near?.category ?? PLACE_KINDS[st.place.kind].discovery,
      lat: near?.lat ?? st.place.lonlat[1],
      lon: near?.lon ?? st.place.lonlat[0],
      visited_at: at,
      wish: false,
    }).catch(() => {});
  }
}

const stopVisited = (stop: OutingStop, rows: { lat: number; lon: number; at: number; journey_id: string | null }[], since: number) =>
  rows.find((r) => r.at >= since && haversine([r.lon, r.lat], stop.place.lonlat) <= 350);

/**
 * After each recorded trip: tick off outing stops where a drive ended (or a walk passed), and
 * mark the outing done once you've reached its destination. Announced once.
 */
export async function checkOutings(notify = true): Promise<string[]> {
  const list = await savedOutings();
  if (!list.some((s) => !s.completedAt)) return [];
  const db = await getDb();
  const rows = await db.getAllAsync<{ lat: number; lon: number; at: number; journey_id: string | null }>('SELECT lat, lon, at, journey_id FROM place_stops WHERE user_id = ?', store.get().me.id);
  const done: SavedOuting[] = [];
  let changed = false;
  const next = list.map((s) => {
    if (s.completedAt) return s;
    const visited = { ...s.visited };
    const trips = new Set(s.trips ?? []);
    for (const st of s.outing.stops) {
      if (visited[st.place.id]) continue;
      const hit = stopVisited(st, rows, s.savedAt);
      if (hit) {
        visited[st.place.id] = hit.at;
        if (hit.journey_id) trips.add(hit.journey_id);
        changed = true;
      }
    }
    const main = s.outing.stops.find((x) => x.main);
    if (main && visited[main.place.id]) {
      changed = true;
      const fin = { ...s, visited, trips: [...trips], completedAt: Date.now() };
      done.push(fin);
      return fin;
    }
    return { ...s, visited, trips: [...trips] };
  });
  if (changed) await store_(next);
  for (const s of done) await rememberPlaces(s);
  if (done.length && notify) news(`Outing complete: ${done[0].outing.title}. Its places are in Discoveries.`, 'ribbon');
  return done.map((s) => s.outing.title);
}

export function useSavedOutings() {
  const v = useApp((s) => s.dataVersion);
  const [list, setList] = useState<SavedOuting[] | null>(null);
  useEffect(() => { savedOutings().then(setList).catch(() => setList([])); }, [v]);
  return list;
}

/** The latest plans, so the itinerary screen can open one before it's saved. */
let lastPlans: { from: LonLat; outings: Outing[] } | null = null;
onAccountChange(() => { lastPlans = null; });
export const rememberPlans = (from: LonLat, outings: Outing[]) => { lastPlans = { from, outings }; };
export const plannedOuting = (id: string) => {
  const o = lastPlans?.outings.find((x) => x.id === id);
  return o && lastPlans ? { from: lastPlans.from, outing: o } : null;
};

/** Add a place to a saved outing where it adds the least time (never after the destination is reached last). */
export async function addStop(id: string, place: Place): Promise<boolean> {
  let added = false;
  await updateOuting(id, (s) => {
    if (s.outing.stops.some((x) => x.place.id === place.id)) return s;
    const stop: OutingStop = { place: { ...place, exploredKmNear: 0 }, visitMin: Math.max(15, Math.round(((VISIT_MIN as any)[place.kind] ?? 30) * 0.8)), legKm: 0, legMin: 0, why: [], cautions: [], main: false };
    let best: OutingStop[] | null = null, bestMin = Infinity;
    for (let i = 0; i <= s.outing.stops.length; i++) {
      const stops = [...s.outing.stops.slice(0, i), stop, ...s.outing.stops.slice(i)];
      const r = recompute(s.from, stops, s.outing.finish?.lonlat);
      if (r.totalMin < bestMin) { bestMin = r.totalMin; best = stops; }
    }
    added = true;
    return { ...s, outing: { ...s.outing, ...recompute(s.from, best!, s.outing.finish?.lonlat) } };
  });
  return added;
}
