import { LonLat, haversine } from '../core/geo';
import { foldName } from '../core/placeMatch';
import { USER_AGENT } from './roadData';

/**
 * Free OpenStreetMap-based search:
 *  - Photon (komoot) for fast type-ahead address/place search
 *  - Nominatim for reverse geocoding and area boundaries (max 1 request/second, per policy)
 */
const PHOTON = 'https://photon.komoot.io/api/';
const NOMINATIM = 'https://nominatim.openstreetmap.org';

export interface Place {
  id: string;
  name: string;
  detail: string;
  lonlat: LonLat;
  kind: string;
  /** OpenStreetMap key of the result (natural, amenity, place, …), when the search service gives it */
  key?: string;
  osm?: { type: string; id: number };
  bbox?: [number, number, number, number];
  /** the result's own address parts (for a community post's region: the place's, never the person's) */
  address?: PlaceAddress;
}
export interface PlaceAddress { countryCode?: string; country?: string; state?: string; county?: string; city?: string; town?: string; village?: string; locality?: string; isoAdmin?: string }

let lastNominatim = 0;
async function nominatimThrottle() {
  const wait = lastNominatim + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastNominatim = Date.now();
}

async function getJson(url: string, timeout = 15000, stop?: AbortSignal) {
  if (stop?.aborted) throw new Error('Search stopped');
  const ctrl = new AbortController();
  const end = () => ctrl.abort();
  stop?.addEventListener?.('abort', end);
  const t = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, signal: ctrl.signal });
    if (!res.ok) throw new Error(`Search failed (${res.status})`);
    return await res.json();
  } finally {
    clearTimeout(t);
    stop?.removeEventListener?.('abort', end);
  }
}

function photonDetail(p: any): string {
  const parts = [p.housenumber && p.street ? `${p.housenumber} ${p.street}` : p.street, p.locality ?? p.district, p.city ?? p.town ?? p.village ?? p.county, p.state, p.country]
    .filter(Boolean)
    .filter((v: string, i: number, a: string[]) => a.indexOf(v) === i && v !== p.name);
  return parts.join(', ');
}

/** About 11 km: enough to put nearby results first without saying where the person is. */
export const roughly = (p: LonLat) => ({ lat: p[1].toFixed(1), lon: p[0].toFixed(1) });

export interface SearchOptions {
  /** stop asking: a newer search has replaced this one */
  signal?: AbortSignal;
  /** searching while someone types: only the service made for that is asked (Nominatim's rules don't allow it) */
  typing?: boolean;
}

/** `near` only puts nearby results first, and is rounded to about 11 km before it leaves the phone. */
export async function searchPlaces(q: string, near?: LonLat, o: SearchOptions = {}): Promise<Place[]> {
  const query = q.trim();
  if (query.length < 2) return [];
  try {
    let url = `${PHOTON}?q=${encodeURIComponent(query)}&limit=10&lang=en`;
    // zoom 10 is a wide focus (its default, 12, is about a suburb), to suit a position this rough
    if (near) { const r = roughly(near); url += `&lat=${r.lat}&lon=${r.lon}&zoom=10&location_bias_scale=0.3`; }
    const json = await getJson(url, o.typing ? 8000 : 15000, o.signal);
    const out: Place[] = (json.features ?? []).map((f: any, i: number) => {
      const p = f.properties ?? {};
      const name = p.name ?? (p.housenumber ? `${p.housenumber} ${p.street}` : p.street) ?? 'Unnamed place';
      return {
        id: `${p.osm_type}${p.osm_id}-${i}`,
        name,
        detail: photonDetail(p),
        lonlat: f.geometry.coordinates as LonLat,
        kind: p.osm_value ?? p.type ?? 'place',
        key: p.osm_key,
        osm: p.osm_id ? { type: p.osm_type, id: p.osm_id } : undefined,
        bbox: p.extent ? [p.extent[0], p.extent[3], p.extent[2], p.extent[1]] : undefined,
        address: { countryCode: p.countrycode, country: p.country, state: p.state, county: p.county, city: p.city, locality: p.locality ?? p.district },
      };
    });
    // the same park or beach is often mapped twice (its boundary and its name point): show it once.
    // Two of one name far apart are two places, and both are shown
    const unique = out.filter((pl, i) => !out.slice(0, i).some((x) => foldName(x.name) === foldName(pl.name) && x.detail === pl.detail && haversine(x.lonlat, pl.lonlat) < 10_000));
    if (unique.length || o.typing) return unique;
  } catch (e) {
    if (o.typing || o.signal?.aborted) throw e;
  }
  // fallback: Nominatim
  await nominatimThrottle();
  const json = await getJson(`${NOMINATIM}/search?q=${encodeURIComponent(query)}&format=jsonv2&limit=10&addressdetails=1`, 15000, o.signal);
  return (json ?? []).map((r: any) => ({
    id: `${r.osm_type}${r.osm_id}`,
    name: r.name || r.display_name.split(',')[0],
    detail: r.display_name.split(',').slice(1, 4).join(',').trim(),
    lonlat: [Number(r.lon), Number(r.lat)] as LonLat,
    kind: r.type,
    key: r.category,
    osm: { type: r.osm_type?.[0]?.toUpperCase(), id: Number(r.osm_id) },
    bbox: r.boundingbox ? [Number(r.boundingbox[2]), Number(r.boundingbox[0]), Number(r.boundingbox[3]), Number(r.boundingbox[1])] : undefined,
    address: r.address ? {
      countryCode: r.address.country_code, country: r.address.country, state: r.address.state ?? r.address.province ?? r.address.region, county: r.address.county,
      city: r.address.city, town: r.address.town, village: r.address.village, locality: r.address.suburb ?? r.address.hamlet, isoAdmin: r.address['ISO3166-2-lvl4'],
    } : undefined,
  }));
}

/** The address of a public place (country, state, town), for placing an older post's tagged place. */
export async function reverseAddress(p: LonLat): Promise<PlaceAddress | null> {
  await nominatimThrottle();
  const r = await getJson(`${NOMINATIM}/reverse?lat=${p[1]}&lon=${p[0]}&format=jsonv2&zoom=14&addressdetails=1`);
  const a = r?.address;
  if (!a?.country_code) return null;
  return {
    countryCode: a.country_code, country: a.country, state: a.state ?? a.province ?? a.region, county: a.county,
    city: a.city, town: a.town, village: a.village, locality: a.suburb ?? a.hamlet, isoAdmin: a['ISO3166-2-lvl4'],
  };
}

export interface ReverseResult {
  place: string | null; // suburb / town / locality
  state: string | null;
  country: string | null;
  road: string | null;
  label: string;
}

export async function reverseGeocode(p: LonLat): Promise<ReverseResult | null> {
  try {
    await nominatimThrottle();
    const r = await getJson(`${NOMINATIM}/reverse?lat=${p[1]}&lon=${p[0]}&format=jsonv2&zoom=16&addressdetails=1`);
    return readReverse(r);
  } catch {
    return null;
  }
}

const areas = new Map<string, ReverseResult>();
/**
 * The suburb or town around a point, for naming a trip. The map service is asked about the nearest
 * hundredth of a degree (about a kilometre), never the point itself, so where a trip began or ended
 * doesn't leave the phone. The phone's own geocoder isn't used: it sends the exact point to Google or Apple.
 */
export async function nearbyPlace(p: LonLat): Promise<ReverseResult | null> {
  const lat = p[1].toFixed(2), lon = p[0].toFixed(2), key = `${lat},${lon}`;
  const known = areas.get(key);
  if (known) return known;
  try {
    await nominatimThrottle();
    const r = await getJson(`${NOMINATIM}/reverse?lat=${lat}&lon=${lon}&format=jsonv2&zoom=14&addressdetails=1`);
    const out = readReverse(r);
    if (areas.size > 500) areas.clear();
    if (out.place) areas.set(key, out);
    return out;
  } catch {
    return null;
  }
}

function readReverse(r: any): ReverseResult {
  const a = r?.address ?? {};
  const place = a.suburb ?? a.town ?? a.village ?? a.hamlet ?? a.locality ?? a.city_district ?? a.city ?? a.county ?? null;
  return { place, state: a.state ?? a.province ?? a.region ?? null, country: a.country ?? null, road: a.road ?? null, label: [a.road, place].filter(Boolean).join(', ') || r?.display_name || '' };
}

export interface Area {
  name: string;
  detail: string;
  relationId: number;
  geometry: { type: 'Polygon' | 'MultiPolygon'; coordinates: any };
  bbox: [number, number, number, number];
}

/** Search suburbs / towns / council areas / regions / states with their boundary polygons. */
export async function searchAreas(q: string): Promise<Area[]> {
  await nominatimThrottle();
  const json = await getJson(
    `${NOMINATIM}/search?q=${encodeURIComponent(q)}&format=jsonv2&limit=8&polygon_geojson=1&polygon_threshold=0.0015`,
    25000,
  );
  return (json ?? [])
    .filter((r: any) => r.osm_type === 'relation' && r.geojson && /Polygon/.test(r.geojson.type))
    .map((r: any) => ({
      name: r.name || r.display_name.split(',')[0],
      detail: [r.addresstype ?? r.type, ...r.display_name.split(',').slice(1, 3)].join(' · ').replace(/_/g, ' '),
      relationId: Number(r.osm_id),
      geometry: r.geojson,
      bbox: [Number(r.boundingbox[2]), Number(r.boundingbox[0]), Number(r.boundingbox[3]), Number(r.boundingbox[1])] as [number, number, number, number],
    }));
}

/** Boundary of the suburb/locality containing a point. */
export async function areaAt(p: LonLat, zoom = 14): Promise<Area | null> {
  await nominatimThrottle();
  const r = await getJson(`${NOMINATIM}/reverse?lat=${p[1]}&lon=${p[0]}&format=jsonv2&zoom=${zoom}&polygon_geojson=1&polygon_threshold=0.0015`, 25000);
  if (!r || r.osm_type !== 'relation' || !r.geojson || !/Polygon/.test(r.geojson.type)) return null;
  return {
    name: r.name || r.display_name.split(',')[0],
    detail: r.display_name.split(',').slice(1, 3).join(',').trim(),
    relationId: Number(r.osm_id),
    geometry: r.geojson,
    bbox: [Number(r.boundingbox[2]), Number(r.boundingbox[0]), Number(r.boundingbox[3]), Number(r.boundingbox[1])],
  };
}
