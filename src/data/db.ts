import * as SQLite from 'expo-sqlite';

/**
 * Local, offline-first database. Everything the app knows lives here first; the cloud is a
 * backup + family-sharing mirror. Safe to open from the background location task.
 */
const DB_NAME = 'roadlesstravelled.db';

const MIGRATIONS: string[] = [
  // v1
  `
  CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY NOT NULL, v TEXT);
  CREATE TABLE IF NOT EXISTS road_tiles (key TEXT PRIMARY KEY NOT NULL, fetched_at INTEGER NOT NULL, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS journeys (
    id TEXT PRIMARY KEY NOT NULL, user_id TEXT NOT NULL, started_at INTEGER NOT NULL, ended_at INTEGER,
    status TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'driver',
    distance_m REAL NOT NULL DEFAULT 0, new_m REAL NOT NULL DEFAULT 0, repeat_m REAL NOT NULL DEFAULT 0,
    title TEXT, places TEXT, route TEXT, error TEXT,
    updated_at INTEGER NOT NULL, synced INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS journeys_user ON journeys(user_id, started_at);
  CREATE TABLE IF NOT EXISTS points (
    journey_id TEXT NOT NULL, seg INTEGER NOT NULL, t INTEGER NOT NULL,
    lat REAL NOT NULL, lon REAL NOT NULL, acc REAL, speed REAL, heading REAL
  );
  CREATE INDEX IF NOT EXISTS points_j ON points(journey_id, t);
  CREATE TABLE IF NOT EXISTS journey_pieces (journey_id TEXT NOT NULL, piece_id TEXT NOT NULL, PRIMARY KEY (journey_id, piece_id));
  CREATE INDEX IF NOT EXISTS jp_piece ON journey_pieces(piece_id);
  CREATE TABLE IF NOT EXISTS explored (
    user_id TEXT NOT NULL, piece_id TEXT NOT NULL, way_id INTEGER NOT NULL, seq REAL NOT NULL,
    lon1 REAL NOT NULL, lat1 REAL NOT NULL, lon2 REAL NOT NULL, lat2 REAL NOT NULL, len REAL NOT NULL,
    name TEXT, highway TEXT, unsealed INTEGER NOT NULL DEFAULT 0,
    first_at INTEGER NOT NULL, last_at INTEGER NOT NULL, times INTEGER NOT NULL DEFAULT 1,
    first_journey TEXT, synced INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, piece_id)
  );
  CREATE INDEX IF NOT EXISTS explored_geo ON explored(lat1, lon1);
  CREATE INDEX IF NOT EXISTS explored_sync ON explored(user_id, synced);
  CREATE TABLE IF NOT EXISTS members (
    user_id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, color TEXT NOT NULL, emoji TEXT,
    sharing INTEGER NOT NULL DEFAULT 1, piece_count INTEGER NOT NULL DEFAULT 0, synced_at INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS discoveries (
    id TEXT PRIMARY KEY NOT NULL, user_id TEXT NOT NULL, title TEXT NOT NULL, note TEXT, category TEXT NOT NULL,
    lat REAL NOT NULL, lon REAL NOT NULL, visited_at INTEGER NOT NULL, photos TEXT NOT NULL DEFAULT '[]',
    shared INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
    synced INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS place_visits (
    user_id TEXT NOT NULL, place TEXT NOT NULL, state TEXT, first_at INTEGER NOT NULL, synced INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, place)
  );
  CREATE TABLE IF NOT EXISTS offline_regions (
    id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, bbox TEXT NOT NULL, created_at INTEGER NOT NULL,
    status TEXT NOT NULL, road_tiles INTEGER NOT NULL DEFAULT 0, road_tiles_done INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS pending_deletes (kind TEXT NOT NULL, id TEXT NOT NULL, PRIMARY KEY (kind, id));
  `,
  // v2 (additive): journey purpose and journal note; discoveries you want to visit (wishlist).
  // Kept on this phone for now: the cloud backup tables don't have these columns yet.
  `
  ALTER TABLE journeys ADD COLUMN purpose TEXT;
  ALTER TABLE journeys ADD COLUMN note TEXT;
  ALTER TABLE discoveries ADD COLUMN wish INTEGER NOT NULL DEFAULT 0;
  `,
  // v3 (additive): walking journeys (activity, steps when the phone counted them) and private
  // trip photos. Every existing journey is a drive.
  `
  ALTER TABLE journeys ADD COLUMN activity TEXT NOT NULL DEFAULT 'drive';
  ALTER TABLE journeys ADD COLUMN steps INTEGER;
  ALTER TABLE journeys ADD COLUMN photos TEXT NOT NULL DEFAULT '[]';
  `,
  // v4 (additive): adventures and challenges you've started, and public places a trip stopped
  // at (for their progress). Both stay on this phone.
  `
  CREATE TABLE IF NOT EXISTS challenges (
    id TEXT PRIMARY KEY NOT NULL, user_id TEXT NOT NULL, kind TEXT NOT NULL, spec TEXT NOT NULL,
    started_at INTEGER NOT NULL, ends_at INTEGER, completed_at INTEGER, ended INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS place_stops (
    user_id TEXT NOT NULL, place_id TEXT NOT NULL, kind TEXT NOT NULL, name TEXT, at INTEGER NOT NULL, journey_id TEXT NOT NULL, lat REAL, lon REAL,
    PRIMARY KEY (user_id, place_id, journey_id)
  );
  `,
  // v5 (additive): driving time worked out from each journey's own fixes (services/driveTimes.ts):
  // moving and parked time, and how much was estimated across GPS gaps. NULL until worked out.
  `
  ALTER TABLE journeys ADD COLUMN moving_ms INTEGER;
  ALTER TABLE journeys ADD COLUMN stopped_ms INTEGER;
  ALTER TABLE journeys ADD COLUMN est_ms INTEGER;
  ALTER TABLE journeys ADD COLUMN est_m REAL;
  `,
  // v6 (additive): two indexes, so the latest road and one journey's new roads are found without
  // reading every road ever explored. No data is changed.
  `
  CREATE INDEX IF NOT EXISTS explored_recent ON explored(last_at);
  CREATE INDEX IF NOT EXISTS explored_first ON explored(first_journey);
  `,
  // v7 (additive): when a trip's own positions begin, for one that was given an old place first (core/firstFix.ts).
  // NULL: from its first one, as for every trip saved before this.
  `
  ALTER TABLE journeys ADD COLUMN own_from INTEGER;
  `,
  // v8 (additive): when a trip's own positions end, for a drive that was over some minutes before the recording was: what
  // was recorded after the car stopped stays stored and isn't counted. NULL: to its last one, as for every trip before this.
  `
  ALTER TABLE journeys ADD COLUMN own_to INTEGER;
  `,
  // v9 (additive): whose each deletion still waiting for the backup is (data/waitingDeletes.ts). A photo's address says so;
  // the others belong to the account this phone is used with. NULL, with none: held, never sent.
  `
  ALTER TABLE pending_deletes ADD COLUMN owners TEXT;
  UPDATE pending_deletes SET owners = '|' || substr(id, 1, instr(id, '/') - 1) || '|' WHERE owners IS NULL AND kind = 'photo' AND instr(id, '/') > 1;
  UPDATE pending_deletes SET owners = (SELECT '|' || NULLIF(CASE WHEN json_valid(v) THEN json_extract(v, '$.id') END, 'local') || '|' FROM kv WHERE k = 'me') WHERE owners IS NULL AND kind <> 'photo';
  `,
  // v10 (additive): a road whose dates and count were only worked out from the trips here (services/roadsAgain.ts): the count it was
  // given then. It never replaces what the backup knows of that road (services/sync.ts). 0: known, and the backup has met it.
  // -1: driven here (or from a file), and not met in the backup yet: merged with what is there. So is all that was unsent before this.
  `
  ALTER TABLE explored ADD COLUMN guess INTEGER NOT NULL DEFAULT 0;
  UPDATE explored SET guess = -1 WHERE synced <> 1 AND guess = 0;
  `,
  // v11 (additive): whose each saved place and each board is (data/pinOwner.ts). The two tables used to be made by
  // services/pins.ts, so here as they were, for a phone without them. Today's rows: whoever this phone is used by, or 'local'.
  `
  CREATE TABLE IF NOT EXISTS pin_boards (
    id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, cover_pin TEXT, country TEXT, region TEXT,
    starts_at INTEGER, ends_at INTEGER, someday INTEGER NOT NULL DEFAULT 0, start TEXT, system TEXT,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS pins (
    id TEXT PRIMARY KEY NOT NULL, place_id TEXT NOT NULL, place TEXT NOT NULL, origin TEXT NOT NULL,
    post_id TEXT, route_id TEXT, title TEXT, discovery_id TEXT, photo TEXT, credit TEXT, note TEXT,
    visited_at INTEGER, withdrawn INTEGER NOT NULL DEFAULT 0, lon REAL NOT NULL, lat REAL NOT NULL, created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS pins_place ON pins(place_id);
  ALTER TABLE pin_boards ADD COLUMN user_id TEXT NOT NULL DEFAULT 'local';
  ALTER TABLE pins ADD COLUMN user_id TEXT NOT NULL DEFAULT 'local';
  UPDATE pin_boards SET user_id = COALESCE((SELECT CASE WHEN json_valid(v) THEN json_extract(v, '$.id') END FROM kv WHERE k = 'me'), 'local') WHERE user_id = 'local';
  UPDATE pins SET user_id = COALESCE((SELECT CASE WHEN json_valid(v) THEN json_extract(v, '$.id') END FROM kv WHERE k = 'me'), 'local') WHERE user_id = 'local';
  `,
];

/**
 * `ALTER TABLE … ADD COLUMN` fails if the column is already there (e.g. an older build was closed
 * half-way through an upgrade, before steps were saved atomically). Such statements are dropped
 * when the column exists, so every migration can safely run again. Nothing else is changed.
 */
async function withoutExistingColumns(db: SQLite.SQLiteDatabase, sql: string): Promise<string> {
  const re = /ALTER\s+TABLE\s+(\w+)\s+ADD\s+COLUMN\s+(\w+)[^;]*;/gi;
  let out = sql;
  for (const m of sql.matchAll(re)) {
    const cols = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${m[1]})`);
    if (cols.some((c) => c.name.toLowerCase() === m[2].toLowerCase())) out = out.replace(m[0], '');
  }
  return out;
}

/** The positions of a trip that are its own (all of them stay stored). For queries on `points`. */
export const OWN = 't >= COALESCE((SELECT own_from FROM journeys WHERE id = journey_id), t) AND t <= COALESCE((SELECT own_to FROM journeys WHERE id = journey_id), t)';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;
let dbOpen = false;

/** Opening the same file is stuck: let the next getDb() try again. Never touches the file or an open database. */
export function retryOpening() {
  if (!dbOpen) dbPromise = null;
}

export function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DB_NAME);
      await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
      const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
      let v = row?.user_version ?? 0;
      while (v < MIGRATIONS.length) {
        const next = v + 1;
        const sql = await withoutExistingColumns(db, MIGRATIONS[v]);
        // each step and its version number are saved together: an app closed part-way through an
        // upgrade simply runs that step again next time, instead of failing on every start
        await db.withTransactionAsync(async () => {
          await db.execAsync(sql);
          await db.execAsync(`PRAGMA user_version = ${next}`);
        });
        v = next;
      }
      dbOpen = true;
      return db;
    })().catch((e) => {
      dbPromise = null;
      throw e;
    });
  }
  return dbPromise;
}

let txQueue: Promise<unknown> = Promise.resolve();

/**
 * Run `fn` inside a transaction. All transactions go through one queue: expo-sqlite shares a
 * single connection, so two overlapping transactions (e.g. the background GPS task writing
 * fixes while a journey is being processed) would otherwise collide and fail.
 */
export async function inTransaction(fn: () => Promise<void>): Promise<void> {
  const db = await getDb();
  const run = txQueue.then(async () => {
    const mine: Write[] = beside = [];
    try { await db.withTransactionAsync(fn); } catch (e) {
      // in the order they were made; one that was in fact saved is only written over with itself
      await Promise.all(mine.map((w) => (db as any)[w.how](w.sql, ...w.args).catch(() => {})));
      throw e;
    } finally { if (beside === mine) beside = null; }
  });
  txQueue = run.catch(() => {});
  return run;
}

interface Write { how: 'runAsync' | 'execAsync'; sql: string; args: any[] }
/** What has been written from elsewhere since the transaction now open began. */
let beside: Write[] | null = null;
/**
 * The database, for writing one thing outside any transaction: a trip starting, a pin, a setting. With one shared
 * connection such a write lands inside whatever transaction is open (a restore, the points of a trip), and if that
 * fails the phone takes the write back with it, although it was reported as saved. Written through here, it is
 * written again. Never for use inside `inTransaction`: what failed there must stay undone.
 */
export async function getDbBeside(): Promise<SQLite.SQLiteDatabase> {
  const db = await getDb();
  const own = Object.create(db) as SQLite.SQLiteDatabase;
  const kept = (how: 'runAsync' | 'execAsync') => async (sql: string, ...args: any[]) => {
    const w: Write = { how, sql, args }, into = beside;
    into?.push(w);
    try { return await (db as any)[how](sql, ...args); } catch (e) { const i = into?.indexOf(w) ?? -1; if (i >= 0) into!.splice(i, 1); throw e; }
  };
  Object.assign(own, { runAsync: kept('runAsync'), execAsync: kept('execAsync') });
  return own;
}

export async function kvGet<T>(k: string, fallback: T): Promise<T> {
  const db = await getDb();
  const r = await db.getFirstAsync<{ v: string }>('SELECT v FROM kv WHERE k = ?', k);
  if (!r) return fallback;
  try {
    return JSON.parse(r.v) as T;
  } catch {
    return fallback;
  }
}

export async function kvSet(k: string, v: unknown): Promise<void> {
  const db = await getDbBeside();
  if (v === undefined || v === null) await db.runAsync('DELETE FROM kv WHERE k = ?', k);
  else await db.runAsync('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', k, JSON.stringify(v));
}

/**
 * Where the latest journey with points ended. Found through the journey, so it is just as quick with
 * years of travel (sorting every point ever recorded took longer with each trip).
 */
export async function latestPoint(userId: string): Promise<{ lon: number; lat: number } | null> {
  return (await getDb()).getFirstAsync<{ lon: number; lat: number }>(
    `SELECT p.lon, p.lat FROM journeys j JOIN points p ON p.journey_id = j.id AND p.t = (SELECT MAX(t) FROM points WHERE journey_id = j.id)
     WHERE j.user_id = ? ORDER BY j.started_at DESC LIMIT 1`, userId);
}

/** Wipe all personal data (used for account deletion / reset). Map tile caches are kept. */
export async function wipePersonalData(): Promise<void> {
  const db = await getDb();
  await db.execAsync(`
    DELETE FROM journeys; DELETE FROM points; DELETE FROM journey_pieces; DELETE FROM explored;
    DELETE FROM members; DELETE FROM discoveries; DELETE FROM place_visits; DELETE FROM pending_deletes;
    DELETE FROM challenges; DELETE FROM place_stops;
    DELETE FROM kv WHERE k NOT IN ('theme');
  `);
  // My Pins (created on startup by services/pins.ts; absent on a phone that never opened it)
  await db.execAsync('DELETE FROM board_pins; DELETE FROM board_days; DELETE FROM pins; DELETE FROM pin_boards;').catch(() => {});
  // trip stories (services/tripStories.ts, made on first use)
  await db.execAsync('DELETE FROM trip_media; DELETE FROM trip_events; DELETE FROM trip_stories;').catch(() => {});
}

export function uuid(): string {
  // RFC4122 v4 using Math.random fallback; expo-crypto is used where available.
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const Crypto = require('expo-crypto');
    if (Crypto?.randomUUID) return Crypto.randomUUID();
  } catch {}
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}
