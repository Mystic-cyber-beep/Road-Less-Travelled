import type { SQLiteDatabase } from 'expo-sqlite';

const UNSURE = 'trips:unsure:';
/**
 * Drives that came from the backup: it has no room for what a drive was for, so it may have been for work, and this phone can't know
 * until somebody says. Its roads that the backup has stay there; one it hasn't may have been held back by the phone that drove it, and
 * isn't sent from here. What versions before this brought is found once: a drive recorded here has its positions, and one from the backup none.
 */
export async function unsureDrives(db: SQLiteDatabase, uid: string): Promise<Set<string>> {
  const row = await db.getFirstAsync<{ v: string }>('SELECT v FROM kv WHERE k = ?', UNSURE + uid);
  if (row) return new Set(JSON.parse(row.v));
  if (uid === 'local') return new Set(); // never signed in: nothing here came from a backup, but what a copy brought (services/dataImport.ts)
  const ids = (await db.getAllAsync<{ id: string }>(
    `SELECT id FROM journeys j WHERE user_id = ? AND status = 'complete' AND COALESCE(activity, 'drive') <> 'walk' AND purpose IS NULL AND NOT EXISTS (SELECT 1 FROM points WHERE journey_id = j.id)
       AND (synced <> 0 OR NOT EXISTS (SELECT 1 FROM journey_pieces jp JOIN explored e ON e.user_id = j.user_id AND e.piece_id = jp.piece_id WHERE jp.journey_id = j.id AND e.synced IN (0, 3)))`, uid)).map((r) => r.id);
  await setUnsure(db, uid, ids);
  return new Set(ids);
}
export const setUnsure = (db: SQLiteDatabase, uid: string, ids: Iterable<string>) => db.runAsync('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', UNSURE + uid, JSON.stringify([...ids]));

const RETURNED = 'online:returned:';
/**
 * With the copy online: drives that were deleted there, and came back from a phone that still had them and changed them. Whoever deleted
 * one may have called it work, and nobody can be sure this was heard. So its roads are held, whatever it is called here, until it is said again.
 */
export async function returnedDrives(db: SQLiteDatabase, uid: string): Promise<Set<string>> {
  const row = await db.getFirstAsync<{ v: string }>('SELECT v FROM kv WHERE k = ?', RETURNED + uid);
  return new Set(row ? JSON.parse(row.v) : []);
}
export async function setReturned(db: SQLiteDatabase, uid: string, ids: string[], back: boolean) {
  const l = await returnedDrives(db, uid), n = l.size; let less = false;
  for (const id of ids) if (back) l.add(id); else less = l.delete(id) || less;
  if (l.size !== n || less) await db.runAsync('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', RETURNED + uid, JSON.stringify([...l]));
}

const SAID = 'online:said:';
/**
 * With the copy online: when somebody here said what a drive was for, until that is told. Later than the moment it was deleted there: that
 * is the last word on it, and it isn't asked again. The times are this phone's clock against the server's. Below zero: it was their own copy,
 * brought back, that said it. That doesn't count against what was written there as it was deleted (`held`), which the copy may not know of.
 */
export async function saidAt(db: SQLiteDatabase, uid: string): Promise<Record<string, number>> {
  const row = await db.getFirstAsync<{ v: string }>('SELECT v FROM kv WHERE k = ?', SAID + uid);
  return row ? JSON.parse(row.v) : {};
}
export const setSaid = (db: SQLiteDatabase, uid: string, at: Record<string, number>) => db.runAsync('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', SAID + uid, JSON.stringify(at));
export const isSaid = (said: Record<string, number>, id: string, r: { updated_at: string; held?: boolean }) => Math.abs(said[id]) >= Date.parse(r.updated_at) && !(said[id] < 0 && r.held);
export async function nowSaid(db: SQLiteDatabase, uid: string, ids: string[], copy = false) {
  if (!ids.length) return;
  const at = copy ? -Date.now() : Date.now();
  await setReturned(db, uid, ids, false); await setSaid(db, uid, { ...(await saidAt(db, uid)), ...Object.fromEntries(ids.map((id) => [id, at])) });
}

/** What was brought here before they signed in is theirs now, and so is what isn't known of it. Before the drives are moved, inside that transaction. */
export async function takeLocal(db: SQLiteDatabase, uid: string): Promise<void> {
  const [u, r, s] = [await unsureDrives(db, 'local'), await returnedDrives(db, 'local'), await saidAt(db, 'local')];
  if (u.size) await setUnsure(db, uid, [...(await unsureDrives(db, uid)), ...u]);
  await setReturned(db, uid, [...r], true); if (Object.keys(s).length) await setSaid(db, uid, { ...(await saidAt(db, uid)), ...s });
  for (const k of [UNSURE, RETURNED, SAID]) await db.runAsync('DELETE FROM kv WHERE k = ?', `${k}local`);
}

/** Somebody here has said what this drive was for. Only for what a person chose, and inside the transaction that writes it down. */
export async function answered(db: SQLiteDatabase, id: string): Promise<void> {
  const j = await db.getFirstAsync<{ user_id: string }>('SELECT user_id FROM journeys WHERE id = ?', id);
  if (!j) return;
  const l = await unsureDrives(db, j.user_id);
  if (l.delete(id)) await setUnsure(db, j.user_id, l);
}
