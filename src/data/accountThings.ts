import type { SQLiteDatabase } from 'expo-sqlite';
import { setAside } from './otherAccounts';
import { GUARDED, joinKept, sameVisits, JOINS } from './joinKept';
import { mine, OWNED } from './pinOwner';
import { LEAVES, settingsOf, STAYS, tablesOf, whoseSetting } from './whose';

/**
 * A phone used by more than one account: what is one person's (whose.ts) is put aside in `kv` when somebody else signs in,
 * under names nothing asks for, and is put back when they do. Nothing is deleted. All of it, and who the phone is used by,
 * changes in one transaction: closed half-way, it hasn't happened, and happens when the app is next opened.
 * What was made before anybody signed in is the first account's, as their trips are: then nothing moves at all.
 */
const AWAY = 'kept:', TABLE = 'table:';
const read = (v: string) => { try { return JSON.parse(v); } catch { return null; } };
export const awayOf = (user: string) => `${AWAY}${user}:`;
const marks = (l: unknown[]) => l.map(() => '?').join(',');
const has = async (db: SQLiteDatabase, table: string) => !!(await db.getFirstAsync("SELECT 1 AS yes FROM sqlite_master WHERE type = 'table' AND name = ?", table));
/** `mine` asks for the person once, where it asks at all. */
const asks = (table: string, user: string) => (mine(table, '?').includes('?') ? [user] : []);

async function aside(db: SQLiteDatabase, user: string) {
  const to = awayOf(user), { one, many } = settingsOf('account');
  await db.runAsync(`UPDATE OR REPLACE kv SET k = ? || k WHERE k IN (${marks(one)})${many.map(() => ' OR substr(k, 1, ?) = ?').join('')}`, to, ...one, ...many.flatMap((p) => [p.length, p]));
  await asideTables(db, user, tablesOf('account'));
}
async function asideTables(db: SQLiteDatabase, user: string, tables: string[]) {
  const to = awayOf(user), going: string[] = [];
  for (const t of tables) {
    if (!(await has(db, t))) continue;
    const rows = await db.getAllAsync<Record<string, unknown>>(`SELECT * FROM ${t} WHERE ${mine(t, '?')}`, ...asks(t, user));
    if (!rows.length) continue;
    await db.runAsync('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', to + TABLE + t, JSON.stringify(rows));
    going.push(t);
  }
  // each only once all are written down: what is on a board is known by the board
  for (const t of going) await db.runAsync(`DELETE FROM ${t} WHERE ${mine(t, '?')}`, ...asks(t, user));
}

/** What names their places and people. Some can be put away already: they signed out, and more was saved here since. */
async function putAway(db: SQLiteDatabase, user: string) {
  const to = awayOf(user), { one, many, tables } = LEAVES;
  const rows = await db.getAllAsync<{ k: string; v: string; kept: string | null }>(`SELECT n.k AS k, n.v AS v, o.v AS kept FROM kv n LEFT JOIN kv o ON o.k = ? || n.k WHERE n.k IN (${marks(one)})${many.map(() => ' OR substr(n.k, 1, ?) = ?').join('')}`, to, ...one, ...many.flatMap((p) => [p.length, p]));
  for (const r of rows) {
    await db.runAsync('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', to + r.k, r.kept == null ? r.v : JSON.stringify(joinKept(r.k, read(r.kept), read(r.v))));
    await db.runAsync('DELETE FROM kv WHERE k = ?', r.k);
  }
  await asideTables(db, user, tables);
}
/** They sign out: once, or what is saved here afterwards would go at every opening. Inside a transaction. */
const LEFT = 'signedOut';
const hasLeft = async (db: SQLiteDatabase, user: string) => read((await db.getFirstAsync<{ v: string }>('SELECT v FROM kv WHERE k = ?', LEFT))?.v ?? 'null') === user;
export async function leave(db: SQLiteDatabase, user: string): Promise<boolean> {
  if (user === 'local') return false;
  if (await hasLeft(db, user)) { // but the family, if a backup still running wrote it down again
    if (!(await db.getFirstAsync('SELECT 1 AS yes FROM members LIMIT 1'))) return false;
    await asideTables(db, user, LEAVES.tables);
    return true;
  }
  await putAway(db, user);
  await db.runAsync('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', LEFT, JSON.stringify(user));
  return true;
}
/** They sign in again, and nobody else has since. False: they hadn't left. Inside a transaction. */
export async function sameAgain(db: SQLiteDatabase, user: string): Promise<boolean> {
  if (!(await hasLeft(db, user))) return false;
  await joinWith(db, user);
  await db.runAsync('DELETE FROM kv WHERE k = ?', LEFT);
  return true;
}

/**
 * Some of theirs can be here already: a file of theirs opened while nobody was signed in. The newer of the two stays where it
 * says when it was changed; otherwise the one that was kept on the phone.
 */
async function makeRoom(db: SQLiteDatabase, t: string, kept: string) {
  const cols = await db.getAllAsync<{ name: string; pk: number }>(`PRAGMA table_info(${t})`), one = cols.filter((c) => c.pk).map((c) => c.name);
  const same = one.map((c) => `json_extract(j.value, '$.${c}') = ${t}.${c}`).join(' AND '), old = cols.some((c) => c.name === 'updated_at') ? " AND updated_at <= COALESCE(json_extract(j.value, '$.updated_at'), 0)" : '';
  await db.runAsync(`DELETE FROM ${t} WHERE EXISTS (SELECT 1 FROM json_each(?) j WHERE ${same}${old})`, kept);
  if (t !== 'trip_events') return;
  // one journey is once in a story: put in again under another name, it is the kept one, and what was added to it goes over
  const twice = await db.getAllAsync<{ here: string; kept: string }>(`SELECT e.id AS here, json_extract(j.value, '$.id') AS kept FROM trip_events e JOIN json_each(?) j ON e.type = 'journey' AND json_extract(j.value, '$.type') = 'journey'
    AND json_extract(j.value, '$.board_id') = e.board_id AND json_extract(j.value, '$.journey_id') = e.journey_id AND json_extract(j.value, '$.id') <> e.id`, kept);
  for (const x of twice) { await db.runAsync('UPDATE trip_media SET event_id = ? WHERE event_id = ?', x.kept, x.here); await db.runAsync('DELETE FROM trip_events WHERE id = ?', x.here); }
}

async function back(db: SQLiteDatabase, user: string) {
  const from = awayOf(user);
  for (const t of tablesOf('account')) {
    const k = from + TABLE + t, kept = await db.getFirstAsync<{ v: string }>('SELECT v FROM kv WHERE k = ?', k);
    if (!kept || !(await has(db, t))) continue;
    const rows = JSON.parse(kept.v) as Record<string, unknown>[], had = new Set(rows.flatMap((r) => Object.keys(r)));
    const cols = (await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${t})`)).map((c) => c.name).filter((c) => had.has(c)); // a column added since has its own beginning
    await makeRoom(db, t, kept.v);
    await db.runAsync(`INSERT OR IGNORE INTO ${t} (${cols.join(', ')}) SELECT ${cols.map((c) => `json_extract(value, '$.${c}')`).join(', ')} FROM json_each(?)`, kept.v);
    await db.runAsync('DELETE FROM kv WHERE k = ?', k);
  }
  await db.runAsync('UPDATE OR IGNORE kv SET k = substr(k, ?) WHERE substr(k, 1, ?) = ? AND substr(k, ?, ?) <> ?', from.length + 1, from.length, from, from.length + 1, TABLE.length, TABLE);
}

/** From one account to another. Inside a transaction. */
export async function changeHands(db: SQLiteDatabase, from: string, to: string) {
  await putAway(db, from);
  await aside(db, from);
  const drawn = settingsOf('drawn').one;
  await db.runAsync(`DELETE FROM kv WHERE k IN (${marks(drawn)})`, ...drawn);
  await back(db, to);
}

/** Somebody who used this phone, whose things were kept, signs in where nobody is signed in now (the one between deleted theirs). Inside a transaction. */
export const hasKept = async (db: SQLiteDatabase, user: string) => !!(await db.getFirstAsync('SELECT 1 AS yes FROM kv WHERE substr(k, 1, ?) = ? LIMIT 1', awayOf(user).length, awayOf(user)));
export async function comeBack(db: SQLiteDatabase, user: string) {
  // what was made since, with nobody signed in, comes along as at a first sign-in; of a thing there can be only one of (home, say), theirs counts
  const one = async (k: string) => read((await db.getFirstAsync<{ v: string }>('SELECT v FROM kv WHERE k = ?', k))?.v ?? 'null'), cal = await one('work:calendar');
  if (cal) await db.runAsync("UPDATE kv SET v = ? WHERE k = 'work:calendar'", JSON.stringify(sameVisits(await one(`${awayOf(user)}work:report`), await one('work:report'), cal)));
  // with none of their own to join it with, too: what only they may switch on isn't
  for (const k of GUARDED) {
    const now = await db.getFirstAsync<{ v: string }>('SELECT v FROM kv WHERE k = ? AND NOT EXISTS (SELECT 1 FROM kv WHERE k = ?)', k, awayOf(user) + k);
    if (now) await db.runAsync('UPDATE kv SET v = ? WHERE k = ?', JSON.stringify(joinKept(k, {}, read(now.v)) ?? {}), k);
  }
  await joinWith(db, user);
}
/** What is put away of theirs, back among what is here now. */
async function joinWith(db: SQLiteDatabase, user: string) {
  for (const r of await db.getAllAsync<{ k: string; now: string; kept: string }>('SELECT n.k AS k, n.v AS now, o.v AS kept FROM kv n JOIN kv o ON o.k = ? || n.k', awayOf(user)))
    if (JOINS[r.k]) await db.runAsync('UPDATE kv SET v = ? WHERE k = ?', JSON.stringify(joinKept(r.k, read(r.kept), read(r.now))), awayOf(user) + r.k);
  await db.runAsync('DELETE FROM kv WHERE EXISTS (SELECT 1 FROM kv o WHERE o.k = ? || kv.k)', awayOf(user));
  await back(db, user);
}

/** Tables that say whose each row is. */
const BY_USER = ['journeys', 'discoveries', 'place_visits', 'place_stops', 'challenges'];
/** Other people's settings, among those put aside. */
const THEIRS = `substr(k, 1, ${AWAY.length}) = '${AWAY}' AND substr(k, 1, ?) <> ?`;
const theirs = (user: string) => [awayOf(user).length, awayOf(user)];

/** The owner of what nobody can be told to own: a name nobody signs in with, so 'local' is always what is made now, with nobody signed in. */
const NOBODY = 'nobody', OWNERLESS = ['challenges', 'place_stops'];
/** Settings named after an account, written once it has been used here. */
const MARKS = ['achievements:', 'restored:', 'server:met:', 'profile:agreed:', 'profile:chosen:', 'wishMended:', 'journalSent:', 'online:restored:', 'online:gone:', 'online:full:', 'online:strays:', 'online:trimmed:', 'online:unwanted:', 'online:trips:', 'online:roads:', 'trips:unsure:', 'online:returned:', 'online:said:', 'away:'];

/** Is anything on this phone somebody else's, who signed in on it too, or did they once? A family's roads are only copies, and don't count; nor does what has no owner. */
export async function somebodyElses(db: SQLiteDatabase, user: string): Promise<boolean> {
  for (const t of [...BY_USER, ...OWNED]) if (await db.getFirstAsync(`SELECT 1 AS yes FROM ${t} WHERE user_id NOT IN (?, 'local', '${NOBODY}') LIMIT 1`, user)) return true;
  for (const m of MARKS) if (await db.getFirstAsync("SELECT 1 AS yes FROM kv WHERE substr(k, 1, ?) = ? AND substr(k, ?) NOT IN (?, 'local') LIMIT 1", m.length, m, m.length + 1, user)) return true;
  return !!(await db.getFirstAsync(`SELECT 1 AS yes FROM explored WHERE substr(user_id, 1, ${AWAY.length}) = '${AWAY}' AND user_id <> ? LIMIT 1`, AWAY + user))
    || !!(await db.getFirstAsync(`SELECT 1 AS yes FROM kv WHERE ${THEIRS} LIMIT 1`, ...theirs(user)));
}

/** A stop with no owner is its trip's owner's. (One whose trip has none yet waits for the trip.) Inside a transaction. */
export async function stopsToTrips(db: SQLiteDatabase) {
  const its = "(SELECT j.user_id FROM journeys j WHERE j.id = place_stops.journey_id AND j.user_id <> 'local')";
  await db.runAsync(`UPDATE OR IGNORE place_stops SET user_id = ${its} WHERE user_id = 'local' AND ${its} IS NOT NULL`);
  await db.runAsync(`DELETE FROM place_stops WHERE user_id = 'local' AND ${its} IS NOT NULL`); // they have it already
}
/**
 * Older versions left the adventures and stops from before the first sign-in without an owner. A stop says which trip it was on;
 * the rest is `user`'s if nobody else has used this phone. Otherwise it can't be told: it stays, unseen, and services/ownerless.ts
 * asks. Before anything of `user`'s is moved or deleted, and never for what was made just now with nobody signed in. Inside a transaction.
 */
export async function settleOwnerless(db: SQLiteDatabase, user: string) {
  await stopsToTrips(db);
  const to = (await somebodyElses(db, user)) ? NOBODY : user;
  if (to === 'local') return;
  await db.runAsync("UPDATE challenges SET user_id = ? WHERE user_id = 'local'", to);
  await db.runAsync("UPDATE OR IGNORE place_stops SET user_id = ? WHERE user_id = 'local' AND journey_id NOT IN (SELECT id FROM journeys)", to);
}
export async function hasOwnerless(db: SQLiteDatabase): Promise<boolean> {
  for (const t of OWNERLESS) if (await db.getFirstAsync(`SELECT 1 AS yes FROM ${t} WHERE user_id = '${NOBODY}' LIMIT 1`)) return true;
  return false;
}
/** Somebody said that they are theirs. */
export async function takeOwnerless(db: SQLiteDatabase, user: string) {
  for (const t of OWNERLESS) await db.runAsync(`UPDATE OR IGNORE ${t} SET user_id = ? WHERE user_id = '${NOBODY}'`, user);
}

/** Of these files, those something in the storage still names, whoever's it is: a trip, a place, a pin, a story, a picture of oneself, or what is put aside. */
export async function photosNamed(db: SQLiteDatabase, files: string[]): Promise<Set<string>> {
  const named = new Set<string>();
  if (!files.length) return named;
  // the original kept beside a photo, and one half-way through being written, go with the photo (services/photoMend.ts)
  const names = files.map((f) => [f, f.split('/').pop()!.replace(/^on-/, '').replace(/\.(tidy|part)$/, '')] as const);
  const look = (text: string | null) => { if (text) for (const [f, n] of names) if (!named.has(f) && text.includes(n)) named.add(f); };
  for (const t of ['journeys', 'discoveries']) for (const r of await db.getAllAsync<{ v: string | null }>(`SELECT photos AS v FROM ${t} WHERE photos IS NOT NULL`)) look(r.v);
  for (const t of tablesOf('account')) if (await has(db, t)) for (const r of await db.getAllAsync(`SELECT * FROM ${t}`)) look(JSON.stringify(r));
  // the phone's own (maps and places kept for reception) names none, and there can be a lot of it
  for (const { k } of await db.getAllAsync<{ k: string }>('SELECT k FROM kv')) if (whoseSetting(k) !== 'phone') look((await db.getFirstAsync<{ v: string }>('SELECT v FROM kv WHERE k = ?', k))?.v ?? null);
  return named;
}
async function others(db: SQLiteDatabase, user: string): Promise<Record<string, unknown>> {
  const r = await db.getFirstAsync<{ v: string }>("SELECT v FROM kv WHERE k = 'me:picture'");
  try { return Object.fromEntries(Object.entries(JSON.parse(r?.v ?? '{}')).filter(([id]) => id !== user && id !== 'local')); } catch { return {}; }
}

/**
 * Everything of this person's goes, and nothing of anybody else's (db.ts, wipePersonalData, is for a phone with one). How the
 * phone looks stays as it is; what may tell where they have been goes, though it is the phone's. Inside a transaction.
 */
export async function wipeOne(db: SQLiteDatabase, user: string) {
  await setAside(db, user); // before their trips could be asked who they are
  if (user !== 'local') await settleOwnerless(db, user); // what may be somebody else's isn't deleted
  const me = [user, 'local'];
  for (const t of ['points', 'journey_pieces']) await db.runAsync(`DELETE FROM ${t} WHERE journey_id NOT IN (SELECT id FROM journeys WHERE user_id NOT IN (?, ?))`, ...me);
  for (const t of [...BY_USER, 'kept_online']) await db.runAsync(`DELETE FROM ${t} WHERE user_id IN (?, ?)`, ...me);
  await db.runAsync(`DELETE FROM explored WHERE substr(user_id, 1, ${AWAY.length}) <> '${AWAY}' OR user_id = ?`, AWAY + user);
  for (const u of me) await db.runAsync(`UPDATE pending_deletes SET owners = replace(owners, '|' || ? || '|', '|') WHERE instr(owners, '|' || ? || '|') > 0`, u, u);
  await db.runAsync("DELETE FROM pending_deletes WHERE owners = '|'");
  for (const t of tablesOf('account')) if (await has(db, t)) await db.runAsync(`DELETE FROM ${t} WHERE ${mine(t, '?')}`, ...asks(t, user));

  const picture = await others(db, user), stay = STAYS.filter((k) => !k.endsWith(':')), many = STAYS.filter((k) => k.endsWith(':')), byName = MARKS, byId = ['startGap:', 'startSteps:', 'placeref:'];
  await db.runAsync(
    `DELETE FROM kv WHERE NOT (${THEIRS}) AND k NOT IN (${marks(stay)})${many.map(() => ' AND substr(k, 1, ?) <> ?').join('')}
       AND NOT (${byName.map(() => '(substr(k, 1, ?) = ? AND substr(k, ?) NOT IN (?, ?))').join(' OR ')}
         OR ${byId.map(() => '(substr(k, 1, ?) = ? AND (EXISTS (SELECT 1 FROM journeys WHERE id = substr(k, ?)) OR EXISTS (SELECT 1 FROM discoveries WHERE id = substr(k, ?))))').join(' OR ')})`,
    ...theirs(user), ...stay, ...many.flatMap((p) => [p.length, p]), ...byName.flatMap((p) => [p.length, p, p.length + 1, ...me]), ...byId.flatMap((p) => [p.length, p, p.length + 1, p.length + 1]));
  if (Object.keys(picture).length) await db.runAsync("INSERT OR REPLACE INTO kv (k, v) VALUES ('me:picture', ?)", JSON.stringify(picture));
}
