import { MOVED, NEWCOMERS, SHARED, TABLES } from './whose';
import { ME, ownWishes } from './pinOwner';
import { TRIP_EXTRAS } from './tripTables';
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
  // services/pins.ts, so here as they were, for a phone without them. Today's rows: whoever this phone is used by, or 'local';
  // then the wishes of anybody else who used it go to them (ownWishes).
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
  CREATE TABLE IF NOT EXISTS board_pins (
    board_id TEXT NOT NULL, pin_id TEXT NOT NULL, added_at INTEGER NOT NULL, day_id TEXT, ord REAL NOT NULL DEFAULT 0,
    PRIMARY KEY (board_id, pin_id)
  );
  ALTER TABLE pin_boards ADD COLUMN user_id TEXT NOT NULL DEFAULT 'local';
  ALTER TABLE pins ADD COLUMN user_id TEXT NOT NULL DEFAULT 'local';
  UPDATE pin_boards SET user_id = COALESCE((SELECT CASE WHEN json_valid(v) THEN json_extract(v, '$.id') END FROM kv WHERE k = 'me'), 'local') WHERE user_id = 'local';
  UPDATE pins SET user_id = COALESCE((SELECT CASE WHEN json_valid(v) THEN json_extract(v, '$.id') END FROM kv WHERE k = 'me'), 'local') WHERE user_id = 'local';
  `,
  // v12 (additive): what the backup last had of a trip's own words, as this phone knows (services/sync.ts, `settleWords`), so a
  // note written on another phone since is told from one this phone changed. NULL: not known.
  `
  ALTER TABLE journeys ADD COLUMN sent_words TEXT;
  `,
  // v13 (additive): where a trip stays, who is coming and whose idea each pin was (services/trips.ts). Nothing that is there is touched.
  TRIP_EXTRAS,
  // v14 (additive): what the copy online was of each walk, note, pin and photo when this phone last saw it (services/keepOnline.ts),
  // so what changed here is told from what changed on another phone. `used`: a photo something here has shown. `going`: what was sent and not answered yet.
  // `away`: deleted there by another phone, and still here. Empty until that is on.
  `
  CREATE TABLE IF NOT EXISTS kept_online (
    user_id TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, rev INTEGER NOT NULL, data TEXT NOT NULL, used INTEGER NOT NULL DEFAULT 0, going TEXT, away INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, kind, id)
  );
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

/**
 * What was under way as everything was deleted (a timer, an answer from the server, a list somebody was about to add to) can come
 * to its saving any time later, and asks for the storage then. It looks like any other save, so it is stopped by when and by whom:
 * until the next person begins (`newStart`), nothing is put in but what whose.ts names in NEWCOMERS; and after that, nothing that
 * is that account's own, until it signs in again (somebody else's family can still have them in it: whose.ts, `SHARED`). Answers to questions asked before are never passed on (`onlyNew`).
 */
let nobodyYet = false, deletions = 0;
const deleted = new Set<string>();
/** Is this somebody's own? Their name on a setting, or on what it says it is about; or a row that is theirs. A list with them in it isn't. */
function own(id: string, into: string[], sql: string, all: any[], k: string): boolean {
  if (!into.includes('kv')) return !into.includes('members') && !sql.includes(SHARED) && !sql.includes(MOVED) && all.includes(id);
  if (k.includes(id)) return true;
  const v = all[all.length - 1];
  if (typeof v !== 'string' || !v.includes(id)) return false;
  try { const x = JSON.parse(v); return !!x && typeof x === 'object' && !Array.isArray(x) && (x.id === id || x.user === id || id in x); } catch { return false; }
}
function late(sql: string, args: any[]): boolean {
  if (!nobodyYet && !deleted.size) return false;
  const into = [...sql.matchAll(/\bINTO\s+["`]?(\w+)/gi)].map((m) => m[1]);
  if (!into.length) return false; // a change to a row that is gone does nothing
  const all = args.flat(), k = String(/\bINTO\s+kv\b[^)]*\)\s*VALUES\s*\(\s*'([^']*)'/i.exec(sql)?.[1] ?? all[0]);
  if (nobodyYet && into.some((t) => (t === 'kv' ? !NEWCOMERS.some((n) => (n.endsWith(':') ? k.startsWith(n) : k === n)) : TABLES[t] !== 'phone'))) return true;
  return [...deleted].some((id) => own(id, into, sql, all, k));
}
/** Somebody begins: they finished the first pages, pressed Start, or signed in (`who`). True if it was after a deletion. */
export function newStart(who?: string): boolean {
  const was = nobodyYet;
  nobodyYet = false;
  if (who) deleted.delete(who);
  return was;
}
/** What is asked over the network: an answer that comes only after everything was deleted is an error, as with no reception. */
export function onlyNew<A extends any[], R>(ask: (...a: A) => Promise<R>): (...a: A) => Promise<R> {
  return async (...a) => { const n = deletions, r = await ask(...a); if (n !== deletions) throw new Error('Everything was deleted meanwhile'); return r; };
}

/**
 * The database as everybody is given it. Its writes, or everything, can be refused from one moment on: then work that began
 * before a deletion can put nothing back after it (`alone`). The beginning and end of a transaction always go through.
 */
type Handle = SQLite.SQLiteDatabase & { refuse(what: 'nothing' | 'writes' | 'all'): void };
function handle(raw: SQLite.SQLiteDatabase): Handle {
  let no: 'nothing' | 'writes' | 'all' = 'nothing';
  const through = (how: 'runAsync' | 'execAsync' | 'getFirstAsync' | 'getAllAsync', writes: boolean) => async (sql: string, ...args: any[]) => {
    if ((no === 'all' || (writes && no === 'writes')) && !/^\s*(BEGIN|COMMIT|ROLLBACK)\b[^;]*;?\s*$/i.test(sql)) throw new Error('Everything was deleted meanwhile');
    if (writes && late(sql, args)) throw new Error('Everything was deleted meanwhile');
    return (raw as any)[how](sql, ...args);
  };
  return Object.assign(Object.create(raw) as Handle, {
    runAsync: through('runAsync', true), execAsync: through('execAsync', true), getFirstAsync: through('getFirstAsync', false), getAllAsync: through('getAllAsync', false),
    refuse: (what: typeof no) => { no = what; },
  });
}
let raw: SQLite.SQLiteDatabase | null = null;

let dbPromise: Promise<Handle> | null = null;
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
          if (next === 11) {
            await ownWishes(db);
            await (require('./accountThings') as typeof import('./accountThings')).settleOwnerless(db, (await db.getFirstAsync<{ id: string }>(`SELECT ${ME} AS id`))!.id);
          }
          await db.execAsync(`PRAGMA user_version = ${next}`);
        });
        v = next;
      }
      // "Delete everything", cut off by the app being closed: finished before anybody is given the storage
      await (require('./deleting') as typeof import('./deleting')).finishAsked(db, uuid);
      dbOpen = true;
      return handle(raw = db);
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

/**
 * One thing done with nothing else going on: "Delete everything" (deleting.ts). From this moment what began before is refused, so it
 * ends; whoever asks for the storage waits; and once the work that had it is over, `work` has it alone. Then the storage is given out anew.
 * `who`: whose things went, or null. If it fails and `failed` has made sure it won't happen later either, everything goes on as it was; if not, the storage stays shut.
 */
export async function alone(work: (db: SQLite.SQLiteDatabase) => Promise<void>, failed: (db: SQLite.SQLiteDatabase) => Promise<boolean>, after: () => void, who: string | null = null): Promise<void> {
  const old = (await getDb()) as Handle, mine = raw!;
  old.refuse('all');
  let shut = false;
  const run = txQueue.then(async () => {
    try { await work(mine); } catch (e) {
      shut = !(await failed(mine));
      if (shut) throw new Error('Your phone’s storage isn’t answering. Close the app and open it again.');
      old.refuse('nothing');
      throw e;
    }
    nobodyYet = true; deletions++; if (who && who !== 'local') deleted.add(who);
    old.refuse('writes'); // it may still look, and finds nothing of what there was
  });
  txQueue = run.catch(() => {});
  // whoever asks meanwhile may be going on with something from before: it can look afterwards, not write
  dbPromise = run.then(() => old, (e) => { if (shut) throw e; return old; });
  dbPromise.catch(() => {});
  await run;
  try { after(); } finally { dbPromise = Promise.resolve(handle(mine)); } // nobody has the new one while the old is still in memory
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

/** Wipe all personal data at once. "Delete everything" goes through `alone` (deleting.ts), so that nothing can undo it. */
export async function wipePersonalData(): Promise<void> {
  await (require('./deleting') as typeof import('./deleting')).wipeAll(await getDb());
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
