import type { SQLiteDatabase } from 'expo-sqlite';
import { MOVED } from './whose';

/**
 * Roads of another account that was used on this phone. They stay, unsent ones too, but under a name nothing asks for
 * (`kept:<account>`), so the account signed in now never sees, counts, exports or sends them; they are put back when their
 * owner is. A family member's roads, by contrast, are only copies for looking at: those go when the member does.
 * Somebody can be both, on a phone that is shared at home: then what they share is fetched again beside what is kept.
 */
const AWAY = 'kept:';
const COLS = 'piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, name, highway, unsealed, first_at, last_at, times, first_journey, synced, guess';

/** Never one over the other: the earliest and the latest of both, and sent again unless both are in the backup. */
async function move(db: SQLiteDatabase, from: string, to: string, which = '1') {
  await db.runAsync(
    `INSERT INTO explored ${MOVED} (user_id, ${COLS}) SELECT ?, ${COLS} FROM explored WHERE user_id = ? AND (${which})
     ON CONFLICT(user_id, piece_id) DO UPDATE SET
       first_at = CASE WHEN first_at = 0 THEN excluded.first_at WHEN excluded.first_at = 0 THEN first_at ELSE MIN(first_at, excluded.first_at) END,
       guess = CASE WHEN guess <= 0 AND excluded.guess <= 0 THEN MIN(guess, excluded.guess) WHEN guess <= 0 OR excluded.guess <= 0 THEN -1 ELSE MAX(times, excluded.times) END,
       last_at = MAX(last_at, excluded.last_at), times = MAX(times, excluded.times), first_journey = COALESCE(first_journey, excluded.first_journey),
       synced = CASE WHEN synced = 1 AND excluded.synced = 1 THEN 1 ELSE 0 END`, to, from);
  await db.runAsync(`DELETE FROM explored WHERE user_id = ? AND (${which})`, from);
}

/** Recorded on this phone. A family's copies never say by which trip. */
const HERE = 'first_journey IS NOT NULL';
/**
 * For somebody who has used this phone themselves: all that isn't known to be a copy. A copy has no date (0), nothing to
 * send and doesn't say by which trip. (Before 30 December copies had dates: of those it can't be told, so they are kept, unseen.)
 */
const THEIRS = `first_at <> 0 OR synced <> 1 OR ${HERE}`;

/** Everybody's but this account's. Inside a transaction, and before anything of another account's is taken away. */
export async function setAside(db: SQLiteDatabase, user: string) {
  for (let last = ''; ;) {
    const who = (await db.getFirstAsync<{ id: string | null }>('SELECT MIN(user_id) AS id FROM explored WHERE user_id > ?', last))?.id;
    if (who == null) return;
    last = who;
    if (who === user || who === 'local' || who.startsWith(AWAY)) continue;
    const used = await db.getFirstAsync(
      `SELECT 1 AS yes WHERE EXISTS (SELECT 1 FROM kv WHERE k = ?) OR EXISTS (SELECT 1 FROM journeys WHERE user_id = ?)
         OR EXISTS (SELECT 1 FROM discoveries WHERE user_id = ?) OR EXISTS (SELECT 1 FROM place_visits WHERE user_id = ?)`, `restored:${who}`, who, who, who);
    await move(db, who, AWAY + who, used ? THEIRS : HERE);
  }
}

/** This account's own, if any were kept while another was used. Inside a transaction. */
export async function bringBack(db: SQLiteDatabase, user: string) {
  if (await db.getFirstAsync('SELECT 1 AS yes FROM explored WHERE user_id = ? LIMIT 1', AWAY + user)) await move(db, AWAY + user, user);
}

/** The copies of family members' roads on this phone: one member's, or everybody's. Inside a transaction. */
export async function removeFamilyRoads(db: SQLiteDatabase, user: string, member?: string) {
  await setAside(db, user);
  if (member) await db.runAsync('DELETE FROM explored WHERE user_id = ?', member);
  else await db.runAsync(`DELETE FROM explored WHERE user_id NOT IN (?, 'local') AND substr(user_id, 1, ${AWAY.length}) <> ?`, user, AWAY);
}

/** Work on a trip of `owner`'s while `user` is signed in: with the owner's own roads there, and put aside again after. Inside a transaction. */
export async function asOwner(db: SQLiteDatabase, owner: string, user: string, work: () => Promise<void>) {
  if (owner === user || owner === 'local') return work();
  await bringBack(db, owner);
  await work();
  await setAside(db, user);
}
