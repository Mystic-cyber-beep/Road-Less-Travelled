import { OfflineManager } from '@maplibre/maplibre-react-native';
import { BBox } from '../core/geo';
import { savedBy } from '../core/mapTiles';
import { tilesForBBox } from '../core/roads';
import { getDb, kvGet, kvSet, uuid } from '../data/db';
import { store } from '../state/store';
import { downloadPlacesPack } from './places';
import { MAP_STYLE_DAY } from '../theme';
import { PRIORITY, ensureTiles } from './roadData';

/**
 * Offline regions for travel without reception: map imagery (vector tiles) via MapLibre's offline
 * packs, plus the road network used for matching, Surprise Me and exploration routes. One pack does
 * for day and night: the night map is in the app and uses the day map's tiles (services/mapStyle.ts).
 * Areas saved by older versions also have a 'dark' pack; it stays until the area is deleted.
 */
export interface OfflineRegion {
  id: string;
  name: string;
  bbox: BBox;
  created_at: number;
  status: string;
  road_tiles: number;
  road_tiles_done: number;
  mapPercent?: number;
}

const MAX_AREA_DEG2 = 4; // ~200 x 220 km

export function regionTooLarge(b: BBox) {
  return (b.maxLon - b.minLon) * (b.maxLat - b.minLat) > MAX_AREA_DEG2;
}

let configured = false;
function configure() {
  if (configured) return;
  configured = true;
  OfflineManager.setTileCountLimit(120000);
  OfflineManager.setProgressEventThrottle(1000);
}

type Listener = () => void;
const listeners = new Set<Listener>();
export function onOfflineChange(l: Listener) {
  listeners.add(l);
  return () => listeners.delete(l);
}
const emit = () => listeners.forEach((l) => l());
const mapProgress = new Map<string, number>();

export async function listRegions(): Promise<OfflineRegion[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<any>('SELECT * FROM offline_regions ORDER BY created_at DESC');
  return rows.map((r) => ({ ...r, bbox: JSON.parse(r.bbox), mapPercent: mapProgress.get(r.id) }));
}

export async function downloadRegion(name: string, bbox: BBox): Promise<string> {
  configure();
  if (regionTooLarge(bbox)) throw new Error('That area is too big for one download — zoom in a little and try again.');
  const db = await getDb();
  const id = uuid();
  const tiles = tilesForBBox(bbox);
  await db.runAsync(
    'INSERT INTO offline_regions (id, name, bbox, created_at, status, road_tiles, road_tiles_done) VALUES (?, ?, ?, ?, ?, ?, 0)',
    id, name, JSON.stringify(bbox), Date.now(), 'downloading', tiles.length,
  );
  emit();
  const bounds: [number, number, number, number] = [bbox.minLon, bbox.minLat, bbox.maxLon, bbox.maxLat];
  OfflineManager.createPack(
    { mapStyle: savedBy(MAP_STYLE_DAY), bounds, minZoom: 5, maxZoom: 14, metadata: { name, regionId: id, variant: 'light' } },
    (_pack, status) => {
      mapProgress.set(id, status.percentage);
      emit();
    },
    () => {},
  ).catch(() => {});
  // road data in 4x4 tile blocks (rural areas are small); runs in the background
  ensureTiles(tiles, async (done) => {
    await db.runAsync('UPDATE offline_regions SET road_tiles_done = ? WHERE id = ?', done, id);
    emit();
  }, 4, false, PRIORITY.normal)
    .then(async (failed) => {
      await db.runAsync('UPDATE offline_regions SET status = ? WHERE id = ?', failed.length ? 'partial' : 'ready', id);
      emit();
    })
    .catch(async () => {
      await db.runAsync("UPDATE offline_regions SET status = 'failed' WHERE id = ?", id);
      emit();
    });
  // Wanderer: places worth exploring for the whole area too
  if (require('./wanderer').wandererOn(store.get())) {
    kvSet(`offline:places:${id}`, { status: 'downloading', places: 0 }).catch(() => {});
    downloadPlacesPack(bounds)
      .then((r) => kvSet(`offline:places:${id}`, { status: r.failed ? 'partial' : 'ready', places: r.places }))
      .catch(() => kvSet(`offline:places:${id}`, { status: 'failed', places: 0 }))
      .finally(emit);
  }
  return id;
}

export async function placesPackStatus(id: string): Promise<{ status: string; places: number } | null> {
  return kvGet(`offline:places:${id}`, null);
}

export async function deleteRegion(id: string) {
  configure();
  const packs = await OfflineManager.getPacks().catch(() => []);
  for (const p of packs) if ((p.metadata as any)?.regionId === id) await OfflineManager.deletePack(p.id).catch(() => {});
  const db = await getDb();
  await db.runAsync('DELETE FROM offline_regions WHERE id = ?', id);
  mapProgress.delete(id);
  emit();
}

/** Re-attach progress listeners after an app restart. */
export async function resumeRegionProgress() {
  configure();
  const packs = await OfflineManager.getPacks().catch(() => []);
  for (const p of packs) {
    const meta = p.metadata as any;
    if (meta?.variant !== 'light' || !meta?.regionId) continue;
    try {
      const st = await p.status();
      mapProgress.set(meta.regionId, st.percentage);
      if (st.state !== 'complete') {
        await OfflineManager.addListener(p.id, (_pk, s) => {
          mapProgress.set(meta.regionId, s.percentage);
          emit();
        }, () => {});
        await p.resume();
      }
    } catch {}
  }
  emit();
}
