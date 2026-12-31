import type { SQLiteDatabase } from 'expo-sqlite';
import type { Way } from '../core/roads';

/**
 * Walkthroughs and tests only: the phone of somebody very keen, one week in. Everything is made up: a chequerboard of
 * streets that isn't any real place, 700 km of them driven, a few hundred places and 40 pins. It is here to be heavy in
 * the way a real first week is (many roads close together, all kept on the phone), which a new phone never is.
 */
export const WEEK = {
  /** the made-up streets: longitude and latitude of the corner, and how many road squares (0.05 degrees) each way */
  west: 138.65, south: -35.05, across: 6, up: 5,
  /** where the recorded drive goes: north along one of the streets, and out over the edge of the saved roads */
  from: [138.8, -34.87] as [number, number], to: [138.8, -34.6] as [number, number],
  km: 700, trips: 14, places: 300, pins: 40,
};
const BLOCKS = 25, STEP = 0.05 / BLOCKS; // a street every 200 m or so
const r6 = (v: number) => Math.round(v * 1e6) / 1e6;

/** One square's streets, block by block, as the app keeps them: 1,250 of them, about as many as an inner suburb has. */
export function squareWays(x: number, y: number, name = 'Sample Street'): Way[] {
  const out: Way[] = [], lon = x / 20, lat = y / 20, node = (i: number, j: number) => (x * BLOCKS + i) * 1_000_000 + (y * BLOCKS + j) + 500_000;
  for (let i = 0; i < BLOCKS; i++) for (let j = 0; j < BLOCKS; j++) for (const north of [true, false]) {
    const id = node(i, j) * 2 + (north ? 1 : 0), c: [number, number][] = [], n: number[] = [];
    for (let k = 0; k <= 5; k++) {
      c.push([r6(lon + (i + (north ? 0 : k / 5)) * STEP), r6(lat + (j + (north ? k / 5 : 0)) * STEP)]);
      n.push(k === 0 ? node(i, j) : k === 5 ? node(i + (north ? 0 : 1), j + (north ? 1 : 0)) : id * 10 + k);
    }
    out.push({ id, n, c, h: (north ? i : j) % 5 === 0 ? 'secondary' : 'residential', nm: `${name} ${north ? i : j}`, cr: 0 });
  }
  return out;
}
export const weekSquares = () => Array.from({ length: WEEK.across * WEEK.up }, (_, i): [number, number] => [Math.round(WEEK.west * 20) + (i % WEEK.across), Math.round(WEEK.south * 20) + Math.floor(i / WEEK.across)]);

const upTo = (k: number) => `WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i < ${k - 1})`;

export async function seedKeenWeek(db: Pick<SQLiteDatabase, 'runAsync' | 'execAsync'>, me: string, look: 'gulf' | 'dark' = 'gulf', now = Date.now()) {
  const kv = (k: string, v: unknown) => db.runAsync('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', k, JSON.stringify(v));
  await db.execAsync('BEGIN');
  try {
    // roads and places left from an earlier part would mean nothing had to be asked for
    await db.runAsync('DELETE FROM road_tiles'); await db.runAsync("DELETE FROM kv WHERE k LIKE 'places:v1:%'");
    // the roads driven, 50 m at a time: streets up and down first, then across, the nearest to the middle first
    const pieces = WEEK.km * 20, tall = WEEK.up * 0.05, wide = WEEK.across * 0.05, per = 550; // 550 pieces to a street
    const mid = '(((i / 2 / ' + per + ') + 1) / 2) * (CASE WHEN (i / 2 / ' + per + ') % 2 = 0 THEN 1 ELSE -1 END)', up = `(${WEEK.south} + ((i / 2) % ${per}) * ${tall / per})`, along = `(${WEEK.west} + ((i / 2) % ${per}) * ${wide / per})`;
    await db.runAsync(`${upTo(pieces)} INSERT OR REPLACE INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, first_at, last_at, first_journey, synced)
      SELECT ?, 'week' || i, i / 2 / 10 * 2 + i % 2, (i / 2) % 10,
        CASE WHEN i % 2 = 0 THEN 138.8 + ${mid} * ${STEP * 2} ELSE ${along} END, CASE WHEN i % 2 = 0 THEN ${up} ELSE -34.9 + ${mid} * ${STEP * 2} END,
        CASE WHEN i % 2 = 0 THEN 138.8 + ${mid} * ${STEP * 2} ELSE ${along} + ${wide / per} END, CASE WHEN i % 2 = 0 THEN ${up} + ${tall / per} ELSE -34.9 + ${mid} * ${STEP * 2} END,
        50, ? + i * 40000, ? + i * 40000, 'week' || (i * ${WEEK.trips} / ${pieces}), 1 FROM n`, me, now - 7 * 86_400_000, now - 7 * 86_400_000);
    await db.runAsync(`${upTo(WEEK.trips)} INSERT OR REPLACE INTO journeys (id, user_id, title, started_at, ended_at, status, role, distance_m, new_m, updated_at, route, places, synced)
      SELECT 'week' || i, ?, 'Sample trip ' || (i + 1), ? + i * 43200000, ? + i * 43200000 + 3600000, 'complete', 'driver', ?, ?, ?, '[]', '[]', 1 FROM n`, me, now - 7 * 86_400_000, now - 7 * 86_400_000, WEEK.km * 1000 / WEEK.trips, WEEK.km * 1000 / WEEK.trips, now);
    await db.runAsync("DELETE FROM points WHERE journey_id LIKE 'week%'");
    await db.runAsync(`${upTo(WEEK.trips * 1200)} INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed) SELECT 'week' || (i / 1200), 0, ? + (i / 1200) * 43200000 + (i % 1200) * 3000, ${WEEK.south} + (i % 1200) * ${tall / 1200}, 138.7 + (i / 1200) * 0.012, 8, 14 FROM n`, now - 7 * 86_400_000);
    await db.runAsync(`${upTo(WEEK.pins)} INSERT OR REPLACE INTO discoveries (id, user_id, title, category, lat, lon, visited_at, created_at, updated_at, synced, wish)
      SELECT 'week' || i, ?, 'Sample pin ' || (i + 1), CASE i % 3 WHEN 0 THEN 'lookout' WHEN 1 THEN 'beach' ELSE 'waterfall' END, ${WEEK.south} + (i * 7 % ${WEEK.pins}) * ${tall / WEEK.pins}, ${WEEK.west} + i * ${wide / WEEK.pins}, ?, ?, ?, 1, i % 2 FROM n`, me, now, now, now);
    for (const [x, y] of weekSquares()) await db.runAsync('INSERT OR REPLACE INTO road_tiles (key, fetched_at, data) VALUES (?, ?, ?)', `${x}_${y}`, now, JSON.stringify(squareWays(x, y)));
    // the places near, as the map keeps them: by squares of a tenth of a degree
    const kinds = ['lookout', 'waterfall', 'beach', 'picnic', 'reserve', 'camp'], near = new Map<string, object[]>();
    for (let i = 0; i < WEEK.places; i++) {
      const lon = r6(WEEK.west + ((i * 37) % 300) * wide / 300 + 0.0004), lat = r6(WEEK.south + ((i * 101) % 300) * tall / 300 + 0.0004), k = `${Math.floor(lon / 0.1)}_${Math.floor(lat / 0.1)}`;
      if (!near.has(k)) near.set(k, []);
      near.get(k)!.push({ id: `osm:sample${i}`, kind: kinds[i % kinds.length], name: `Sample ${kinds[i % kinds.length]} ${i}`, lonlat: [lon, lat], source: 'osm', info: {} });
    }
    for (const [k, places] of near) await kv(`places:v1:${k}`, { at: now, places, v: 5 });
    await kv('explore:wander', true); await kv('map:poster', look); await kv('mapView', { center: WEEK.from, zoom: 14 });
    // as on a phone whose widgets haven't been drawn for a while
    await db.runAsync("DELETE FROM kv WHERE k IN ('widgetMaps', 'widgetMapAt')");
    await db.execAsync('COMMIT');
  } catch (e) { await db.execAsync('ROLLBACK'); throw e; }
}

/** A long quick drive that still has to be worked through: up and down the made-up streets, `n` positions 100 m apart, the most work for its length. */
export async function seedWaitingDrive(db: Pick<SQLiteDatabase, 'runAsync'>, me: string, id: string, n: number, at: number) {
  const south = WEEK.south + 0.01, up = 160; // positions along one street before turning back down the next
  await db.runAsync('DELETE FROM points WHERE journey_id = ?', id);
  await db.runAsync("INSERT OR REPLACE INTO journeys (id, user_id, started_at, ended_at, status, updated_at) VALUES (?, ?, ?, ?, 'processing', 1)", id, me, at, at + n * 4000);
  await db.runAsync(`${upTo(n)} INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed, heading)
    SELECT ?, 0, ? + i * 4000, ${south} + (CASE WHEN i / ${up} % 2 = 0 THEN i % ${up} ELSE ${up} - i % ${up} END) * ${100 / 110_900}, ${WEEK.west + 0.05} + (i / ${up} % 40) * 0.004, 6, 25, CASE WHEN i / ${up} % 2 = 0 THEN 0 ELSE 180 END FROM n`, id, at);
}
/** Places as thick as near a city: `per` in each square of a tenth of a degree. */
export async function seedManyPlaces(db: Pick<SQLiteDatabase, 'runAsync'>, per = 400) {
  const kinds = ['lookout', 'waterfall', 'beach', 'picnic', 'reserve', 'camp'];
  for (let x = 1386; x < 1390; x++) for (let y = -351; y < -346; y++) {
    const places = Array.from({ length: per }, (_, i) => ({ id: `osm:sample${x}${-y}${i}`, kind: kinds[i % kinds.length], name: `Sample ${kinds[i % kinds.length]} ${x}${-y}${i}`, lonlat: [r6((x + ((i * 37) % per) / per) / 10), r6((y + ((i * 101) % per) / per) / 10)], source: 'osm', info: {} }));
    await db.runAsync('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', `places:v1:${x}_${y}`, JSON.stringify({ at: Date.now(), places, v: 5 }));
  }
}
