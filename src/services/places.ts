import { haversine, LonLat } from '../core/geo';
import { Place, THEMED_KINDS, isSuggestable, mergeSamePlaces, parsePlaces, placeTileBBox, placeTileKey, placeTilesFor, placesQuery } from '../core/places';
import { warmNames } from '../core/canonical';
import { kvGet, kvSet } from '../data/db';
import { asPlace, catalogueIn } from './catalogue';
import { overpassRequest } from './roadData';

/**
 * Places worth exploring, fetched by map tile and cached on the phone for 30 days.
 * Nothing about the user is sent: only the map square being looked at, like any map app.
 */
const TTL = 30 * 24 * 3600 * 1000;
const MIN_ZOOM = 10.5;
const mem = new Map<string, Place[]>();
const failedAt = new Map<string, number>();
let busy = false;

const cacheKey = (tile: string) => `places:v1:${tile}`;
const CATALOGUE_VERSION = 5; // 5: beach suburbs and town jetties; 3: op shops, cafés, markets and farm gates joined; 4: building-named lookouts and chain brands re-checked

/** From memory or the phone's cache; null when the tile still has to be downloaded. */
async function cachedTile(tile: string): Promise<Place[] | null> {
  if (mem.has(tile)) return mem.get(tile)!;
  const cached = await kvGet<{ at: number; places: Place[]; v?: number } | null>(cacheKey(tile), null).catch(() => null);
  if (!cached) return null;
  // older versions' tiles are re-checked with today's rules before they're used, even offline
  const places = (cached.places ?? []).filter(isSuggestable);
  warmNames(places); // a square at a time, with room between: gathering many new ones at once was the slow part
  mem.set(tile, places); // show stale places meanwhile; refreshed below when expired
  // tiles saved before gardens and heritage sites joined the catalogue refresh when online
  return Date.now() - cached.at < TTL && (cached.v ?? 1) >= CATALOGUE_VERSION ? places : null;
}

/** Download several tiles in one request (kind to the free map servers), then split them up. */
async function downloadTiles(tiles: string[]): Promise<boolean> {
  const boxes = tiles.map(placeTileBBox);
  const box: [number, number, number, number] = [
    Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])),
    Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3])),
  ];
  try {
    const t0 = Date.now();
    const all = parsePlaces(await overpassRequest(placesQuery(box), 40_000));
    console.log(`[places] ${all.length} places for ${tiles.length} map squares in ${Date.now() - t0} ms`);
    const byTile = new Map<string, Place[]>(tiles.map((k) => [k, []]));
    for (const p of all) byTile.get(placeTileKey(p.lonlat[0], p.lonlat[1]))?.push(p);
    for (const [tile, places] of byTile) {
      warmNames(places); mem.set(tile, places.filter(isSuggestable));
      kvSet(cacheKey(tile), { at: Date.now(), places, v: CATALOGUE_VERSION }).catch(() => {});
    }
    return true;
  } catch (e: any) {
    console.warn(`[places] download failed: ${e?.message ?? e}`);
    for (const t of tiles) failedAt.set(t, Date.now());
    return false;
  }
}

/** The bundled catalogue as places, worked out once: it never changes while the app is open. */
let bundled: Place[] | null = null;
const allPlaces = () => catalogueIn([-180, -90, 180, 90]).map(asPlace).filter(isSuggestable);
/**
 * Places cached in memory for the box (instant, no network). Op shops, cafés, markets and farm
 * gates only when asked for (Discoveries filters, themed days): they'd crowd the map otherwise.
 */
export function cachedPlaces(bounds: [number, number, number, number], includeThemed = false): Place[] {
  // the bundled catalogue first (checked facts, works offline), so its entry leads when merged
  const out: Place[] = [], [w, s, e, n] = bounds;
  for (const p of (bundled ??= allPlaces())) { const [x, y] = p.lonlat; if (x >= w && x <= e && y >= s && y <= n && (includeThemed || !THEMED_KINDS.includes(p.kind))) out.push(p); }
  // squares were checked with isSuggestable as they came into memory
  for (const tile of placeTilesFor(bounds, 40)) for (const p of mem.get(tile) ?? []) if (includeThemed || !THEMED_KINDS.includes(p.kind)) out.push(p);
  return mergeSamePlaces(out, haversine);
}

/** Read the phone's cached tiles for a box into memory, with no network (widgets, background). */
export async function warmFromCache(bounds: [number, number, number, number], maxTiles = 120): Promise<void> {
  for (const tile of placeTilesFor(bounds, maxTiles)) if (!mem.has(tile)) await cachedTile(tile);
}

/**
 * Make sure the places for the area in view are loaded; calls `onLoaded` after each new tile.
 * Skips when zoomed out too far (the map would be cluttered and the download large).
 */
export async function loadPlacesFor(bounds: [number, number, number, number], zoom: number, onLoaded: () => void, maxTiles = 12): Promise<void> {
  if (zoom < MIN_ZOOM || busy) return;
  busy = true;
  try {
    const missing: string[] = [];
    let fromCache = false;
    for (const tile of placeTilesFor(bounds, maxTiles)) {
      const had = mem.has(tile);
      const r = await cachedTile(tile);
      if (!had && mem.has(tile)) fromCache = true;
      if (!r && Date.now() - (failedAt.get(tile) ?? 0) > 5 * 60_000) missing.push(tile);
    }
    if (fromCache) onLoaded();
    if (missing.length && (await downloadTiles(missing))) onLoaded();
  } finally {
    busy = false;
  }
}

let waitingFor: (() => void) | null = null, loadingView = false;
/** The same for the map, which can move on while an earlier view is still loading: the newest view is looked at when that is done. */
export function loadInView(bounds: [number, number, number, number], zoom: number, onLoaded: () => void): void {
  if (loadingView) { waitingFor = () => loadInView(bounds, zoom, onLoaded); return; }
  loadingView = true;
  loadPlacesFor(bounds, zoom, onLoaded).catch(() => {}).finally(() => { loadingView = false; const next = waitingFor; waitingFor = null; next?.(); });
}

export function nearestPlaces(places: Place[], here: LonLat, limit = 3): (Place & { distance: number })[] {
  return places
    .map((p) => ({ ...p, distance: haversine(here, p.lonlat) }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, limit);
}

/** A box of roughly `radiusKm` around a point. */
export function boxAround(p: LonLat, radiusKm: number): [number, number, number, number] {
  const dLat = radiusKm / 111;
  const dLon = radiusKm / (111 * Math.max(0.2, Math.cos((p[1] * Math.PI) / 180)));
  return [p[0] - dLon, p[1] - dLat, p[0] + dLon, p[1] + dLat];
}

/** Places within about `radiusKm` (loading them if needed), nearest first. */
export async function placesNear(p: LonLat, radiusKm: number, onLoaded?: () => void, maxTiles = 16, includeThemed = false): Promise<(Place & { distance: number })[]> {
  const box = boxAround(p, radiusKm);
  await loadPlacesFor(box, 12, onLoaded ?? (() => {}), maxTiles);
  const near = nearestPlaces(cachedPlaces(box, includeThemed), p, includeThemed ? 900 : 400).filter((x) => x.distance <= radiusKm * 1000);
  return dedupeByName(near);
}

/**
 * Offline discovery pack (Wanderer): every places map square in an area, saved on the phone so
 * "Nearby" and the map's place pins work without reception. Downloaded a block at a time.
 */
export async function downloadPlacesPack(bounds: [number, number, number, number], onProgress?: (done: number, total: number) => void): Promise<{ places: number; failed: number }> {
  const tiles = placeTilesFor(bounds, 2000);
  const missing: string[] = [];
  for (const t of tiles) if (!(await cachedTile(t))) missing.push(t);
  let done = tiles.length - missing.length, failed = 0;
  onProgress?.(done, tiles.length);
  // blocks of up to 3×3 neighbouring squares per request
  const blocks = new Map<string, string[]>();
  for (const t of missing) {
    const [x, y] = t.split('_').map(Number);
    const k = `${Math.floor(x / 3)}:${Math.floor(y / 3)}`;
    if (!blocks.has(k)) blocks.set(k, []);
    blocks.get(k)!.push(t);
  }
  for (const b of blocks.values()) {
    if (!(await downloadTiles(b))) failed += b.length;
    done += b.length;
    onProgress?.(done, tiles.length);
  }
  return { places: cachedPlaces(bounds).length, failed };
}

/** OpenStreetMap often maps one place twice (a point and an area, a fort and its park): one card each. */
export function dedupeByName<T extends Place>(list: T[]): T[] {
  return mergeSamePlaces(list, haversine);
}
