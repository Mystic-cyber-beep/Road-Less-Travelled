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
/** Somebody here has said what this drive was for. Only for what a person chose, and inside the transaction that writes it down. */
export async function answered(db: SQLiteDatabase, id: string): Promise<void> {
  const j = await db.getFirstAsync<{ user_id: string }>('SELECT user_id FROM journeys WHERE id = ?', id);
  if (!j || j.user_id === 'local') return;
  const l = await unsureDrives(db, j.user_id);
  if (l.delete(id)) await setUnsure(db, j.user_id, l);
}
