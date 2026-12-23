import { useEffect, useState } from 'react';
import { LonLat, haversine } from '../core/geo';
import { Outing, OutingCandidate, OutingPrefs, OutingResult, OutingStop, buildOutings, recompute } from '../core/outings';
import { PlaceKind, isSuggestable, mergeSamePlaces } from '../core/places';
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

export async function planOutings(prefs: OutingPrefs, onProgress: (m: string) => void, again = 0):
  Promise<OutingResult & { from: LonLat; exact: boolean; offline: boolean }> {
  onProgress('Finding where you are…');
  const here = await getHere().catch(() => null);
  const from = here ?? (mapState.zoom >= 8 ? mapState.center : null);
  if (!from) throw new Error('Allow location, or open the area you want to explore on the map first.');
  const { places, offline } = await placesFor(from, prefs.time, 'any', onProgress, ALL_KINDS);
  onProgress('Choosing places worth the trip and checking which roads you know…');
  const usable = mergeSamePlaces(places.filter((p) => p.name && isSuggestable(p)), haversine);
  const me = store.get().me.id;
  // the explored check runs only for places that could be part of an outing (nearest first)
  const near = usable
    .map((p) => ({ p, d: haversine(from, p.lonlat) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 400);
  const cands: OutingCandidate[] = [];
  for (const { p } of near) cands.push({ ...p, exploredKmNear: prefs.newRoads ? await exploredNear(p.lonlat, [me, 'local']) : 0 });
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

export const markVisited = (id: string, placeId: string, on: boolean) =>
  updateOuting(id, (s) => {
    const visited = { ...s.visited };
    if (on) visited[placeId] = Date.now(); else delete visited[placeId];
    return { ...s, visited };
  });

const stopVisited = (stop: OutingStop, rows: { lat: number; lon: number; at: number }[], since: number) =>
  rows.find((r) => r.at >= since && haversine([r.lon, r.lat], stop.place.lonlat) <= 350)?.at;

/**
 * After each recorded trip: tick off outing stops where a drive ended (or a walk passed), and
 * mark the outing done once you've reached its destination. Announced once.
 */
export async function checkOutings(notify = true): Promise<string[]> {
  const list = await savedOutings();
  if (!list.some((s) => !s.completedAt)) return [];
  const db = await getDb();
  const rows = await db.getAllAsync<{ lat: number; lon: number; at: number }>('SELECT lat, lon, at FROM place_stops WHERE user_id = ?', store.get().me.id);
  const done: string[] = [];
  let changed = false;
  const next = list.map((s) => {
    if (s.completedAt) return s;
    const visited = { ...s.visited };
    for (const st of s.outing.stops) {
      if (visited[st.place.id]) continue;
      const at = stopVisited(st, rows, s.savedAt);
      if (at) { visited[st.place.id] = at; changed = true; }
    }
    const main = s.outing.stops.find((x) => x.main);
    if (main && visited[main.place.id]) {
      changed = true;
      done.push(s.outing.title);
      return { ...s, visited, completedAt: Date.now() };
    }
    return { ...s, visited };
  });
  if (changed) await store_(next);
  if (done.length && notify) toast(`Outing complete: ${done[0]}. Well explored!`, 'ribbon');
  return done;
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
