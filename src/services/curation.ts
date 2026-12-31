import { CuratedPlace, Curation, curatedEntryFor, isCuratedDestination } from '../core/curated';
import { LonLat, haversine } from '../core/geo';
import { Place } from '../core/places';
import { idsOf } from '../core/canonical';

/**
 * Curated destinations (docs/catalogue/CURATION.md): places a reviewer picked as worth the trip
 * and checked (exact place, public access, why, photo and licence). They join the planner and the
 * featured picks as places of their own and rank above equal map-only places; the map and wide
 * search stay complete.
 */
export type CuratedDestination = CuratedPlace & { curation: Curation };

let cache: CuratedDestination[] | null = null;
export function curatedDestinations(): CuratedDestination[] {
  if (!cache) cache = (require('../data/curatedPlaces.json').places as CuratedPlace[]).filter(isCuratedDestination);
  return cache;
}

/** A curated destination as a map place: the same id as its map record, so the two fold into one card. */
export function asCuratedPlace(e: CuratedDestination): Place {
  const c = e.curation;
  return {
    id: c.placeId ?? `curated:${e.id}`,
    kind: e.kinds[0],
    ...(e.kinds.length > 1 ? { also: e.kinds.slice(1) } : {}),
    name: e.title,
    lonlat: c.lonlat as LonLat,
    source: c.placeId ? 'osm' : 'curated',
    info: { description: c.why },
    ...(c.wikidata ? { wikidata: c.wikidata } : {}),
    aliases: [`curated:${e.id}`],
  };
}

/** Curated destinations within `km` of a point. */
export function curatedNear(at: LonLat, km: number): Place[] {
  return curatedDestinations().filter((e) => haversine(at, e.curation.lonlat) <= km * 1000).map(asCuratedPlace);
}

/** The curated destination a place is: by its id (or any id folded into it), else exactly by kind, name and distance. */
export function curatedFor(p: Place): CuratedDestination | null {
  const ids = new Set(idsOf(p));
  const byId = curatedDestinations().find((e) => ids.has(`curated:${e.id}`) || (e.curation.placeId && ids.has(e.curation.placeId)));
  if (byId) return byId;
  return curatedEntryFor(p, curatedDestinations()) as CuratedDestination | null;
}

/**
 * Where to drive to for this place: a reviewed curated car park first, else a public car park the
 * harvest found on OpenStreetMap within 600 m of the confirmed place (src/data/catalogue.json).
 */
export function arrivalFor(p: Place): { lonlat: [number, number]; label: string; vehicle: '2wd' | '4wd'; source: string; checked: string } | null {
  const own = curatedFor(p)?.curation.arrival;
  if (own) return own;
  const { catalogueSameAs } = require('./catalogue') as typeof import('./catalogue');
  return catalogueSameAs(p)?.arrival ?? null;
}
/** Where the drive ends: that car park, or the place itself. Every page's minutes are to here. */
export const driveTo = (p: Place): LonLat => arrivalFor(p)?.lonlat ?? p.lonlat;
/** A car park from the map rather than one a person checked on the ground. */
export const arrivalFromMap = (a: { source: string } | null | undefined) => !!a && /^OpenStreetMap/.test(a.source);

/** What the planner needs to know about a curated destination: what to check before going, and the walk. */
export function plannerNote(e: CuratedDestination): { access: string; walk?: string } {
  const w = e.curation.walk;
  return {
    access: e.curation.access,
    ...(w ? { walk: `about ${w.km < 1 ? `${Math.round(w.km * 1000)} m` : `${w.km} km`} (${w.min} min) ${w.grade} walk${w.note ? `, ${w.note}` : ''}` } : {}),
  };
}

/** Counts by region and kind (for the curation report and tests). */
export function curationCounts(): { total: number; byRegion: Record<string, number>; byKind: Record<string, number> } {
  const byRegion: Record<string, number> = {};
  const byKind: Record<string, number> = {};
  for (const e of curatedDestinations()) {
    byRegion[e.curation.region] = (byRegion[e.curation.region] ?? 0) + 1;
    byKind[e.kinds[0]] = (byKind[e.kinds[0]] ?? 0) + 1;
  }
  return { total: curatedDestinations().length, byRegion, byKind };
}
