import { useSyncExternalStore } from 'react';
import { DEFAULT_LOOK, MapLook, readLook } from '../core/vehicleMarkers';
import { kvGet, kvSet } from '../data/db';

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
export function useLook(): MapLook {
  loadLook();
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, look, look);
}
