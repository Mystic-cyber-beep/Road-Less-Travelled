import type { SQLiteDatabase } from 'expo-sqlite';
import { waitToDelete } from '../data/waitingDeletes';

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
 * With the copy online: of a drive that came back, which deletion this phone has heard of (the server's own count of changes to it, never a
 * time: a phone's clock can be wrong), and whether somebody said here since what the drive was for. That answer is for that one deletion.
 * Said before this phone had heard, it isn't an answer to it, and it is asked.
 */
type Heard = Record<string, { rev: number; said: boolean }>;
const heardOf = async (db: SQLiteDatabase, uid: string): Promise<Heard> => { const row = await db.getFirstAsync<{ v: string }>('SELECT v FROM kv WHERE k = ?', SAID + uid); return row ? JSON.parse(row.v) : {}; };
const setHeard = (db: SQLiteDatabase, uid: string, l: Heard) => db.runAsync('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', SAID + uid, JSON.stringify(l));
/** These are deleted there, and held. Those nobody has answered for since have come back. Inside a transaction. */
export async function heardGone(db: SQLiteDatabase, uid: string, gone: { id: string; rev: number }[]): Promise<Set<string>> {
  if (!gone.length) return new Set();
  const l = await heardOf(db, uid), back = gone.filter((g) => !(l[g.id]?.said && l[g.id].rev === g.rev));
  for (const g of back) l[g.id] = { rev: g.rev, said: false };
  if (back.length) { await setHeard(db, uid, l); await setReturned(db, uid, back.map((g) => g.id), true); }
  return new Set(back.map((g) => g.id));
}
/** What was heard of these is over: they are there again. */
export async function forgetHeard(db: SQLiteDatabase, uid: string, over: (id: string) => boolean) {
  const l = await heardOf(db, uid), ids = Object.keys(l).filter(over);
  if (ids.length) { for (const id of ids) delete l[id]; await setHeard(db, uid, l); }
}
/** Somebody says here what a drive was for, also that it has no tag. Inside the transaction that writes it down. */
export async function saidHere(db: SQLiteDatabase, uid: string, id: string) {
  if (!(await returnedDrives(db, uid)).has(id)) return;
  await setReturned(db, uid, [id], false);
  const l = await heardOf(db, uid); if (l[id]) { l[id].said = true; await setHeard(db, uid, l); }
}
/** Before these are deleted here: those that were for work, or not known, are told as that (`held`), also if it was never told before. */
export async function deletedAsHeld(db: SQLiteDatabase, uid: string, id: string | null) {
  const unsure = await unsureDrives(db, uid), back = await returnedDrives(db, uid);
  for (const r of await db.getAllAsync<{ id: string; purpose: string | null }>(`SELECT id, purpose FROM journeys WHERE user_id = ? AND COALESCE(activity, 'drive') <> 'walk'${id ? ' AND id = ?' : ''}`, uid, ...(id ? [id] : [])))
    if (r.purpose === 'work' || back.has(r.id) || (!r.purpose && unsure.has(r.id))) await waitToDelete(db, 'held', r.id, uid);
}
/** Drives whose roads are held because nobody here knows what they were for, the newest first. `away`: deleted there, and only here now, which is said already. */
export async function unsaid(db: SQLiteDatabase, uid: string, away: Set<string>): Promise<string[]> {
  const unsure = await unsureDrives(db, uid), back = await returnedDrives(db, uid);
  if (!(unsure.size + back.size)) return [];
  return (await db.getAllAsync<{ id: string; purpose: string | null; synced: number }>(`SELECT id, purpose, synced FROM journeys j WHERE user_id = ? AND activity = 'drive' AND status = 'complete' AND COALESCE(purpose, '') <> 'work'
    AND EXISTS (SELECT 1 FROM journey_pieces jp JOIN explored e ON e.user_id = j.user_id AND e.piece_id = jp.piece_id WHERE jp.journey_id = j.id AND e.synced = 2) ORDER BY started_at DESC`, uid))
    .filter((r) => (back.has(r.id) || (!r.purpose && unsure.has(r.id))) && !(r.synced === 1 && away.has(r.id))).map((r) => r.id);
}

/** What was brought here before they signed in is theirs now, and so is what isn't known of it. Before the drives are moved, inside that transaction. */
export async function takeLocal(db: SQLiteDatabase, uid: string): Promise<void> {
  const [u, r] = [await unsureDrives(db, 'local'), await returnedDrives(db, 'local')];
  if (u.size) await setUnsure(db, uid, [...(await unsureDrives(db, uid)), ...u]);
  await setReturned(db, uid, [...r], true);
  for (const k of [UNSURE, RETURNED]) await db.runAsync('DELETE FROM kv WHERE k = ?', `${k}local`);
}

/** Somebody here has said what this drive was for. Only for what a person chose, and inside the transaction that writes it down. */
export async function answered(db: SQLiteDatabase, id: string): Promise<void> {
  const j = await db.getFirstAsync<{ user_id: string }>('SELECT user_id FROM journeys WHERE id = ?', id);
  if (!j) return;
  const l = await unsureDrives(db, j.user_id);
  if (l.delete(id)) await setUnsure(db, j.user_id, l);
}
