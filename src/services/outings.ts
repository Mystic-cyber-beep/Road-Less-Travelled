import { useEffect, useState } from 'react';
import { LonLat, haversine } from '../core/geo';
import { INTERESTS, Outing, OutingCandidate, OutingPrefs, OutingResult, OutingStop, THEMED_INTERESTS, VISIT_MIN, budgetMinutes, budgetShape, buildOutings, recompute } from '../core/outings';
import { PLACE_KINDS, Place, PlaceKind, THEMED_KINDS, isChain, isSuggestable, mergeSamePlaces, placeLabel, withContext } from '../core/places';
import { asPlace, catalogueIn } from './catalogue';
import { boxAround } from './places';
import { SCENIC_DRIVES } from '../data/scenicDrives';
import { hasKnownPhoto } from './placeGallery';
import { curatedFor, curatedNear, plannerNote } from './curation';
import { getDb, kvGet, kvSet } from '../data/db';
import { mapState } from '../state/mapState';
import { bumpData, store, toast, useApp } from '../state/store';
import { getHere } from './exploreActions';
import { exploredNear, placesFor } from './planner';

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
    route: { to: d.to, via: d.via, km: d.km, terrain: d.terrain, sealed: true },
  }));
}

export async function planOutings(prefs: OutingPrefs, onProgress: (m: string) => void, again = 0):
  Promise<OutingResult & { from: LonLat; exact: boolean; offline: boolean }> {
  onProgress('Finding where you are…');
  const here = await getHere().catch(() => null);
  const from = here ?? (mapState.zoom >= 8 ? mapState.center : null);
  if (!from) throw new Error('Allow location, or open the area you want to explore on the map first.');
  // how far to look follows the time you have (there and back, with time at the destination)
  const reach = { maxKm: budgetShape(budgetMinutes(prefs)).maxKm };
  const { places, offline } = await placesFor(from, reach, 'any', onProgress, ALL_KINDS);
  // themed days: op shops, markets, farm gates and cafés, in their own (larger) search
  const themedKinds = [...new Set(prefs.interests.filter((i) => THEMED_INTERESTS.includes(i)).flatMap((i) => INTERESTS[i].kinds))];
  const themedLive = themedKinds.length ? (await placesFor(from, reach, 'any', onProgress, themedKinds)).places : [];
  // the bundled catalogue too (works offline, carries checked facts): its entries lead when merged
  const cat = catalogueIn(boxAround(from, 150)).map(asPlace);
  const themed = [...cat.filter((p) => themedKinds.includes(p.kind)), ...themedLive].filter((p) => !isChain(p));
  places.unshift(...cat.filter((p) => !THEMED_KINDS.includes(p.kind)));
  // curated, reviewed destinations lead (they fold into the same card as their map record)
  const curated = curatedNear(from, 150);
  places.unshift(...curated.filter((p) => !THEMED_KINDS.includes(p.kind)));
  themed.unshift(...curated.filter((p) => themedKinds.includes(p.kind)));
  onProgress('Choosing places worth the trip and checking which roads you know…');
  const usable = withContext([...mergeSamePlaces(places.filter((p) => p.name && isSuggestable(p)), haversine), ...scenicPlaces()], haversine);
  const me = store.get().me.id;
  // the explored check runs only for places that could be part of an outing (nearest first)
  const nearest = (list: Place[], n: number) => list.map((p) => ({ p, d: haversine(from, p.lonlat) })).sort((a, b) => a.d - b.d).slice(0, n);
  const near = [...nearest(usable, 400), ...nearest(mergeSamePlaces(themed.filter((p) => p.name && isSuggestable(p)), haversine), 400)];
  const cands: OutingCandidate[] = [];
  for (const { p } of near) {
    const cur = curatedFor(p);
    cands.push({
      ...p, ...(cur && !p.info.description ? { info: { ...p.info, description: cur.curation.why } } : {}),
      photo: hasKnownPhoto(p) || !!cur, ...(cur ? { curated: plannerNote(cur) } : {}),
      exploredKmNear: prefs.newRoads ? await exploredNear(p.lonlat, [me, 'local']) : 0,
    });
  }
  const seed = Math.floor(Date.now() / 3_600_000) * 31 + again * 7919;
  return { ...buildOutings(from, cands, prefs, 3, seed), from, exact: !!here, offline };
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
  updateOuting(id, (s) => ({ ...s, outing: { ...s.outing, ...recompute(s.from, s.outing.stops.filter((x) => x.main || x.place.id !== placeId)) } }));

/** Move a stop earlier or later and re-estimate. */
export const moveStop = (id: string, placeId: string, by: -1 | 1) =>
  updateOuting(id, (s) => {
    const stops = [...s.outing.stops];
    const i = stops.findIndex((x) => x.place.id === placeId);
    const j = i + by;
    if (i < 0 || j < 0 || j >= stops.length) return s;
    [stops[i], stops[j]] = [stops[j], stops[i]];
    return { ...s, outing: { ...s.outing, ...recompute(s.from, stops) } };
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
    toast(`Outing complete: ${(finished as SavedOuting).outing.title}. Its places are in Discoveries.`, 'ribbon');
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
  if (done.length && notify) toast(`Outing complete: ${done[0].outing.title}. Its places are in Discoveries.`, 'ribbon');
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
      const r = recompute(s.from, stops);
      if (r.totalMin < bestMin) { bestMin = r.totalMin; best = stops; }
    }
    added = true;
    return { ...s, outing: { ...s.outing, ...recompute(s.from, best!) } };
  });
  return added;
}
