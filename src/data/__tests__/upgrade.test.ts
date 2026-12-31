/**
 * Upgrading a phone that has used the app since the very first build: the database it has is the
 * oldest schema ever shipped (v1, from the first commit, copied here verbatim so later edits to
 * the app's migrations can't quietly change what this test starts from), full of real-looking
 * data. Opening it with today's app must keep every row and end up with exactly the same tables
 * and columns as a fresh install. Migrations must also be safe to run again (an app closed
 * part-way through an upgrade), and a step that fails must leave nothing half-done.
 */
import { DatabaseSync } from 'node:sqlite';

const g = globalThis as any;
const DB_NAME = 'roadlesstravelled.db';

// The schema of the first build (git 4e8bb28, src/data/db.ts, MIGRATIONS[0]), user_version 1.
const V1_SQL = `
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
`;

const ME = { id: 'u-kara', name: 'Kara', color: '#2F6B4F', emoji: null, shareHistory: true };
const SAVED_OUTING = { id: 'coast@1766300000000', savedAt: 1766300000000, from: [138.6, -34.9], outing: { id: 'coast', title: 'Coast loop' }, visited: {} };

function seedOldPhone(): DatabaseSync {
  require('expo-sqlite').__resetAll();
  const d = new DatabaseSync(':memory:');
  d.exec(V1_SQL);
  d.exec('PRAGMA user_version = 1');
  const t = 1766300000000;
  const j = d.prepare(`INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, new_m, repeat_m, title, places, route, error, updated_at, synced)
    VALUES (?, ?, ?, ?, 'complete', ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`);
  for (let i = 0; i < 25; i++) j.run(`j${i}`, ME.id, t + i * 86400_000, t + i * 86400_000 + 3600_000, i % 2 ? 'passenger' : 'driver', 12000 + i, 8000, 4000 + i, `Drive ${i}`, '["Hahndorf"]', '["abc"]', t, i % 3 ? 1 : 0);
  const p = d.prepare('INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed, heading) VALUES (?, 0, ?, -34.9, 138.6, 5, 14, NULL)');
  for (let i = 0; i < 200; i++) p.run('j0', t + i * 2000);
  const e = d.prepare(`INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, name, highway, unsealed, first_at, last_at, times, first_journey, synced)
    VALUES (?, ?, ?, ?, 138.6, -34.9, 138.601, -34.9, 50, 'Main Road', 'residential', 0, ?, ?, 1, 'j0', ?)`);
  for (let i = 0; i < 300; i++) e.run(ME.id, `p${i}`, 100 + i, i, t, t, i % 10 ? 1 : 0);
  d.prepare('INSERT INTO journey_pieces (journey_id, piece_id) VALUES (?, ?)').run('j0', 'p0');
  const di = d.prepare(`INSERT INTO discoveries (id, user_id, title, note, category, lat, lon, visited_at, photos, shared, created_at, updated_at, synced)
    VALUES (?, ?, ?, 'lovely', 'lookout', -34.9, 138.6, ?, '[]', 1, ?, ?, 0)`);
  for (let i = 0; i < 6; i++) di.run(`d${i}`, ME.id, `Lookout ${i}`, t, t, t);
  d.prepare("INSERT INTO place_visits (user_id, place, state, first_at) VALUES (?, 'Hahndorf', 'SA', ?)").run(ME.id, t);
  d.prepare("INSERT INTO members (user_id, name, color) VALUES ('u-sav', 'Savannah', '#8338EC')").run();
  d.prepare("INSERT INTO offline_regions (id, name, bbox, created_at, status) VALUES ('r1', 'Hills', '[0,0,1,1]', ?, 'done')").run(t);
  d.prepare("INSERT INTO pending_deletes (kind, id) VALUES ('journey', 'gone')").run();
  d.prepare("INSERT INTO road_tiles (key, fetched_at, data) VALUES ('t1', ?, '{}')").run(t);
  const kv = d.prepare('INSERT INTO kv (k, v) VALUES (?, ?)');
  kv.run('me', JSON.stringify(ME));
  kv.run('settings', JSON.stringify({ units: 'km', defaultRole: 'passenger' }));
  kv.run('theme', JSON.stringify('dark'));
  kv.run('onboarded', 'true');
  kv.run('outings:saved', JSON.stringify([SAVED_OUTING]));
  kv.run('recording', JSON.stringify({ journeyId: 'j-live', state: 'paused', seg: 2, startedAt: t, role: 'driver' }));
  g.__sqliteDbs.set(DB_NAME, d);
  return d;
}

function schemaOf(d: DatabaseSync) {
  const tables = (d.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as any[]).map((r) => r.name as string);
  const out: Record<string, string[]> = {};
  for (const t of tables) out[t] = (d.prepare(`PRAGMA table_info(${t})`).all() as any[]).map((c) => `${c.name} ${c.type} ${c.notnull} ${c.dflt_value} ${c.pk}`).sort();
  const indexes = (d.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as any[]).map((r) => r.name);
  return { tables: out, indexes };
}
const count = (d: DatabaseSync, t: string) => (d.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as any).n as number;
const version = (d: DatabaseSync) => (d.prepare('PRAGMA user_version').get() as any).user_version as number;

function openApp() {
  jest.resetModules(); // a fresh app start; the database (shim) persists
  return require('../db') as typeof import('../db');
}

describe('upgrading the oldest shipped database', () => {
  let fresh: ReturnType<typeof schemaOf>;
  let latest: number;
  beforeAll(async () => {
    require('expo-sqlite').__resetAll();
    await openApp().getDb();
    const d: DatabaseSync = g.__sqliteDbs.get(DB_NAME);
    fresh = schemaOf(d);
    latest = version(d);
  });

  test('keeps every row and ends with exactly the schema of a fresh install', async () => {
    const d = seedOldPhone();
    const before: Record<string, number> = {};
    for (const t of Object.keys(schemaOf(d).tables)) before[t] = count(d, t);
    await openApp().getDb();
    expect(version(d)).toBe(latest);
    expect(schemaOf(d)).toEqual(fresh);
    for (const [t, n] of Object.entries(before)) expect([t, count(d, t)]).toEqual([t, n]);
    // values survive, and the new columns have their safe defaults
    const j = d.prepare("SELECT * FROM journeys WHERE id = 'j3'").get() as any;
    expect(j).toMatchObject({ title: 'Drive 3', role: 'passenger', distance_m: 12003, activity: 'drive', photos: '[]', purpose: null, note: null, steps: null, synced: 0 });
    expect((d.prepare("SELECT wish FROM discoveries WHERE id = 'd0'").get() as any).wish).toBe(0);
    expect((d.prepare('SELECT SUM(len) AS m FROM explored').get() as any).m).toBe(15000);
    expect(count(d, 'explored WHERE guess <> CASE WHEN synced = 1 THEN 0 ELSE -1 END')).toBe(0); expect(count(d, 'explored WHERE guess = -1')).toBe(30); // unsent: merged with the backup's, never over them
    expect(d.prepare('SELECT * FROM pending_deletes').all()).toEqual([{ kind: 'journey', id: 'gone', owners: `|${ME.id}|` }]);
  });

  test('settings, profile, saved outings and a paused recording are read back by today’s code', async () => {
    const db = openApp();
    expect(await db.kvGet<any>('me', null)).toEqual(ME);
    expect(await db.kvGet<any>('settings', null)).toEqual({ units: 'km', defaultRole: 'passenger' });
    expect(await db.kvGet<string>('theme', 'light')).toBe('dark');
    const outings = require('../../services/outings') as typeof import('../../services/outings');
    expect(await outings.savedOutings()).toEqual([SAVED_OUTING]);
    expect(await require('../../services/tracking').currentRec()).toMatchObject({ journeyId: 'j-live', state: 'paused', seg: 2 });
  });

  test('migrations are safe to run again (an upgrade interrupted before its version was saved)', async () => {
    const d: DatabaseSync = g.__sqliteDbs.get(DB_NAME);
    const rows = count(d, 'journeys');
    for (let v = 1; v < latest; v++) {
      d.exec(`PRAGMA user_version = ${v}`); // as if the app was closed straight after step v+1
      await expect(openApp().getDb()).resolves.toBeTruthy();
      expect(version(d)).toBe(latest);
    }
    d.exec('PRAGMA user_version = 0'); // even the whole list from the start
    await openApp().getDb();
    expect(schemaOf(d)).toEqual(fresh);
    expect(count(d, 'journeys')).toBe(rows);
    expect(count(d, 'explored')).toBe(300);
  });

  test('a step that fails is rolled back completely and tried again next start', async () => {
    const d = seedOldPhone();
    // something in the way of step 2's last statement (a column can't be added to a view)
    d.exec('ALTER TABLE discoveries RENAME TO discoveries_old; CREATE VIEW discoveries AS SELECT * FROM discoveries_old');
    await expect(openApp().getDb()).rejects.toThrow();
    expect(version(d)).toBe(1);
    // step 2's earlier statements were undone too, so nothing is half-applied
    const cols = (d.prepare('PRAGMA table_info(journeys)').all() as any[]).map((c) => c.name);
    expect(cols).not.toContain('purpose');
    expect(count(d, 'journeys')).toBe(25);
    // once the obstacle is gone, the next start completes the upgrade
    d.exec('DROP VIEW discoveries; ALTER TABLE discoveries_old RENAME TO discoveries');
    await openApp().getDb();
    expect(version(d)).toBe(latest);
    expect(schemaOf(d)).toEqual(fresh);
    expect(count(d, 'discoveries')).toBe(6);
  });
});
