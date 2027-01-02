import * as FileSystem from 'expo-file-system/legacy';
import type { SQLiteDatabase } from 'expo-sqlite';
import { bounded } from '../core/bounded';
import { photosNamed, somebodyElses, wipeOne } from './accountThings';

/**
 * "Delete everything", so that it is true when the app says so. Something else can be half-way through saving when it is
 * pressed; with one shared connection the deletion would land inside that, and be undone with it. So:
 *
 *   1. that it was asked for is written in a small file (which account's things, and when; nothing about them);
 *   2. from then on what had begun before may write nothing, and nothing new begins (db.ts, `alone`);
 *   3. once the other work has ended, every row goes in one transaction of its own, with a mark that THIS request is done and
 *      a list of the photos that are to go: whose they were can't be asked afterwards. If this fails, the photos are all there;
 *   4. the file is removed. The rows are gone, so whoever uses the phone next must not be told that they asked for a deletion;
 *   5. the photos on the list go. One the phone won't let go of stays on it, the person is told, and every opening tries again.
 *      Only when none is left does the app say it is done.
 *
 * Closed anywhere between, the next opening of the storage does the rest before anybody is given the storage. As nothing new
 * is written between, all there is then is from before the request. Where that isn't certain, nothing is deleted.
 */
export interface Request { id: string; who: string; at: number; /** the last opening that couldn't look for this file, as it was then */ unsure: string | null }
/** `kv`: the requests whose rows are gone, while the file of one may still be there; an opening that couldn't look; and the photos still to go. */
const DONE = 'deleting:done', UNSURE = 'deleting:unsure', PHOTOS = 'deleting:photos';
/** `unread`: a folder couldn't be looked into, so not all of the names are known. */
interface Photos { files: string[]; unread: boolean }
const file = () => `${FileSystem.documentDirectory}deleting.json`;
/** The photos, and the originals kept beside them (services/photoMend.ts). */
const FOLDERS = ['photos/', 'photos-before/'], at = (f: string) => `${FileSystem.documentDirectory}${f}`;
/** The phone's own answer about a file, waited for this long: one that never comes mustn't keep somebody out of the app. */
const LOOK_MS = 2000;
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

/** All rows, the mark and the list of photos together; then the file; then the photos. How many of those are still there: only with none is it done. An error: nothing at all has gone. */
export async function carryOut(db: SQLiteDatabase, r: Request): Promise<number> {
  const mine = await takeRows(db, r);
  await finished(db);
  return takePhotos(db, mine, 20_000);
}
/** False: it was done before, by another opening, slower or quicker, and what is here now is new. */
async function takeRows(db: SQLiteDatabase, r: Request): Promise<boolean> {
  const here = await photosHere();
  let mine = false;
  await db.withTransactionAsync(async () => {
    const done: string[] = (await get(db, DONE)) ?? [], before: Photos | null = await get(db, PHOTOS);
    mine = !done.includes(r.id);
    if (!mine) return;
    // asked again here, where nobody can come in between: one person's deletion never takes another's
    if (await somebodyElses(db, r.who)) await wipeOne(db, r.who); else await wipeAll(db);
    // what is left now is other people's: so are the photos it names
    const named = await photosNamed(db, here.files), files = [...new Set([...(before?.files ?? []), ...here.files.filter((f) => !named.has(f))])], unread = here.unread || !!before?.unread;
    if (files.length || unread) await put(db, PHOTOS, { files, unread } as Photos);
    await put(db, DONE, [...done, r.id].slice(-20));
  });
  return mine;
}
async function photosHere(): Promise<Photos> {
  const all = await Promise.all(FOLDERS.map(async (dir) => {
    const r = await bounded(async () => ((await FileSystem.getInfoAsync(at(dir))).exists ? FileSystem.readDirectoryAsync(at(dir)) : []), LOOK_MS);
    return r.state === 'done' ? r.value.map((f) => dir + f) : null;
  }));
  return { files: all.flatMap((x) => x ?? []), unread: all.includes(null) };
}
/**
 * The photos on the list, and never one that something in the storage names by now: whoever uses the app since keeps theirs, and
 * so does a photo brought back from an export. `fresh`: the rows went a moment ago and nobody has had the storage since, so one
 * that came just before them, or couldn't be seen, goes too. How many are still there. It never fails: the rows are gone.
 */
async function takePhotos(db: SQLiteDatabase, fresh: boolean, ms: number): Promise<number> {
  let list: Photos | null = null;
  try {
    const end = Date.now() + ms;
    list = await get(db, PHOTOS);
    if (!list && !fresh) return 0;
    const all = fresh || !!list?.unread, listed = new Set(list?.files), here = await photosHere(), named = await photosNamed(db, here.files);
    const go = here.files.filter((f) => !named.has(f) && (all || listed.has(f)));
    // one by one, never the folder: a phone that did that late would take what has been put there since
    for (const f of go) if (Date.now() > end || (await bounded(() => FileSystem.deleteAsync(at(f), { idempotent: true }), LOOK_MS)).state === 'late') break;
    const now = go.length ? await photosHere() : here, files = now.files.filter((f) => go.includes(f));
    if (!files.length && !now.unread) { if (list) await db.runAsync('DELETE FROM kv WHERE k = ?', PHOTOS); return 0; }
    await put(db, PHOTOS, { files: now.unread ? [...new Set([...listed, ...go])] : files, unread: now.unread } as Photos);
    return Math.max(1, files.length);
  } catch { return Math.max(1, list?.files.length ?? 0); } // the list is still there: next time
}
/** The last of the photos a person was told were still there went at this opening: said once (services/bootstrap.ts). */
let lastGone = false;
export const photosGone = () => { const l = lastGone; lastGone = false; return l; };

const gone = async () => { const r = await bounded(async () => { await FileSystem.deleteAsync(file(), { idempotent: true }); return !(await FileSystem.getInfoAsync(file())).exists; }, LOOK_MS); return r.state === 'done' && r.value; };
/** The file goes once the rows are gone. If it can't, the mark stays, and it is never done twice. */
async function finished(db: SQLiteDatabase) {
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
  // a time limit: a phone that never answers would keep the app shut, and "Try again" would only wait behind this
  const look = await bounded(async () => ((await FileSystem.getInfoAsync(file())).exists ? FileSystem.readAsStringAsync(file()) : null), LOOK_MS);
  // it can't be known. What is recorded from here on must never go with it, whenever the file can be read again
  if (look.state !== 'done') await put(db, UNSURE, newId()).catch(() => {});
  const text = look.state === 'done' ? look.value : null;
  let r: unknown = null, fresh = false;
  try { r = JSON.parse(text ?? 'null'); } catch {} // half a file: nothing was asked for
  if (isRequest(r) && !((await get(db, DONE)) ?? []).includes(r.id)) {
    const since = (await get(db, UNSURE)) !== r.unsure || !!(await db.getFirstAsync('SELECT 1 AS yes FROM journeys WHERE started_at > ? LIMIT 1', r.at));
    if (since) { left = true; await takeBack(db, r); } // the app has been used since: nothing goes that wasn't asked for
    else fresh = await takeRows(db, r);
  }
  if (text !== null) { over = true; await finished(db); } // before the photos: they have a list of their own
  const waiting = !fresh && !!(await get(db, PHOTOS)), some = await takePhotos(db, fresh, 5000);
  if (waiting && !some) lastGone = true;
}

const has = async (db: SQLiteDatabase, table: string) => !!(await db.getFirstAsync("SELECT 1 AS yes FROM sqlite_master WHERE type = 'table' AND name = ?", table));
/** All personal data, on a phone only one person has used. Maps kept for reception stay. */
export async function wipeAll(db: SQLiteDatabase) {
  for (const t of ['journeys', 'points', 'journey_pieces', 'explored', 'members', 'discoveries', 'place_visits', 'pending_deletes', 'challenges', 'place_stops', 'kept_online']) await db.runAsync(`DELETE FROM ${t}`);
  await db.runAsync("DELETE FROM kv WHERE k NOT IN ('theme', 'steps:now')");
  // My Pins and trip stories are made on first use (services/pins.ts, tripStories.ts): not there on every phone
  for (const t of ['board_pins', 'board_days', 'pins', 'pin_boards', 'trip_media', 'trip_events', 'trip_stories', 'trip_stays', 'trip_people', 'trip_ideas']) if (await has(db, t)) await db.runAsync(`DELETE FROM ${t}`);
}
