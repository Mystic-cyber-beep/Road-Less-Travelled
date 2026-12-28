import * as FileSystem from 'expo-file-system/legacy';
import { getDb, inTransaction, kvGet, kvSet } from '../data/db';

/**
 * An iPhone moves the app's folder every time the app is updated. The photos move with it, but
 * their saved addresses still point at the old folder, so they would seem to have vanished. On the
 * first opening after a move, the saved addresses are corrected; the photo files are never touched.
 * Android's folder never moves, so there this changes nothing.
 */
const OLD_HOME = /file:\/\/[^"\\]*?\/Documents\/photos\//g;
const PLACES = [['discoveries', 'photos'], ['journeys', 'photos'], ['kv', 'v']] as const;

export async function followPhotos(home = FileSystem.documentDirectory): Promise<number> {
  if (!home?.endsWith('/Documents/')) return 0;
  const now = `${home}photos/`;
  if ((await kvGet<string | null>('photos:home', null)) === now) return 0;
  const db = await getDb();
  const old = new Set<string>();
  for (const [table, col] of PLACES) {
    const rows = await db.getAllAsync<{ x: string }>(`SELECT ${col} AS x FROM ${table} WHERE ${col} LIKE '%/Documents/photos/%'`);
    for (const r of rows) for (const m of r.x.match(OLD_HOME) ?? []) if (m !== now) old.add(m);
  }
  await inTransaction(async () => {
    for (const from of old) for (const [table, col] of PLACES) {
      await db.runAsync(`UPDATE ${table} SET ${col} = REPLACE(${col}, ?, ?) WHERE instr(${col}, ?) > 0`, from, now, from);
    }
  });
  await kvSet('photos:home', now);
  return old.size;
}
