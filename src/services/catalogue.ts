import { LonLat, haversine } from '../core/geo';
import { idsOf, namesOf } from '../core/canonical';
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
/**
 * An openly licensed Commons photo of this exact place. `match` says how it was tied to the place:
 * the Wikidata item's own photo (p18), a file in the item's Commons category (category), or a file
 * taken close by whose title, description or categories name the place (nearby). `reviewed`: a
 * person has looked at it for this app; the others are matched by those rules only.
 */
export interface CataloguePhoto {
  file: string; licence: string; author: string; thumb: string; reviewed: boolean;
  /** left out when it is the file's own Commons page (see commonsPage) */
  page?: string;
  licenceUrl?: string; match?: 'p18' | 'category' | 'nearby' | 'curated'; of?: string;
}
/** `photo` leads; `more` holds further photos of the same place. */
export interface CatalogueEntry extends Omit<Place, 'source'> { region: string; tier: CatalogueTier; evidence: CatalogueEvidence; photo?: CataloguePhoto; more?: CataloguePhoto[] }
export interface CatalogueRegion { id: string; name: string; state: string; country: string; pilot?: boolean }

let cache: { built: string; regions: CatalogueRegion[]; places: CatalogueEntry[]; byId: Map<string, CatalogueEntry> } | null = null;
export function catalogue() {
  if (!cache) {
    const raw = require('../data/catalogue.json');
    const places: CatalogueEntry[] = raw.places ?? [];
    // every id an entry answers to, so a save or photo keyed by an older record still finds it
    const byId = new Map<string, CatalogueEntry>();
    for (const e of places) for (const id of idsOf(e)) if (!byId.has(id)) byId.set(id, e);
    cache = { built: raw.built ?? '', regions: raw.regions ?? [], places, byId };
  }
  return cache;
}

/** The catalogue entry for a place (by its id or any id folded into it), if there is one. */
export function catalogueEntryFor(p: Pick<Place, 'id'> & { aliases?: string[] }): CatalogueEntry | null {
  const { byId } = catalogue();
  for (const id of idsOf(p)) {
    const e = byId.get(id);
    if (e) return e;
  }
  return null;
}

/** A Commons file's own page ("File:A b.jpg" → https://commons.wikimedia.org/wiki/File:A_b.jpg). */
export const commonsPage = (file: string) => `https://commons.wikimedia.org/wiki/${encodeURI(file.replace(/ /g, '_'))}`;

/** The entry's photos, reviewed first (the lead, then any more). */
export function cataloguePhotos(e: CatalogueEntry | null): CataloguePhoto[] {
  if (!e) return [];
  const list = [...(e.photo ? [e.photo] : []), ...(e.more ?? [])];
  return [...list].sort((a, b) => Number(b.reviewed) - Number(a.reviewed));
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
      // every name it answers to: "Henley Beach Jetty" finds the Henley Beach card
      && words.every((w) => `${namesOf(p).join(' ')} ${p.info.description ?? ''}`.toLowerCase().includes(w)))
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
