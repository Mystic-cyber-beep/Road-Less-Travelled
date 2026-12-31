import * as FileSystem from 'expo-file-system/legacy';
import { fileName, fineToSend, heldPhotos, holdPhoto, readyToSend, sentAgain, tidyPhotos, toSendAgain } from './photoSafety';
import { getDb, kvGet, kvSet, inTransaction } from '../data/db';
import { BackupSummary, Member, bumpData, setCloud, store } from '../state/store';
import { cloud, currentUserId, loadFamily, pushProfile } from './cloud';
import { isWorkOnly, piecePurposes } from '../core/purpose';

/**
 * Two-way sync between the phone's database and the cloud:
 *  push: your new explored pieces, journeys, discoveries (+ photos), deletions
 *  pull: on a new phone, everything of yours (restore); always, family members' shared roads
 * Each step is idempotent, so a lost connection mid-sync just resumes next time.
 */
let syncing: Promise<void> | null = null;
let again: Promise<void> | null = null;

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
  caps = { journal: !error };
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

const iso = (ms: number | null | undefined) => (ms == null ? null : new Date(ms).toISOString());
const ms = (s: string | null) => (s ? Date.parse(s) : null);

export function fullSync(opts: { restore?: boolean } = {}): Promise<void> {
  // a change made while a sync is running may have missed its upload step: go round once more
  if (syncing) {
    if (!again) again = syncing.then(() => { again = null; return fullSync(opts); });
    return again;
  }
  syncing = (async () => {
    const sb = await cloud();
    const uid = await currentUserId();
    if (!sb || !uid) { stopRetrying(); return; }
    setCloud({ syncing: true, error: null });
    caps = null; // the server may have been upgraded since the last sync
    try {
      await pushProfile();
      const restored = await kvGet<boolean>(`restored:${uid}`, false);
      if (opts.restore || !restored) {
        await restoreOwn(uid);
        await kvSet(`restored:${uid}`, true);
      }
      await releaseUnsent(uid);
      await eachOne([mendPhotos, pushDeletes, pushExplored, pushJourneys, pushDiscoveries, pushPlaces], (step) => step(uid));
      await loadFamily();
      await pullFamily(uid);
      setCloud({ backup: await backupSummary(uid) });
      const now = Date.now();
      await kvSet('lastSync', now);
      setCloud({ lastSync: now });
      stopRetrying();
      bumpData();
    } catch (e: any) {
      setCloud({ error: e?.message ?? String(e) });
      retryLater();
    } finally {
      setCloud({ syncing: false });
      syncing = null;
    }
  })();
  return syncing;
}

/** Counts of your own data on this phone, and how much has not reached the server yet. */
export async function backupSummary(uid: string): Promise<BackupSummary> {
  const db = await getDb();
  const one = async (sql: string, ...args: any[]) => (await db.getFirstAsync<{ n: number }>(sql, ...args))?.n ?? 0;
  const mine = [uid, 'local'];
  const journeys = await one("SELECT COUNT(*) n FROM journeys WHERE user_id IN (?, ?) AND status = 'complete'", ...mine);
  const roads = await one('SELECT COUNT(*) n FROM explored WHERE user_id IN (?, ?)', ...mine);
  const discoveries = await one('SELECT COUNT(*) n FROM discoveries WHERE user_id IN (?, ?)', ...mine);
  const photoRows = await db.getAllAsync<{ photos: string | null }>('SELECT photos FROM discoveries WHERE user_id IN (?, ?)', ...mine);
  const held = await heldPhotos(); // these stay here, so nothing is waiting for them
  let photos = 0, photosWaiting = 0;
  for (const r of photoRows) for (const ph of JSON.parse(r.photos || '[]') as Photo[]) { photos++; if (!ph.remote && !(ph.local && held.has(fileName(ph.local)))) photosWaiting++; }
  const waiting =
    (await one("SELECT COUNT(*) n FROM journeys WHERE (user_id = 'local' OR (user_id = ? AND synced IN (0, 3))) AND status = 'complete'", uid)) +
    (await one("SELECT COUNT(*) n FROM explored WHERE user_id = 'local' OR (user_id = ? AND synced IN (0, 3))", uid)) +
    (await one("SELECT COUNT(*) n FROM discoveries WHERE user_id = 'local' OR (user_id = ? AND synced IN (0, 3))", uid)) +
    photosWaiting;
  return { journeys, roads, discoveries, photos, waiting };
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
  const rows = await db.getAllAsync<{ kind: string; id: string }>('SELECT kind, id FROM pending_deletes');
  const by = (k: string) => rows.filter((r) => r.kind === k).map((r) => r.id);
  for (const [kind, table, col] of [['piece', 'explored_pieces', 'piece_id'], ['journey', 'journeys', 'id'], ['discovery', 'discoveries', 'id']] as const) {
    const ids = by(kind);
    for (let i = 0; i < ids.length; i += 200) {
      const chunk = ids.slice(i, i + 200);
      const { error } = await sb.from(table).delete().eq('user_id', uid).in(col, chunk);
      if (error) throw error;
      await db.runAsync(`DELETE FROM pending_deletes WHERE kind = ? AND id IN (${chunk.map(() => '?').join(',')})`, kind, ...chunk);
    }
  }
  // photos of deleted discoveries
  const photos = by('photo');
  if (photos.length) {
    for (let i = 0; i < photos.length; i += 200) {
      const chunk = photos.slice(i, i + 200);
      const { error } = await sb.storage.from('photos').remove(chunk);
      if (error) throw error;
      await db.runAsync(`DELETE FROM pending_deletes WHERE kind = 'photo' AND id IN (${chunk.map(() => '?').join(',')})`, ...chunk);
    }
  }
}

/**
 * Roads only ever driven on Work trips (while "Keep work roads private" is on). With the
 * journal migration they're backed up marked private, which family can't read; without it
 * they're kept off the server entirely (synced = 2: held back, not lost).
 */
async function workOnlyPieces(uid: string, among: string[]): Promise<Set<string>> {
  if (store.get().purposePrefs.workPrivate === false) return new Set();
  const db = await getDb();
  const rows = await db.getAllAsync<{ piece_id: string; purpose: string | null }>(
    "SELECT jp.piece_id, j.purpose FROM journey_pieces jp JOIN journeys j ON j.id = jp.journey_id WHERE j.user_id = ? AND j.activity = 'drive' AND jp.piece_id IN (" + among.map(() => '?').join(',') + ')', uid, ...among);
  const out = new Set<string>();
  for (const [pid, s] of piecePurposes(rows)) if (isWorkOnly(s)) out.add(pid);
  return out;
}

async function pushExplored(uid: string) {
  const sb = (await cloud())!;
  const db = await getDb();
  const { journal } = await cloudCaps();
  if (journal) await db.runAsync('UPDATE explored SET synced = 0 WHERE user_id = ? AND synced = 2', uid);
  const mark = (ids: string[], from: number, to: number) => db.runAsync(
    `UPDATE explored SET synced = ? WHERE user_id = ? AND synced = ? AND piece_id IN (${ids.map(() => '?').join(',')})`, to, uid, from, ...ids);
  let refusal: unknown = null;

  /** Sends these pieces; if the server refuses the lot, halves them until only the bad one is left out. */
  const send = async (rows: any[], work: Set<string>): Promise<void> => {
    if (!rows.length) return;
    const { error } = await sb.from('explored_pieces').upsert(
      rows.map((r) => ({
        user_id: uid, piece_id: r.piece_id, way_id: r.way_id, seq: r.seq, lon1: r.lon1, lat1: r.lat1, lon2: r.lon2, lat2: r.lat2,
        len: r.len, name: r.name, highway: r.highway, unsealed: !!r.unsealed, first_at: iso(r.first_at), last_at: iso(r.last_at), times: r.times,
        ...(journal ? { private: work.has(r.piece_id) } : {}),
      })),
    );
    if (!error) { await mark(rows.map((r) => r.piece_id), 3, 1); return; }
    if (!refused(error)) throw error;
    if (rows.length === 1) { refusal ??= error; return; }
    await send(rows.slice(0, rows.length >> 1), work);
    await send(rows.slice(rows.length >> 1), work);
  };

  for (;;) {
    // marked as on their way first, then read: whatever changes from here on is sent again
    const next = (await db.getAllAsync<{ piece_id: string }>('SELECT piece_id FROM explored WHERE user_id = ? AND synced = 0 LIMIT 500', uid)).map((r) => r.piece_id);
    if (!next.length) break;
    await mark(next, 0, 3);
    const rows = await db.getAllAsync<any>(`SELECT * FROM explored WHERE user_id = ? AND synced = 3 AND piece_id IN (${next.map(() => '?').join(',')})`, uid, ...next);
    const work = await workOnlyPieces(uid, next);
    await send(journal ? rows : rows.filter((r) => !work.has(r.piece_id)), work);
    // may have been backed up before the trip was tagged Work: take those off the server
    const held = journal ? [] : rows.filter((r) => work.has(r.piece_id)).map((r) => r.piece_id as string);
    for (let i = 0; i < held.length; i += 100) {
      const { error } = await sb.from('explored_pieces').delete().eq('user_id', uid).in('piece_id', held.slice(i, i + 100));
      if (error) throw error;
    }
    if (held.length) await mark(held, 3, 2);
  }
  if (refusal) throw refusal;
}

async function pushJourneys(uid: string) {
  const sb = (await cloud())!;
  const db = await getDb();
  const { journal } = await cloudCaps();
  if (journal) await db.runAsync("UPDATE journeys SET synced = 0 WHERE user_id = ? AND synced = 2", uid);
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
    const { error } = await sb.from('journeys').upsert({
      id: r.id, user_id: uid, started_at: iso(r.started_at), ended_at: iso(r.ended_at), role: r.role,
      distance_m: r.distance_m, new_m: r.new_m, repeat_m: r.repeat_m, title: r.title,
      places: r.places ? JSON.parse(r.places) : null, route: r.route ? JSON.parse(r.route) : null,
      pieces: pieces.map((p) => p.piece_id).join(','),
      ...(journal ? { purpose: r.purpose ?? null, note: r.note ?? null, activity: r.activity ?? 'drive', steps: r.steps ?? null, photos: await uploadTripPhotos(uid, r) } : {}),
    });
    if (error) throw error;
    // pending journeys sync again once processed
    await db.runAsync('UPDATE journeys SET synced = ? WHERE id = ? AND synced = 3', r.status === 'complete' ? 1 : 0, r.id);
  });
}

export interface Photo { local?: string; remote?: string; /** stays on this phone: where it was taken couldn't be taken out (photoSafety.ts) */ held?: boolean }

/** Notes which photos are on the server without undoing photos added or removed meanwhile. */
async function rememberUploaded(table: 'journeys' | 'discoveries', id: string, sent: Photo[]) {
  const db = await getDb();
  const at = new Map(sent.filter((p) => p.local && p.remote).map((p) => [p.local, p.remote]));
  const row = await db.getFirstAsync<{ photos: string | null }>(`SELECT photos FROM ${table} WHERE id = ?`, id);
  if (!row || !at.size) return;
  let now: Photo[] = [];
  try { now = JSON.parse(row.photos || '[]'); } catch { return; }
  await db.runAsync(`UPDATE ${table} SET photos = ? WHERE id = ? AND photos IS ?`,
    JSON.stringify(now.map((p) => (!p.remote && p.local && at.has(p.local) ? { ...p, remote: at.get(p.local) } : p))), id, row.photos);
}

/**
 * Copies already in the backup that say where they were taken (sent by an earlier version when a photo couldn't be
 * redrawn): sent again without it, in the same place. If it can't be taken out, the photo is kept here and its copy
 * online removed. A photo that is only online is fetched first, and nothing online goes until it is safely on this phone.
 */
async function mendPhotos(uid: string) {
  await tidyPhotos();
  const sb = (await cloud())!, db = await getDb(), again = await toSendAgain(), looked = new Set(await kvGet<string[]>('photos:online:v1', []));
  let fetched = 0;
  for (const table of ['journeys', 'discoveries'] as const) {
    const rows = await db.getAllAsync<{ id: string; photos: string }>(`SELECT id, photos FROM ${table} WHERE user_id = ? AND photos LIKE '%"remote"%'`, uid);
    for (const r of rows) {
      const change: ((l: Photo[]) => void)[] = [], drop: string[] = [];
      for (const ph of JSON.parse(r.photos) as Photo[]) {
        if (!ph.remote || !ph.remote.startsWith(`${uid}/`) || looked.has(ph.remote)) continue;
        const name = fileName(ph.remote), here = ph.local && (await FileSystem.getInfoAsync(ph.local)).exists ? ph.local : null;
        if (here && !again.has(fileName(here))) { looked.add(ph.remote); continue; } // it was fine when it was sent
        let from = here;
        if (!from) {
          if (fetched++ >= 20) continue; // the rest next time
          const url = await photoUrl(ph.remote), to = `${FileSystem.cacheDirectory}look-${name}`;
          if (!url) continue;
          await FileSystem.makeDirectoryAsync(FileSystem.cacheDirectory!, { intermediates: true }).catch(() => {});
          const got = await FileSystem.downloadAsync(url, to);
          if (got.status !== 200) { await FileSystem.deleteAsync(to, { idempotent: true }); continue; }
          if (await fineToSend(to)) { looked.add(ph.remote); await FileSystem.deleteAsync(to, { idempotent: true }); continue; }
          from = to;
        }
        const bytes = await readyToSend(from);
        if (bytes) {
          const { error } = await sb.storage.from('photos').upload(ph.remote, bytes, { contentType: 'image/jpeg', upsert: true });
          if (error) throw error;
          looked.add(ph.remote);
        } else {
          const gone = ph.remote, kept = here ?? `${FileSystem.documentDirectory}photos/${name}`;
          if (!here) { await FileSystem.makeDirectoryAsync(`${FileSystem.documentDirectory}photos/`, { intermediates: true }).catch(() => {}); await FileSystem.copyAsync({ from, to: kept }); }
          await holdPhoto(fileName(kept));
          drop.push(gone);
          change.push((l) => { for (const p of l) if (p.remote === gone) { delete p.remote; p.local = kept; p.held = true; } });
        }
        if (!here) await FileSystem.deleteAsync(from, { idempotent: true }).catch(() => {});
        await sentAgain(name);
      }
      if (change.length) {
        const now = (await db.getFirstAsync<{ photos: string }>(`SELECT photos FROM ${table} WHERE id = ?`, r.id))?.photos ?? null, l = JSON.parse(now || '[]') as Photo[];
        change.forEach((f) => f(l));
        const done = await db.runAsync(`UPDATE ${table} SET photos = ?, synced = 0 WHERE id = ? AND photos IS ?`, JSON.stringify(l), r.id, now);
        if (done.changes) for (const gone of drop) await db.runAsync("INSERT OR IGNORE INTO pending_deletes (kind, id) VALUES ('photo', ?)", gone);
      }
      await kvSet('photos:online:v1', [...looked]);
    }
  }
}

/** Trip photos go to your own private folder (<you>/trip-<journey>/): family can't read them. */
async function uploadTripPhotos(uid: string, r: any): Promise<string[]> {
  const sb = (await cloud())!;
  let photos: Photo[] = [];
  try { photos = JSON.parse(r.photos || '[]'); } catch {}
  let changed = false;
  for (const ph of photos) {
    if (ph.remote || !ph.local) continue;
    const info = await FileSystem.getInfoAsync(ph.local);
    if (!info.exists) continue;
    const bytes = await readyToSend(ph.local); // never with where it was taken; null stays on the phone
    if (!bytes) { await holdPhoto(fileName(ph.local)); continue; }
    const path = `${uid}/trip-${r.id}/${ph.local.split('/').pop()}`;
    const { error } = await sb.storage.from('photos').upload(path, bytes, { contentType: 'image/jpeg', upsert: true });
    if (error) throw error;
    ph.remote = path;
    await sentAgain(fileName(ph.local));
    changed = true;
  }
  if (changed) await rememberUploaded('journeys', r.id, photos);
  return photos.map((p) => p.remote).filter(Boolean) as string[];
}

async function pushDiscoveries(uid: string) {
  const sb = (await cloud())!;
  const db = await getDb();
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
      const bytes = await readyToSend(ph.local);
      if (!bytes) { await holdPhoto(fileName(ph.local)); continue; }
      const path = `${uid}/${r.id}/${ph.local.split('/').pop()}`;
      const { error } = await sb.storage.from('photos').upload(path, bytes, { contentType: 'image/jpeg', upsert: true });
      if (error) throw error;
      ph.remote = path;
      await sentAgain(fileName(ph.local));
    }
    const { error } = await sb.from('discoveries').upsert({
      id: r.id, user_id: uid, title: r.title, note: r.note, category: r.category, lat: r.lat, lon: r.lon,
      visited_at: iso(r.visited_at), photos: photos.map((p) => p.remote).filter(Boolean), shared: !!r.shared,
      created_at: iso(r.created_at), updated_at: iso(r.updated_at),
      ...((await cloudCaps()).journal ? { wish: !!r.wish } : {}),
    });
    if (error) throw error;
    await rememberUploaded('discoveries', r.id, photos);
    await db.runAsync('UPDATE discoveries SET synced = 1 WHERE id = ? AND synced = 3', r.id);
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
  await insertPieces(uid, pieces);
  const journeys = await fetchAll<any>((a, b) => sb.from('journeys').select('*').eq('user_id', uid).order('started_at').range(a, b));
  await inTransaction(async () => {
    for (const j of journeys) {
      await db.runAsync(
        `INSERT OR IGNORE INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, new_m, repeat_m, title, places, route, updated_at, synced, purpose, note, activity, steps, photos)
         VALUES (?, ?, ?, ?, 'complete', ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`,
        j.id, uid, ms(j.started_at), ms(j.ended_at), j.role, j.distance_m, j.new_m, j.repeat_m, j.title,
        j.places ? JSON.stringify(j.places) : null, j.route ? JSON.stringify(j.route) : null, Date.now(),
        j.purpose ?? null, j.note ?? null, j.activity ?? 'drive', j.steps ?? null,
        JSON.stringify(((j.photos ?? []) as string[]).map((p) => ({ remote: p }))),
      );
      for (const pid of (j.pieces ?? '').split(',').filter(Boolean)) {
        await db.runAsync('INSERT OR IGNORE INTO journey_pieces (journey_id, piece_id) VALUES (?, ?)', j.id, pid);
      }
    }
  });
  const discs = await fetchAll<any>((a, b) => sb.from('discoveries').select('*').eq('user_id', uid).range(a, b));
  for (const d of discs) {
    await db.runAsync(
      `INSERT OR IGNORE INTO discoveries (id, user_id, title, note, category, lat, lon, visited_at, photos, shared, created_at, updated_at, synced, wish)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      d.id, uid, d.title, d.note, d.category, d.lat, d.lon, ms(d.visited_at), JSON.stringify((d.photos ?? []).map((p: string) => ({ remote: p }))),
      d.shared ? 1 : 0, ms(d.created_at), ms(d.updated_at), d.wish ? 1 : 0,
    );
  }
  const places = await fetchAll<any>((a, b) => sb.from('place_visits').select('*').eq('user_id', uid).range(a, b));
  for (const p of places) {
    await db.runAsync('INSERT OR IGNORE INTO place_visits (user_id, place, state, first_at, synced) VALUES (?, ?, ?, ?, 1)', uid, p.place, p.state, ms(p.first_at));
  }
}

async function insertPieces(uid: string, rows: any[]) {
  const db = await getDb();
  await inTransaction(async () => {
    for (const r of rows) {
      await db.runAsync(
        `INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, name, highway, unsealed, first_at, last_at, times, synced)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, piece_id) DO UPDATE SET times = MAX(times, excluded.times), last_at = MAX(last_at, excluded.last_at), first_at = MIN(first_at, excluded.first_at)`,
        uid, r.piece_id, r.way_id, r.seq, r.lon1, r.lat1, r.lon2, r.lat2, r.len, r.name, r.highway, r.unsealed ? 1 : 0,
        ms(r.first_at), ms(r.last_at), r.times, 1,
      );
    }
  });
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
        `INSERT OR IGNORE INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, name, highway, unsealed, first_at, last_at, times, synced)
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
  if (!familyId) {
    await db.runAsync('DELETE FROM explored WHERE user_id <> ? AND user_id <> ?', uid, 'local');
    await db.runAsync('DELETE FROM members');
    store.set({ members: [] });
    return;
  }
  const { data: mem, error } = await sb.from('family_members').select('user_id').eq('family_id', familyId);
  if (error) throw error;
  const ids = (mem ?? []).map((m: any) => m.user_id as string);
  const { data: profs, error: pErr } = await sb.from('profiles').select('id, display_name, color, emoji, share_history').in('id', ids);
  if (pErr) throw pErr;
  const members: Member[] = ids.map((id) => {
    const p: any = (profs ?? []).find((x: any) => x.id === id);
    return {
      userId: id, name: p?.display_name ?? 'Family member', color: p?.color ?? '#888888', emoji: p?.emoji ?? null,
      sharing: id === uid ? store.get().me.shareHistory : !!p?.share_history,
    };
  });
  // remove anyone no longer in the family or no longer sharing
  const keep = new Set(members.filter((m) => m.sharing || m.userId === uid).map((m) => m.userId));
  const local = await db.getAllAsync<{ user_id: string; synced_at: number; piece_count: number }>('SELECT user_id, synced_at, piece_count FROM members');
  for (const l of local) if (!keep.has(l.user_id) && l.user_id !== uid) await db.runAsync('DELETE FROM explored WHERE user_id = ?', l.user_id);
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
    await insertFamilyRoads(m.userId, rows);
    // detect deletions (they deleted a journey): compare counts, refetch fully if different
    const { count } = await sb.from('explored_pieces').select('piece_id', { count: 'exact', head: true }).eq('user_id', m.userId);
    const localCount = (await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM explored WHERE user_id = ?', m.userId))?.n ?? 0;
    if (count != null && count !== localCount) {
      const all = await fetchAll<any>((a, b) => sb.from('explored_pieces').select(FAMILY_ROAD).eq('user_id', m.userId).order('piece_id').range(a, b));
      await db.runAsync('DELETE FROM explored WHERE user_id = ?', m.userId);
      await insertFamilyRoads(m.userId, all);
    }
    await db.runAsync('UPDATE members SET synced_at = ?, piece_count = ? WHERE user_id = ?', started, count ?? localCount, m.userId);
  }
  store.set({ members });
}

/** Signed URL for a family member's or your own cloud photo. */
export async function photoUrl(path: string): Promise<string | null> {
  const sb = await cloud();
  if (!sb) return null;
  const { data } = await sb.storage.from('photos').createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}

/** Family members' shared discoveries (read-only), fetched live when online. */
export async function familyDiscoveries(): Promise<any[]> {
  const sb = await cloud();
  const uid = await currentUserId();
  if (!sb || !uid || !store.get().cloud.familyId) return [];
  const { data } = await sb.from('discoveries').select('*').neq('user_id', uid).eq('shared', true).limit(500);
  return data ?? [];
}

