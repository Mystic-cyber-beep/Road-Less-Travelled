import { waitFully } from './pauses';
import { LonLat, haversine } from '../core/geo';
import { foldName } from '../core/placeMatch';
import { kvGet, kvSet } from '../data/db';
import { USER_AGENT } from './roadData';
import { onForget } from '../state/forget';

/**
 * Free OpenStreetMap-based search:
 *  - Photon (komoot) for fast type-ahead address/place search
 *  - Nominatim for reverse geocoding, area boundaries, and a search someone presses Search for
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
export interface PlaceAddress { countryCode?: string; country?: string; state?: string; county?: string; city?: string; town?: string; village?: string; locality?: string; isoAdmin?: string; postcode?: string }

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

/**
 * The only way to Nominatim, and where its rules are kept (operations.osmfoundation.org/policies/nominatim):
 * never while someone types, at most one request a second, and nothing asked twice. A search has to say
 * `pressed`: a caller that forgets is treated as typing and gets no further than here. Answers are kept
 * in memory only.
 */
const answers = new Map<string, { at: number; json: any }>();
onForget(() => answers.clear()); // not the wait between two questions
const DAY = 86_400_000;

/** Each service is asked at most once a second, whoever is asking. A search given up while it waits is never sent and takes nobody's turn. */
export const pace = { ms: 1100 }; // changed only by tests of other things
const free = new Map<string, number>();
/** Time since the app opened, not the phone's clock: a clock put back an hour would otherwise make a finished trip wait an hour for its name. */
const ticks = () => performance.now();
async function myTurn(host: string, stop?: AbortSignal): Promise<void> {
  for (;;) {
    if (stop?.aborted) throw new Error('Search stopped');
    const wait = (free.get(host) ?? 0) - ticks();
    if (wait <= 0) { free.set(host, ticks() + pace.ms); return; }
    // a finished trip is named with the app behind another too, where no timer runs
    let end = () => {};
    const given = new Promise<void>((r) => { end = r; });
    stop?.addEventListener?.('abort', end);
    await Promise.race([given, waitFully(wait, () => !!stop?.aborted)]);
    stop?.removeEventListener?.('abort', end);
  }
}
export class OnlyWhenPressed extends Error { constructor() { super('Nominatim is only asked when someone presses Search'); } }
async function nominatim(path: string, o: { timeout?: number } & ({ for: 'reverse' } | ({ for: 'search' } & SearchOptions))): Promise<any> {
  if (o.for === 'search' && !o.pressed) throw new OnlyWhenPressed();
  const stop = o.for === 'search' ? o.signal : undefined;
  const had = answers.get(path);
  if (had && Date.now() - had.at < DAY) return had.json;
  await myTurn(NOMINATIM, stop);
  const json = await getJson(`${NOMINATIM}${path}`, o.timeout, stop);
  if (answers.size >= 60) answers.delete(answers.keys().next().value!);
  answers.set(path, { at: Date.now(), json });
  return json;
}
export const forgetAnswers = () => { answers.clear(); free.clear(); };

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
  /** someone pressed Search (or Try again). Left out means they are still typing, when only the type-ahead service may be asked */
  pressed?: boolean;
}

/** `near` only puts nearby results first, and is rounded to about 11 km before it leaves the phone. */
export async function searchPlaces(q: string, near?: LonLat, o: SearchOptions = {}): Promise<Place[]> {
  const query = q.trim();
  if (query.length < 2) return [];
  try {
    let url = `${PHOTON}?q=${encodeURIComponent(query)}&limit=10&lang=en`;
    // zoom 10 is a wide focus (its default, 12, is about a suburb), to suit a position this rough
    if (near) { const r = roughly(near); url += `&lat=${r.lat}&lon=${r.lon}&zoom=10&location_bias_scale=0.3`; }
    await myTurn(PHOTON, o.signal);
    const json = await getJson(url, o.pressed ? 15000 : 8000, o.signal);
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
        address: { countryCode: p.countrycode, country: p.country, state: p.state, county: p.county, city: p.city, locality: p.locality ?? p.district, postcode: p.postcode },
      };
    });
    // the same park or beach is often mapped twice (its boundary and its name point): show it once.
    // Two of one name far apart are two places, and both are shown; two shops of one name a street apart are two shops
    const unique = out.filter((pl, i) => !out.slice(0, i).some((x) => foldName(x.name) === foldName(pl.name) && x.detail === pl.detail && haversine(x.lonlat, pl.lonlat) < (/^(shop|amenity|office)$/.test(pl.key ?? '') ? 200 : 10_000)));
    if (unique.length || !o.pressed) return unique;
  } catch (e) {
    if (!o.pressed || o.signal?.aborted) throw e;
  }
  // fallback: Nominatim
  const json = await nominatim(`/search?q=${encodeURIComponent(query)}&format=jsonv2&limit=10&addressdetails=1`, { for: 'search', ...o });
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
      city: r.address.city, town: r.address.town, village: r.address.village, locality: r.address.suburb ?? r.address.hamlet, isoAdmin: r.address['ISO3166-2-lvl4'], postcode: r.address.postcode,
    } : undefined,
  }));
}

/** The address of a public place (country, state, town), for placing an older post's tagged place. Never for where a person is. */
export async function reverseAddress(p: LonLat): Promise<PlaceAddress | null> {
  const r = await nominatim(`/reverse?lat=${p[1]}&lon=${p[0]}&format=jsonv2&zoom=14&addressdetails=1`, { for: 'reverse' });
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

/** Where a person is, was or saved something, as the map service is told it: the nearest hundredth of a degree, about a kilometre. */
const vague = (p: LonLat) => `lat=${p[1].toFixed(2)}&lon=${p[0].toFixed(2)}`;

/** Kept on the phone, so a home or work area is asked about once and not on every trip. */
const AREAS = 'geo:areas';
// read each time, never held in memory: deleting all data must not bring them back
const knownAreas = async () => new Map(await kvGet<[string, ReverseResult][]>(AREAS, []).catch(() => []));
/**
 * The suburb or town around a point, for naming a trip or a saved place. The map service is asked about
 * the area (`vague`), never the point itself, so where a trip began or ended doesn't leave the phone. The phone's own geocoder isn't used: it sends the exact point to Google or Apple.
 */
export async function nearbyPlace(p: LonLat): Promise<ReverseResult | null> {
  const key = vague(p), list = await knownAreas();
  const known = list.get(key);
  if (known) return known;
  try {
    const r = await nominatim(`/reverse?${key}&format=jsonv2&zoom=14&addressdetails=1`, { for: 'reverse' });
    const out = readReverse(r);
    if (out.place) {
      if (list.size >= 500) list.delete(list.keys().next().value!);
      list.set(key, out);
      await kvSet(AREAS, [...list]).catch(() => {});
    }
    return out;
  } catch {
    return null;
  }
}

/** The same name if this phone already has it. Never asks anyone. */
export async function knownPlaces(points: (LonLat | null)[]): Promise<(string | null)[]> {
  const list = await knownAreas();
  return points.map((p) => (p ? list.get(vague(p))?.place ?? null : null));
}

/** The name of the area around a point if this phone already knows it. Never asks anybody. */
export async function knownPlaceName(p: LonLat): Promise<string | null> {
  return (await knownAreas()).get(vague(p))?.place ?? null;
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

/** Search suburbs / towns / council areas / regions / states with their boundary polygons. Only for a press, never as someone types. */
export async function searchAreas(q: string, o: { pressed: true; signal?: AbortSignal }): Promise<Area[]> {
  const json = await nominatim(`/search?q=${encodeURIComponent(q)}&format=jsonv2&limit=8&polygon_geojson=1&polygon_threshold=0.0015`, { for: 'search', timeout: 25000, ...o });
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

/** Boundary of the suburb or council around a point (`vague`: near an edge it can be the one next door, and its name is shown). */
export async function areaAt(p: LonLat, zoom = 14): Promise<Area | null> {
  const r = await nominatim(`/reverse?${vague(p)}&format=jsonv2&zoom=${zoom}&polygon_geojson=1&polygon_threshold=0.0015`, { for: 'reverse', timeout: 25000 });
  if (!r || r.osm_type !== 'relation' || !r.geojson || !/Polygon/.test(r.geojson.type)) return null;
  return {
    name: r.name || r.display_name.split(',')[0],
    detail: r.display_name.split(',').slice(1, 3).join(',').trim(),
    relationId: Number(r.osm_id),
    geometry: r.geojson,
    bbox: [Number(r.boundingbox[2]), Number(r.boundingbox[0]), Number(r.boundingbox[3]), Number(r.boundingbox[1])],
  };
}
