import type { SQLiteDatabase } from 'expo-sqlite';

/**
 * What was deleted here and the backup hasn't been told yet (`pending_deletes`), each with the accounts it was deleted
 * under: roads have the same id for everybody, so one account's deletion must never be sent for another. `owners` is a
 * list, `|one|two|`, because both can have the same road waiting on one phone. Empty: nobody is known to own it (from
 * before this was kept, with nobody signed in): it is held, never sent. 'local' is somebody who hasn't signed in yet,
 * and becomes their account with the rest of what they have (cloud.ts, adoptUser).
 */
/** 'all': every trip the backup had by a moment of the server's own clock, which is its id. By no phone's clock: one that is wrong could take a later trip. */
/** 'kept_all': the same moment, for what is kept of them by services/keepOnline.ts. */
/** 'held': no deletion of its own. This deleted drive was for work, or nobody knew: told with its deletion (services/keepOnline.ts, forgetDrives). */
export type Kind = 'piece' | 'journey' | 'discovery' | 'photo' | 'all' | 'kept_all' | 'held';
const A_FEW = 200;
const marks = (l: unknown[]) => l.map(() => '?').join(',');
const chunks = <T>(l: T[]) => Array.from({ length: Math.ceil(l.length / A_FEW) }, (_, i) => l.slice(i * A_FEW, (i + 1) * A_FEW));

/** A photo's own address begins with the account whose folder it is in, so for those `user` isn't asked for. */
export async function waitToDelete(db: SQLiteDatabase, kind: 'photo', id: string): Promise<void>;
export async function waitToDelete(db: SQLiteDatabase, kind: Exclude<Kind, 'photo'>, id: string, user: string): Promise<void>;
export async function waitToDelete(db: SQLiteDatabase, kind: Kind, id: string, user = id.split('/')[0]) {
  await db.runAsync(
    `INSERT INTO pending_deletes (kind, id, owners) VALUES (?, ?, '|' || ? || '|')
     ON CONFLICT(kind, id) DO UPDATE SET owners = COALESCE(owners, '|') || ? || '|' WHERE instr(COALESCE(owners, ''), '|' || ? || '|') = 0`, kind, id, user, user, user);
}

export const waitingFor = async (db: SQLiteDatabase, kind: Kind, user: string): Promise<string[]> =>
  (await db.getAllAsync<{ id: string }>("SELECT id FROM pending_deletes WHERE kind = ? AND instr(owners, '|' || ? || '|') > 0", kind, user)).map((r) => r.id);

/** Told, or not wanted any more: off this account's list, and only this one's. */
export async function stopWaiting(db: SQLiteDatabase, kind: Kind, ids: string[], user: string) {
  for (const some of chunks(ids)) {
    await db.runAsync(`UPDATE pending_deletes SET owners = replace(owners, '|' || ? || '|', '|') WHERE kind = ? AND id IN (${marks(some)})`, user, kind, ...some);
    await db.runAsync(`DELETE FROM pending_deletes WHERE owners = '|' AND kind = ? AND id IN (${marks(some)})`, kind, ...some);
  }
}

/** Roads one of this account's trips here has, or that are lit here again: their deletion is over. Done before every sending and every restore. */
export async function keepNeededRoads(db: SQLiteDatabase, user: string) {
  for (const some of chunks(await waitingFor(db, 'piece', user))) {
    const needed = await db.getAllAsync<{ id: string }>(
      `SELECT piece_id AS id FROM explored WHERE user_id = ? AND piece_id IN (${marks(some)})
       UNION SELECT jp.piece_id FROM journey_pieces jp JOIN journeys j ON j.id = jp.journey_id WHERE j.user_id = ? AND jp.piece_id IN (${marks(some)})`, user, ...some, user, ...some);
    await stopWaiting(db, 'piece', needed.map((r) => r.id), user);
  }
}

/** The photos in the backup that a trip or a place still here shows. */
export async function photosInUse(db: SQLiteDatabase): Promise<Set<string>> {
  const out = new Set<string>();
  for (const t of ['journeys', 'discoveries']) for (const r of await db.getAllAsync<{ photos: string }>(`SELECT photos FROM ${t} WHERE photos LIKE '%"remote"%'`)) {
    try { for (const p of JSON.parse(r.photos)) if (p?.remote) out.add(p.remote); } catch {}
  }
  return out;
}

/** What somebody deleted before signing in is their account's from now on. */
export async function adoptWaiting(db: SQLiteDatabase, user: string) {
  await db.runAsync(
    `UPDATE pending_deletes SET owners = replace(owners, '|local|', CASE WHEN instr(owners, '|' || ? || '|') > 0 THEN '|' ELSE '|' || ? || '|' END) WHERE instr(owners, '|local|') > 0`, user, user);
}
