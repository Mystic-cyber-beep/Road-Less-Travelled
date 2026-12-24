import { LonLat, haversine } from '../core/geo';
import { Place, PlaceKind, THEMED_KINDS } from '../core/places';

/**
 * The bundled discovery catalogue (src/data/catalogue.json), built by tools/catalogue/ingest.ts
 * from OpenStreetMap, Wikidata and Commons for South Australian regions and pilots elsewhere.
 * Works offline. Each entry says how well it was checked (tier) and what evidence there is.
 */
export type CatalogueTier = 'reviewed' | 'corroborated' | 'candidate';
export interface CatalogueEvidence {
  osmEdited?: string;
  heritageListed?: boolean;
  site?: { ok: boolean; checked: string };
  review?: { place?: 'ok' | 'reject'; photo?: 'ok' | 'reject'; by: string; at: string; note?: string };
  independent?: { source: string; at: string };
}
export interface CataloguePhoto { file: string; licence: string; author: string; thumb: string; page: string; reviewed: boolean }
export interface CatalogueEntry extends Omit<Place, 'source'> { region: string; tier: CatalogueTier; evidence: CatalogueEvidence; photo?: CataloguePhoto }
export interface CatalogueRegion { id: string; name: string; state: string; country: string; pilot?: boolean }

let cache: { built: string; regions: CatalogueRegion[]; places: CatalogueEntry[] } | null = null;
export function catalogue() {
  if (!cache) {
    const raw = require('../data/catalogue.json');
    cache = { built: raw.built ?? '', regions: raw.regions ?? [], places: raw.places ?? [] };
  }
  return cache;
}

export const asPlace = (e: CatalogueEntry): Place & { cat: CatalogueEntry } => ({ ...e, source: 'osm', cat: e });

/** A place counts as verified for tagging and promotion when it was reviewed, is in an independent record, or its official site names it. */
export function verified(e: Pick<CatalogueEntry, 'tier' | 'evidence'>): boolean {
  return e.tier === 'reviewed' || e.tier === 'corroborated' || !!e.evidence.site?.ok;
}

export function catalogueIn([w, s, e, n]: [number, number, number, number]): CatalogueEntry[] {
  return catalogue().places.filter((p) => p.lonlat[0] >= w && p.lonlat[0] <= e && p.lonlat[1] >= s && p.lonlat[1] <= n);
}

export interface CatalogueQuery { text?: string; region?: string; kinds?: PlaceKind[]; tier?: 'verified' | 'all'; photo?: boolean; near?: LonLat }
export function searchCatalogue(q: CatalogueQuery, limit = 200): (CatalogueEntry & { distance: number | null })[] {
  const words = (q.text ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  return catalogue().places
    .filter((p) => (!q.region || p.region === q.region) && (!q.kinds?.length || q.kinds.includes(p.kind) || (p.also ?? []).some((k) => q.kinds!.includes(k)))
      && (q.tier !== 'verified' || verified(p)) && (!q.photo || !!p.photo)
      && words.every((w) => `${p.name} ${p.info.description ?? ''}`.toLowerCase().includes(w)))
    .map((p) => ({ ...p, distance: q.near ? haversine(q.near, p.lonlat) : null }))
    .sort((a, b) => (a.distance != null && b.distance != null ? a.distance - b.distance : (b.tier === 'reviewed' ? 1 : 0) - (a.tier === 'reviewed' ? 1 : 0)))
    .slice(0, limit);
}

/** Exact counts for the coverage screen. */
export function coverage() {
  const { regions, places } = catalogue();
  return regions.map((r) => {
    const xs = places.filter((p) => p.region === r.id);
    return {
      region: r, total: xs.length, reviewed: xs.filter((p) => p.tier === 'reviewed').length, verified: xs.filter(verified).length,
      photos: xs.filter((p) => p.photo).length, themed: xs.filter((p) => THEMED_KINDS.includes(p.kind)).length,
    };
  });
}
