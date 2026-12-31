import { useSyncExternalStore } from 'react';
import type { LastTrip } from '../core/meOnMap';
import { DEFAULT_LOOK, MapLook, readLook } from '../core/vehicleMarkers';
import { OWN, getDb, kvGet, kvSet } from '../data/db';
import { onAccountChange } from '../state/accountChange';
import { store } from '../state/store';

/** Profile › Map appearance: the marker for drives and walks, and the short trail. On this phone only. */
const KEY = 'map:look';
let cur: MapLook = DEFAULT_LOOK;
let loaded = false;
const subs = new Set<() => void>();
export const look = () => cur;
export async function loadLook() {
  if (loaded) return;
  loaded = true;
  try { cur = readLook(await kvGet(KEY, null)); subs.forEach((f) => f()); } catch { loaded = false; }
}
export async function setLook(p: Partial<MapLook>) {
  cur = { ...cur, ...p };
  subs.forEach((f) => f());
  await kvSet(KEY, cur);
}
onAccountChange(() => { cur = DEFAULT_LOOK; loaded = false; return loadLook(); });
export function useLook(): MapLook {
  loadLook();
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, look, look);
}

/** This account's last trip on this phone, read once when a map opens: were you driving or on foot, and where did it end? */
export async function lastTrip(): Promise<LastTrip | null> {
  const db = await getDb();
  const j = await db.getFirstAsync<{ id: string; ended_at: number; activity: string | null }>(
    "SELECT id, ended_at, activity FROM journeys WHERE user_id IN (?, 'local') AND status != 'recording' AND ended_at IS NOT NULL ORDER BY ended_at DESC LIMIT 1", store.get().me.id);
  if (!j) return null;
  const p = await db.getFirstAsync<{ lat: number; lon: number }>(`SELECT lat, lon FROM points WHERE journey_id = ? AND t <= ? AND ${OWN} ORDER BY t DESC LIMIT 1`, j.id, j.ended_at + 60_000);
  return { as: j.activity === 'walk' ? 'walk' : 'drive', endedAt: j.ended_at, end: p ? [p.lon, p.lat] : null };
}
