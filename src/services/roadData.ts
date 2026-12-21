import { BBox, LonLat, bboxIntersects, bboxOf, expandBBox } from '../core/geo';
import { RoadNetwork, TILE_DEG, Way, overpassQuery, parseOverpass, tileBBox, tileKeyFor, tilesForBBox } from '../core/roads';
import { getDb, inTransaction } from '../data/db';

/**
 * Road data comes from OpenStreetMap via the free Overpass API, fetched on demand for any
 * area (all of Australia, no rebuild needed for interstate trips) and cached on the phone
 * in 0.05° tiles so matching, Surprise Me and exploration routes work offline afterwards.
 */
export const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

const STALE_MS = 120 * 24 * 3600 * 1000;
export const USER_AGENT = 'RoadLessTravelled/1.0 (personal family exploration app)';

let endpointIdx = 0;

async function overpass(query: string, timeoutMs = 90_000): Promise<any> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < OVERPASS_ENDPOINTS.length * 2; attempt++) {
    const url = OVERPASS_ENDPOINTS[endpointIdx % OVERPASS_ENDPOINTS.length];
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': USER_AGENT },
        body: 'data=' + encodeURIComponent(query),
        signal: ctrl.signal,
      });
      if (res.status === 429 || res.status >= 500) throw new Error(`Overpass busy (${res.status})`);
      if (!res.ok) throw new Error(`Overpass error ${res.status}`);
      const json = await res.json();
      if (json?.remark && /runtime error|timed out|out of memory/i.test(json.remark)) throw new Error(json.remark);
      return json;
    } catch (e) {
      lastErr = e;
      endpointIdx++;
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Road data unavailable');
}

export { overpass as overpassRequest };

function wayBBox(w: Way): BBox {
  return bboxOf(w.c);
}

/** Fetch roads for a bbox and store them split into tiles. */
async function fetchBlock(b: BBox, tileKeys: string[]): Promise<void> {
  const json = await overpass(overpassQuery(b));
  const ways = parseOverpass(json);
  const perTile = new Map<string, Way[]>(tileKeys.map((k) => [k, []]));
  const tiles = tileKeys.map((k) => ({ k, bb: tileBBox(k) }));
  for (const w of ways) {
    const wb = wayBBox(w);
    for (const t of tiles) if (bboxIntersects(wb, t.bb)) perTile.get(t.k)!.push(w);
  }
  const db = await getDb();
  const now = Date.now();
  await inTransaction(async () => {
    for (const [k, list] of perTile) {
      await db.runAsync('INSERT OR REPLACE INTO road_tiles (key, fetched_at, data) VALUES (?, ?, ?)', k, now, JSON.stringify(list));
    }
  });
}

export async function cachedTileKeys(keys: string[]): Promise<Set<string>> {
  const db = await getDb();
  const have = new Set<string>();
  for (let i = 0; i < keys.length; i += 400) {
    const chunk = keys.slice(i, i + 400);
    const rows = await db.getAllAsync<{ key: string; fetched_at: number }>(
      `SELECT key, fetched_at FROM road_tiles WHERE key IN (${chunk.map(() => '?').join(',')})`,
      ...chunk,
    );
    for (const r of rows) have.add(r.key);
  }
  return have;
}

/**
 * Make sure the given tiles are cached, fetching missing ones in blocks of up to 2x2 tiles.
 * Returns the keys that could not be fetched (offline / service down).
 */
export async function ensureTiles(keys: string[], onProgress?: (done: number, total: number) => void, blockTiles = 2, force = false): Promise<string[]> {
  const have = force ? new Set<string>() : await cachedTileKeys(keys);
  const missing = keys.filter((k) => !have.has(k));
  if (!missing.length) return [];
  // group missing tiles into blocks
  const blocks = new Map<string, string[]>();
  for (const k of missing) {
    const [x, y] = k.split('_').map(Number);
    const bk = `${Math.floor(x / blockTiles)}_${Math.floor(y / blockTiles)}`;
    let l = blocks.get(bk);
    if (!l) blocks.set(bk, (l = []));
    l.push(k);
  }
  const failed: string[] = [];
  let done = 0;
  const list = [...blocks.values()];
  const worker = async () => {
    while (list.length) {
      const group = list.shift()!;
      const bbs = group.map(tileBBox);
      const b: BBox = {
        minLon: Math.min(...bbs.map((x) => x.minLon)), minLat: Math.min(...bbs.map((x) => x.minLat)),
        maxLon: Math.max(...bbs.map((x) => x.maxLon)), maxLat: Math.max(...bbs.map((x) => x.maxLat)),
      };
      try {
        await fetchBlock(b, group);
      } catch {
        if (group.length > 1) {
          // retry tile by tile (dense city blocks can be too big for one request)
          for (const k of group) {
            try {
              await fetchBlock(tileBBox(k), [k]);
            } catch {
              failed.push(k);
            }
          }
        } else failed.push(...group);
      }
      done += group.length;
      onProgress?.(done, missing.length);
    }
  };
  await Promise.all([worker(), worker()]);
  return failed;
}

export async function loadNetwork(keys: string[]): Promise<RoadNetwork> {
  const db = await getDb();
  const net = new RoadNetwork();
  for (let i = 0; i < keys.length; i += 200) {
    const chunk = keys.slice(i, i + 200);
    const rows = await db.getAllAsync<{ data: string }>(
      `SELECT data FROM road_tiles WHERE key IN (${chunk.map(() => '?').join(',')})`,
      ...chunk,
    );
    for (const r of rows) net.addWays(JSON.parse(r.data) as Way[]);
  }
  return net;
}

/** Tiles touched by a track (each fix plus a buffer), much fewer than the track's bbox. */
export function tilesAlongTrack(points: LonLat[], bufferM = 80): string[] {
  const keys = new Set<string>();
  const dLat = bufferM / 111320;
  for (const [lon, lat] of points) {
    const dLon = bufferM / (111320 * Math.cos((lat * Math.PI) / 180));
    keys.add(tileKeyFor(lon - dLon, lat - dLat));
    keys.add(tileKeyFor(lon + dLon, lat - dLat));
    keys.add(tileKeyFor(lon - dLon, lat + dLat));
    keys.add(tileKeyFor(lon + dLon, lat + dLat));
  }
  return [...keys];
}

export function tilesAround(p: LonLat, radiusM: number): string[] {
  return tilesForBBox(expandBBox({ minLon: p[0], minLat: p[1], maxLon: p[0], maxLat: p[1] }, radiusM));
}

/** Tiles in a corridor between two points (for exploration routes). */
export function tilesForCorridor(a: LonLat, b: LonLat, marginM: number): string[] {
  return tilesForBBox(expandBBox(bboxOf([a, b]), marginM));
}

export async function refreshStaleTiles(keys: string[]): Promise<void> {
  const db = await getDb();
  const cutoff = Date.now() - STALE_MS;
  const stale: string[] = [];
  for (let i = 0; i < keys.length; i += 400) {
    const chunk = keys.slice(i, i + 400);
    const rows = await db.getAllAsync<{ key: string }>(
      `SELECT key FROM road_tiles WHERE fetched_at < ? AND key IN (${chunk.map(() => '?').join(',')})`,
      cutoff, ...chunk,
    );
    stale.push(...rows.map((r) => r.key));
  }
  // Cached data is only replaced once fresh data has arrived, so being offline never loses it.
  if (stale.length) await ensureTiles(stale, undefined, 2, true);
}

export async function roadCacheSize(): Promise<{ tiles: number; bytes: number }> {
  const db = await getDb();
  const r = await db.getFirstAsync<{ n: number; b: number }>('SELECT COUNT(*) AS n, COALESCE(SUM(LENGTH(data)),0) AS b FROM road_tiles');
  return { tiles: r?.n ?? 0, bytes: r?.b ?? 0 };
}

export { TILE_DEG };
