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
  /** the Wikidata item of the place itself (the mountain, not the town), when it is known */
  wikidata?: string;
  /**
   * A curated destination (docs/catalogue/CURATION.md): set for places a person picked as worth
   * the trip and checked (exact place, access, why, photo). Older entries only pin a photo.
   */
  curation?: Curation;
  /** Commons' own record of the photo (fetched, never typed), so it can be shown before CI bundles it */
  photo?: { thumb: string; author: string; licence: string; licenceUrl?: string; page: string; width: number; height: number };
  /** never lead the Photo of the week with this photo (it isn't a scenic view of the place) */
  spotlight?: false;
}

/** Why a destination is worth going to, and how well that was checked. */
export interface Curation {
  /** the exact place: [lon, lat] of the thing itself (the falls, the beach, the lookout) */
  lonlat: [number, number];
  /** the map/catalogue record this is (osm:…), so it folds into the same card */
  placeId?: string;
  wikidata?: string;
  /** featured region (src/core/spotlight.ts SPOTLIGHT_REGIONS) */
  region: string;
  country: string;
  /** in our own words: why it's worth going */
  why: string;
  /** public access, fees, closures, tides, seasons: what to check before going */
  access: string;
  season?: string;
  /** approximate walk from the car park, when there is one */
  walk?: { km: number; min: number; grade: 'easy' | 'moderate' | 'hard'; note?: string };
  /**
   * Where to arrive by car, when a person has checked it against an official source: the car park
   * or entrance, not the falls, the cliff platform or the middle of the beach. Navigation goes here;
   * without it the app says the pin is the place itself and the car park isn't confirmed.
   */
  arrival?: { lonlat: [number, number]; label: string; vehicle: '2wd' | '4wd'; source: string; checked: string };
  /** where the facts came from and when they were checked; level says how strong each is */
  evidence: { source: string; ref?: string; checked: string; level: 'official' | 'wikidata' | 'map' | 'photo' | 'knowledge'; note?: string }[];
  /** who reviewed it and when (a development session is named as one, never as a person) */
  reviewedBy: string;
  reviewedAt: string;
}

/** Curated, reviewed destinations: the planner and featured picks prefer these. */
export const isCuratedDestination = (e: CuratedPlace): e is CuratedPlace & { curation: Curation } => e.reviewed && !!e.curation;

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
