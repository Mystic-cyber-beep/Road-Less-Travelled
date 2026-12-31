import { afterQuiet } from '../state/mapState';
import NetInfo from '@react-native-community/netinfo';
import { LonLat, haversine } from '../core/geo';
import { tilesForBBox } from '../core/roads';
import { PRIORITY, aboutHere, byDistance, cancelBackgroundDownloads, ensureTiles, missingTiles, refreshStaleTiles, setRoadFocus, tilesAround } from './roadData';

/**
 * Background road prefetch, so Surprise Me, exploration routes and finishing a drive are
 * quick because the data is usually already on the phone.
 *
 * - Runs only after the map has stopped moving for a moment (not while zooming/panning).
 * - Only at street-level zooms, where the screen covers a handful of tiles.
 * - Visible area first, nearest the centre first; queued tiles for an area you've already
 *   moved away from are dropped.
 * - Tiles already cached are never requested again (checked in memory, no network).
 * - Backs off when offline or when the road-data servers are failing.
 */
const MIN_ZOOM = 12;
const MAX_TILES_PER_VIEW = 12;
const IDLE_MS = 1200;

let backoffUntil = 0;
let failures = 0;
let lastTrackPrefetch: LonLat | null = null;
const staleChecked = new Set<string>();

async function online(): Promise<boolean> {
  try {
    const s = await NetInfo.fetch();
    return !!s.isConnected && s.isInternetReachable !== false;
  } catch {
    return true;
  }
}

async function prefetch(keys: string[]) {
  if (Date.now() < backoffUntil || !keys.length) return;
  const missing = await missingTiles(keys);
  if (missing.length && (await online())) {
    const failed = await ensureTiles(missing, undefined, 1, false, PRIORITY.background);
    if (failed.length && failed.length === missing.length) {
      failures++;
      backoffUntil = Date.now() + Math.min(10 * 60_000, 30_000 * 2 ** Math.min(failures, 5));
    } else failures = 0;
  }
  // refresh old road data (120+ days) for tiles we look at, once per session
  const unchecked = keys.filter((k) => !staleChecked.has(k));
  unchecked.forEach((k) => staleChecked.add(k));
  if (unchecked.length && (await online())) refreshStaleTiles(unchecked).catch(() => {});
}

/** Call when the map stops moving. */
let idleView: { center: LonLat; zoom: number; bounds: [number, number, number, number] | null } | null = null;
const whenIdle = afterQuiet(IDLE_MS, () => {
  if (!idleView) return;
  const { center, zoom, bounds } = idleView;
  cancelBackgroundDownloads(); // the view has moved: what was queued for the old view can wait
  if (zoom < MIN_ZOOM) return;
  setRoadFocus(center);
  const keys = bounds
    ? byDistance(tilesForBBox({ minLon: bounds[0], minLat: bounds[1], maxLon: bounds[2], maxLat: bounds[3] }), center)
    : tilesAround(center, 2500);
  prefetch(keys.slice(0, MAX_TILES_PER_VIEW)).catch(() => {});
});
export function onMapIdle(center: LonLat, zoom: number, bounds: [number, number, number, number] | null) { idleView = { center, zoom, bounds }; whenIdle(); }

/** Roads around a place you are (app start, Surprise Me's first ring). */
export function prefetchAround(p: LonLat, radiusM = 2500) {
  prefetch(tilesAround(aboutHere(p), radiusM)).catch(() => {});
}

/**
 * While recording with the app open: keep the road data along the drive downloaded, so
 * the journey is coloured straight away when you finish (even if reception drops later).
 */
export function onDriveProgress(p: LonLat) {
  if (lastTrackPrefetch && haversine(lastTrackPrefetch, p) < 1500) return;
  lastTrackPrefetch = p;
  prefetch(tilesAround(aboutHere(p), 1200)).catch(() => {});
}
