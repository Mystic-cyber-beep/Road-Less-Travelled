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

/** Somebody here has said what this drive was for. Only for what a person chose, and inside the transaction that writes it down. */
export async function answered(db: SQLiteDatabase, id: string): Promise<void> {
  const j = await db.getFirstAsync<{ user_id: string }>('SELECT user_id FROM journeys WHERE id = ?', id);
  if (!j || j.user_id === 'local') return;
  const l = await unsureDrives(db, j.user_id);
  if (l.delete(id)) await setUnsure(db, j.user_id, l);
}
