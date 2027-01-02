import * as FileSystem from 'expo-file-system/legacy';
import type { SQLiteDatabase } from 'expo-sqlite';
import { KEEP_ONLINE } from '../config/release';
import { Fields, ROAD, Value, changedSince, remembered, roadOf, roadText, same, settle, settleRoads } from '../core/kept';
import { getDb, inTransaction, kvGet, kvSet } from '../data/db';
import { ME, mine } from '../data/pinOwner';
import { stopWaiting, waitingFor } from '../data/waitingDeletes';
import { bumpData, store } from '../state/store';
import { cloud, currentUserId } from './cloud';
import { orderPins } from './comingBack';
import { fileName, forOwnCopy, heldPhotos, holdPhoto, letGo } from './photoSafety';
import { forgetHeard, heardGone, returnedDrives, setReturned, setUnsure, unsureDrives } from './unsureDrives';

/**
 * Walks, notes, trip photos, pins, boards, days and trips, kept online for their owner and nobody else. Off until Kara has said yes
 * again (config/release.ts KEEP_ONLINE) and the server is ready (supabase/migrations/20270102_kept_online.sql): then as if off.
 *
 *   · They go in a table and a photo store of their own, which older versions of the app don't know, so those can't empty it, and which
 *     nothing of family or sharing reaches.
 *   · `kept_online` on this phone says what the copy online was when this phone last saw it. Changed here since: sent. Gone here since:
 *     deleted there. What this phone never had is left alone: an empty or new phone fetches first, and has nothing to delete.
 *   · What is about to go is written down before it goes (`going`). With the answer lost, the next round looks first how it ended.
 *   · Deleted on another phone and still here: it stays here, isn't sent by itself, and the page says so (`away`).
 *   · Roads driven only for work are there too, family never sees them: put on a phone only if a drive there has them, and held there.
 *   · Before anything is written over, it is read again, and written only if it is still as it was read (`rev`). Changed on two phones:
 *     both changes are kept (core/kept.ts). Changed on one after it was deleted on another: it stays, as it was wanted.
 *   · Nothing is ever taken off a phone because it isn't online.
 *   · Photos one at a time, on Wi-Fi only unless they say otherwise, not while a trip is recorded or the battery is low.
 * What somebody can eat and each day's steps stay on the phone: they aren't in any list below, and never will be.
 */
const TABLE = 'kept_things', STORE = 'kept';
const RESTORED = 'online:restored:', GONE = 'online:gone:', FULL_AT = 'online:full:', TRIMMED = 'online:trimmed:', NOT_WANTED = 'online:unwanted:', TRIPS = 'online:trips:', ROADS = 'online:roads:', THERE = 'online:there', MOBILE = 'online:mobile';
/** The server's own limit for one photo: a kept photo is 0.4 to 0.8 MB. */
export const PHOTO_MOST = 1_500_000;
const PHOTOS = () => `${FileSystem.documentDirectory}photos/`;

interface State { open: boolean; room: boolean; photos: number; photos_each: number; /** when something was last deleted there */ gone: string | null; /** when the server itself last took something out */ trimmed: string | null; /** when something was last written on a trip */ trips: string | null; /** how many drives, and when one last changed */ drives: string }
/** Whether the server can do it. Null: it can't yet, and that is no fault. No answer is an error. */
async function look(): Promise<State | null> {
  const { data, error } = await (await cloud())!.rpc('kept_state');
  if (error && !['PGRST202', '42883', '42P01'].includes(error.code)) throw error;
  const s: State | null = error || !data || typeof data !== 'object' ? null : data as State;
  await kvSet(THERE, s && { open: !!s.open });
  return s;
}

// ───────────────────────── what there is on this phone
/** One kind of row, kept as it is in the phone's own table. `of`: what must be here for it to mean anything. */
interface Row { table: string; key: string[]; cols: string[]; json?: string[]; of?: string }
const BOARD = (c = 'board_id') => `EXISTS (SELECT 1 FROM pin_boards WHERE id = @${c})`, STORY = `(${BOARD()} OR EXISTS (SELECT 1 FROM journeys WHERE 'journey:' || id = @board_id))`;
const ROWS: Record<string, Row> = {
  board: { table: 'pin_boards', key: ['id'], cols: ['name', 'cover_pin', 'country', 'region', 'starts_at', 'ends_at', 'someday', 'start', 'system', 'created_at', 'updated_at'] },
  day: { table: 'board_days', key: ['id'], cols: ['board_id', 'label', 'ord'], of: BOARD() },
  pin: { table: 'pins', key: ['id'], cols: ['place_id', 'place', 'origin', 'post_id', 'route_id', 'title', 'discovery_id', 'photo', 'credit', 'note', 'visited_at', 'withdrawn', 'lon', 'lat', 'created_at'] },
  on_board: { table: 'board_pins', key: ['board_id', 'pin_id'], cols: ['added_at', 'day_id', 'ord'], of: `${BOARD()} AND EXISTS (SELECT 1 FROM pins WHERE id = @pin_id)` },
  story: { table: 'trip_stories', key: ['board_id'], cols: ['tz', 'stop_min', 'started_at', 'finished_at', 'created_at', 'updated_at'], of: STORY },
  event: { table: 'trip_events', key: ['id'], cols: ['board_id', 'type', 'ord', 'journey_id', 'status', 'source', 'mode', 'role', 'title', 'note', 'starts_at', 'ends_at', 'start_tz', 'end_tz', 'from_spot', 'to_spot', 'flight_no', 'lon', 'lat', 'hidden', 'created_at', 'updated_at'], of: STORY },
  media: { table: 'trip_media', key: ['id'], cols: ['board_id', 'event_id', 'kind', 'file', 'owned', 'imported_at', 'taken_at', 'zone_assumed', 'caption', 'duration_ms', 'poster', 'width', 'height', 'ord'], of: STORY },
  stay: { table: 'trip_stays', key: ['id'], cols: ['board_id', 'name', 'lon', 'lat', 'starts_at', 'ends_at', 'note', 'created_at', 'updated_at'], of: BOARD() },
  person: { table: 'trip_people', key: ['id'], cols: ['board_id', 'name', 'color', 'created_at'], of: BOARD() },
  idea: { table: 'trip_ideas', key: ['board_id', 'pin_id'], cols: ['person_id'], of: BOARD() },
};
/** A walk, all of it; of a drive, what the backup of drives has no place for. */
const EXTRA = ['activity', 'purpose', 'note', 'steps', 'moving_ms', 'stopped_ms', 'est_ms', 'est_m', 'own_from', 'own_to'], WALK = ['started_at', 'ended_at', 'role', 'distance_m', 'new_m', 'repeat_m', 'title', 'places', 'route'];
/** Roads driven only for work: not sent with the others, because family sees those. Here nobody does. All those of one square of about 2 km are one thing: a piece is 50 m, and there can be thousands. */
const squareOf = (r: { lat1: number; lon1: number }) => `${Math.floor(r.lat1 / 0.02)}:${Math.floor(r.lon1 / 0.02)}`;
/** In this order: what others hang on goes, and comes back, first. Roads last, with room of their own. */
const KINDS = ['trip', 'board', 'day', 'pin', 'on_board', 'story', 'event', 'media', 'stay', 'person', 'idea', 'cover', 'links', 'tofind', 'road'];
/** Goes up when a version knows more kinds or parts than the one before: then all is looked at again, for what that one left alone. */
const KNOWS = 1;

const many = (l: unknown[]) => l.map(() => '?').join(',');
const has = async (db: SQLiteDatabase, t: string) => !!(await db.getFirstAsync("SELECT 1 AS yes FROM sqlite_master WHERE type = 'table' AND name = ?", t));
const readKv = async (db: SQLiteDatabase, k: string): Promise<any> => { const r = await db.getFirstAsync<{ v: string }>('SELECT v FROM kv WHERE k = ?', k); return r ? JSON.parse(r.v) : null; };
const writeKv = (db: SQLiteDatabase, k: string, v: unknown) => db.runAsync('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', k, JSON.stringify(v));
const idOf = (r: Row, x: any) => r.key.map((k) => String(x[k])).join('|');
const part = (x: any, cols: string[]): Fields => Object.fromEntries(cols.map((c) => [c, x[c] ?? null]));
const nameOfPhoto = (p: any): string | null => { const u = p?.local ?? p?.remote; return typeof u === 'string' && u ? fileName(u) : null; };
const listed = (photos: string | null): Value[] => (JSON.parse(photos || '[]') as any[]).flatMap((p) => { const f = nameOfPhoto(p); return f ? [{ f, ...(typeof p.at === 'number' ? { at: p.at } : {}) }] : []; });

/** The photo files a thing shows. */
const photosOf = (kind: string, f: Fields): string[] => (kind === 'trip' ? ((f.photos as any[]) ?? []).map((p) => p?.f) : kind === 'cover' ? [f.f] : kind === 'media' && f.kind !== 'video' ? [f.file] : []).filter((x): x is string => typeof x === 'string');

export interface Item { kind: string; id: string; f: Fields }
interface Here { items: Map<string, Item>; /** there, though not as something that can be sent now: never taken for deleted */ present: Set<string>; photos: Set<string>; /** of a pin that is gone */ stray: Set<string>; videos: number; /** kinds that couldn't be looked at: nothing of them counts as deleted */ blind: Set<string>; /** drives another phone deleted there (sync.ts): what is written on one waits for the drive itself to go again */ away: Set<string> }
const keyOf = (kind: string, id: string) => `${kind} ${id}`;

/** Only ever the things of `uid`, and only while they are the one this phone is used by. Inside a transaction, so it is one moment. */
async function here(db: SQLiteDatabase, uid: string, only?: { kind: string; ids: string[] }): Promise<Here> {
  await theirs(db, uid);
  const out: Here = { items: new Map(), present: new Set(), photos: new Set(), stray: new Set(), videos: 0, blind: new Set(), away: new Set(((await readKv(db, `away:${uid}`))?.journeys ?? []) as string[]) };
  const add = (kind: string, id: string, f: Fields) => { if (!only || only.ids.includes(id)) out.items.set(keyOf(kind, id), { kind, id, f }); };
  const want = (k: string) => !only || only.kind === k;
  if (want('trip')) {
    const which = only ? ` AND id IN (${many(only.ids)})` : '', ids = only?.ids ?? [];
    for (const { id } of await db.getAllAsync<{ id: string }>(`SELECT id FROM journeys WHERE user_id = ?${which}`, uid, ...ids)) out.present.add(keyOf('trip', id));
    const unsure = await unsureDrives(db, uid), back = await returnedDrives(db, uid);
    const pieces = new Map<string, string>((await db.getAllAsync<{ id: string; p: string }>(`SELECT jp.journey_id AS id, group_concat(jp.piece_id) AS p FROM journey_pieces jp JOIN journeys j ON j.id = jp.journey_id WHERE j.user_id = ? AND j.activity = 'walk' GROUP BY 1`, uid)).map((r) => [r.id, r.p.split(',').sort().join()]));
    for (const j of await db.getAllAsync<any>(`SELECT id, photos, ${[...EXTRA, ...WALK].join(', ')} FROM journeys WHERE user_id = ? AND status = 'complete'${which}`, uid, ...ids)) {
      const photos = listed(j.photos);
      add('trip', j.id, { ...part(j, EXTRA), photos, ...(j.activity === 'walk' ? { ...part(j, WALK), pieces: pieces.get(j.id) ?? null } : { unsure: j.purpose === 'work' ? null : back.has(j.id) ? 2 : unsure.has(j.id) && !j.purpose ? 1 : null }) });
      for (const p of photos) out.photos.add((p as { f: string }).f);
    }
  }
  if (want('road')) {
    // one being looked at again (0, 3) may be sent with the others in a moment, or be held again: until then it stays as it is
    const near = only?.ids.length === 1 ? only.ids[0].split(':').map(Number) : []; // one square: only what is in it is read
    const squares = new Map<string, Fields>(), away = [...out.away];
    // of a drive that another phone deleted there: only here now, and it doesn't put its roads back
    const justAway = new Set(away.length ? (await db.getAllAsync<{ p: string }>(`SELECT piece_id AS p FROM journey_pieces GROUP BY 1 HAVING MIN(journey_id IN (${many(away)})) = 1`, ...away)).map((r) => r.p) : []);
    for (const r of await db.getAllAsync<any>(`SELECT piece_id, synced, ${ROAD.join(', ')} FROM explored WHERE user_id = ? AND synced <> 1${near.length === 2 ? ' AND lat1 BETWEEN ? AND ? AND lon1 BETWEEN ? AND ?' : ''}`, uid, ...(near.length === 2 ? near.flatMap((n) => [(n - 0.01) * 0.02, (n + 1.01) * 0.02]) : []))) {
      const id = squareOf(r);
      if (only && !only.ids.includes(id)) continue;
      if (r.synced !== 2 || justAway.has(r.piece_id)) { if (r.synced !== 2) out.present.add(keyOf('road', id)); continue; }
      if (!squares.has(id)) squares.set(id, {});
      squares.get(id)![r.piece_id] = roadText(r);
    }
    for (const [id, f] of squares) if (only || !out.present.has(keyOf('road', id))) add('road', id, f);
  }
  for (const [kind, r] of Object.entries(ROWS)) {
    if (!want(kind)) continue;
    if (!(await has(db, r.table))) { out.blind.add(kind); continue; }
    for (const x of await db.getAllAsync<any>(`SELECT ${[...r.key, ...r.cols].join(', ')} FROM ${r.table} WHERE ${mine(r.table)}`)) {
      if (x.board_id === 'demo') continue;
      add(kind, idOf(r, x), part(x, r.cols));
      if (kind === 'media') { if (x.kind === 'video') out.videos++; else out.photos.add(x.file); }
    }
  }
  // a pin that was deleted can leave its own photo and links behind on the phone: online they go with it
  const pins = (want('cover') || want('links')) && (await has(db, 'pins')) ? new Set((await db.getAllAsync<{ id: string }>(`SELECT id FROM pins WHERE ${mine('pins')}`)).map((r) => r.id)) : new Set<string>();
  if (!(await has(db, 'pins'))) { out.blind.add('cover'); out.blind.add('links'); }
  if (want('cover')) for (const [id, c] of Object.entries((await readKv(db, 'pins:covers')) ?? {}) as [string, any][]) { const f = nameOfPhoto(c); if (f && !pins.has(id)) out.stray.add(f); else if (f) { add('cover', id, { f, at: c.at ?? null }); out.photos.add(f); } }
  if (want('links')) for (const [id, l] of Object.entries((await readKv(db, 'pins:links')) ?? {})) if (pins.has(id)) add('links', id, { list: (Array.isArray(l) ? l : [l]) as Value[] });
  if (want('tofind')) for (const p of ((await readKv(db, 'pins:pending')) ?? []) as any[]) if (p?.id) add('tofind', String(p.id), { p });
  return out;
}
const SOMEBODY_ELSE = 'The account was changed during the backup. It carries on when you’re signed in again.';
/** Is the phone used by them at this moment, with nothing of theirs still put aside (data/accountThings.ts)? Else nothing is read or written as theirs. */
async function theirs(db: SQLiteDatabase, uid: string) {
  const aside = `kept:${uid}:`;
  if ((await db.getFirstAsync<{ id: string }>(`SELECT ${ME} AS id`))?.id !== uid || (await db.getFirstAsync('SELECT 1 AS yes FROM kv WHERE substr(k, 1, ?) = ? LIMIT 1', aside.length, aside))) throw new Error(SOMEBODY_ELSE);
}
async function still(uid: string) { if ((await currentUserId()) !== uid) throw new Error(SOMEBODY_ELSE); }

interface Was { /** 0: not known to be there, only sent */ rev: number; f: Fields; used: boolean; /** sent, and not answered */ going: Fields | null; away: boolean }
async function lastSeen(db: SQLiteDatabase, uid: string): Promise<Map<string, Was & { kind: string; id: string }>> {
  return new Map((await db.getAllAsync<any>('SELECT kind, id, rev, data, used, going, away FROM kept_online WHERE user_id = ?', uid)).map((r) => [keyOf(r.kind, r.id), { kind: r.kind, id: r.id, rev: r.rev, f: JSON.parse(r.data), used: !!r.used, going: r.going ? JSON.parse(r.going) : null, away: !!r.away }]));
}
const seen = (db: SQLiteDatabase, uid: string, kind: string, id: string, rev: number, f: Fields, used = 0) =>
  db.runAsync('INSERT INTO kept_online (user_id, kind, id, rev, data, used) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (user_id, kind, id) DO UPDATE SET rev = excluded.rev, data = excluded.data, used = MAX(used, excluded.used), going = NULL, away = 0', uid, kind, id, rev, JSON.stringify(remembered(f)), used);
/** Before these go. */
const goingNow = (db: SQLiteDatabase, uid: string, items: Item[]) => inTransaction(async () => {
  await theirs(db, uid);
  for (const x of items) await db.runAsync("INSERT INTO kept_online (user_id, kind, id, rev, data, used, going) VALUES (?, ?, ?, 0, '{}', ?, ?) ON CONFLICT (user_id, kind, id) DO UPDATE SET going = excluded.going, used = MAX(used, excluded.used)", uid, x.kind, x.id, x.kind === 'photo' ? 1 : 0, JSON.stringify(remembered(x.f)));
});
/** Turned down, or found to be another phone's: these didn't go. */
const notGone = (db: SQLiteDatabase, uid: string, items: { kind: string; id: string }[]) => inTransaction(async () => {
  for (const x of items) { await db.runAsync('DELETE FROM kept_online WHERE user_id = ? AND kind = ? AND id = ? AND rev = 0', uid, x.kind, x.id); await db.runAsync('UPDATE kept_online SET going = NULL WHERE user_id = ? AND kind = ? AND id = ?', uid, x.kind, x.id); }
});
const forgetSeen = async (db: SQLiteDatabase, uid: string, kind: string, ids: string[]) => { for (let i = 0; i < ids.length; i += 200) { const some = ids.slice(i, i + 200); await db.runAsync(`DELETE FROM kept_online WHERE user_id = ? AND kind = ? AND id IN (${many(some)})`, uid, kind, ...some); } };

// ───────────────────────── onto this phone
/** Writes one thing down here. False: it can't be here (what it belongs to isn't, or it is somebody else's), and then it isn't said to be. */
async function putHere(db: SQLiteDatabase, uid: string, kind: string, id: string, f: Fields): Promise<boolean> {
  const val = (v: Value | undefined) => (v == null ? null : typeof v === 'object' ? JSON.stringify(v) : v);
  if (kind === 'trip') {
    const was = await db.getFirstAsync<any>('SELECT * FROM journeys WHERE id = ?', id);
    if (was ? was.user_id !== uid : f.activity !== 'walk' || f.started_at == null) return false; // a drive comes back with the drives
    const old: any[] = was ? JSON.parse(was.photos || '[]') : [], photos = ((f.photos as any[]) ?? []).map((p) => old.find((o) => nameOfPhoto(o) === p.f) ?? { local: PHOTOS() + p.f, ...(p.at != null ? { at: p.at } : {}) });
    const cols = Object.keys(f).filter((k) => EXTRA.includes(k) || (f.activity === 'walk' && WALK.includes(k)));
    if (was) {
      await db.runAsync(`UPDATE journeys SET photos = ?, ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, JSON.stringify(photos), ...cols.map((c) => val(f[c])), id);
      // its roads may be only for work now, or not any more: looked at again with the next backup
      if ((was.purpose ?? null) !== (f.purpose ?? null)) await db.runAsync('UPDATE explored SET synced = 0 WHERE user_id = ? AND piece_id IN (SELECT piece_id FROM journey_pieces WHERE journey_id = ?)', uid, id);
    } else {
      if ((await waitingFor(db, 'journey', uid)).includes(id)) return false; // deleted here
      await db.runAsync(`INSERT INTO journeys (id, user_id, status, updated_at, synced, photos, ${cols.join(', ')}) VALUES (?, ?, 'complete', ?, 2, ?, ${many(cols)})`, id, uid, Date.now(), JSON.stringify(photos), ...cols.map((c) => val(f[c])));
    }
    for (const p of typeof f.pieces === 'string' ? f.pieces.split(',') : []) if (p) await db.runAsync('INSERT OR IGNORE INTO journey_pieces (journey_id, piece_id) VALUES (?, ?)', id, p);
    return true;
  }
  if (kind === 'road') {
    // only what a drive on this phone has: a road nobody can explain may be of a work drive that was deleted. And held, unless a drive of theirs here says it wasn't only for work
    const gone = new Set(await waitingFor(db, 'piece', uid)), all = Object.keys(f).filter((p) => !gone.has(p)), open = store.get().purposePrefs.workPrivate === false;
    for (let i = 0; i < all.length; i += 400) {
      const some = all.slice(i, i + 400), at = new Map((await db.getAllAsync<any>(`SELECT piece_id, synced, ${ROAD.join(', ')} FROM explored WHERE user_id = ? AND piece_id IN (${many(some)})`, uid, ...some)).map((r) => [r.piece_id, r]));
      const why = new Map((await db.getAllAsync<{ p: string; other: number }>(`SELECT jp.piece_id AS p, MAX(j.purpose IS NOT NULL AND j.purpose <> 'work') AS other FROM journey_pieces jp JOIN journeys j ON j.id = jp.journey_id WHERE j.user_id = ? AND j.activity <> 'walk' AND jp.piece_id IN (${many(some)}) GROUP BY 1`, uid, ...some)).map((r) => [r.p, !!r.other]));
      for (const p of some) {
        const r = roadOf(f[p]), was = at.get(p);
        if (was) { if (was.synced === 2 && roadText(was) !== f[p]) await db.runAsync('UPDATE explored SET first_at = ?, last_at = ?, times = ? WHERE user_id = ? AND piece_id = ?', r.first_at ?? 0, r.last_at, r.times, uid, p); }
        else if (why.has(p)) await db.runAsync(`INSERT OR IGNORE INTO explored (user_id, piece_id, synced, guess, ${ROAD.join(', ')}) VALUES (?, ?, ?, -1, ${many(ROAD)})`, uid, p, open || why.get(p) ? 0 : 2, ...ROAD.map((c) => r[c]));
      }
    }
    return true;
  }
  if (kind === 'cover' || kind === 'links') {
    if (!(await db.getFirstAsync(`SELECT 1 AS yes FROM pins WHERE id = ? AND ${mine('pins')}`, id))) return false;
    const k = kind === 'cover' ? 'pins:covers' : 'pins:links', all = (await readKv(db, k)) ?? {};
    await writeKv(db, k, { ...all, [id]: kind === 'links' ? f.list : { local: PHOTOS() + f.f, at: f.at ?? Date.now() } });
    return true;
  }
  if (kind === 'tofind') { const all: any[] = (await readKv(db, 'pins:pending')) ?? [], i = all.findIndex((p) => p?.id === id); if (i < 0) all.push(f.p); else all[i] = f.p; await writeKv(db, 'pins:pending', all); return true; }
  const r = ROWS[kind], ids = id.split('|');
  if (!r || ids.length !== r.key.length) return false;
  const row: Record<string, any> = { ...Object.fromEntries(r.cols.filter((c) => c in f).map((c) => [c, val(f[c])])), ...Object.fromEntries(r.key.map((k, i) => [k, ids[i]])) };
  if (r.of) { const at: any[] = [], sql = r.of.replace(/@(\w+)/g, (_, c) => { at.push(row[c] ?? null); return '?'; }); if (!(await db.getFirstAsync(`SELECT 1 AS yes WHERE ${sql}`, ...at))) return false; }
  // a video isn't online, only that there was one: without its file there would be nothing to show
  if (kind === 'media' && row.kind === 'video' && !(await FileSystem.getInfoAsync(PHOTOS() + row.file)).exists) return false;
  if (r.table === 'pins' || r.table === 'pin_boards') row.user_id = uid;
  const cols = Object.keys(row), where = r.key.map((k) => `${k} = ?`).join(' AND ');
  if (await db.getFirstAsync(`SELECT 1 AS yes FROM ${r.table} WHERE ${where}`, ...ids)) {
    const set = cols.filter((c) => !r.key.includes(c) && c !== 'user_id');
    if (set.length) await db.runAsync(`UPDATE ${r.table} SET ${set.map((c) => `${c} = ?`).join(', ')} WHERE ${where} AND ${mine(r.table)}`, ...set.map((c) => row[c]), ...ids);
    return !!(await db.getFirstAsync(`SELECT 1 AS yes FROM ${r.table} WHERE ${where} AND ${mine(r.table)}`, ...ids));
  }
  return !!(await db.runAsync(`INSERT OR IGNORE INTO ${r.table} (${cols.join(', ')}) VALUES (${many(cols)})`, ...cols.map((c) => row[c]))).changes;
}

/** A square of roads as it is online, put together with what is here. What is remembered of it is only what this phone has itself. */
async function meetRoads(db: SQLiteDatabase, uid: string, id: string, rev: number, t: Fields, had: Fields): Promise<{ now: Fields; changed: boolean }> {
  const mineNow = async () => (await here(db, uid, { kind: 'road', ids: [id] })).items.get(keyOf('road', id))?.f ?? {};
  const before = await mineNow(), now = settleRoads(before, t, had);
  await putHere(db, uid, 'road', id, now);
  const after = await mineNow(), there = Object.fromEntries(Object.entries(t).filter(([p]) => p in after));
  if (Object.keys(there).length) await seen(db, uid, 'road', id, rev, there); else await forgetSeen(db, uid, 'road', [id]);
  return { now: settleRoads(after, t, had), changed: Object.keys(after).some((p) => !same(after[p], before[p])) };
}

/** Everything of theirs that is online and isn't here. What is here stays; where both have something, they are put together. */
async function fetchAllOf(uid: string, go: () => void) {
  const sb = (await cloud())!, db = await getDb();
  await (require('./pins') as typeof import('./pins')).pinTables(); await (require('./tripStories') as typeof import('./tripStories')).storyTables();
  let came = 0; const wishes: string[] = []; let wishBoard: string | null = null;
  for (const kind of [...KINDS, 'photo']) { const online = new Set<string>(); for (let from = 0, most = kind === 'road' ? 20 : 200, n = most; n === most; from += most) {
    go();
    const { data, error } = await sb.from(TABLE).select('id, rev, data').eq('user_id', uid).eq('kind', kind).order('id').range(from, from + most - 1);
    if (error) throw error;
    await still(uid);
    n = data?.length ?? 0;
    const there = (data ?? []).filter((r: any) => r.data) as { id: string; rev: number; data: Fields }[];
    for (const r of there) online.add(r.id);
    if (!there.length) continue;
    await inTransaction(async () => {
      await theirs(db, uid);
      if (kind === 'road') { const was = await lastSeen(db, uid); for (const r of there) if ((await meetRoads(db, uid, r.id, r.rev, r.data, was.get(keyOf(kind, r.id))?.f ?? {})).changed) came++; return; }
      const ids = there.map((r) => r.id), mineNow = kind === 'photo' ? null : await here(db, uid, { kind, ids }), was = await lastSeen(db, uid);
      for (const r of there) {
        const k = keyOf(kind, r.id), w = was.get(k), m = mineNow?.items.get(k);
        if (kind === 'photo') { await seen(db, uid, kind, r.id, r.rev, r.data); continue; }
        if (!m) {
          if (w || mineNow!.present.has(k)) continue; // deleted here, and told in a moment; or there, and not finished yet
          if (!(await putHere(db, uid, kind, r.id, r.data))) continue;
          came++;
          if (kind === 'pin' && typeof r.data.discovery_id === 'string') wishes.push(r.data.discovery_id);
          if (kind === 'board' && r.data.system === 'wish') wishBoard = r.id;
        } else {
          const now = settle(m.f, r.data, w?.f ?? null); if (kind === 'trip') await whatFor(db, uid, r.id, now);
          if (Object.keys(m.f).some((c) => !same(m.f[c], now[c]))) { await putHere(db, uid, kind, r.id, now); came++; }
        }
        await seen(db, uid, kind, r.id, r.rev, r.data);
      }
    });
  }
  const not = [...(await lastSeen(db, uid)).values()].filter((w) => w.kind === kind && w.rev && !w.away && !online.has(w.id));
  if (kind === 'road') await forgetSeen(db, uid, kind, not.map((w) => w.id)); else await isAway(db, uid, not); }
  if (came) {
    await inTransaction(async () => {
      await theirs(db, uid);
      // the wishes these pins came from aren't pinned a second time; one "Want to go", the one that is online; one pin for a place
      if (wishes.length) await writeKv(db, 'pins:wishImported', [...new Set([...((await readKv(db, 'pins:wishImported')) ?? []), ...wishes])]);
      const key = await readKv(db, 'pins:wishBoard');
      if (wishBoard && (!key || !(await db.getFirstAsync("SELECT 1 AS yes FROM kept_online WHERE user_id = ? AND kind = 'board' AND id = ?", uid, key)))) await writeKv(db, 'pins:wishBoard', wishBoard);
      await orderPins(db);
    });
    await shown();
  }
}
const isAway = async (db: SQLiteDatabase, uid: string, l: { kind: string; id: string }[]) => { if (l.length) await inTransaction(async () => { for (const x of l) await db.runAsync('UPDATE kept_online SET away = 1 WHERE user_id = ? AND kind = ? AND id = ?', uid, x.kind, x.id); }); };
/**
 * What was deleted there since this phone last asked, by another phone or by the server. Nothing is taken off this phone: what it
 * remembers as sent is made true again, and the page says what is only here.
 */
async function lookAway(uid: string, state: State, go: () => void) {
  const db = await getDb(), sb = (await cloud())!, last = state.gone, known = await kvGet<string | null>(`${GONE}${uid}`, null);
  if (last && last !== known) {
    const since = known && new Date(Date.parse(known) - 120_000).toISOString(); // a little is looked at twice: one that was being written as this was asked
    for (let from = 0, n = 500; n === 500; from += 500) {
      go();
      let q = sb.from(TABLE).select('kind, id, rev, updated_at').eq('user_id', uid).eq('size', 0);
      if (since) q = q.gt('updated_at', since);
      const { data, error } = await q.order('updated_at').order('kind').order('id').range(from, from + 499);
      if (error) throw error;
      await still(uid);
      n = data?.length ?? 0; if (!n) break;
      const was = await lastSeen(db, uid);
      await isAway(db, uid, data!.filter((r: any) => { const w = was.get(keyOf(r.kind, r.id)); return w?.rev && !w.away && w.rev < Number(r.rev); }) as any);
    }
    await kvSet(`${GONE}${uid}`, last);
  }
  // the server took something out by itself: all that is remembered is held against what is there. Work roads that aren't as they were are told again
  if (state.trimmed && state.trimmed !== (await kvGet<string | null>(`${TRIMMED}${uid}`, null))) {
    const at = new Map<string, number>();
    for (let from = 0, n = 1000; n === 1000; from += 1000) {
      go();
      const { data, error } = await sb.from(TABLE).select('kind, id, rev').eq('user_id', uid).gt('size', 0).order('kind').order('id').range(from, from + 999);
      if (error) throw error;
      await still(uid);
      n = data?.length ?? 0; for (const r of data ?? []) at.set(keyOf(r.kind, r.id), Number(r.rev));
    }
    const was = [...(await lastSeen(db, uid)).entries()].filter(([, w]) => w.rev);
    await forgetSeen(db, uid, 'road', was.filter(([k, w]) => w.kind === 'road' && at.get(k) !== w.rev).map(([, w]) => w.id));
    await isAway(db, uid, was.filter(([k, w]) => w.kind !== 'road' && !w.away && !at.has(k)).map(([, w]) => w));
    await kvSet(`${TRIMMED}${uid}`, state.trimmed);
  }
  // a drive that was deleted there, changed here and so sent again: what is written on it goes with it
  const h = await now(uid), drives = [...(await lastSeen(db, uid)).values()].filter((w) => w.kind === 'trip' && w.away && h.items.has(keyOf('trip', w.id)) && h.items.get(keyOf('trip', w.id))!.f.activity !== 'walk').map((w) => w.id);
  for (let i = 0; i < drives.length; i += 100) {
    go();
    const { data, error } = await sb.from('journeys').select('id').eq('user_id', uid).in('id', drives.slice(i, i + 100));
    if (error) throw error;
    await still(uid);
    const again = (data ?? []).map((r: any) => r.id as string);
    const held = await heldThere(uid, again); await inTransaction(async () => { await heardGone(db, uid, held); }); await forgetSeen(db, uid, 'trip', again); await forgetSeen(db, uid, 'photo', again.flatMap((id) => photosOf('trip', h.items.get(keyOf('trip', id))!.f)));
  }
}
/** Sent, and the answer never came: how did it end? After this, what is remembered is true again, also of what was deleted here meanwhile. */
async function lookWhatWent(uid: string, go: () => void) {
  const db = await getDb(), sb = (await cloud())!, was = await lastSeen(db, uid), open = [...was.values()].filter((w) => w.going);
  for (const kind of new Set(open.map((w) => w.kind))) {
    const l = open.filter((w) => w.kind === kind);
    for (let i = 0; i < l.length; i += 50) {
      go();
      const some = l.slice(i, i + 50), { data, error } = await sb.from(TABLE).select('id, rev, data').eq('user_id', uid).eq('kind', kind).in('id', some.map((w) => w.id));
      if (error) throw error;
      await still(uid);
      const at = new Map((data ?? []).filter((r: any) => r.data).map((r: any) => [r.id as string, r as { rev: number; data: Fields }])), no: typeof some = [];
      await inTransaction(async () => {
        await theirs(db, uid);
        for (const w of some) {
          const t = at.get(w.id);
          if (t && kind === 'road') { const its = Object.fromEntries(Object.entries(t.data).filter(([p]) => p in w.going! || p in w.f)); await seen(db, uid, kind, w.id, t.rev, its); }
          else if (t && same(remembered(t.data), w.going!)) await seen(db, uid, kind, w.id, t.rev, t.data);
          else if (kind !== 'photo' || w.rev) no.push(w); // a photo's file can be there without this: it stays written down until it is known
        }
      });
      await notGone(db, uid, no);
    }
  }
}
async function shown() {
  await (require('./pins') as typeof import('./pins')).refreshPins().catch(() => {});
  (require('./linkImports') as typeof import('./linkImports')).notifyPinLinks(); (require('./pinCovers') as typeof import('./pinCovers')).notifyPinCovers();
  bumpData();
}

// ───────────────────────── to the server
const FULL = (e: any) => e?.code === '54000', CLOSED = (e: any) => e?.code === '42501', REFUSED = (e: any) => /^2[23]/.test(String(e?.code ?? ''));
interface Stopped { full: boolean; roads: boolean; closed: boolean }
/** So many that don't fit in a row, and the rest aren't tried: nobody has room for a thousand questions. */
const NO_ROOM = 5;
/**
 * Sends these: first what changed, then what is new, then roads. `full`, `roads`: some of it doesn't fit any more, and the rest went.
 * `closed`: nothing new is taken just now. What the server won't take for another reason stays here, and the rest goes.
 */
async function send(uid: string, items: Item[], go: () => void): Promise<Stopped> {
  const sb = (await cloud())!, db = await getDb(), out: Stopped = { full: false, roads: false, closed: false };
  let changed = false, misses = 0;
  /** Gives back those that are there already. */
  const batch = async (l: Item[]): Promise<Item[]> => {
    if (!l.length || misses >= NO_ROOM) return [];
    go();
    await goingNow(db, uid, l);
    const { data, error } = await sb.from(TABLE).upsert(l.map((x) => ({ user_id: uid, kind: x.kind, id: x.id, data: x.f })), { onConflict: 'user_id,kind,id', ignoreDuplicates: true }).select('kind, id, rev');
    if (error) {
      if (!REFUSED(error) && !FULL(error) && !CLOSED(error)) throw error;
      await notGone(db, uid, l);
      if (CLOSED(error)) throw error;
      if (l.length === 1) { if (FULL(error)) { misses++; out.full = true; } return []; }
      const half = l.length >> 1; return [...(await batch(l.slice(0, half))), ...(await batch(l.slice(half)))];
    }
    await still(uid);
    const rev = new Map((data ?? []).map((r: any) => [keyOf(r.kind, r.id), Number(r.rev)])), old = l.filter((x) => !rev.has(keyOf(x.kind, x.id)));
    await inTransaction(async () => { await theirs(db, uid); for (const x of l) { const n = rev.get(keyOf(x.kind, x.id)); if (n) await seen(db, uid, x.kind, x.id, n, x.f, x.kind === 'photo' ? 1 : 0); } });
    await notGone(db, uid, old);
    return old;
  };
  const one = async (x: Item) => { if (misses >= NO_ROOM) return; try { changed = (await meet(uid, x, go)) || changed; } catch (e) { if (!FULL(e)) throw e; misses++; out.full = true; } };
  try {
    const was = await lastSeen(db, uid), things = items.filter((x) => x.kind !== 'road'), fresh = things.filter((x) => !was.has(keyOf(x.kind, x.id)) || x.kind === 'photo');
    for (const x of things) if (!fresh.includes(x)) await one(x);
    misses = 0;
    for (let i = 0; i < fresh.length;) {
      const l: Item[] = []; let size = 0;
      while (i < fresh.length && l.length < 50 && size < 300_000) { size += JSON.stringify(fresh[i].f).length; l.push(fresh[i++]); }
      for (const x of await batch(l)) await one(x);
    }
    const r = await sendRoads(uid, items.filter((x) => x.kind === 'road').map((x) => x.id), go);
    out.roads = r.full; changed = r.changed || changed;
  } catch (e) { if (!CLOSED(e)) throw e; await still(uid); out.closed = true; } finally { if (changed) await shown(); }
  return out;
}
/** Squares of roads: read many at a time, put together, and written only over what was read (`rev`, which the server looks at). */
async function sendRoads(uid: string, ids: string[], go: () => void): Promise<{ full: boolean; changed: boolean }> {
  const sb = (await cloud())!, db = await getDb(); let changed = false, misses = 0;
  const write = async (l: { id: string; f: Fields; mine: Fields; rev: number }[]): Promise<void> => {
    if (!l.length || misses >= NO_ROOM) return;
    go();
    await goingNow(db, uid, l.map((x) => ({ kind: 'road', id: x.id, f: x.mine })));
    const { data, error } = await sb.from(TABLE).upsert(l.map((x) => ({ user_id: uid, kind: 'road', id: x.id, data: x.f, rev: x.rev })), { onConflict: 'user_id,kind,id' }).select('id, rev');
    if (error) {
      if (!REFUSED(error) && !FULL(error) && !CLOSED(error)) throw error;
      await notGone(db, uid, l.map((x) => ({ kind: 'road', id: x.id })));
      if (CLOSED(error)) throw error;
      if (l.length === 1) { if (FULL(error)) misses++; return; }
      const half = l.length >> 1; await write(l.slice(0, half)); return write(l.slice(half));
    }
    await still(uid);
    const rev = new Map((data ?? []).map((r: any) => [r.id as string, Number(r.rev)]));
    await inTransaction(async () => { await theirs(db, uid); for (const x of l) if (rev.has(x.id)) await seen(db, uid, 'road', x.id, rev.get(x.id)!, x.mine); });
    await notGone(db, uid, l.filter((x) => !rev.has(x.id)).map((x) => ({ kind: 'road', id: x.id }))); // another phone wrote this instant: next time
  };
  for (let i = 0; i < ids.length; i += 20) {
    go();
    const some = ids.slice(i, i + 20), { data, error } = await sb.from(TABLE).select('id, rev, data, updated_at').eq('user_id', uid).eq('kind', 'road').in('id', some);
    if (error) throw error;
    await still(uid);
    const at = new Map((data ?? []).map((r: any) => [r.id as string, r])), to: Parameters<typeof write>[0] = [];
    await inTransaction(async () => {
      await theirs(db, uid);
      const was = await lastSeen(db, uid);
      for (const id of some) {
        const t = at.get(id), had = was.get(keyOf('road', id))?.f ?? {}, r = await meetRoads(db, uid, id, Number(t?.rev ?? 0), t?.data ?? {}, t ? had : {});
        changed ||= r.changed;
        const mine = (await here(db, uid, { kind: 'road', ids: [id] })).items.get(keyOf('road', id))?.f ?? {};
        if (!Object.keys(r.now).length) await forgetSeen(db, uid, 'road', [id]); else if (!t || !same(t.data, r.now)) to.push({ id, f: r.now, mine, rev: Number(t?.rev ?? 0) });
        else if (Object.keys(mine).length) await seen(db, uid, 'road', id, Number(t.rev), mine); else await forgetSeen(db, uid, 'road', [id]);
      }
    });
    for (let k = 0; k < to.length;) { const l: typeof to = []; let size = 0; while (k < to.length && size < 300_000) { size += JSON.stringify(to[k].f).length; l.push(to[k++]); } await write(l); }
  }
  return { full: misses > 0, changed };
}
/** One that is online already: read, put together with what is here, and written only over what was read. True: something changed here too. */
async function meet(uid: string, x: Item, go: () => void): Promise<boolean> {
  const sb = (await cloud())!, db = await getDb();
  let changed = false;
  for (let tries = 0; tries < 5; tries++) {
    go();
    const at = () => sb.from(TABLE).select('rev, data, held').eq('user_id', uid).eq('kind', x.kind).eq('id', x.id).maybeSingle();
    const { data: there, error } = await at();
    if (error) throw error;
    await still(uid);
    if (!there) { await forgetSeen(db, uid, x.kind, [x.id]); return changed; } // next time as a new one
    let now = x.f; const t = there.data as Fields | null;
    await inTransaction(async () => {
      await theirs(db, uid);
      const w = (await lastSeen(db, uid)).get(keyOf(x.kind, x.id)), m = x.kind === 'photo' ? x : (await here(db, uid, { kind: x.kind, ids: [x.id] })).items.get(keyOf(x.kind, x.id));
      if (!m) { now = {}; return; } // deleted here this instant: next time
      if (!t && x.kind === 'trip' && m.f.activity !== 'walk' && m.f.purpose !== 'work' && there.held && (await heardGone(db, uid, [{ id: x.id, rev: Number(there.rev) }])).size) m.f.unsure = 2;
      now = t ? settle(m.f, t, w?.f ?? null) : m.f;
      if (t && x.kind === 'trip') await whatFor(db, uid, x.id, now);
      if (!t) await forgetSeen(db, uid, 'photo', photosOf(x.kind, now)); // deleted on another phone with its photos: they go again too
      if (Object.keys(m.f).some((c) => !same(m.f[c], now[c]))) { await putHere(db, uid, x.kind, x.id, now); changed = true; }
    });
    if (!Object.keys(now).length) return changed;
    if (t && same(t, now)) { await seen(db, uid, x.kind, x.id, there.rev, now, x.kind === 'photo' ? 1 : 0); return changed; }
    await goingNow(db, uid, [{ kind: x.kind, id: x.id, f: now }]);
    const { data: wrote, error: no } = await sb.from(TABLE).update({ data: now }).eq('user_id', uid).eq('kind', x.kind).eq('id', x.id).eq('rev', there.rev).select('rev').maybeSingle();
    if (no) { if (REFUSED(no) || FULL(no) || CLOSED(no)) await notGone(db, uid, [x]); if (REFUSED(no)) return changed; throw no; }
    await still(uid);
    if (!wrote) await notGone(db, uid, [x]);
    if (wrote) { await seen(db, uid, x.kind, x.id, wrote.rev, now, x.kind === 'photo' ? 1 : 0); return changed; }
  }
  return changed; // another phone keeps writing on it: next time
}

/** Deleted here: deleted there, unless another phone has changed it since. Then it stays there, with its photos, and comes back here with the next sign-in. */
async function tellGone(uid: string, kind: string, gone: { id: string; rev: number }[], go: () => void) {
  const sb = (await cloud())!, db = await getDb();
  for (let i = 0; i < gone.length; i += 100) {
    go();
    const some = new Map(gone.slice(i, i + 100).map((x) => [x.id, x.rev])), ids = [...some.keys()];
    const { data, error } = await sb.from(TABLE).select('id, rev, size, updated_at').eq('user_id', uid).eq('kind', kind).in('id', ids);
    if (error) throw error;
    const there = (data ?? []).filter((r: any) => r.size > 0) as { id: string; rev: number; updated_at: string }[], left = new Set(there.map((r) => r.id)), unchanged = there.filter((r) => Number(r.rev) === some.get(r.id));
    if (unchanged.length) {
      const last = unchanged.reduce((a, r) => (Date.parse(r.updated_at) > Date.parse(a) ? r.updated_at : a), unchanged[0].updated_at);
      const { data: done, error: no } = await sb.from(TABLE).update({ data: null }).eq('user_id', uid).eq('kind', kind).in('id', unchanged.map((r) => r.id)).lte('updated_at', last).select('id'); // not one changed since it was read
      if (no) throw no;
      for (const r of done ?? []) left.delete(r.id);
    }
    if (left.size) {
      const { data: stays, error: no } = await sb.from(TABLE).select('data').eq('user_id', uid).eq('kind', kind).in('id', [...left]);
      if (no) throw no;
      const files = (stays ?? []).flatMap((r: any) => (r.data ? photosOf(kind, r.data) : []));
      if (files.length) await db.runAsync(`UPDATE kept_online SET used = 0 WHERE user_id = ? AND kind = 'photo' AND id IN (${many(files)})`, uid, ...files);
    }
    await still(uid);
    await forgetSeen(db, uid, kind, ids);
  }
}

/** "Delete all journeys": the walks and notes of their other phones too, as they were online by that moment (sync.ts, deleteAllSent). */
async function tellAllGone(uid: string, go: () => void) {
  const sb = (await cloud())!, db = await getDb();
  for (const by of await waitingFor(db, 'kept_all', uid)) {
    const h = await now(uid);
    for (const kind of ['trip', 'road']) for (let last = '', n = 200; n === 200;) {
      go();
      const { data, error } = await sb.from(TABLE).select('id, data').eq('user_id', uid).eq('kind', kind).gt('size', 0).lte('updated_at', by).gt('id', last).order('id').limit(200);
      if (error) throw error;
      await still(uid);
      n = data?.length ?? 0; last = data?.[n - 1]?.id ?? last;
      const go2 = (data ?? []).filter((r: any) => !h.present.has(keyOf(kind, r.id)));
      await goingNow(db, uid, go2.flatMap((r: any) => photosOf(kind, r.data)).filter((f: string) => !h.photos.has(f)).map((f: string) => ({ kind: 'photo', id: f, f: {} }))); // written down: they go once nothing shows them
      if (go2.length) { const { error: no } = await (kind === 'road' ? sb.from(TABLE).delete() : sb.from(TABLE).update({ data: null })).eq('user_id', uid).eq('kind', kind).lte('updated_at', by).in('id', go2.map((r: any) => r.id)); if (no) throw no; }
    }
    await still(uid);
    await stopWaiting(db, 'kept_all', [by], uid);
  }
}

// ───────────────────────── photos
const pathOf = (uid: string, f: string) => `${uid}/${f}`;
/** The file first: cut off between the two, it is asked again. */
async function dropPhotos(uid: string, files: string[]) {
  const sb = (await cloud())!, db = await getDb();
  for (let i = 0; i < files.length; i += 100) {
    const some = files.slice(i, i + 100);
    const { error } = await sb.storage.from(STORE).remove(some.map((f) => pathOf(uid, f)));
    if (error) throw error;
    await still(uid);
    const { error: no } = await sb.from(TABLE).update({ data: null }).eq('user_id', uid).eq('kind', 'photo').in('id', some);
    if (no) throw no;
    await forgetSeen(db, uid, 'photo', some);
  }
}
/** Said by the server when it was last asked: it has a place for these. */
export const keptThere = async () => KEEP_ONLINE && !!(await kvGet<{ open: boolean } | null>(THERE, null))?.open;
export const photosOnMobile = () => kvGet<boolean>(MOBILE, false);
export async function setPhotosOnMobile(on: boolean) { await kvSet(MOBILE, on || null); if (on) keptSoon(1000); }
/** Is this a good moment for photos? Wi-Fi, no trip being recorded, and a battery that can spare it. */
async function goodMoment(): Promise<boolean> {
  if (store.get().recording) return false;
  try {
    const N = require('@react-native-community/netinfo'), s = await (N.default ?? N).fetch();
    if (s.isConnected === false) return false;
    if (!(await photosOnMobile()) && (!['wifi', 'ethernet'].includes(s.type) || s.details?.isConnectionExpensive)) return false;
  } catch { return false; }
  try {
    const B = require('expo-battery') as typeof import('expo-battery'), state = await B.getBatteryStateAsync();
    if (state === B.BatteryState.CHARGING || state === B.BatteryState.FULL) return true;
    const level = await B.getBatteryLevelAsync();
    return !(await B.isLowPowerModeEnabledAsync()) && (level < 0 || level >= 0.25);
  } catch { return true; }
}
/** As many as this at a time; then a pause, so the phone stays cool and everything else gets its turn. */
const A_FEW = 15, PAUSE_MS = 60_000;
/** Tried since the app was opened, and not to be had: not again until they ask. */
const tried = new Set<string>();

async function sendPhotos(uid: string, state: State, wanted: string[], go: () => void): Promise<{ more: boolean; full: boolean }> {
  const sb = (await cloud())!, db = await getDb(), held = await heldPhotos(), wait = wanted.filter((f) => !tried.has(f));
  let n = 0;
  for (const f of wait) {
    const uri = PHOTOS() + f;
    if (!(await FileSystem.getInfoAsync(uri)).exists) continue;
    if (!state.room) return { more: false, full: true };
    if (n >= A_FEW || !(await goodMoment())) return { more: true, full: false };
    go();
    const b = await forOwnCopy(uri, PHOTO_MOST);
    if (!b) { tried.add(f); await holdPhoto(f); continue; }
    await still(uid);
    // written down before it goes: cut off after it, and then deleted here, its file is known to be there
    const item: Item = { kind: 'photo', id: f, f: { b: b.bytes.length, ...(b.less ? { less: 1 } : {}) } }, not = () => notGone(db, uid, [item]);
    await goingNow(db, uid, [item]);
    const { error } = await sb.storage.from(STORE).upload(pathOf(uid, f), b.bytes as unknown as ArrayBuffer, { contentType: 'image/jpeg' });
    const code = String((error as any)?.statusCode ?? (error as any)?.status ?? '');
    if (error && code !== '409' && !/already exists/i.test(error.message)) { // sent before, and the app was closed before it was written down: it is there
      if (['413', '415', '422'].includes(code)) { await not(); tried.add(f); continue; }
      if (code === '403' || /row-level security/i.test(error.message)) { await not(); const s = await look(); if (s && !s.room) return { more: false, full: true }; }
      throw error;
    }
    n++;
    const stopped = await send(uid, [item], go);
    if (stopped.full || stopped.closed) { await goingNow(db, uid, [item]); return { more: false, full: stopped.full }; } // its file is there
    if (held.has(f)) await letGo(f);
  }
  return { more: false, full: false };
}
/** Online, wanted by something here, and not on this phone. `ask`: also those another phone has sent since this one last looked. */
async function missing(uid: string, ask = false): Promise<{ f: string; b: number }[]> {
  const h = await now(uid), db = await getDb(), was = await lastSeen(db, uid), out: { f: string; b: number }[] = [], unknown: string[] = [];
  for (const f of h.photos) {
    if ((await FileSystem.getInfoAsync(PHOTOS() + f)).exists) continue;
    const w = was.get(keyOf('photo', f));
    if (w?.rev && !w.away) out.push({ f, b: Number(w.f.b ?? 0) }); else unknown.push(f);
  }
  for (let i = 0; ask && i < unknown.length; i += 100) {
    const { data, error } = await (await cloud())!.from(TABLE).select('id, rev, data').eq('user_id', uid).eq('kind', 'photo').gt('size', 0).in('id', unknown.slice(i, i + 100));
    if (error) throw error;
    await still(uid);
    for (const r of data ?? []) if (r.data) { await seen(db, uid, 'photo', r.id, r.rev, r.data, 1); out.push({ f: r.id, b: Number(r.data.b ?? 0) }); }
  }
  return out;
}
/** Written under another name until it is whole. */
async function fetchPhoto(uid: string, { f, b }: { f: string; b: number }): Promise<boolean> {
  const { data, error } = await (await cloud())!.storage.from(STORE).createSignedUrl(pathOf(uid, f), 600);
  if (error) { if (/not.?found/i.test(error.message)) return false; throw error; }
  await FileSystem.makeDirectoryAsync(PHOTOS(), { intermediates: true }).catch(() => {});
  const part = `${PHOTOS()}${f}.part`;
  try {
    const got = await FileSystem.downloadAsync(data.signedUrl, part), i: any = await FileSystem.getInfoAsync(part);
    if (got.status !== 200 || (b && i.size !== b)) throw new Error('A photo came only partly. It will be tried again.');
    await still(uid);
    await FileSystem.moveAsync({ from: part, to: PHOTOS() + f });
    return true;
  } catch (e) { await FileSystem.deleteAsync(part, { idempotent: true }).catch(() => {}); throw e; }
}
const STRAYS = 'online:strays:', WEEK = 7 * 86_400_000;
/**
 * Which photos there should be is said by what is online, never by one phone: those nothing shows are cleared, and those that are shown,
 * are here and aren't there are to be sent. So a photo goes only after its trip or pin, and again if it went missing. Asked when there
 * is something to send or to clear, when everything is fetched, and once a week.
 */
async function photosToSend(uid: string, all: boolean, go: () => void): Promise<string[]> {
  const db = await getDb(), h = await now(uid), was = await lastSeen(db, uid), { send: out, gone: g } = told(h, was), gone = g.filter((w) => w.kind === 'photo').map((w) => w.id);
  const no = (f: string) => { const w = was.get(keyOf('photo', f)); return !w?.rev || w.away; };
  if (!all && !gone.length && ![...h.photos].some(no) && Date.now() - (await kvGet<number>(`${STRAYS}${uid}`, 0)) < WEEK) { await kvSet(`${NOT_WANTED}${uid}`, null); return []; }
  go();
  const { data, error } = await (await cloud())!.rpc('kept_photos', { gone });
  if (error) throw error;
  await still(uid);
  const { unshown = [], shown: on = {} } = (data ?? {}) as { unshown?: string[]; shown?: Record<string, boolean> }, off = new Set(unshown);
  await dropPhotos(uid, unshown);
  // taken off here, and still shown by what another phone wrote since: it stays there. Or it never got there
  const stay = gone.filter((f) => !off.has(f)); for (let i = 0; i < stay.length; i += 200) await db.runAsync(`UPDATE kept_online SET used = 0 WHERE user_id = ? AND kind = 'photo' AND id IN (${many(stay.slice(i, i + 200))})`, uid, ...stay.slice(i, i + 200));
  const ours = [...h.photos].filter((f) => on[f] === false), fresh = [...h.photos].filter((f) => on[f] && no(f)), waits = new Set(out.flatMap((x) => photosOf(x.kind, x.f)));
  for (const f of ours) if (was.get(keyOf('photo', f))?.rev && (await FileSystem.getInfoAsync(PHOTOS() + f)).exists) await forgetSeen(db, uid, 'photo', [f]);
  // another phone sent these
  for (let i = 0; i < fresh.length; i += 100) {
    const { data: l, error: e } = await (await cloud())!.from(TABLE).select('id, rev, data').eq('user_id', uid).eq('kind', 'photo').gt('size', 0).in('id', fresh.slice(i, i + 100));
    if (e) throw e;
    await still(uid);
    for (const r of l ?? []) await seen(db, uid, 'photo', r.id, Number(r.rev), r.data, 1);
  }
  // not shown there, though this phone has nothing left to tell: then it is only here
  await kvSet(`${NOT_WANTED}${uid}`, [...h.photos].filter((f) => !(f in on) && !waits.has(f)));
  await kvSet(`${STRAYS}${uid}`, Date.now());
  return ours;
}
async function bringPhotos(uid: string, go: () => void): Promise<boolean> {
  let n = 0;
  for (const p of (await missing(uid, true)).filter((x) => !tried.has(x.f))) {
    if (n >= A_FEW * 2 || !(await goodMoment())) { if (n) await shown(); return true; }
    go();
    if (await fetchPhoto(uid, p)) n++; else tried.add(p.f);
  }
  if (n) await shown();
  return false;
}

// ───────────────────────── all of it
async function now(uid: string): Promise<Here> {
  const db = await getDb(); let h!: Here;
  await inTransaction(async () => { h = await here(db, uid); });
  return h;
}
/** What is to be told: new or changed here, and gone from here. */
function told(h: Here, was: Map<string, Was & { kind: string; id: string }>) {
  const bare = (x: Item) => x.f.unsure === 1 && !x.f.note && !(x.f.photos as Value[]).length; // of a drive another phone made: that one says what it was
  const send = [...h.items.values()].filter((x) => { const w = was.get(keyOf(x.kind, x.id)); return !(x.kind === 'trip' && (h.away.has(x.id) || (!w && bare(x)))) && (!w?.rev || !!w.going || changedSince(x.f, w.f)); }).sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind));
  const gone = [...was].filter(([k, w]) => (w.kind === 'photo' ? w.used && !h.photos.has(w.id) : KINDS.includes(w.kind) && w.kind !== 'road' /* the server takes those out with their drive */ && !h.items.has(k) && !h.present.has(k) && !h.blind.has(w.kind))).map(([, w]) => w);
  return { send, gone };
}

/** What didn't fit when it was last tried: kept, so the page says the same when the app is opened again. */
interface Full { things: boolean; roads: boolean; photos: boolean }
const fullNow = async (uid: string): Promise<Full> => ({ things: false, roads: false, photos: false, ...(await kvGet<Partial<Full> | null>(`${FULL_AT}${uid}`, null)) });
const isFull = async (uid: string, f: Partial<Full>) => { await kvSet(`${FULL_AT}${uid}`, { ...(await fullNow(uid)), ...f }); };
/** What is now known of what a drive was for (`unsure`, core/kept.ts). Known: the roads held for that are looked at again. */
async function whatFor(db: SQLiteDatabase, uid: string, id: string, f: Fields) {
  if (f.activity === 'walk') return;
  if (f.unsure === 2) return setReturned(db, uid, [id], true);
  if (f.unsure) return;
  const l = await unsureDrives(db, uid), had = l.delete(id) || (await returnedDrives(db, uid)).has(id);
  if (!had) return;
  await setUnsure(db, uid, l); await setReturned(db, uid, [id], false);
  await db.runAsync('UPDATE explored SET synced = 0 WHERE user_id = ? AND synced = 2 AND piece_id IN (SELECT piece_id FROM journey_pieces WHERE journey_id = ?)', uid, id);
}
/** Is the server's part there, as far as this backup has seen? Without it drives and their roads are left as they are without all this. */
export const ready = (uid: string) => KEEP_ONLINE && looked?.uid === uid && !!looked.state;
/** Of these, the drives that are deleted there and held: for work, or nobody was sure. Which deletion: `rev`. */
async function heldThere(uid: string, ids: string[]): Promise<{ id: string; rev: number }[]> {
  const sb = (await cloud())!, out: { id: string; rev: number }[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await sb.from(TABLE).select('id, rev').eq('user_id', uid).eq('kind', 'trip').eq('size', 0).eq('held', true).in('id', ids.slice(i, i + 100));
    if (error) throw error;
    for (const r of data ?? []) out.push({ id: r.id, rev: Number(r.rev) });
  }
  await still(uid);
  return out;
}
/**
 * Of these drives, about to be sent: those that were deleted there, and may have been for work. `left`: those that aren't there now, new
 * ones too. One that the server knows wasn't for work, as the phone that deleted it said, goes back with its roads and nobody is asked.
 */
export async function cameBack(uid: string, drives: string[], left: string[]): Promise<void> {
  const db = await getDb(), sb = (await cloud())!, known = new Set<string>(((await readKv(db, `away:${uid}`))?.journeys ?? []) as string[]), was = await lastSeen(db, uid), held = await heldThere(uid, drives), at = new Set<string>();
  // once there, and the server doesn't remember it any more: nobody can say
  const lost = left.filter((id) => known.has(id) || !!was.get(keyOf('trip', id))?.rev);
  for (let i = 0; i < lost.length; i += 100) {
    const { data, error } = await sb.from(TABLE).select('id').eq('user_id', uid).eq('kind', 'trip').in('id', lost.slice(i, i + 100));
    if (error) throw error;
    for (const r of data ?? []) at.add(r.id);
  }
  await still(uid);
  const back = [...held, ...lost.filter((id) => !at.has(id)).map((id) => ({ id, rev: 0 }))], those = new Set(back.map((g) => g.id)), all = new Set(drives);
  await inTransaction(async () => { await forgetHeard(db, uid, (id) => all.has(id) && !those.has(id)); await heardGone(db, uid, back); });
}
/** Deletes drives there, and says with it which were for work or not known here. False: the server can't be told that (yet), and nothing was done. */
export async function forgetDrives(uid: string, ids: string[], by: string | null): Promise<boolean> {
  if (!KEEP_ONLINE || !(await kvGet(THERE, null))) return false;
  const db = await getDb(), held = await waitingFor(db, 'held', uid), { error } = await (await cloud())!.rpc('kept_forget', { ids, held, by });
  if (error?.code === 'PGRST202' || error?.code === '42883') return false;
  if (error) throw error;
  await still(uid);
  const told = new Set(ids); await stopWaiting(db, 'held', ids.length ? held.filter((id) => told.has(id)) : held, uid);
  return true;
}
let looked: { uid: string; state: State | null } | null = null;
/**
 * Before any road is sent: what another phone has written on the trips that are here too. What a drive was for decides who sees its
 * roads, so this phone must not go by what it knew before. Nothing of this phone's is sent, and nothing that was deleted is taken off.
 */
export async function beforeRoads(uid: string, go: () => void): Promise<void> {
  if (!KEEP_ONLINE) return;
  const db = await getDb(), sb = (await cloud())!, state = await look();
  looked = { uid, state };
  if (!state) return; // as without this
  await lookWhatWent(uid, go);
  await whatTripsSay(uid, state, go);
  if (!state.open) return; // what a drive is called now can't be told there, so what it was called doesn't count
  // called work here since: that is told before its roads are taken off, or another phone would put them back
  const h = await now(uid), was = await lastSeen(db, uid);
  for (const x of h.items.values()) { const w = was.get(keyOf('trip', x.id)); if (x.kind === 'trip' && x.f.purpose === 'work' && x.f.activity !== 'walk' && w?.rev && !w.away && w.f.purpose !== 'work') try { await meet(uid, x, go); } catch (e) { if (!FULL(e) && !CLOSED(e)) throw e; } }
  const at = `${state.trips} ${state.drives}`;
  if (at === await kvGet<string | null>(`${ROADS}${uid}`, null)) return;
  // the server knows all the drives, also those of another phone. What isn't as it should be is looked at again here
  const { data, error } = await sb.rpc('kept_roads');
  if (error) throw error;
  await still(uid);
  const { missing = [], hidden = [] } = (data ?? {}) as { missing?: string[]; hidden?: string[] }, again = [...missing, ...(store.get().purposePrefs.workPrivate === false ? [] : hidden)];
  for (let i = 0; i < again.length; i += 400) { const l = again.slice(i, i + 400); await db.runAsync(`UPDATE explored SET synced = 0 WHERE user_id = ? AND synced IN (1, 2) AND piece_id IN (${l.map(() => '?').join(',')})`, uid, ...l); }
  await kvSet(`${ROADS}${uid}`, at);
}
/** Of roads this phone has only work drives on: those another phone drove for something else. They stay where they are. */
export async function ordinaryElsewhere(uid: string, among: string[]): Promise<Set<string>> {
  if (!KEEP_ONLINE || !among.length || !looked?.state?.open || looked.uid !== uid) return new Set();
  const mine = (await (await getDb()).getAllAsync<{ id: string }>(`SELECT DISTINCT journey_id id FROM journey_pieces WHERE piece_id IN (${among.map(() => '?').join(',')})`, ...among)).map((r) => r.id);
  const { data, error } = await (await cloud())!.rpc('kept_ordinary', { among, mine });
  if (error) throw error;
  await still(uid);
  return new Set((data ?? []) as string[]);
}
async function whatTripsSay(uid: string, state: State, go: () => void): Promise<void> {
  const db = await getDb(), sb = (await cloud())!;
  const known = await kvGet<string | null>(`${TRIPS}${uid}`, null);
  if (!state.trips || state.trips === known) return;
  const since = known && new Date(Date.parse(known) - 120_000).toISOString(), was = await lastSeen(db, uid), to: string[] = [];
  for (let from = 0, n = 1000; n === 1000; from += 1000) {
    go();
    let q = sb.from(TABLE).select('id, rev').eq('user_id', uid).eq('kind', 'trip').gt('size', 0);
    if (since) q = q.gt('updated_at', since);
    const { data, error } = await q.order('id').range(from, from + 999);
    if (error) throw error;
    n = data?.length ?? 0; for (const r of data ?? []) if (was.get(keyOf('trip', r.id))?.rev !== Number(r.rev)) to.push(r.id);
  }
  await still(uid);
  const h = await now(uid), ours = to.filter((id) => h.items.has(keyOf('trip', id))); let came = false;
  for (let i = 0; i < ours.length; i += 50) {
    go();
    const some = ours.slice(i, i + 50), { data, error } = await sb.from(TABLE).select('id, rev, data').eq('user_id', uid).eq('kind', 'trip').gt('size', 0).in('id', some);
    if (error) throw error;
    await still(uid);
    await inTransaction(async () => {
      const at = await lastSeen(db, uid), ourNow = (await here(db, uid, { kind: 'trip', ids: some })).items;
      for (const r of (data ?? []) as { id: string; rev: number; data: Fields }[]) {
        const m = ourNow.get(keyOf('trip', r.id)); if (!m) continue;
        const then = settle(m.f, r.data, at.get(keyOf('trip', r.id))?.f ?? null);
        if (Object.keys(m.f).some((c) => !same(m.f[c], then[c]))) { await putHere(db, uid, 'trip', r.id, then); came = true; }
        await whatFor(db, uid, r.id, then);
        await seen(db, uid, 'trip', r.id, Number(r.rev), r.data);
      }
    });
  }
  await kvSet(`${TRIPS}${uid}`, state.trips);
  if (came) await shown();
}
/** One round of everything but the photos, as the last thing a backup sends (sync.ts). `go` throws when it has to stop. */
export async function keepOnline(uid: string, o: { restore?: boolean; asked?: boolean }, go: () => void): Promise<void> {
  if (!KEEP_ONLINE) return;
  const db = await getDb();
  round = null;
  const state = looked?.uid === uid ? looked.state : await look(); looked = null;
  if (!state) { for (const by of await waitingFor(db, 'kept_all', uid)) await stopWaiting(db, 'kept_all', [by], uid); await stopWaiting(db, 'held', await waitingFor(db, 'held', uid), uid); await db.runAsync('DELETE FROM kept_online WHERE user_id = ?', uid); for (const k of [RESTORED, GONE, FULL_AT, STRAYS, TRIMMED, NOT_WANTED, TRIPS, ROADS]) await db.runAsync('DELETE FROM kv WHERE k = ?', `${k}${uid}`); return; } // nothing of theirs is there
  if (o.asked) tried.clear();
  await tellAllGone(uid, go); // before a restore, which would bring them back
  await lookWhatWent(uid, go);
  const all = o.restore || (await kvGet<number>(`${RESTORED}${uid}`, 0)) !== KNOWS;
  if (all) {
    await fetchAllOf(uid, go); // closed half-way: all of it again. Nothing of this phone's is sent before it has worked once
    await kvSet(`${RESTORED}${uid}`, KNOWS);
  }
  await lookAway(uid, state, go);
  const h = await now(uid), was = await lastSeen(db, uid), { send: out, gone } = told(h, was);
  const used = [...h.photos].filter((f) => was.get(keyOf('photo', f)) && !was.get(keyOf('photo', f))!.used);
  for (let i = 0; i < used.length; i += 200) await db.runAsync(`UPDATE kept_online SET used = 1 WHERE user_id = ? AND kind = 'photo' AND id IN (${many(used.slice(i, i + 200))})`, uid, ...used.slice(i, i + 200));
  // first what makes room. With a trip its photos, also one that this phone never heard had arrived
  await goingNow(db, uid, gone.filter((w) => !w.away).flatMap((w) => photosOf(w.kind, w.f)).filter((f) => !h.photos.has(f) && !was.has(keyOf('photo', f))).map((f) => ({ kind: 'photo', id: f, f: {} })));
  for (const kind of [...KINDS].reverse()) if (kind !== 'road') await tellGone(uid, kind, gone.filter((w) => w.kind === kind), go);
  await forgetSeen(db, uid, 'road', [...was].filter(([k, w]) => w.kind === 'road' && !h.items.has(k) && !h.present.has(k)).map(([, w]) => w.id));
  const stopped = state.open ? await send(uid, out, go) : { full: false, roads: false, closed: true };
  await isFull(uid, { things: stopped.full, roads: stopped.roads });
  // written there again: what was heard of its deletion, and answered, is over
  await inTransaction(async () => { const at = await lastSeen(db, uid); await forgetHeard(db, uid, (id) => { const w = at.get(keyOf('trip', id)); return !!w?.rev && !w.away && !w.going; }); });
  // of those another phone had deleted before: nothing went, and it is told all the same
  if (!(await waitingFor(db, 'journey', uid)).length && !(await waitingFor(db, 'all', uid)).length) { const l = await waitingFor(db, 'held', uid); if (l.length) await forgetDrives(uid, [], null); }
  round = { uid, state, closed: stopped.closed, all };
}
let round: { uid: string; state: State; closed: boolean; all: boolean } | null = null;
/** Then its photos, once all the rest of the backup is done: they take the longest. */
export async function keepPhotos(uid: string, go: () => void): Promise<void> {
  const r = round; round = null;
  if (!r || r.uid !== uid) return;
  const wanted = await photosToSend(uid, r.all, go);
  const up = r.closed ? { more: false, full: false } : await sendPhotos(uid, r.state, wanted, go);
  await isFull(uid, { photos: up.full });
  if ((await bringPhotos(uid, go)) || up.more) keptSoon(PAUSE_MS);
}

/** What the page says of it: null while it is off or the server can't do it. Nothing is asked of anybody. */
export interface Counts { walks: number; notes: number; pins: number; other: number }
export interface KeptSummary {
  open: boolean; /** going with the next backup: walks, trips with something written on them, pins, and the rest */ waits: Counts; /** not going: there is no room, or it is closed */ stays: Counts;
  /** deleted online by another phone, and still here. Trips by their id */ away: { trips: string[]; walks: number; pins: number; boards: number; other: number; photos: number };
  /** photos waiting to go, and to come · that don't fit any more · saved a little smaller than they are here · videos, which never go */
  going: number; coming: number; noRoom: number; smaller: number; videos: number; /** the photos it counts, by file */ photos: Set<string>; stray: Set<string>;
}
/** `journal`: the server has room for what is written on a drive with the drive itself, so that isn't only here when it can't go here. `saved`: the photos that are there already. */
export async function keptSummary(uid: string, journal = false, saved = new Set<string>()): Promise<KeptSummary | null> {
  const there = KEEP_ONLINE ? await kvGet<{ open: boolean } | null>(THERE, null) : null;
  if (!there || uid === 'local') return null;
  const h = await now(uid).catch(() => null);
  if (!h) return null;
  const was = await lastSeen(await getDb(), uid), { send: out } = told(h, was), held = await heldPhotos(), full = await fullNow(uid), none = (): Counts => ({ walks: 0, notes: 0, pins: 0, other: 0 });
  const s: KeptSummary = { open: there.open, waits: none(), stays: none(), away: { trips: [], walks: 0, pins: 0, boards: 0, other: 0, photos: 0 }, going: 0, coming: 0, noRoom: 0, smaller: 0, videos: h.videos, photos: h.photos, stray: h.stray };
  const pins = new Set(out.filter((x) => x.kind === 'pin').map((x) => x.id)), walk = (x: Item) => x.f.activity === 'walk', said = (x: Item) => !!(x.f.note || x.f.purpose || (x.f.photos as Value[]).length);
  for (const x of out) {
    const to = !there.open || (x.kind === 'road' ? full.roads : full.things) ? s.stays : s.waits;
    if (journal && to === s.stays && x.kind === 'trip' && !walk(x)) continue;
    if (x.kind === 'trip') to[walk(x) ? 'walks' : said(x) ? 'notes' : 'other']++; else if (x.kind === 'pin') to.pins++; else if (x.kind !== 'on_board' || !pins.has(x.id.split('|')[1])) to.other++; // where a pin is goes with the pin
  }
  const going = new Set(out.map((x) => keyOf(x.kind, x.id)));
  for (const [k, x] of h.items) if (was.get(k)?.away && !going.has(k)) { if (x.kind === 'trip') { if (walk(x)) s.away.walks++; else if (said(x)) s.away.trips.push(x.id); } else if (x.kind === 'pin') s.away.pins++; else if (x.kind === 'board') s.away.boards++; else s.away.other++; }
  const unwanted = new Set(await kvGet<string[] | null>(`${NOT_WANTED}${uid}`, null) ?? []), waits = new Set(out.flatMap((x) => photosOf(x.kind, x.f)));
  const shownBy = new Set([...h.items].filter(([k, x]) => !(x.kind === 'trip' && h.away.has(x.id)) && (!was.get(k)?.away || going.has(k))).flatMap(([, x]) => photosOf(x.kind, x.f)));
  for (const f of h.photos) {
    const w = was.get(keyOf('photo', f)), is = (await FileSystem.getInfoAsync(PHOTOS() + f)).exists;
    if (!waits.has(f) && (!shownBy.has(f) || w?.away || (!w?.rev && unwanted.has(f)))) { if (is) s.away.photos++; } else if (w?.rev && !w.away) { if (w.f.less) s.smaller++; if (!is) s.coming++; } else if (is && !held.has(f)) { if (saved.has(f) && (!there.open || full.photos || full.things)) continue; if (full.photos || (full.things && waits.has(f))) s.noRoom++; else s.going++; }
  }
  return s;
}
/** Deleted here, and still online until there is reception. */
export async function keptDeletions(uid: string): Promise<number> {
  if (!KEEP_ONLINE || !(await kvGet(THERE, null))) return 0;
  const h = await now(uid).catch(() => null); // never in the way of signing out
  return h ? told(h, await lastSeen(await getDb(), uid)).gone.length : 0;
}

/**
 * Before the account goes: every photo of theirs out of the store, or an error, and then nothing else is deleted. Those only online
 * come to this phone first, so that none is lost if it stops half-way. What is in the table goes with the account itself.
 */
export async function removeKeptPhotos(uid: string, notHome: Error): Promise<void> {
  if (!KEEP_ONLINE || !(await look())) return;
  const sb = (await cloud())!, db = await getDb(), bucket = sb.storage.from(STORE);
  for (let before = Infinity; ;) {
    const files: string[] = [];
    for (let offset = 0, n = 1000; n === 1000; offset += 1000) {
      const { data, error } = await bucket.list(uid, { limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } });
      if (error || !data) throw error ?? new Error('no list');
      n = data.length; files.push(...data.map((x) => x.name));
    }
    if (!files.length) return;
    if (files.length >= before) throw new Error('photos left');
    before = files.length;
    try { const on = new Set(files); for (const p of await missing(uid, true)) if (on.has(p.f)) await fetchPhoto(uid, p); } catch { throw notHome; }
    for (let i = 0; i < files.length; i += 100) {
      const some = files.slice(i, i + 100);
      // noted first: somebody who keeps their account after all gets them sent again
      const { error: no } = await sb.from(TABLE).delete().eq('user_id', uid).eq('kind', 'photo').in('id', some);
      if (no) throw no;
      await forgetSeen(db, uid, 'photo', some);
      const { error } = await bucket.remove(some.map((f) => pathOf(uid, f)));
      if (error) throw error;
    }
  }
}

// ───────────────────────── when
/** A trip is being recorded: everything else waits, and looks again this much later. */
const WHILE_DRIVING_MS = 5 * 60_000;
let timer: ReturnType<typeof setTimeout> | null = null, due = 0;
/** Something changed: a backup in a little while. Many changes are one, and it never waits for ever. */
export function keptSoon(ms = 20_000) {
  if (!KEEP_ONLINE || !store.get().cloud.signedIn) return;
  const at = Date.now() + ms;
  if (timer && due <= at) return;
  if (timer) clearTimeout(timer);
  due = at;
  timer = setTimeout(() => { timer = null; if (store.get().recording) return keptSoon(WHILE_DRIVING_MS); (require('./sync') as typeof import('./sync') | undefined)?.fullSync().catch(() => {}); /* none: the test it began in is over */ }, ms);
  (timer as any)?.unref?.();
}
let watching = false;
/** Notes, photos and trips say that they changed by themselves (`bumpData`); what a backup changes isn't one. */
export function watchKept() {
  if (!KEEP_ONLINE || watching) return;
  watching = true;
  let v = store.get().dataVersion;
  store.subscribe(() => { const s = store.get(); if (s.dataVersion === v) return; v = s.dataVersion; if (!s.cloud.syncing) keptSoon(30_000); });
}
