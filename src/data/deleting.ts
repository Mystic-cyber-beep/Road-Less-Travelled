import * as FileSystem from 'expo-file-system/legacy';
import type { SQLiteDatabase } from 'expo-sqlite';
import { somebodyElses, theirPhotos, wipeOne } from './accountThings';

/**
 * "Delete everything", so that it is true when the app says so. Something else can be half-way through saving when it is
 * pressed; with one shared connection the deletion would land inside that, and be undone with it. So:
 *
 *   1. that it was asked for is written in a small file (which account's things, and when; nothing about them);
 *   2. from then on what had begun before may write nothing, and nothing new begins (db.ts, `alone`);
 *   3. once the other work has ended, everything goes in one transaction of its own, with a mark that THIS request is done;
 *   4. the file is removed, and only then does the app go on, and say it is done.
 *
 * Closed anywhere between, the next opening of the storage does 3 and 4 before anybody is given the storage. As nothing new
 * is written between, all there is then is from before the request. Where that isn't certain, nothing is deleted.
 */
export interface Request { id: string; who: string; at: number; /** the last opening that couldn't look for this file, as it was then */ unsure: string | null }
/** `kv`: the requests that are done, while the file of one may still be there; and an opening that couldn't look. */
const DONE = 'deleting:done', UNSURE = 'deleting:unsure';
const file = () => `${FileSystem.documentDirectory}deleting.json`;
/** The photos, and the originals kept beside them (services/photoMend.ts). */
const folders = () => [`${FileSystem.documentDirectory}photos/`, `${FileSystem.documentDirectory}photos-before/`];
const isRequest = (r: any): r is Request => !!r && typeof r.id === 'string' && r.id.length > 8 && typeof r.who === 'string' && !!r.who && typeof r.at === 'number' && (r.unsure === null || typeof r.unsure === 'string');
const get = async (db: SQLiteDatabase, k: string): Promise<any> => { const r = await db.getFirstAsync<{ v: string }>('SELECT v FROM kv WHERE k = ?', k); try { return JSON.parse(r?.v ?? 'null'); } catch { return null; } };
const put = (db: SQLiteDatabase, k: string, v: unknown) => db.runAsync('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', k, JSON.stringify(v));

let going = false;
/** From the press until it is done. Nobody signs in and no trip starts meanwhile: it would be deleted with the rest. */
export const isDeleting = () => going;
export const setDeleting = (on: boolean) => { going = on; };
export const STILL_DELETING = 'Everything is still being deleted. Try again in a moment.';

/** An opening found a deletion it couldn't be certain of, and left everything as it was: said once (services/bootstrap.ts). */
let left = false;
export const deletionLeft = () => { const l = left; left = false; return l; };

/** This request turned out to be done, or isn't to be done any more, though its file may still be there. */
let over = false;
/** Is a deletion still to be finished? Asked while the storage isn't open: only so that the opening screen doesn't say everything is safe. */
export async function deletionWaiting(): Promise<boolean> {
  try { return !over && (await FileSystem.getInfoAsync(file())).exists && isRequest(JSON.parse(await FileSystem.readAsStringAsync(file()))); } catch { return false; }
}

/** Written down whole, or not at all. `kept`: whether it is finished even if the app is closed now. */
export async function ask(db: SQLiteDatabase, who: string, id: string): Promise<{ request: Request; kept: boolean }> {
  const request: Request = { id, who, at: Date.now(), unsure: await get(db, UNSURE) };
  try {
    await FileSystem.writeAsStringAsync(`${file()}.new`, JSON.stringify(request));
    await FileSystem.moveAsync({ from: `${file()}.new`, to: file() });
    return { request, kept: true };
  } catch { return { request, kept: false }; }
}

/** The photos first: closed in between, the request still says it isn't done. Then all rows and the mark, together. */
export async function carryOut(db: SQLiteDatabase, r: Request) {
  const shared = await somebodyElses(db, r.who), theirs = shared ? await theirPhotos(db, r.who) : '';
  for (const dir of folders()) {
    if (!shared) { await FileSystem.deleteAsync(dir, { idempotent: true }).catch(() => {}); continue; }
    // only their own, if somebody else's are here too
    for (const f of await FileSystem.readDirectoryAsync(dir).catch(() => [] as string[])) if (!theirs.includes(f) && !theirs.includes(f.replace(/^on-/, ''))) await FileSystem.deleteAsync(dir + f, { idempotent: true }).catch(() => {});
  }
  await db.withTransactionAsync(async () => {
    const done: string[] = (await get(db, DONE)) ?? [];
    if (done.includes(r.id)) return; // another opening, slower or quicker, has done it: what is here now is new
    // asked again here, where nobody can come in between: one person's deletion never takes another's
    if (await somebodyElses(db, r.who)) await wipeOne(db, r.who); else await wipeAll(db);
    await put(db, DONE, [...done, r.id].slice(-20));
  });
}
const gone = async () => { await FileSystem.deleteAsync(file(), { idempotent: true }); return !(await FileSystem.getInfoAsync(file())).exists; };
/** The file goes once it is done. If it can't, the mark stays, and it is never done twice. */
export async function finished(db: SQLiteDatabase) {
  try { if (await gone()) await db.runAsync('DELETE FROM kv WHERE k = ?', DONE); } catch {}
}
/** It failed, and that is what the person is told: then it mustn't happen later by itself. False if that can't be made certain. */
export async function takeBack(db: SQLiteDatabase, r: Request): Promise<boolean> {
  try { if (await gone()) return true; } catch {}
  try { await put(db, DONE, [...((await get(db, DONE)) ?? []), r.id].slice(-20)); return true; } catch { return false; }
}

/** The storage has just been opened, and nobody has been given it: a deletion that was cut off is finished now. An error here keeps it closed. */
export function finishAsked(db: SQLiteDatabase, newId: () => string): Promise<void> {
  // an opening that was given up on (retryOpening) may still be at it: one after the other, or the slower one would take photos made since
  return (turn = turn.then(() => finishNow(db, newId), () => finishNow(db, newId)));
}
let turn: Promise<void> = Promise.resolve();
async function finishNow(db: SQLiteDatabase, newId: () => string) {
  let r: unknown = null;
  try {
    if (!(await FileSystem.getInfoAsync(file())).exists) return;
    r = JSON.parse(await FileSystem.readAsStringAsync(file()));
  } catch (e) {
    // it can't be known. What is recorded from here on must never go with it, whenever the file can be read again
    if ((e as Error)?.name !== 'SyntaxError') { await put(db, UNSURE, newId()).catch(() => {}); return; }
  }
  if (isRequest(r) && !((await get(db, DONE)) ?? []).includes(r.id)) {
    const since = (await get(db, UNSURE)) !== r.unsure || !!(await db.getFirstAsync('SELECT 1 AS yes FROM journeys WHERE started_at > ? LIMIT 1', r.at));
    if (since) { left = over = true; await takeBack(db, r); return; } // the app has been used since: nothing goes that wasn't asked for
    await carryOut(db, r);
  }
  over = true;
  await finished(db);
}

const has = async (db: SQLiteDatabase, table: string) => !!(await db.getFirstAsync("SELECT 1 AS yes FROM sqlite_master WHERE type = 'table' AND name = ?", table));
/** All personal data, on a phone only one person has used. Maps kept for reception stay. */
export async function wipeAll(db: SQLiteDatabase) {
  for (const t of ['journeys', 'points', 'journey_pieces', 'explored', 'members', 'discoveries', 'place_visits', 'pending_deletes', 'challenges', 'place_stops']) await db.runAsync(`DELETE FROM ${t}`);
  await db.runAsync("DELETE FROM kv WHERE k NOT IN ('theme')");
  // My Pins and trip stories are made on first use (services/pins.ts, tripStories.ts): not there on every phone
  for (const t of ['board_pins', 'board_days', 'pins', 'pin_boards', 'trip_media', 'trip_events', 'trip_stories']) if (await has(db, t)) await db.runAsync(`DELETE FROM ${t}`);
}
