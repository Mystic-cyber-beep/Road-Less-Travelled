import { LonLat } from './geo';

/**
 * Built-in "places worth exploring": lookouts, waterfalls, beaches, picnic spots, nature
 * reserves and campgrounds from OpenStreetMap (ODbL, attribution shown in the app).
 *
 * This is the first, test catalogue (see the handover: "use a clearly identified sample/local
 * test catalogue until the real data source, licensing and coverage are verified"). The data
 * model is deliberately source-agnostic: `source` says where a place came from, so curated
 * places, government open data and community Hidden Gems can join the same map later.
 */

export type PlaceKind = 'lookout' | 'waterfall' | 'beach' | 'picnic' | 'reserve' | 'camp' | 'garden' | 'heritage';
export type PlaceSource = 'osm' | 'curated' | 'community';

export interface Place {
  id: string; // e.g. "osm:n123"
  kind: PlaceKind;
  name: string | null; // null when the map has no name (shown as the kind's label)
  lonlat: LonLat;
  source: PlaceSource;
  /** facts worth showing before someone goes, when the map has them */
  info: { fee?: string; hours?: string; access?: string; description?: string; wheelchair?: string; website?: string };
  /** the Wikidata item the map itself links this place to (e.g. "Q1234"): the only way photos are found */
  wikidata?: string;
}

export const PLACE_KINDS: Record<PlaceKind, { label: string; icon: string; color: string; discovery: string }> = {
  lookout: { label: 'Lookout', icon: 'eye', color: '#7A5AA6', discovery: 'lookout' },
  waterfall: { label: 'Waterfall', icon: 'water', color: '#2F7FB8', discovery: 'waterfall' },
  beach: { label: 'Beach', icon: 'umbrella', color: '#2A9DB5', discovery: 'beach' },
  picnic: { label: 'Picnic spot', icon: 'restaurant', color: '#C9822B', discovery: 'picnic' },
  reserve: { label: 'Nature reserve', icon: 'leaf', color: '#3E7D4F', discovery: 'walk' },
  camp: { label: 'Campground', icon: 'bonfire', color: '#B5563A', discovery: 'camp' },
  garden: { label: 'Garden', icon: 'flower', color: '#C0577A', discovery: 'walk' },
  heritage: { label: 'Heritage site', icon: 'library', color: '#7A6A4F', discovery: 'history' },
};

export const placeLabel = (p: Place) => p.name ?? PLACE_KINDS[p.kind].label;

/** Places are fetched and cached in squares of this many degrees (about 11 km). */
export const PLACE_TILE_DEG = 0.1;

export const placeTileKey = (lon: number, lat: number) => `${Math.floor(lon / PLACE_TILE_DEG)}_${Math.floor(lat / PLACE_TILE_DEG)}`;

export function placeTileBBox(key: string): [number, number, number, number] {
  const [x, y] = key.split('_').map(Number);
  const r = (v: number) => Math.round(v * 1e6) / 1e6;
  return [r(x * PLACE_TILE_DEG), r(y * PLACE_TILE_DEG), r((x + 1) * PLACE_TILE_DEG), r((y + 1) * PLACE_TILE_DEG)];
}

/** Tile keys covering a [west, south, east, north] box, nearest the centre first. */
export function placeTilesFor(b: [number, number, number, number], max = 12): string[] {
  const [w, s, e, n] = b;
  const x0 = Math.floor(w / PLACE_TILE_DEG), x1 = Math.floor(e / PLACE_TILE_DEG);
  const y0 = Math.floor(s / PLACE_TILE_DEG), y1 = Math.floor(n / PLACE_TILE_DEG);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const keys: { k: string; d: number }[] = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) keys.push({ k: `${x}_${y}`, d: (x - cx) ** 2 + (y - cy) ** 2 });
  return keys.sort((a, b2) => a.d - b2.d).slice(0, max).map((k) => k.k);
}

/** Overpass query for one tile: [west, south, east, north]. */
export function placesQuery([w, s, e, n]: [number, number, number, number]): string {
  const bb = `(${s},${w},${n},${e})`;
  return `[out:json][timeout:25];
(
  node["tourism"="viewpoint"]${bb};
  node["waterway"="waterfall"]${bb};
  node["natural"="waterfall"]${bb};
  nwr["natural"="beach"]["name"]${bb};
  nwr["leisure"="picnic_site"]${bb};
  node["tourism"="picnic_site"]${bb};
  nwr["leisure"="nature_reserve"]["name"]${bb};
  nwr["tourism"="camp_site"]["name"]${bb};
  nwr["leisure"="garden"]["garden:type"="botanical"]["name"]${bb};
  nwr["leisure"="garden"]["name"~"[Bb]otanic|[Aa]rboretum"]${bb};
  nwr["historic"~"^(ruins|castle|fort|archaeological_site|mine|ship|aircraft|monastery)$"]["name"]${bb};
);
out center tags 1500;`;
}

/** Named places of some kinds across a large area, for the Adventure Planner (smaller answer). */
export function namedPlacesQuery([w, s, e, n]: [number, number, number, number], kinds: PlaceKind[], limit = 600): string {
  const bb = `(${s},${w},${n},${e})`;
  const parts: Record<PlaceKind, string[]> = {
    lookout: [`node["tourism"="viewpoint"]["name"]${bb};`],
    waterfall: [`node["waterway"="waterfall"]["name"]${bb};`, `node["natural"="waterfall"]["name"]${bb};`],
    beach: [`nwr["natural"="beach"]["name"]${bb};`],
    picnic: [`nwr["leisure"="picnic_site"]["name"]${bb};`, `node["tourism"="picnic_site"]["name"]${bb};`],
    reserve: [`nwr["leisure"="nature_reserve"]["name"]${bb};`, `nwr["boundary"="national_park"]["name"]${bb};`],
    camp: [`nwr["tourism"="camp_site"]["name"]${bb};`],
    garden: [`nwr["leisure"="garden"]["garden:type"="botanical"]["name"]${bb};`, `nwr["leisure"="garden"]["name"~"[Bb]otanic|[Aa]rboretum"]${bb};`],
    heritage: [`nwr["historic"~"^(ruins|castle|fort|archaeological_site|mine|ship|aircraft|monastery)$"]["name"]${bb};`],
  };
  return `[out:json][timeout:45];
(
  ${kinds.flatMap((k) => parts[k]).join('\n  ')}
);
out center tags ${limit};`;
}

function kindOf(tags: Record<string, string>): PlaceKind | null {
  if (tags.tourism === 'viewpoint') return 'lookout';
  if (tags.waterway === 'waterfall' || tags.natural === 'waterfall') return 'waterfall';
  if (tags.natural === 'beach') return 'beach';
  if (tags.leisure === 'picnic_site' || tags.tourism === 'picnic_site') return 'picnic';
  if (tags.leisure === 'nature_reserve' || tags.boundary === 'national_park') return 'reserve';
  if (tags.tourism === 'camp_site') return 'camp';
  if (tags.leisure === 'garden' && (tags['garden:type'] === 'botanical' || /botanic|arboretum/i.test(tags.name ?? ''))) return 'garden';
  if (/^(ruins|castle|fort|archaeological_site|mine|ship|aircraft|monastery)$/.test(tags.historic ?? '') && tags.name) return 'heritage';
  return null;
}

/** Places nobody should be sent to: private, closed or not open to the public. */
function excluded(tags: Record<string, string>): boolean {
  const access = tags.access ?? '';
  if (/^(private|no|customers|military|permit)$/.test(access)) return true;
  if (tags.disused || tags.abandoned || tags['disused:tourism'] || tags['abandoned:tourism']) return true;
  if (tags.tourism === 'camp_site' && tags.backcountry === 'yes' && !tags.name) return true;
  // conservation covenants on private land (South Australia's Heritage Agreements and the like)
  if (tags.ownership === 'private') return true;
  if (tags.historic === 'mine' && /shaft|adit/i.test(`${tags.mine ?? ''} ${tags['mine:type'] ?? ''} ${tags.man_made ?? ''}`)) return true;
  if (tags.leisure === 'garden' && /^(private|residential)$/.test(tags['garden:type'] ?? '')) return true;
  if (/heritage agreement|covenant/i.test(`${tags.protection_title ?? ''} ${tags.name ?? ''}`)) return true;
  return false;
}

/** Also checked on places saved by older versions, before these rules existed. */
export function isSuggestable(p: Place): boolean {
  const n = p.name ?? '';
  return !/heritage agreement|covenant|^unnamed\b/i.test(n);
}

export function parsePlaces(json: any): Place[] {
  const out: Place[] = [];
  const seen = new Set<string>();
  for (const el of json?.elements ?? []) {
    const tags: Record<string, string> = el.tags ?? {};
    const kind = kindOf(tags);
    if (!kind || excluded(tags)) continue;
    const lon = el.lon ?? el.center?.lon;
    const lat = el.lat ?? el.center?.lat;
    if (typeof lon !== 'number' || typeof lat !== 'number') continue;
    const id = `osm:${String(el.type ?? 'n')[0]}${el.id}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const info: Place['info'] = {};
    if (tags.fee) info.fee = tags.fee;
    if (tags.opening_hours) info.hours = tags.opening_hours;
    if (tags.access && tags.access !== 'yes') info.access = tags.access;
    if (tags.description) info.description = tags.description.slice(0, 280);
    if (tags.wheelchair) info.wheelchair = tags.wheelchair;
    const site = tags.website ?? tags['contact:website'];
    if (site && /^https:\/\//.test(site)) info.website = site;
    const wd = /^Q\d{1,10}$/.test(tags.wikidata ?? '') ? tags.wikidata : undefined;
    out.push({ id, kind, name: (tags.name ?? '').trim() || null, lonlat: [lon, lat], source: 'osm', info, ...(wd ? { wikidata: wd } : {}) });
  }
  return out;
}

/** Plain-language notes for the place card ("Entry fee", "Seasonal access" and so on). */
export function placeNotes(p: Place): string[] {
  const notes: string[] = [];
  const { fee, hours, access, wheelchair } = p.info;
  if (fee === 'yes') notes.push('Entry fee may apply');
  else if (fee === 'no') notes.push('Free entry');
  if (hours) notes.push(hours === '24/7' ? 'Open any time' : `Hours: ${hours}`);
  if (access === 'permissive') notes.push('Access allowed by the owner');
  else if (access === 'destination') notes.push('Local access only');
  else if (access && access !== 'yes') notes.push(`Access: ${access}`);
  if (wheelchair === 'yes') notes.push('Wheelchair accessible');
  return notes;
}
