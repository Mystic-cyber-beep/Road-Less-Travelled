import { haversine } from './geo';
import { Place, PlaceKind } from './places';

/** One entry of src/data/curatedPlaces.json: a place that may have a reviewed real photo. */
export interface CuratedPlace {
  id: string;
  title: string;
  names: string[]; // lower case; the map place's name must contain one
  kinds: PlaceKind[];
  near: [number, number]; // [lon, lat]
  km: number;
  file?: string;
  reviewed: boolean;
  note?: string;
}

/**
 * The curated entry for a map place, if it is exactly that place: one of the entry's kinds, within
 * its distance, and its name contains one of the entry's names. Never by name or position alone.
 */
export function curatedEntryFor(p: Pick<Place, 'kind' | 'name' | 'lonlat'> & { also?: PlaceKind[] }, list: CuratedPlace[]): CuratedPlace | null {
  const name = (p.name ?? '').toLowerCase().replace(/[’'`]/g, '');
  if (!name) return null;
  const kinds = [p.kind, ...(p.also ?? [])];
  let best: { e: CuratedPlace; d: number } | null = null;
  for (const e of list) {
    if (!e.kinds.some((k) => kinds.includes(k))) continue;
    if (!e.names.some((n) => name.includes(n))) continue;
    const d = haversine(e.near, p.lonlat);
    if (d > e.km * 1000) continue;
    if (!best || d < best.d) best = { e, d };
  }
  return best?.e ?? null;
}
