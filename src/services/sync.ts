import * as FileSystem from 'expo-file-system/legacy';
import { KEEP_ONLINE } from '../config/release';
import { countOnlyHere } from './onlyHere';
import { forget, mendOnline } from './photoMend';
import { fileName, heldPhotos, holdPhoto, letGo, readyForBackup } from './photoSafety';
import { bounded } from '../core/bounded';
import { getDb, kvGet, kvSet, inTransaction } from '../data/db';
import { SHARED } from '../data/whose';
import { bringBack, removeFamilyRoads, setAside } from '../data/otherAccounts';
import { keepNeededRoads, photosInUse, stopWaiting, waitToDelete, waitingFor } from '../data/waitingDeletes';
import { onForget } from '../state/forget';
import { Away, BackupSummary, Member, bumpData, setCloud, store } from '../state/store';
import { NO_FAMILY, cloud, currentUserId, hasLeft, loadFamily, metServer, pushProfile, signInKept } from './cloud';
import { isWorkOnly, piecePurposes } from '../core/purpose';
import { returnedDrives, setUnsure, unsaid, unsureDrives } from './unsureDrives';

/**
 * Two-way sync between the phone's database and the cloud:
 *  push: your new explored pieces, journeys, discoveries (+ photos), deletions
 *  pull: on a new phone, everything of yours (restore); always, family members' shared roads
 * Each step is idempotent, so a lost connection mid-sync just resumes next time.
 */
/** Walks, notes, trip photos, pins and trips, online too: null while it is switched off (config/release.ts KEEP_ONLINE). */
const online = KEEP_ONLINE ? require('./keepOnline') as typeof import('./keepOnline') : null;
let syncing: Promise<void> | null = null;
let again: Promise<void> | null = null;
let held = 0; // backups wait: the account is being deleted
const mayGoOn = () => { if (held) throw new Error('The backup is waiting.'); };
/** Does something with no backup running: one that is stops at its next step and is waited for, and none starts. If it fails, the backup carries on after it. */
export async function withoutBackup<T>(f: () => Promise<T>): Promise<T> {
  held++;
  let done = false;
  try {
    while (syncing) await syncing.catch(() => {});
    const r = await f();
    done = true;
    return r;
  } finally { held--; if (!done && !held) requestBackup(); }
}

/**
 * What the cloud backup can hold. The journal fields (purpose, notes, wishlist, walking, trip
 * photos) and per-road privacy arrive with an additive migration (supabase/migrations) that
 * the owner applies; until then they stay on the phone and work-only roads are held back.
 */
let caps: { journal: boolean } | null = null;
export async function cloudCaps(): Promise<{ journal: boolean }> {
  if (caps) return caps;
  const sb = (await cloud())!;
  const { error } = await sb.from('explored_pieces').select('private').limit(1);
  // only the server saying it has no such column is a no. A lost or refused question says nothing, and nobody acts on it
  if (error && !['42703', 'PGRST204'].includes(error.code)) throw error;
  caps = { journal: !error };
  await kvSet('backup:journal', caps.journal).catch(() => {}); // for what the pages say before the next backup
  return caps;
}
/** for tests: the server changed */
export function resetCloudCaps() { caps = null; }

/**
 * What `synced` means: 0 to send, 3 being sent, 1 on the server, 2 deliberately kept on this phone.
 * Every edit puts a record back to 0, so one changed while its old copy was on the way (slow
 * reception, a drive finishing) isn't mistaken for backed up: only a 3 becomes a 1.
 */
const TABLES = ['explored', 'journeys', 'discoveries', 'place_visits'] as const;
async function releaseUnsent(uid: string) {
  const db = await getDb();
  for (const t of TABLES) await db.runAsync(`UPDATE ${t} SET synced = 0 WHERE user_id = ? AND synced = 3`, uid);
}

/** The server read this record and won't take it (as opposed to no reception, or a busy server). */
function refused(e: any): boolean {
  return /^2[23]/.test(String(e?.code ?? '')) || ['400', '413', '415', '422'].includes(String(e?.statusCode ?? ''));
}

/** Runs each in turn. One the server refuses doesn't hold up the rest; anything else stops here. */
async function eachOne<T>(items: readonly T[], send: (item: T) => Promise<void>) {
  let first: unknown = null;
  for (const item of items) {
    try { await send(item); } catch (e) {
      if (!refused(e)) throw e;
      first ??= e;
    }
  }
  if (first) throw first;
}

/** After a failure, try again by itself: soon, then less and less often. */
export const RETRY_MINUTES = [1, 5, 15, 60];
let failures = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
function retryLater() {
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = setTimeout(() => { retryTimer = null; fullSync().catch(() => {}); }, RETRY_MINUTES[Math.min(failures++, RETRY_MINUTES.length - 1)] * 60_000);
  (retryTimer as any)?.unref?.();
}
function stopRetrying() {
  failures = 0;
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
}

/**
 * After asking the server, and before believing the answer: is it still them? Asked as somebody else, the server finds nothing
 * of theirs and doesn't say why: a deletion would be ticked off that was never made, and nothing restored called everything.
 */
async function stillThem(uid: string) {
  if ((await currentUserId()) !== uid) throw new Error('The account was changed during the backup. It carries on when you’re signed in again.');
}

const iso = (ms: number | null | undefined) => (ms == null ? null : new Date(ms).toISOString());
const ms = (s: string | null) => (s ? Date.parse(s) : null);

/** A backup that is running has finished, or given up. It never fails. */
export const backupDone = async () => { await syncing; };

/**
 * "Want to go", said in a field every server has: in the millionths of a second of its day, which a phone never gives (it counts
 * thousandths) and the server keeps. Anything older reads an ordinary day there, as it always did. The mark itself needs the
 * journal migration, and without either a place somebody only wants to go to came back on a new phone as one they had been to.
 */
const notYet = (t: number) => new Date(t).toISOString().replace('Z', '777Z');
export const wanted = (d: { wish?: boolean | null; visited_at: string }) => !!d.wish || /\.\d{3}777(?!\d)/.test(d.visited_at);
/** Places sent before that, put right once. Only a copy that is still the one this phone sent: another phone may have marked it been since. */
async function mendWanted(uid: string) {
  const KEY = `wishMended:${uid}`;
  if (await kvGet<boolean>(KEY, false)) return;
  const sb = (await cloud())!, db = await getDb(), { journal } = await cloudCaps();
  for (const r of await db.getAllAsync<any>('SELECT id, updated_at, visited_at FROM discoveries WHERE user_id = ? AND wish = 1 AND synced = 1', uid)) {
    const { error } = await sb.from('discoveries').update(journal ? { wish: true } : { visited_at: notYet(r.visited_at) }).eq('id', r.id).eq('user_id', uid).eq('updated_at', iso(r.updated_at)!);
    if (error) throw error;
  }
  await stillThem(uid);
  await kvSet(KEY, true);
}

export function fullSync(opts: { restore?: boolean; /** somebody asked: photos that couldn't be sent are tried again too */ asked?: boolean } = {}): Promise<void> {
  if (held) return Promise.resolve();
  // a change made while a sync is running may have missed its upload step: go round once more
  if (syncing) {
    const round = () => { again = null; return fullSync(opts); };
    if (!again) again = syncing.then(round, round);
    return again;
  }
  const job: Promise<void> = (async () => {
    const sb = await cloud();
    const uid = await currentUserId();
    if (!sb || !uid) {
      // the sign-in has run out and can't be renewed without reception: again by itself, soon. Signed out, there is nothing to try for
      if (sb && (await signInKept())) retryLater(); else stopRetrying();
      return;
    }
    if (store.get().me.id !== uid) { stopRetrying(); return; } // signing in isn't finished: this phone isn't theirs yet
    setCloud({ syncing: true, error: null });
    caps = null; // the server may have been upgraded since the last sync
    try {
      const db = await getDb();
      await inTransaction(() => bringBack(db, uid)); // a backup of another account's can have been running as this one came back
      await pushProfile();
      await deleteAllSent(uid); // before a restore, which would bring them back
      const restored = await kvGet<boolean>(`restored:${uid}`, false);
      if (opts.restore || !restored) {
        // closed halfway, the next backup asks for all of it again
        await db.runAsync('DELETE FROM kv WHERE k = ?', `restored:${uid}`);
        await restoreOwn(uid);
        await kvSet(`restored:${uid}`, true);
      }
      await releaseUnsent(uid);
      await tryPhotosAgain(uid, !!opts.asked);
      await eachOne([mendPhotos, pushDeletes, ...(online ? [(me: string) => online.beforeRoads(me, mayGoOn)] : []), (me: string) => lookAway(me).catch(() => {}) /* never in the way of a backup */, sendAgain, pushExplored, pushJourneys, pushDiscoveries, pushPlaces, ...(online ? [(me: string) => online.keepOnline(me, opts, mayGoOn)] : [])], (step) => { mayGoOn(); return step(uid); });
      mayGoOn();
      await loadFamily();
      await pullFamily(uid);
      if (online) await online.keepPhotos(uid, mayGoOn);
      setCloud({ backup: await backupSummary(uid) });
      const now = Date.now();
      await kvSet('lastSync', now);
      setCloud({ lastSync: now });
      stopRetrying();
      bumpData();
    } catch (e: any) {
      if (held) return; // told to wait: nothing went wrong
      // changed over or signed out: nothing to tell whoever is here now, and their own backup begins as they sign in
      const now = await currentUserId().catch(() => null);
      if (now !== uid && (now || !store.get().cloud.signedIn)) return;
      setCloud({ error: e?.message ?? String(e) });
      retryLater();
    } finally {
      setCloud({ syncing: false });
      // signed out meanwhile: what it still fetched of the family goes again
      if (!store.get().cloud.signedIn) { store.set((s) => ({ members: [], cloud: { ...s.cloud, ...NO_FAMILY } })); await bounded(hasLeft, 2000); }
    }
  })().finally(() => { syncing = null; }); // however it ended, nobody signed in too: left set, the next backup would wait for this one for ever, and the whole app with it
  syncing = job;
  return job;
}

/** Counts of your own data on this phone, and how much has not reached the server yet. */
export async function backupSummary(uid: string): Promise<BackupSummary> {
  const db = await getDb();
  const one = async (sql: string, ...args: any[]) => (await db.getFirstAsync<{ n: number }>(sql, ...args))?.n ?? 0;
  const mine = [uid, 'local'];
  const journeys = await one("SELECT COUNT(*) n FROM journeys WHERE user_id IN (?, ?) AND status = 'complete'", ...mine);
  const roads = await one('SELECT COUNT(*) n FROM explored WHERE user_id IN (?, ?)', ...mine);
  const discoveries = await one('SELECT COUNT(*) n FROM discoveries WHERE user_id IN (?, ?)', ...mine);
  const journal = caps?.journal ?? await kvGet<boolean>('backup:journal', false); // not known yet: nothing is promised
  const held = await heldPhotos(), counted = new Set<string>(), saved = new Set<string>();
  let photos = 0, photosWaiting = 0, stuck = 0, onlyHere = 0;
  for (const table of ['discoveries', 'journeys'] as const) for (const r of await db.getAllAsync<{ photos: string | null }>(`SELECT photos FROM ${table} WHERE user_id IN (?, ?) AND photos IS NOT NULL`, ...mine)) {
    let l: Photo[] = [];
    try { l = JSON.parse(r.photos || '[]'); } catch { /* none it can read */ }
    for (const ph of l) {
      photos++;
      if (ph.local) counted.add(fileName(ph.local));
      if (ph.remote) { if (ph.local && journal && table === 'journeys') saved.add(fileName(ph.local)); continue; }
      if (ph.local && held.has(fileName(ph.local))) stuck++; else if (table === 'journeys' && !journal) onlyHere++; else photosWaiting++;
    }
  }
  const up = online ? await online.keptSummary(uid, journal, saved) : null;
  const kept = await countOnlyHere(new Set([...counted, ...(up?.photos ?? []), ...(up?.stray ?? [])])); photos += kept; onlyHere += kept; // nothing sends these
  const waiting =
    (await one("SELECT COUNT(*) n FROM journeys WHERE (user_id = 'local' OR (user_id = ? AND synced IN (0, 3))) AND status = 'complete'", uid)) +
    (await one("SELECT COUNT(*) n FROM explored WHERE user_id = 'local' OR (user_id = ? AND synced IN (0, 3))", uid)) +
    (await one("SELECT COUNT(*) n FROM discoveries WHERE user_id = 'local' OR (user_id = ? AND synced IN (0, 3))", uid)) +
    photosWaiting;
  // what today's server has no room for (docs: supabase/migrations/20261223), and pins, which no server holds yet
  const own = "FROM journeys WHERE user_id IN (?, ?) AND status = 'complete'";
  const here = {
    walks: await one(`SELECT COUNT(*) n ${own} AND synced = 2`, ...mine),
    notes: journal ? 0 : await one(`SELECT COUNT(*) n ${own} AND synced <> 2 AND (COALESCE(note, '') <> '' OR COALESCE(purpose, '') <> '')`, ...mine),
    pins: await one('SELECT COUNT(*) n FROM pins').catch(() => 0) /* made the first time My Pins is opened */,
  };
  // deleted from the backup by another phone, and still here: said, never called backed up
  const ids = await kvGet<AwayIds>(`away:${uid}`, {}), still = async (t: 'journeys' | 'discoveries') => { const on = new Set((await db.getAllAsync<{ id: string }>(`SELECT id FROM ${t} WHERE user_id = ? AND synced = 1`, uid)).map((r) => r.id)); return (ids[t] ?? []).filter((x) => on.has(x)); };
  const drives = await still('journeys'), places = await still('discoveries'), { trips = [], ...rest } = up?.away ?? {};
  const gone: Away = { walks: 0, pins: 0, boards: 0, other: 0, photos: 0, ...rest, drives: drives.length, places: places.length, notes: trips.filter((x) => !drives.includes(x)).length }, away = Object.values(gone).some(Boolean) ? gone : undefined;
  // roads that stay on this phone until somebody says what the drive was for. Not when they let family see work roads too
  const ask = journal || store.get().purposePrefs.workPrivate === false ? [] : await unsaid(db, uid, new Set(drives)), asks = ask.length ? { unsaid: { n: ask.length, first: ask[0] } } : {};
  if (!up) return { journeys, roads, discoveries, photos, waiting, stuck, onlyHere, kept: here, away, ...asks };
  // walks, notes, trip photos and pins have a place online too: only videos and the profile photo haven't
  const more = [...up.photos].filter((f) => !counted.has(f)), { walks, notes, pins, other } = up.waits;
  return {
    journeys, roads, discoveries, photos: photos + more.length, waiting: waiting + walks + notes + pins + other, stuck: stuck + more.filter((f) => held.has(f)).length, onlyHere: kept, kept: up.stays, away,
    online: { going: up.open ? up.going : 0, coming: up.coming, noRoom: up.noRoom + (up.open ? 0 : up.going), smaller: up.smaller },
    ...asks,
  };
}
type AwayIds = { at?: number; key?: string; journeys?: string[]; discoveries?: string[] };
/**
 * Drives and places this phone has sent, and another has deleted since: this phone keeps them, and then it is the only one that has them.
 * Looked for so the page can say so, and so that its roads aren't sent once more without it. How many there are and when the last one changed is asked each time; which ones, only when that
 * isn't as it was, and once a day.
 */
/** It was changed here, and is there again. */
async function notAway(uid: string, t: 'journeys' | 'discoveries', id: string) { const was = await kvGet<AwayIds>(`away:${uid}`, {}); if (was[t]?.includes(id)) await kvSet(`away:${uid}`, { ...was, [t]: was[t]!.filter((x) => x !== id) }); }
async function lookAway(uid: string) {
  const sb = (await cloud())!, db = await getDb(), was = await kvGet<AwayIds>(`away:${uid}`, {}), out: AwayIds = { at: Date.now(), key: '' }, tables = ['journeys', 'discoveries'] as const;
  for (const t of tables) {
    const { data, count, error } = await sb.from(t).select('updated_at', { count: 'exact' }).eq('user_id', uid).order('updated_at', { ascending: false }).limit(1);
    if (error) throw error;
    out.key += `${count}/${(data?.[0] as any)?.updated_at ?? ''}/${(await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) n FROM ${t} WHERE user_id = ? AND synced = 1`, uid))!.n} `;
  }
  if (out.key === was.key && Date.now() - (was.at ?? 0) < 86_400_000) return;
  for (const t of tables) {
    const mine = (await db.getAllAsync<{ id: string }>(`SELECT id FROM ${t} WHERE user_id = ? AND synced = 1`, uid)).map((r) => r.id);
    const there = new Set(mine.length ? (await fetchAll<{ id: string }>((a, b) => sb.from(t).select('id').eq('user_id', uid).order('id').range(a, b))).map((r) => r.id) : []);
    out[t] = mine.filter((x) => !there.has(x));
  }
  await stillThem(uid);
  await kvSet(`away:${uid}`, out);
}
/** Counted afresh, for the pages that show it: a photo may have been added since the last backup. */
export async function countBackup(): Promise<void> {
  if (!store.get().cloud.signedIn) return;
  setCloud({ backup: await backupSummary(store.get().me.id) });
}

let backupTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Back up soon after something changed (a drive was processed, a discovery saved, a journey
 * deleted). Debounced, so a burst of changes is one backup; does nothing when signed out.
 * If offline, the next backup runs when reception returns or the app is next opened.
 */
export function requestBackup(delayMs = 5000) {
  if (!store.get().cloud.signedIn) return;
  if (backupTimer) clearTimeout(backupTimer);
  backupTimer = setTimeout(() => {
    backupTimer = null;
    fullSync().catch(() => {});
  }, delayMs);
}

async function pushDeletes(uid: string) {
  const sb = (await cloud())!;
  const db = await getDb();
  // trips first: the roads that go are then those no trip left in the backup has
  for (const [kind, table] of [['journey', 'journeys'], ['discovery', 'discoveries']] as const) {
    const all = await waitingFor(db, kind, uid);
    for (let i = 0; i < all.length; i += 200) {
      const chunk = all.slice(i, i + 200);
      const here = await db.getAllAsync<{ id: string }>(`SELECT id FROM ${table} WHERE user_id = ? AND id IN (${chunk.map(() => '?').join(',')})`, uid, ...chunk);
      const kept = new Set(here.map((r) => r.id)), ids = chunk.filter((x) => !kept.has(x)); // one that is here again stays there too
      const { error } = ids.length && !(kind === 'journey' && (await online?.forgetDrives(uid, ids, null))) ? await sb.from(table).delete().eq('user_id', uid).in('id', ids) : { error: null };
      if (error) throw error;
      await stillThem(uid);
      await stopWaiting(db, kind, chunk, uid);
    }
  }
  if ((await waitingFor(db, 'piece', uid)).length) {
    const theirs = await roadsOfOtherPhones(uid);
    await stillThem(uid);
    await stopWaiting(db, 'piece', theirs, uid);
    for (;;) {
      await inTransaction(() => keepNeededRoads(db, uid)); // each time: a drive can finish on one of them while others are being sent
      const chunk = (await waitingFor(db, 'piece', uid)).slice(0, 200);
      if (!chunk.length) break;
      const { error } = await sb.from('explored_pieces').delete().eq('user_id', uid).in('piece_id', chunk);
      if (error) throw error;
      await stillThem(uid);
      await stopWaiting(db, 'piece', chunk, uid);
    }
  }
  // photos taken off a trip or a place, or that went with it. One still shown by something here waits until it isn't
  const all = await waitingFor(db, 'photo', uid), used = all.length ? await photosInUse(db) : new Set<string>(), photos = all.filter((x) => !used.has(x));
  for (let i = 0; i < photos.length; i += 200) {
    const chunk = photos.slice(i, i + 200);
    const { error } = await sb.storage.from('photos').remove(chunk);
    if (error) throw error;
    await forget(chunk);
    await stillThem(uid);
    await stopWaiting(db, 'photo', chunk, uid);
  }
}

/**
 * "Delete all journeys": what the backup had by then, from any of their phones, when this one can reach it. Never one sent,
 * changed or put back from a file later, by whichever phone: only what the server itself last wrote before that moment, asked
 * again in the deleting itself. Nor one that is on this phone again. A phone only signed in on since doesn't keep them: they asked
 * for it. (Versions up to 1.0.157 don't say when they change a trip: changed on one of those, it goes with the rest.)
 */
async function deleteAllSent(uid: string) {
  const db = await getDb(), sb = (await cloud())!;
  for (const by of await waitingFor(db, 'all', uid)) {
    const { journal } = await cloudCaps();
    const here = new Set((await db.getAllAsync<{ id: string }>('SELECT id FROM journeys WHERE user_id = ?', uid)).map((r) => r.id));
    const old = (await fetchAll<{ id: string; photos?: string[] | null }>((a, b) => sb.from('journeys').select(journal ? 'id, photos' : 'id').eq('user_id', uid).lte('updated_at', by).order('id').range(a, b) as any)).filter((r) => !here.has(r.id));
    for (let i = 0; i < old.length; i += 100) {
      const some = old.slice(i, i + 100);
      for (const r of some) for (const p of r.photos ?? []) await waitToDelete(db, 'photo', p); // before: closed after it, nobody would know of them
      const { error } = (await online?.forgetDrives(uid, some.map((r) => r.id), by)) ? { error: null } : await sb.from('journeys').delete().eq('user_id', uid).lte('updated_at', by).in('id', some.map((r) => r.id));
      if (error) throw error;
    }
    // the roads no trip left in the backup has, that aren't lit here, and that no phone has sent again since
    const needed = new Set<string>(), shown: string[] = [], going = new Set(await waitingFor(db, 'journey', uid));
    for (const r of await fetchAll<{ id: string; pieces: string | null; photos?: string[] | null }>((a, b) => sb.from('journeys').select(journal ? 'id, pieces, photos' : 'id, pieces').eq('user_id', uid).order('id').range(a, b) as any)) {
      for (const p of (r.pieces ?? '').split(',')) needed.add(p);
      if (!here.has(r.id) && !going.has(r.id)) shown.push(...(r.photos ?? [])); // changed at that very moment, so it stayed: with its photos
    }
    await stillThem(uid);
    await stopWaiting(db, 'photo', shown, uid);
    const roads = (await fetchAll<{ piece_id: string }>((a, b) => sb.from('explored_pieces').select('piece_id').eq('user_id', uid).lte('updated_at', by).order('piece_id').range(a, b))).map((r) => r.piece_id).filter((x) => !needed.has(x));
    for (let i = 0; i < roads.length; i += 200) {
      const some = roads.slice(i, i + 200);
      const lit = new Set((await db.getAllAsync<{ id: string }>(`SELECT piece_id AS id FROM explored WHERE user_id = ? AND piece_id IN (${some.map(() => '?').join(',')})`, uid, ...some)).map((r) => r.id)), go = some.filter((x) => !lit.has(x));
      const { error } = go.length ? await sb.from('explored_pieces').delete().eq('user_id', uid).lte('updated_at', by).in('piece_id', go) : { error: null };
      if (error) throw error;
    }
    await stillThem(uid);
    await stopWaiting(db, 'all', [by], uid);
  }
}

/** How much this account has deleted here that its backup doesn't know of yet. */
export const deletionsWaiting = async (): Promise<number> =>
  ((await (await getDb()).getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM pending_deletes WHERE instr(owners, '|' || ? || '|') > 0${KEEP_ONLINE ? " AND kind <> 'held'" : " AND kind NOT IN ('kept_all', 'held')"}`, store.get().me.id))?.n ?? 0)
  + (online ? await online.keptDeletions(store.get().me.id) : 0);

/** The roads of trips that are in the backup and not on this phone: recorded on another one since this one was restored. */
async function roadsOfOtherPhones(uid: string): Promise<string[]> {
  const sb = (await cloud())!, db = await getDb(), out = new Set<string>();
  const mine = new Set((await db.getAllAsync<{ id: string }>('SELECT id FROM journeys WHERE user_id = ?', uid)).map((r) => r.id));
  const others = (await fetchAll<{ id: string }>((a, b) => sb.from('journeys').select('id').eq('user_id', uid).order('id').range(a, b))).map((r) => r.id).filter((x) => !mine.has(x));
  for (let i = 0; i < others.length; i += 50) {
    const { data, error } = await sb.from('journeys').select('pieces').eq('user_id', uid).in('id', others.slice(i, i + 50));
    if (error) throw error;
    for (const r of data ?? []) for (const p of ((r as { pieces: string | null }).pieces ?? '').split(',')) if (p) out.add(p);
  }
  return [...out];
}

/**
 * Roads only ever driven on Work trips (while "Keep work roads private" is on). With the
 * journal migration they're backed up marked private, which family can't read; without it
 * they're kept off the server entirely (synced = 2: held back, not lost).
 * `doubt`: no drive here says it wasn't only for work, and of one nobody here knows (services/unsureDrives.ts): family doesn't get it
 * from this phone. One they have already stays as it is.
 */
async function workOnlyPieces(uid: string, among: string[], journal: boolean): Promise<{ work: Set<string>; doubt: Set<string> }> {
  const out = new Set<string>(), doubt = new Set<string>(), db = await getDb(), full = !!online?.ready(uid), open = store.get().purposePrefs.workPrivate === false;
  if (open && !full) return { work: out, doubt };
  const away = new Set(full ? (await kvGet<AwayIds>(`away:${uid}`, {})).journeys ?? [] : []), unsure = journal ? new Set<string>() : await unsureDrives(db, uid), back = full ? await returnedDrives(db, uid) : new Set<string>();
  const rows = await db.getAllAsync<{ piece_id: string; purpose: string | null; id: string; synced: number }>(
    "SELECT jp.piece_id, j.purpose, j.id, j.synced FROM journey_pieces jp JOIN journeys j ON j.id = jp.journey_id WHERE j.user_id = ? AND j.activity = 'drive' AND jp.piece_id IN (" + among.map(() => '?').join(',') + ')', uid, ...among);
  // with the copy online: of a drive another phone deleted there, and no other, its roads went with it: not sent, and taken off if there still
  const there = rows.filter((r) => !(r.synced === 1 && away.has(r.id))), stays = new Set(there.map((r) => r.piece_id));
  for (const r of rows) if (!stays.has(r.piece_id)) out.add(r.piece_id);
  if (open) return { work: out, doubt };
  const unknown = (r: (typeof rows)[number]) => (back.has(r.id) ? r.purpose !== 'work' : !r.purpose && unsure.has(r.id)), known = piecePurposes(there.filter((r) => !unknown(r)));
  for (const r of there) if (unknown(r) && (!known.has(r.piece_id) || isWorkOnly(known.get(r.piece_id)))) (back.has(r.id) ? out : doubt).add(r.piece_id); // one that came back: off, as it was when it was deleted
  for (const [pid, s] of known) if (isWorkOnly(s) && !doubt.has(pid)) out.add(pid);
  for (const pid of out) doubt.delete(pid);
  return { work: out, doubt };
}

/**
 * A drive or a place that was sent, and changed here: another phone may have deleted it since, with its roads and photos. It goes back
 * because it was changed, and a place's photos go again too: what this phone remembers as sent isn't there any more. A drive's roads only
 * with the copy online (services/keepOnline.ts), and held until somebody says what the drive was for: the other phone may have called it work.
 */
async function sendAgain(uid: string) {
  const sb = (await cloud())!, db = await getDb();
  const gone = async (t: 'journeys' | 'discoveries', ids: string[]) => {
    const there = new Set<string>();
    for (let i = 0; i < ids.length; i += 100) {
      const { data, error } = await sb.from(t).select('id').eq('user_id', uid).in('id', ids.slice(i, i + 100));
      if (error) throw error;
      for (const r of data ?? []) there.add(r.id);
    }
    await stillThem(uid);
    return ids.filter((x) => !there.has(x));
  };
  if (online?.ready(uid)) {
    const drives = (await db.getAllAsync<{ id: string }>("SELECT id FROM journeys WHERE user_id = ? AND synced = 0 AND COALESCE(activity, 'drive') <> 'walk'", uid)).map((r) => r.id), left = await gone('journeys', drives);
    await online.cameBack(uid, drives, left);
    for (const id of left) await db.runAsync('UPDATE explored SET synced = 0 WHERE user_id = ? AND synced IN (1, 2) AND piece_id IN (SELECT piece_id FROM journey_pieces WHERE journey_id = ?)', uid, id);
  }
  const places = (await db.getAllAsync<{ id: string; photos: string | null }>('SELECT id, photos FROM discoveries WHERE user_id = ? AND synced = 0', uid)).filter((r) => (r.photos ?? '').includes('"remote"'));
  for (const id of await gone('discoveries', places.map((r) => r.id))) {
    const was = places.find((r) => r.id === id)!.photos!, now = (JSON.parse(was) as Photo[]);
    for (const p of now) if (p.remote && p.local && (await FileSystem.getInfoAsync(p.local)).exists) delete p.remote;
    await db.runAsync('UPDATE discoveries SET photos = ? WHERE id = ? AND photos = ?', JSON.stringify(now), id, was);
  }
}

async function pushExplored(uid: string) {
  const sb = (await cloud())!;
  const db = await getDb();
  const { journal } = await cloudCaps();
  if (journal) await db.runAsync('UPDATE explored SET synced = 0 WHERE user_id = ? AND synced = 2', uid);
  const mark = (ids: string[], from: number, to: number) => db.runAsync(
    `UPDATE explored SET synced = ? WHERE user_id = ? AND synced = ? AND piece_id IN (${ids.map(() => '?').join(',')})`, to, uid, from, ...ids);
  let refusal: unknown = null;

  const asSent = (r: any, work: Set<string>) => ({
    user_id: uid, piece_id: r.piece_id, way_id: r.way_id, seq: r.seq, lon1: r.lon1, lat1: r.lat1, lon2: r.lon2, lat2: r.lat2,
    len: r.len, name: r.name, highway: r.highway, unsealed: !!r.unsealed, first_at: iso(r.first_at), last_at: iso(r.last_at), times: r.times,
    ...(journal ? { private: work.has(r.piece_id) } : {}),
  });

  const theirs = async (rows: { piece_id: string }[], cols: string): Promise<any[]> => {
    const out: any[] = [];
    for (let i = 0; i < rows.length; i += 100) {
      const { data, error } = await sb.from('explored_pieces').select(cols).eq('user_id', uid).in('piece_id', rows.slice(i, i + 100).map((r) => r.piece_id));
      if (error) throw error;
      out.push(...(data ?? []));
    }
    return out;
  };

  /**
   * Tells the backup what these roads' own drives know better than it does. A date only ever moves one way, and so does the count of a
   * road not met there before, checked by the server in the writing itself: sent twice, or with another phone writing at the same
   * moment, nothing is lost. In whole milliseconds, as the server's are: an iPhone's have fractions. False: nothing to tell.
   *
   * Left as they are, for a job of their own:
   *  - the count of a road both of two phones know is written as this phone has it, so the last one to send wins. Better: send only the
   *    difference, on condition that the backup's count is still the one last seen.
   *  - a drive sent, its answer lost, then deleted here before the next backup: that road, not met yet, keeps the larger count, one too many.
   */
  const meet = async (rows: any[], has: any[], work: Set<string>): Promise<boolean> => {
    const at = new Map(has.map((t) => [t.piece_id, t])), tell = new Map<string, { col: string; value: any; only?: 'lt' | 'gt'; ids: string[] }>();
    const add = (id: string, col: string, value: unknown, only?: 'lt' | 'gt') => {
      const k = `${col} ${value} ${only}`;
      if (!tell.has(k)) tell.set(k, { col, value, only, ids: [] });
      tell.get(k)!.ids.push(id);
    };
    for (const r of rows) {
      const t = at.get(r.piece_id);
      if (!t) continue;
      if (journal && !!t.private !== work.has(r.piece_id)) add(r.piece_id, 'private', work.has(r.piece_id));
      if (r.guess > 0) continue; // only worked out: nothing it knows better
      if (r.guess < 0 ? r.times > t.times : r.times !== t.times) add(r.piece_id, 'times', r.times, r.guess < 0 ? 'lt' : undefined);
      if (Math.trunc(r.last_at) > ms(t.last_at)!) add(r.piece_id, 'last_at', iso(r.last_at), 'lt');
      if (r.first_at > 0 && Math.trunc(r.first_at) < ms(t.first_at)!) add(r.piece_id, 'first_at', iso(r.first_at), 'gt');
    }
    // only for work now: the family no longer sees it before it says anything new; and shown again only once all is said
    const turn = (t: { col: string; value: any }) => (t.col !== 'private' ? 1 : t.value ? 0 : 2);
    for (const { col, value, only, ids } of [...tell.values()].sort((a, b) => turn(a) - turn(b))) for (let i = 0; i < ids.length; i += 100) { // few: all the roads of one drive have its times
      const q = sb.from('explored_pieces').update({ [col]: value }).eq('user_id', uid).in('piece_id', ids.slice(i, i + 100));
      const { error } = await (only ? q[only](col, value) : q);
      if (error) throw error;
    }
    return tell.size > 0;
  };

  /**
   * Sends these pieces; if the server refuses the lot, halves them until only the bad one is left out. One it hasn't is added; of one it
   * has, only what this phone knows better is written.
   * Roads whose dates and count were worked out from the trips here: new ones for the backup, but one it has already is left exactly
   * as it is, and what it says is taken back. Driven again since, it is then sent with what is true.
   * Roads driven here that never met the backup (guess -1) meet it here: one it has keeps the earlier first date, the later last one
   * and the larger count. Not the sum: with an answer lost and another phone at it too, nobody could say whose drives are in it already.
   */
  const send = async (rows: any[], work: Set<string>): Promise<void> => {
    if (!rows.length) return;
    const { data: added, error } = await sb.from('explored_pieces').upsert(rows.map((r) => ({ ...asSent(r, work), times: r.guess > 0 ? r.guess : r.times })), { ignoreDuplicates: true }).select('piece_id');
    if (error) {
      if (!refused(error)) throw error;
      if (rows.length === 1) { refusal ??= error; return; }
      await send(rows.slice(0, rows.length >> 1), work);
      return send(rows.slice(rows.length >> 1), work);
    }
    // new to the backup, and said to be: nothing to ask
    const its = new Set((added ?? []).map((r: any) => r.piece_id as string)), fresh = rows.filter((r) => r.guess <= 0 && its.has(r.piece_id)).map((r) => r.piece_id as string);
    if (fresh.length) {
      await stillThem(uid);
      await db.runAsync(`UPDATE explored SET guess = 0, synced = CASE WHEN synced = 3 THEN 1 ELSE synced END WHERE user_id = ? AND guess <= 0 AND piece_id IN (${fresh.map(() => '?').join(',')})`, uid, ...fresh);
      const done = new Set(fresh); rows = rows.filter((r) => !done.has(r.piece_id));
    }
    const known = rows.filter((r) => !r.guess), others = rows.filter((r) => r.guess);
    if (known.length) {
      const has = await theirs(known, `piece_id, times, first_at, last_at${journal ? ', private' : ''}`);
      await meet(known, has, work);
      await stillThem(uid);
      const at = new Map(known.map((r) => [r.piece_id, r]));
      const better = has.filter((t) => { const r = at.get(t.piece_id); return ms(t.last_at)! > r.last_at || !r.first_at || ms(t.first_at)! < Math.trunc(r.first_at); });
      if (better.length) await inTransaction(async () => {
        for (const t of better) await db.runAsync('UPDATE explored SET last_at = MAX(last_at, ?), first_at = CASE WHEN first_at = 0 THEN ? ELSE MIN(first_at, ?) END WHERE user_id = ? AND piece_id = ?', ms(t.last_at), ms(t.first_at), ms(t.first_at), uid, t.piece_id);
      });
      if (has.length) await mark(has.map((t) => t.piece_id), 3, 1);
    }
    if (others.length) {
      let has = await theirs(others, '*');
      if (await meet(others, has, work)) has = await theirs(others, '*');
      await stillThem(uid);
      await insertPieces(uid, has);
      const told = has.filter((r) => !journal || !!r.private === work.has(r.piece_id)).map((r) => r.piece_id as string), other = has.map((r) => r.piece_id as string).filter((x) => !told.includes(x));
      if (told.length) await mark(told, 3, 1);
      if (other.length) await mark(other, 3, 0); // another phone changed it this instant: told again
    }
  };

  // each is sent once, and a few again that changed meanwhile. More than that, and something keeps them from being done
  let rounds = 10 + Math.ceil(((await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) n FROM explored WHERE user_id = ? AND synced = 0', uid))?.n ?? 0) / 500);
  for (;;) {
    // marked as on their way first, then read: whatever changes from here on is sent again
    const next = (await db.getAllAsync<{ piece_id: string }>('SELECT piece_id FROM explored WHERE user_id = ? AND synced = 0 LIMIT 500', uid)).map((r) => r.piece_id);
    if (!next.length || !(await kvGet<boolean>(`restored:${uid}`, false))) break; // asked for whole again meanwhile (roadsAgain.ts): first that, at the next backup
    if (!rounds--) throw new Error('Some of your roads are still waiting to be backed up. It will be tried again soon.');
    await mark(next, 0, 3);
    const rows = await db.getAllAsync<any>(`SELECT * FROM explored WHERE user_id = ? AND synced = 3 AND piece_id IN (${next.map(() => '?').join(',')})`, uid, ...next);
    const { work, doubt } = await workOnlyPieces(uid, next, journal);
    if (journal) for (const x of doubt) work.add(x);
    else if (doubt.size) {
      const on = new Set((await theirs([...doubt].map((piece_id) => ({ piece_id })), 'piece_id')).map((t) => t.piece_id as string)), stay = [...doubt].filter((x) => !on.has(x));
      await stillThem(uid);
      if (stay.length) await mark(stay, 3, 2);
      for (const x of on) doubt.delete(x); // there already: as it is
    }
    const go = journal ? rows : rows.filter((r) => !work.has(r.piece_id) && !doubt.has(r.piece_id));
    await send(go, work);
    // may have been backed up before the trip was tagged Work: take those off the server, once what it knows of them is here
    let held = journal ? [] : rows.filter((r) => work.has(r.piece_id)).map((r) => r.piece_id as string);
    const stays = held.length && online ? await online.ordinaryElsewhere(uid, held) : new Set<string>();
    if (stays.size) { await mark([...stays], 3, 2); held = held.filter((x) => !stays.has(x)); } // another phone drove it for something else
    const has = held.length ? await theirs(held.map((piece_id) => ({ piece_id })), '*') : [], left = new Set(has.map((t) => t.piece_id as string)), when = new Map<string, string[]>();
    if (has.length) { await stillThem(uid); await insertPieces(uid, has); }
    for (const t of has) when.set(t.updated_at, [...(when.get(t.updated_at) ?? []), t.piece_id]);
    for (const [at, ids] of when) for (let i = 0; i < ids.length; i += 100) { // only as it was read: one that another phone has written since stays, and is read again
      const { data, error } = await sb.from('explored_pieces').delete().eq('user_id', uid).eq('updated_at', at).in('piece_id', ids.slice(i, i + 100)).select('piece_id');
      if (error) throw error;
      for (const t of data ?? []) left.delete(t.piece_id);
    }
    if (left.size) { await stillThem(uid); await mark([...left], 3, 0); }
    if (held.length) { await stillThem(uid); await mark(held, 3, 2); }
  }
  if (refusal) throw refusal;
}

/** The words and pictures of a trip that only its owner sees, which any of their phones may have changed. */
interface Words { note: string | null; purpose: string | null; steps: number | null; photos: string[] }
const NOTE_MAX = 4000; // the server's own limit
/**
 * What goes to the backup when it may hold something newer. `was`: what it had when this phone last sent or fetched it. Only what was
 * changed here since takes its place; what is empty here, or as it was, never does. Changed on both: both notes are kept.
 */
export function settleWords(mine: Words, theirs: Words, was: Words | null): Words {
  const one = <K extends 'note' | 'purpose' | 'steps'>(k: K): Words[K] => {
    const m = mine[k] ?? null, t = theirs[k] ?? null, w = was?.[k] ?? null;
    if (m === t || t === null || t === '') return m; // nothing there: an older version of the app may have emptied it
    if (m === null || m === '') return was && t === w ? m : t; // emptied here, and nobody has written since; else never had it
    if (was && t === w) return m;
    if (was && m === w) return t;
    if (k !== 'note') return was ? m : t;
    const a = String(t), b = String(m);
    return (a.includes(b) ? a : b.includes(a) ? b : `${a}\n\n${b}`.length <= NOTE_MAX ? `${a}\n\n${b}` : a) as Words[K];
  };
  return { note: one('note'), purpose: one('purpose'), steps: one('steps'), photos: [...mine.photos, ...theirs.photos.filter((p) => !mine.photos.includes(p) && !was?.photos.includes(p))] };
}
const wordsOf = (r: any): Words => ({ note: r.note ?? null, purpose: r.purpose ?? null, steps: r.steps ?? null, photos: r.photos ?? [] });
const readWords = (s: string | null): Words | null => { try { return s ? JSON.parse(s) : null; } catch { return null; } };
/** What another phone had written is on this one too now, unless it was changed again meanwhile. */
async function takeWords(uid: string, r: any, w: Words) {
  const db = await getDb();
  if (w.note !== (r.note ?? null)) await db.runAsync('UPDATE journeys SET note = ? WHERE id = ? AND note IS ?', w.note, r.id, r.note ?? null);
  if (w.steps !== (r.steps ?? null)) await db.runAsync('UPDATE journeys SET steps = ? WHERE id = ? AND steps IS ?', w.steps, r.id, r.steps ?? null);
  if (w.purpose !== (r.purpose ?? null)) {
    const { changes } = await db.runAsync('UPDATE journeys SET purpose = ? WHERE id = ? AND purpose IS ?', w.purpose, r.id, r.purpose ?? null);
    // its roads may be private to them now, or not any more: looked at again in the next backup, soon
    if (changes) { await db.runAsync('UPDATE explored SET synced = 0 WHERE user_id = ? AND piece_id IN (SELECT piece_id FROM journey_pieces WHERE journey_id = ?)', uid, r.id); requestBackup(); }
  }
  const row = await db.getFirstAsync<{ photos: string | null }>('SELECT photos FROM journeys WHERE id = ?', r.id);
  let l: Photo[] = [];
  try { l = JSON.parse(row?.photos || '[]'); } catch { return; }
  const binned = new Set(await waitingFor(db, 'photo', uid)), more = w.photos.filter((p) => !binned.has(p) && !l.some((x) => x.remote === p));
  if (row && more.length) await db.runAsync('UPDATE journeys SET photos = ? WHERE id = ? AND photos IS ?', JSON.stringify([...l, ...more.map((remote) => ({ remote }))]), r.id, row.photos);
}

async function pushJourneys(uid: string) {
  const sb = (await cloud())!;
  const db = await getDb();
  const { journal } = await cloudCaps();
  if (journal) {
    await db.runAsync("UPDATE journeys SET synced = 0 WHERE user_id = ? AND synced = 2", uid);
    // sent before the server had room for their notes, purposes and photos: once more, with them
    const KEY = `journalSent:${uid}`;
    if (!(await kvGet<boolean>(KEY, false))) {
      await db.runAsync("UPDATE journeys SET synced = 0 WHERE user_id = ? AND synced = 1 AND (COALESCE(note, '') <> '' OR COALESCE(purpose, '') <> '' OR steps IS NOT NULL OR COALESCE(photos, '[]') <> '[]')", uid);
      await stillThem(uid);
      await kvSet(KEY, true);
    }
  }
  const waiting = await db.getAllAsync<{ id: string }>("SELECT id FROM journeys WHERE user_id = ? AND synced = 0 AND status IN ('complete', 'pending')", uid);
  await eachOne(waiting, async ({ id }) => {
    await db.runAsync('UPDATE journeys SET synced = 3 WHERE id = ? AND synced = 0', id);
    const r = await db.getFirstAsync<any>('SELECT * FROM journeys WHERE id = ? AND synced = 3', id);
    if (!r) return; // deleted, or changed again this instant: next time
    if (!journal && r.activity === 'walk') {
      // today's backup can't tell a walk from a drive: walks wait on the phone (synced = 2)
      await db.runAsync('UPDATE journeys SET synced = 2 WHERE id = ? AND synced = 3', r.id);
      return;
    }
    const pieces = await db.getAllAsync<{ piece_id: string }>('SELECT piece_id FROM journey_pieces WHERE journey_id = ?', r.id);
    const photos = journal ? await uploadTripPhotos(uid, r) : null;
    if (!(await db.getFirstAsync('SELECT 1 AS yes FROM journeys WHERE id = ?', r.id))) return; // deleted while its photos were being sent
    const sent = {
      id: r.id, user_id: uid, started_at: iso(r.started_at), ended_at: iso(r.ended_at), role: r.role,
      distance_m: r.distance_m, new_m: r.new_m, repeat_m: r.repeat_m, title: r.title,
      places: r.places ? JSON.parse(r.places) : null, route: r.route ? JSON.parse(r.route) : null,
      pieces: pieces.map((p) => p.piece_id).join(','),
      ...(journal ? { activity: r.activity ?? 'drive' } : {}),
      updated_at: 'now', // the server's own time: sent, changed or put back since a "Delete all journeys" on another phone, it stays
    };
    let data: { updated_at: string } | null = null;
    for (let tries = 5; !data; tries--) {
      if (!tries) throw new Error('A trip was being changed on another phone. It will be tried again soon.');
      // another phone may have written on it since: read first, and written only over what was read
      const { data: there, error: unread } = journal ? await sb.from('journeys').select('note, purpose, steps, photos, updated_at').eq('id', r.id).eq('user_id', uid).maybeSingle() : { data: null, error: null };
      if (unread) throw unread;
      const words = journal ? (there ? settleWords({ ...wordsOf(r), photos: photos! }, wordsOf(there), readWords(r.sent_words)) : { ...wordsOf(r), photos: photos! }) : null;
      const row = { ...sent, ...words };
      const { data: wrote, error } = there ? await sb.from('journeys').update(row).eq('id', r.id).eq('user_id', uid).eq('updated_at', there.updated_at).select('updated_at').maybeSingle()
        : await sb.from('journeys').upsert(row).select('updated_at').single();
      if (error) throw error;
      await stillThem(uid);
      if (!wrote) continue;
      data = wrote;
      if (words) { await takeWords(uid, r, words); await db.runAsync('UPDATE journeys SET sent_words = ? WHERE id = ?', JSON.stringify(words), r.id); }
    }
    await metServer(uid, data.updated_at);
    // pending journeys sync again once processed
    await db.runAsync('UPDATE journeys SET synced = ? WHERE id = ? AND synced = 3', r.status === 'complete' ? 1 : 0, r.id);
    await notAway(uid, 'journeys', r.id);
  });
}

export interface Photo { local?: string; remote?: string; /** stays on this phone: where it was taken couldn't be taken out (photoSafety.ts) */ held?: boolean }

/** Notes which photos are on the server without undoing photos added or removed meanwhile. */
async function rememberUploaded(table: 'journeys' | 'discoveries', id: string, sent: Photo[]) {
  const db = await getDb();
  const at = new Map(sent.filter((p) => p.local && p.remote).map((p) => [p.local, p.remote]));
  const row = await db.getFirstAsync<{ photos: string | null }>(`SELECT photos FROM ${table} WHERE id = ?`, id);
  // deleted while they were being sent: they go from the server too
  if (!row) for (const remote of at.values()) if (remote) await waitToDelete(db, 'photo', remote);
  if (!row || !at.size) return;
  let now: Photo[] = [];
  try { now = JSON.parse(row.photos || '[]'); } catch { return; }
  await db.runAsync(`UPDATE ${table} SET photos = ? WHERE id = ? AND photos IS ?`,
    JSON.stringify(now.map((p) => (!p.remote && p.local && at.has(p.local) ? { ...p, held: undefined, remote: at.get(p.local) } : p))), id, row.photos);
}

/** These are being taken out of the backup, though the account may stay after all: the ones still on this phone count as not sent. */
export async function notBackedUp(uid: string, paths: string[]) {
  const db = await getDb(), gone = new Set(paths);
  await inTransaction(async () => {
    for (const table of ['discoveries', 'journeys']) for (const r of await db.getAllAsync<{ id: string; photos: string }>(`SELECT id, photos FROM ${table} WHERE user_id = ? AND photos LIKE '%"remote"%'`, uid)) {
      let l: Photo[] = [];
      try { l = JSON.parse(r.photos); } catch { continue; }
      if (!l.some((p) => p.local && p.remote && gone.has(p.remote))) continue;
      await db.runAsync(`UPDATE ${table} SET photos = ?, synced = 0 WHERE id = ?`, JSON.stringify(l.map((p) => { if (!p.local || !p.remote || !gone.has(p.remote)) return p; const { remote: _, ...kept } = p; return kept; })), r.id);
    }
  });
}

/**
 * Before photos are taken out of the backup: those this phone hasn't got come to it, so none is lost if that stops halfway. `files`: what
 * the server holds. One that no place or trip of theirs has any more, or that was deleted here, isn't fetched. Throws if one can't come.
 */
export async function bringPhotosHome(uid: string, files: string[]) {
  const sb = (await cloud())!, db = await getDb(), there = new Set(files), { journal } = await cloudCaps();
  const binned = new Set(await waitingFor(db, 'photo', uid));
  for (const table of ['discoveries', ...(journal ? ['journeys'] : [])] as ('discoveries' | 'journeys')[]) {
    const rows = (await fetchAll<any>((a, b) => sb.from(table).select('id, photos').eq('user_id', uid).order('id').range(a, b))).filter((r) => r.photos?.some((p: string) => there.has(p) && !binned.has(p)));
    await stillThem(uid);
    const kept = async (id: string) => (await db.getFirstAsync<{ photos: string | null }>(`SELECT photos FROM ${table} WHERE id = ? AND user_id = ?`, id, uid));
    const gone = new Set(await waitingFor(db, table === 'discoveries' ? 'discovery' : 'journey', uid));
    for (const r of rows) if (!gone.has(r.id) && !(await kept(r.id))) { await restoreOwn(uid); break; } // kept from another phone since: the place or trip itself first
    // and what only this phone's own list says is there
    for (const r of await db.getAllAsync<{ id: string; photos: string }>(`SELECT id, photos FROM ${table} WHERE user_id = ? AND photos LIKE '%"remote"%'`, uid)) {
      try { rows.push({ id: r.id, photos: (JSON.parse(r.photos) as Photo[]).map((p) => p.remote).filter(Boolean) }); } catch { /* none it can read */ }
    }
    for (const r of rows) for (const remote of r.photos as string[]) {
      if (!there.has(remote) || binned.has(remote)) continue;
      const row = await kept(r.id);
      if (!row) break; // deleted here
      let l: Photo[] = [];
      try { l = JSON.parse(row.photos || '[]'); } catch { continue; }
      const has = l.find((p) => p.remote === remote);
      if (has?.local && (await FileSystem.getInfoAsync(has.local)).exists) continue;
      const url = await photoUrl(remote), dir = `${FileSystem.documentDirectory}photos/`, local = `${dir}${r.id}-${remote.split('/').pop()}`;
      if (!url) throw new Error('no photo');
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
      const got = await FileSystem.downloadAsync(url, local);
      if (got.status !== 200) { await FileSystem.deleteAsync(local, { idempotent: true }); throw new Error('no photo'); }
      const next = has ? l.map((p) => (p === has ? { ...p, local } : p)) : [...l, { local, remote }];
      if (!(await db.runAsync(`UPDATE ${table} SET photos = ? WHERE id = ? AND photos IS ?`, JSON.stringify(next), r.id, row.photos)).changes) throw new Error('changed meanwhile');
    }
  }
}

/** Copies already in the backup that say where they were taken: put right only once Kara has said yes (photoMend.ts, off). */
const mendPhotos = (uid: string) => mendOnline(uid, {
  url: photoUrl,
  send: async (path, bytes) => { mayGoOn(); const { error } = await (await cloud())!.storage.from('photos').upload(path, bytes, { contentType: 'image/jpeg', upsert: true }); if (error) throw error; },
}).catch(() => {}); // the backup itself never waits for it

const version = () => { try { return String(require('./buildInfo').appBuildLabel()); } catch { return '?'; } };
/** Photos that never reached the backup get another try with each version of the app, or when somebody taps Back up now. */
async function tryPhotosAgain(uid: string, asked: boolean) {
  const db = await getDb(), now = version(), key = `photos:tried:${uid}`;
  if (!asked && (await kvGet<string | null>(key, null)) === now) return;
  const can = await cloudCaps().catch(() => null);
  if (!can) return; // not known just now: at the next backup, and this one goes on
  for (const table of ['discoveries', ...(can.journal ? ['journeys'] : [])]) for (const r of await db.getAllAsync<{ id: string; photos: string }>(`SELECT id, photos FROM ${table} WHERE user_id = ? AND synced = 1 AND photos LIKE '%"local"%'`, uid)) {
    let l: Photo[] = [];
    try { l = JSON.parse(r.photos); } catch { continue; }
    for (const p of l) if (p.local && !p.remote && (await FileSystem.getInfoAsync(p.local)).exists) { await db.runAsync(`UPDATE ${table} SET synced = 0 WHERE id = ? AND synced = 1`, r.id); break; }
  }
  await kvSet(key, now);
}

/** Trip photos go to your own private folder (<you>/trip-<journey>/): family can't read them. */
async function uploadTripPhotos(uid: string, r: any): Promise<string[]> {
  const sb = (await cloud())!;
  let photos: Photo[] = [];
  try { photos = JSON.parse(r.photos || '[]'); } catch {}
  let changed = false;
  try { for (const ph of photos) {
    if (ph.remote || !ph.local) continue;
    const info = await FileSystem.getInfoAsync(ph.local);
    if (!info.exists) continue;
    const bytes = await readyForBackup(ph.local); // never with where it was taken; null stays on the phone, and Privacy and backup says so
    if (!bytes) { await holdPhoto(fileName(ph.local)); continue; }
    mayGoOn();
    const path = `${uid}/trip-${r.id}/${ph.local.split('/').pop()}`;
    const { error } = await sb.storage.from('photos').upload(path, bytes, { contentType: 'image/jpeg', upsert: true });
    if (error) throw error;
    ph.remote = path; delete ph.held;
    await letGo(fileName(ph.local));
    changed = true;
  } } finally { if (changed) await rememberUploaded('journeys', r.id, photos); } // those that were sent, also when a later one fails
  return photos.map((p) => p.remote).filter(Boolean) as string[];
}

async function pushDiscoveries(uid: string) {
  const sb = (await cloud())!;
  const db = await getDb();
  await mendWanted(uid);
  const waiting = await db.getAllAsync<{ id: string }>('SELECT id FROM discoveries WHERE user_id = ? AND synced = 0', uid);
  await eachOne(waiting, async ({ id }) => {
    await db.runAsync('UPDATE discoveries SET synced = 3 WHERE id = ? AND synced = 0', id);
    const r = await db.getFirstAsync<any>('SELECT * FROM discoveries WHERE id = ? AND synced = 3', id);
    if (!r) return;
    const photos: Photo[] = JSON.parse(r.photos || '[]');
    for (const ph of photos) {
      if (ph.remote || !ph.local) continue;
      const info = await FileSystem.getInfoAsync(ph.local);
      if (!info.exists) continue;
      const bytes = await readyForBackup(ph.local);
      if (!bytes) { await holdPhoto(fileName(ph.local)); continue; }
      mayGoOn();
      const path = `${uid}/${r.id}/${ph.local.split('/').pop()}`;
      const { error } = await sb.storage.from('photos').upload(path, bytes, { contentType: 'image/jpeg', upsert: true });
      if (error) throw error;
      ph.remote = path; delete ph.held;
      await letGo(fileName(ph.local));
    }
    const { journal } = await cloudCaps();
    const { error } = await sb.from('discoveries').upsert({
      id: r.id, user_id: uid, title: r.title, note: r.note, category: r.category, lat: r.lat, lon: r.lon,
      visited_at: r.wish && !journal ? notYet(r.visited_at) : iso(r.visited_at), photos: photos.map((p) => p.remote).filter(Boolean), shared: !!r.shared,
      created_at: iso(r.created_at), updated_at: iso(r.updated_at),
      ...(journal ? { wish: !!r.wish } : {}),
    });
    if (error) throw error;
    await stillThem(uid);
    await rememberUploaded('discoveries', r.id, photos);
    await db.runAsync('UPDATE discoveries SET synced = 1 WHERE id = ? AND synced = 3', r.id);
    await notAway(uid, 'discoveries', r.id);
  });
}

async function pushPlaces(uid: string) {
  const sb = (await cloud())!;
  const db = await getDb();
  await db.runAsync('UPDATE place_visits SET synced = 3 WHERE user_id = ? AND synced = 0', uid);
  const rows = await db.getAllAsync<any>('SELECT * FROM place_visits WHERE user_id = ? AND synced = 3', uid);
  if (!rows.length) return;
  const { error } = await sb.from('place_visits').upsert(rows.map((r) => ({ user_id: uid, place: r.place, state: r.state, first_at: iso(r.first_at) })));
  if (error) throw error;
  await stillThem(uid);
  await db.runAsync('UPDATE place_visits SET synced = 1 WHERE user_id = ? AND synced = 3', uid);
}

async function fetchAll<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build(from, from + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

/** Restore everything of yours from the cloud (new phone / reinstall). Local data is kept. */
async function restoreOwn(uid: string) {
  const sb = (await cloud())!;
  const db = await getDb();
  const pieces = await fetchAll<any>((a, b) => sb.from('explored_pieces').select('*').eq('user_id', uid).order('piece_id').range(a, b));
  const journeys = await fetchAll<any>((a, b) => sb.from('journeys').select('*').eq('user_id', uid).order('started_at').range(a, b));
  await stillThem(uid);
  await inTransaction(async () => {
    const gone = new Set(await waitingFor(db, 'journey', uid)), unsure = await unsureDrives(db, uid);
    for (const j of journeys) {
      if (gone.has(j.id)) continue; // deleted here, and only not from the server yet
      const { changes } = await db.runAsync(
        `INSERT OR IGNORE INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, new_m, repeat_m, title, places, route, updated_at, synced, purpose, note, activity, steps, photos, sent_words)
         VALUES (?, ?, ?, ?, 'complete', ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?)`,
        j.id, uid, ms(j.started_at), ms(j.ended_at), j.role, j.distance_m, j.new_m, j.repeat_m, j.title,
        j.places ? JSON.stringify(j.places) : null, j.route ? JSON.stringify(j.route) : null, Date.now(),
        j.purpose ?? null, j.note ?? null, j.activity ?? 'drive', j.steps ?? null,
        JSON.stringify(((j.photos ?? []) as string[]).map((p) => ({ remote: p }))), 'note' in j ? JSON.stringify(wordsOf(j)) : null,
      );
      if (changes && !('note' in j)) unsure.add(j.id);
      for (const pid of (j.pieces ?? '').split(',').filter(Boolean)) {
        await db.runAsync('INSERT OR IGNORE INTO journey_pieces (journey_id, piece_id) VALUES (?, ?)', j.id, pid);
      }
    }
    await setUnsure(db, uid, unsure);
  });
  await insertPieces(uid, pieces); // after the trips: a road one of them has is lit, also when another trip on it was deleted here
  const discs = await fetchAll<any>((a, b) => sb.from('discoveries').select('*').eq('user_id', uid).range(a, b));
  await stillThem(uid);
  const gone = new Set(await waitingFor(db, 'discovery', uid));
  for (const d of discs) {
    if (gone.has(d.id)) continue;
    await db.runAsync(
      `INSERT OR IGNORE INTO discoveries (id, user_id, title, note, category, lat, lon, visited_at, photos, shared, created_at, updated_at, synced, wish)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      d.id, uid, d.title, d.note, d.category, d.lat, d.lon, ms(d.visited_at), JSON.stringify((d.photos ?? []).map((p: string) => ({ remote: p }))),
      d.shared ? 1 : 0, ms(d.created_at), ms(d.updated_at), wanted(d) ? 1 : 0,
    );
  }
  const places = await fetchAll<any>((a, b) => sb.from('place_visits').select('*').eq('user_id', uid).range(a, b));
  await stillThem(uid);
  for (const p of places) {
    await db.runAsync('INSERT OR IGNORE INTO place_visits (user_id, place, state, first_at, synced) VALUES (?, ?, ?, ?, 1)', uid, p.place, p.state, ms(p.first_at));
  }
}

async function insertPieces(uid: string, rows: any[], held: () => boolean = () => false) {
  const db = await getDb();
  // some at a time: a recording that begins, and its positions, get in between
  for (let i = 0; i < rows.length && !held(); i += 500) { if (i) await stillThem(uid); await inTransaction(async () => {
    await keepNeededRoads(db, uid);
    const gone = new Set(await waitingFor(db, 'piece', uid));
    for (const r of rows.slice(i, i + 500)) {
      if (gone.has(r.piece_id)) continue; // the only trip on it was deleted here
      await db.runAsync(
        // one only worked out here (guess): what the backup says counts, and the drives since. One it hasn't met (-1) stays so while it has something to tell
        `INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, name, highway, unsealed, first_at, last_at, times, synced)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, piece_id) DO UPDATE SET
           guess = CASE WHEN guess < 0 AND (times > excluded.times OR CAST(last_at AS INTEGER) > excluded.last_at OR (first_at > 0 AND CAST(first_at AS INTEGER) < excluded.first_at)) THEN guess ELSE 0 END,
           synced = CASE WHEN guess > 0 AND times <> guess THEN 0 ELSE synced END,
           times = CASE WHEN guess > 0 THEN MAX(1, excluded.times + times - guess) ELSE MAX(times, excluded.times) END,
           last_at = CASE WHEN guess > 0 AND times <= guess THEN excluded.last_at ELSE MAX(last_at, excluded.last_at) END,
           first_at = CASE WHEN first_at = 0 OR guess > 0 THEN excluded.first_at ELSE MIN(first_at, excluded.first_at) END`,
        uid, r.piece_id, r.way_id, r.seq, r.lon1, r.lat1, r.lon2, r.lat2, r.len, r.name, r.highway, r.unsealed ? 1 : 0,
        ms(r.first_at), ms(r.last_at), r.times, 1,
      );
    }
  }); }
}


/**
 * All the roads the backup has of this account, lit again here, and nothing removed. What was deleted here is told first, and stays
 * deleted. False: the backup couldn't be reached, or `held`: something
 * began that comes first, and the rest isn't written.
 */
export async function relightFromBackup(held: () => boolean): Promise<boolean> {
  const uid = await currentUserId(), sb = await cloud();
  if (!uid || !sb) return store.get().me.id === 'local'; // signed out: it has their roads, and couldn't be asked
  await fullSync();
  if ((await waitingFor(await getDb(), 'all', uid)).length) return false;
  const pieces = await fetchAll<any>((a, b) => sb.from('explored_pieces').select('*').eq('user_id', uid).order('piece_id').range(a, b));
  await stillThem(uid);
  await insertPieces(uid, pieces, held);
  return !held();
}

/**
 * All a family member's road needs to be drawn. When they drove it and how often is never asked for: the
 * app says family can't see that, so it doesn't come to this phone at all.
 */
const FAMILY_ROAD = 'piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, name, highway, unsealed';
/** Adds the ones that are new. One already here is left exactly as it is (0 stands for "not known"). */
async function insertFamilyRoads(member: string, rows: any[]) {
  const db = await getDb();
  await inTransaction(async () => {
    for (const r of rows) {
      await db.runAsync(
        `INSERT OR IGNORE INTO explored ${SHARED} (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, name, highway, unsealed, first_at, last_at, times, synced)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 1, 1)`,
        member, r.piece_id, r.way_id, r.seq, r.lon1, r.lat1, r.lon2, r.lat2, r.len, r.name, r.highway, r.unsealed ? 1 : 0,
      );
    }
  });
}

/** Family members' shared roads. Incremental by updated_at, with a full refresh if counts drift. */
async function pullFamily(uid: string) {
  const sb = (await cloud())!;
  const db = await getDb();
  const familyId = store.get().cloud.familyId;
  await stillThem(uid);
  if (!familyId) {
    await inTransaction(async () => {
      await removeFamilyRoads(db, uid);
      await db.runAsync('DELETE FROM members');
    });
    store.set({ members: [] });
    return;
  }
  const { data: mem, error } = await sb.from('family_members').select('user_id').eq('family_id', familyId);
  if (error) throw error;
  const ids = (mem ?? []).map((m: any) => m.user_id as string);
  const { data: profs, error: pErr } = await sb.from('profiles').select('id, display_name, color, emoji, share_history').in('id', ids);
  if (pErr) throw pErr;
  await stillThem(uid);
  const members: Member[] = ids.map((id) => {
    const p: any = (profs ?? []).find((x: any) => x.id === id);
    return {
      userId: id, name: p?.display_name ?? 'Family member', color: p?.color ?? '#888888', emoji: p?.emoji ?? null,
      sharing: id === uid ? store.get().me.shareHistory : !!p?.share_history,
    };
  });
  await inTransaction(() => setAside(db, uid)); // a member can have used this phone too: only what they share is looked at
  // remove anyone no longer in the family or no longer sharing
  const keep = new Set(members.filter((m) => m.sharing || m.userId === uid).map((m) => m.userId));
  const local = await db.getAllAsync<{ user_id: string; synced_at: number; piece_count: number }>('SELECT user_id, synced_at, piece_count FROM members');
  for (const l of local) if (!keep.has(l.user_id) && l.user_id !== uid) await inTransaction(() => removeFamilyRoads(db, uid, l.user_id));
  await db.runAsync('DELETE FROM members');
  for (const m of members) {
    const prev = local.find((l) => l.user_id === m.userId);
    await db.runAsync('INSERT INTO members (user_id, name, color, emoji, sharing, piece_count, synced_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      m.userId, m.name, m.color, m.emoji, m.sharing ? 1 : 0, prev?.piece_count ?? 0, prev?.synced_at ?? 0);
  }
  for (const m of members) {
    if (m.userId === uid || !m.sharing) continue;
    const row = await db.getFirstAsync<{ synced_at: number }>('SELECT synced_at FROM members WHERE user_id = ?', m.userId);
    const since = row?.synced_at ?? 0;
    const started = Date.now();
    const rows = await fetchAll<any>((a, b) =>
      sb.from('explored_pieces').select(FAMILY_ROAD).eq('user_id', m.userId).gt('updated_at', new Date(since - 60_000).toISOString()).order('updated_at').range(a, b),
    );
    await stillThem(uid);
    await insertFamilyRoads(m.userId, rows);
    // detect deletions (they deleted a journey): compare counts, refetch fully if different
    const { count } = await sb.from('explored_pieces').select('piece_id', { count: 'exact', head: true }).eq('user_id', m.userId);
    const localCount = (await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM explored WHERE user_id = ?', m.userId))?.n ?? 0;
    if (count != null && count !== localCount) {
      const all = await fetchAll<any>((a, b) => sb.from('explored_pieces').select(FAMILY_ROAD).eq('user_id', m.userId).order('piece_id').range(a, b));
      await stillThem(uid);
      await inTransaction(() => removeFamilyRoads(db, uid, m.userId));
      await insertFamilyRoads(m.userId, all);
    }
    await db.runAsync('UPDATE members SET synced_at = ?, piece_count = ? WHERE user_id = ?', started, count ?? localCount, m.userId);
  }
  await stillThem(uid);
  store.set({ members });
}

/** Signed URL for a family member's or your own cloud photo. */
export async function photoUrl(path: string): Promise<string | null> {
  const sb = await cloud();
  if (!sb) return null;
  const { data } = await sb.storage.from('photos').createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}

/** What family last shared, for as long as the app is open and only in memory: another person, or another family, is never shown it. */
let shared: { uid: string; family: string; rows: any[] } | null = null;
onForget(() => { shared = null; });
const mineOf = () => { const { me, cloud: c } = store.get(); return shared && c.familyId && shared.uid === me.id && shared.family === c.familyId ? shared.rows : null; };
/** Kept only if the same person, in the same family, is still here now that it has come. */
const keepShared = (uid: string, family: string, rows: any[]) => { const { me, cloud: c } = store.get(); if (me.id === uid && c.familyId === family) shared = { uid, family, rows }; };

/** Family members' shared discoveries (read-only), fetched live when online. Out of reach, what came last time. */
export async function familyDiscoveries(): Promise<any[]> {
  const sb = await cloud();
  const uid = await currentUserId(), family = store.get().cloud.familyId;
  if (!sb || !uid || !family) return mineOf() ?? [];
  const { data, error } = await sb.from('discoveries').select('*').neq('user_id', uid).eq('shared', true).limit(500);
  if (error || !data) return mineOf() ?? [];
  const rows = data.map((d) => ({ ...d, wish: wanted(d) }));
  keepShared(uid, family, rows);
  return rows;
}

/**
 * One of them, opened. What the phone already has is shown at once, before anything is asked for; then the online copy. `gone`: it isn't
 * shared any more. `away`: there was nothing to show and it couldn't be reached.
 */
export async function openFamilyDiscovery(id: string, show: (row: any | null, why?: 'gone' | 'away') => void): Promise<void> {
  const { me: { id: uid }, cloud: { familyId: family } } = store.get(), had = mineOf()?.find((d) => d.id === id);
  if (had) show(had);
  const now = await (async () => { const sb = await cloud(); return sb && (await currentUserId()) === uid ? await sb.from('discoveries').select('*').eq('id', id).maybeSingle() : null; })().catch(() => null);
  if (!now || now.error) { if (!had) show(null, 'away'); return; }
  const same = mineOf(); // whoever has the phone by now
  if (same && family) keepShared(uid, family, now.data ? [...same.filter((d) => d.id !== id), now.data] : same.filter((d) => d.id !== id));
  if (now.data) show(now.data); else show(null, 'gone');
}

