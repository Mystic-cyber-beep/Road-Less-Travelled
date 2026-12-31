import { useEffect, useState } from 'react';
import { LonLat, haversine } from '../core/geo';
import { OutingCandidate, OutingPrefs, normalizePrefs, withBudget } from '../core/outings';
import {
  Board, BoardDay, BoardEntry, BoardPlan, Pin, PinSource, WishEntry, absorb, pinGone, assignDay as assignDayPure, chooseStart, findPin, samePinPlace,
  moveEntry as moveEntryPure, newPin, pinAsPlace, pinLabel, planFromBoard, postPhoto, reconcilePosts, wishPin,
} from '../core/pins';
import { getDb, getDbBeside, inTransaction, kvGet, kvSet, uuid } from '../data/db';
import { AccountId, CommunityState, hiddenFrom } from '../core/communityPosts';
import { store, toast } from '../state/store';
import { onForget } from '../state/forget';

/**
 * My Pins storage (on this phone, private): boards, pins and the many-to-many link between them,
 * plus optional itinerary days. Additive tables, created on startup; nothing existing is changed.
 * The old Want to go list (discoveries with wish = 1) is copied into a "Want to go" board once per
 * entry; the entries themselves stay exactly as they were (still readable in Discoveries).
 */
export type { Board, BoardDay, BoardEntry, Pin, PinSource } from '../core/pins';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS pin_boards (
    id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, cover_pin TEXT, country TEXT, region TEXT,
    starts_at INTEGER, ends_at INTEGER, someday INTEGER NOT NULL DEFAULT 0, start TEXT, system TEXT,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS pins (
    id TEXT PRIMARY KEY NOT NULL, place_id TEXT NOT NULL, place TEXT NOT NULL, origin TEXT NOT NULL,
    post_id TEXT, route_id TEXT, title TEXT, discovery_id TEXT, photo TEXT, credit TEXT, note TEXT,
    visited_at INTEGER, withdrawn INTEGER NOT NULL DEFAULT 0, lon REAL NOT NULL, lat REAL NOT NULL, created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS pins_place ON pins(place_id);
  CREATE TABLE IF NOT EXISTS board_pins (
    board_id TEXT NOT NULL, pin_id TEXT NOT NULL, added_at INTEGER NOT NULL, day_id TEXT, ord REAL NOT NULL DEFAULT 0,
    PRIMARY KEY (board_id, pin_id)
  );
  CREATE INDEX IF NOT EXISTS board_pins_pin ON board_pins(pin_id);
  CREATE TABLE IF NOT EXISTS board_days (id TEXT PRIMARY KEY NOT NULL, board_id TEXT NOT NULL, label TEXT NOT NULL, ord REAL NOT NULL);
`;

export interface PinsState { boards: Board[]; pins: Pin[]; entries: BoardEntry[]; days: BoardDay[] }
const EMPTY: PinsState = { boards: [], pins: [], entries: [], days: [] };

let schema: Promise<void> | null = null;
let cache: PinsState | null = null;
let waiting: Promise<PinsState> | null = null;
let line: Promise<unknown> = Promise.resolve();
/**
 * One thing at a time: a read of the storage that began before a save, and ends after it, would put the old list back
 * over the new one, and two presses at once would each find the place not saved yet. Never call one from inside another.
 */
function turn<R>(f: () => Promise<R>): Promise<R> { const run = line.then(f); line = run.catch(() => {}); return run; }
/** Goes up when everything is deleted: a save that was waiting then must not put anything back. */
let era = 0;
class Forgotten extends Error { constructor() { super('Everything was deleted meanwhile'); } }
const SAVING = 'Saving…';
let slow = 0;
/** A change somebody asked for, in its turn. When it has to wait (the storage can be busy), it says so after a second. */
async function save<R>(f: (stop: () => boolean) => Promise<R>): Promise<R> {
  const was = era, stop = () => era !== was;
  let late = false;
  const t = setTimeout(() => { late = true; slow++; toast(SAVING, 'time-outline'); emit(); }, 1000);
  try {
    await loadPins();
    return await turn(async () => { if (stop()) throw new Forgotten(); const r = await f(stop); if (stop()) throw new Forgotten(); return r; });
  } finally {
    clearTimeout(t);
    if (late) { slow--; if (store.get().toast?.text === SAVING) store.set({ toast: null }); emit(); }
  }
}
type Db = Awaited<ReturnType<typeof getDb>>;
/** Several writes that are all there or not there at all, wherever the app is closed. */
async function together(f: (d: Db) => Promise<void>) { await db(); const d = await getDb(); await inTransaction(() => f(d)); }
let version = 0;
const listeners = new Set<() => void>();
const emit = () => { version++; listeners.forEach((f) => f()); };

async function db() {
  const d = await getDbBeside(); // a pin saved while something else is being saved, and fails, stays saved
  if (!schema) schema = d.execAsync(SCHEMA).catch((e) => { schema = null; throw e; });
  await schema;
  return d;
}

const rowBoard = (r: any): Board => ({
  id: r.id, name: r.name, coverPinId: r.cover_pin, country: r.country, region: r.region, startsAt: r.starts_at, endsAt: r.ends_at,
  someday: !!r.someday, start: r.start ? JSON.parse(r.start) : null, system: r.system, createdAt: r.created_at, updatedAt: r.updated_at,
});
const rowPin = (r: any): Pin => ({
  id: r.id, place: JSON.parse(r.place), origin: r.origin, postId: r.post_id, routeId: r.route_id, title: r.title, discoveryId: r.discovery_id,
  ...postPhoto(r), note: r.note, visitedAt: r.visited_at, withdrawn: !!r.withdrawn, createdAt: r.created_at,
});

async function writePin(p: Pin, d?: Db) {
  await (d ?? await db()).runAsync(
    'INSERT OR REPLACE INTO pins (id, place_id, place, origin, post_id, route_id, title, discovery_id, photo, credit, note, visited_at, withdrawn, lon, lat, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    p.id, p.place.id, JSON.stringify(p.place), p.origin, p.postId ?? null, p.routeId ?? null, p.title ?? null, p.discoveryId ?? null,
    p.photo ?? null, p.credit ?? null, p.note ?? null, p.visitedAt ?? null, p.withdrawn ? 1 : 0, p.place.lonlat[0], p.place.lonlat[1], p.createdAt,
  );
}
async function writeBoard(b: Board, d?: Db) {
  await (d ?? await db()).runAsync(
    'INSERT OR REPLACE INTO pin_boards (id, name, cover_pin, country, region, starts_at, ends_at, someday, start, system, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    b.id, b.name, b.coverPinId ?? null, b.country ?? null, b.region ?? null, b.startsAt ?? null, b.endsAt ?? null, b.someday ? 1 : 0,
    b.start ? JSON.stringify(b.start) : null, b.system ?? null, b.createdAt, b.updatedAt,
  );
}

async function readAll(given?: Db): Promise<PinsState> {
  const d = given ?? await db();
  return {
    boards: (await d.getAllAsync<any>('SELECT * FROM pin_boards ORDER BY created_at')).map(rowBoard),
    pins: (await d.getAllAsync<any>('SELECT * FROM pins')).map(rowPin),
    entries: (await d.getAllAsync<any>('SELECT * FROM board_pins')).map((r) => ({ boardId: r.board_id, pinId: r.pin_id, addedAt: r.added_at, dayId: r.day_id, ord: r.ord })),
    days: (await d.getAllAsync<any>('SELECT * FROM board_days')).map((r) => ({ id: r.id, boardId: r.board_id, label: r.label, ord: r.ord })),
  };
}

// ——— Feed posts: is the source still published? ———

type PostResolver = (postId: string) => Promise<boolean>;
/** Default: the editorial sample posts, and the on-phone test community (approved posts only). */
let postResolver: PostResolver = async (postId) => {
  if (postId.startsWith('sample:')) return (require('../core/community') as typeof import('../core/community')).SAMPLE_POSTS.some((p) => p.id === postId);
  // the on-phone test community: withdrawn posts are removed, others wait or are hidden; one this person reported, or by
  // somebody they blocked, is gone for them ("test-seed-…" are the ones it comes with)
  if (/^(post|test-seed)-/.test(postId)) {
    const s = await kvGet<CommunityState | null>('community:test:v1', null), p = s?.posts?.find((x) => x.id === postId);
    if (s && p && hiddenFrom(s, await kvGet<AccountId>('community:test:as', 'explorer-a'), p)) return false;
    return postId.startsWith('test-seed-') || p?.status === 'approved';
  }
  return true; // a source this build can't check: keep it as it is
};
/** The feed can supply its own check (e.g. a live backend) for whether a post is still published. */
export function setPostResolver(f: PostResolver) { postResolver = f; cache = null; }

/** Pins from withdrawn posts keep only the private place reference (no media, no link). */
async function reconcile(s: PinsState): Promise<PinsState> {
  const ids = [...new Set(s.pins.map((p) => p.postId).filter((x): x is string => !!x))];
  if (!ids.length) return s;
  const ok = new Map<string, boolean>();
  for (const id of ids) ok.set(id, await postResolver(id).catch(() => true)); // unknown (offline): keep as is
  const next = reconcilePosts(s.pins, (id) => ok.get(id) !== false);
  const changed = next.filter((p, i) => p !== s.pins[i]);
  for (const p of changed) await writePin(p);
  return changed.length ? { ...s, pins: next } : s;
}

// ——— The old Want to go list ———

const WISH_DONE = 'pins:wishImported';
const WISH_BOARD = 'pins:wishBoard';

/**
 * Copy Want to go entries into the "Want to go" board, once each (an entry you later unpin isn't
 * brought back). The entries stay in Discoveries, untouched. Ticked as been-there since: the pin
 * is marked visited.
 */
export async function migrateWishlist(): Promise<number> {
  const d = await db();
  const me = store.get().me.id;
  const rows = await d.getAllAsync<Omit<WishEntry, 'wish'> & { wish: number }>('SELECT id, title, category, lat, lon, note, created_at, wish FROM discoveries WHERE user_id = ?', me).catch(() => []);
  const done = new Set(await kvGet<string[]>(WISH_DONE, []));
  const fresh = rows.filter((r) => r.wish && !done.has(r.id));
  const pins = (await d.getAllAsync<any>('SELECT * FROM pins WHERE discovery_id IS NOT NULL')).map(rowPin);
  // been there since it was pinned: mark the pin visited
  for (const p of pins) {
    const r = rows.find((x) => x.id === p.discoveryId);
    if (r && !r.wish && !p.visitedAt) await writePin({ ...p, visitedAt: Date.now() });
  }
  if (!fresh.length) return 0;
  let boardId = await kvGet<string | null>(WISH_BOARD, null);
  const exists = boardId ? await d.getFirstAsync('SELECT id FROM pin_boards WHERE id = ?', boardId) : null;
  if (!boardId && !exists) {
    const now = Date.now();
    const b: Board = { id: uuid(), name: 'Want to go', someday: true, system: 'wish', createdAt: now, updatedAt: now };
    await writeBoard(b);
    boardId = b.id;
    await kvSet(WISH_BOARD, boardId);
  } else if (!exists) { // the board was deleted: new entries stay in Discoveries only
    await kvSet(WISH_DONE, [...done, ...fresh.map((r) => r.id)]);
    return 0;
  }
  const all = (await d.getAllAsync<any>('SELECT * FROM pins')).map(rowPin);
  for (const r of fresh) {
    const ref = await kvGet<{ id: string; kind?: string; wikidata?: string } | null>(`placeref:${r.id}`, null);
    let pin = wishPin({ ...r, wish: true }, uuid(), ref);
    const same = all.find((p) => p.origin !== 'route' && findPin([p], { kind: 'place', place: pinAsPlace(pin) }));
    if (same) pin = same;
    else { await writePin(pin); all.push(pin); }
    const n = await d.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM board_pins WHERE board_id = ?', boardId);
    await d.runAsync('INSERT OR IGNORE INTO board_pins (board_id, pin_id, added_at, day_id, ord) VALUES (?, ?, ?, NULL, ?)', boardId, pin.id, r.created_at, n?.n ?? 0);
    done.add(r.id);
  }
  await kvSet(WISH_DONE, [...done]);
  return fresh.length;
}

// ——— Loading ———

/** The board a first save makes, and where a place found on no board goes. */
export const FIRST_BOARD = 'Places to go';

/**
 * A place saved just as the app was closed could be left on no board (saving it and putting it on its board used to be
 * two steps), and then it went for good with the next one taken off. It goes on a board now.
 */
async function bringBack(s: PinsState): Promise<PinsState> {
  const real = (x: PinsState) => { const b = new Set(x.boards.map((y) => y.id)), p = new Set(x.pins.map((y) => y.id)); return (e: BoardEntry) => b.has(e.boardId) && p.has(e.pinId); };
  const lost = (x: PinsState) => { const on = new Set(x.entries.filter(real(x)).map((e) => e.pinId)); return x.pins.filter((p) => !on.has(p.id)); };
  if (s.entries.every(real(s)) && !lost(s).length) return s;
  let links = false, covers = false;
  await together(async (d) => {
    const now = await readAll(d), pins = lost(now); // looked at again: a restore can have been half-way
    // rows of a pin or a board that is gone (a pin moved just after it was removed): nobody sees them
    await d.runAsync('DELETE FROM board_pins WHERE pin_id NOT IN (SELECT id FROM pins) OR board_id NOT IN (SELECT id FROM pin_boards)');
    if (!pins.length) return;
    const kept = now.pins.filter((p) => !pins.includes(p));
    let b: Board | null = null;
    for (const p of pins) {
      const i = kept.findIndex((x) => (p.origin === 'route' ? x.origin === 'route' && !!p.routeId && x.routeId === p.routeId : x.origin !== 'route' && samePinPlace(x.place, p.place)));
      if (i >= 0) { // the place is saved already: one pin of it, with what they had written on either
        const r = await joinPins(d, kept[i], p); kept[i] = r.pin; links ||= r.links; covers ||= r.covers;
        continue;
      }
      if (!b) { b = now.boards.find((x) => x.name === FIRST_BOARD) ?? newBoard({ name: FIRST_BOARD }); await writeBoard({ ...b, updatedAt: Date.now() }, d); }
      await putOn(d, b.id, p.id, p.createdAt);
      kept.push(p);
    }
  });
  if (links) (require('./linkImports') as typeof import('./linkImports')).notifyPinLinks();
  if (covers) (require('./pinCovers') as typeof import('./pinCovers')).notifyPinCovers();
  return readAll();
}
/** `extra`, on no board, is the same place as `pin`: what only it knew goes over (its ids, note, visit, links, own photo), then it goes. */
async function joinPins(d: Db, pin: Pin, extra: Pin): Promise<{ pin: Pin; links: boolean; covers: boolean }> {
  const next = absorb(pin, extra.postId ? { kind: 'post', postId: extra.postId, place: extra.place, photo: extra.photo, credit: extra.credit } : { kind: 'place', place: pinAsPlace(extra) });
  const note = [...new Set([pin.note, extra.note].map((x) => x?.trim()).filter((x): x is string => !!x))].join('\n');
  const out: Pin = { ...next, note: note || null, visitedAt: pin.visitedAt ?? extra.visitedAt ?? null, discoveryId: pin.discoveryId ?? extra.discoveryId ?? null };
  await writePin(out, d);
  const move = async (k: string, both: (a: any, b: any) => any) => {
    const r = await d.getFirstAsync<{ v: string }>('SELECT v FROM kv WHERE k = ?', k);
    let all: any = null; try { all = JSON.parse(r?.v ?? 'null'); } catch {}
    if (!all?.[extra.id]) return false;
    all[pin.id] = both(all[pin.id], all[extra.id]); delete all[extra.id];
    await d.runAsync('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', k, JSON.stringify(all));
    return true;
  };
  const list = (x: any) => (Array.isArray(x) ? x : x ? [x] : []);
  const links = await move('pins:links', (a, b) => [...list(a), ...list(b).filter((l) => !list(a).some((m) => m?.url === l?.url && m?.app === l?.app))]);
  const covers = await move('pins:covers', (a, b) => a ?? b);
  await d.runAsync('UPDATE pin_boards SET cover_pin = ? WHERE cover_pin = ?', pin.id, extra.id);
  await d.runAsync('DELETE FROM pins WHERE id = ?', extra.id);
  return { pin: out, links, covers };
}

/** Everything, loaded once and kept in memory (small); read again after each change. */
export async function loadPins(force = false): Promise<PinsState> {
  if (cache && !force) return cache;
  // one that hasn't begun yet will see everything saved up to now
  return (waiting ??= turn(async () => {
    waiting = null;
    const was = era;
    await migrateWishlist().catch((e) => console.warn('[pins] wishlist', String(e)));
    const s = await bringBack(await reconcile(await readAll()));
    if (was !== era) return EMPTY; // read before everything was deleted
    return (cache = s);
  }));
}

/** Create the tables and bring the Want to go list over (called on startup). */
export async function initPins() { await loadPins(true); emit(); }

/** Reload from storage (and bring over any Want to go places saved the old way since): on opening My Pins. */
export async function refreshPins() { await loadPins(true); emit(); }

async function refresh() { const was = era, s = await readAll(); if (was === era) { cache = s; emit(); } return s; }

/**
 * Everything is being deleted: called before and after. Nothing stays in memory and no save that is waiting goes ahead.
 * It waits for nothing: storage that never answers must not keep somebody from deleting what is theirs.
 */
export function forgetPins() {
  era++; cache = null; waiting = null; emit();
}

/** A change has been waiting for more than a second. */
export const useSaving = () => { usePins(); return slow > 0; };
/** The pins state, kept current. */
export function usePins(): PinsState & { ready: boolean } {
  const [, setV] = useState(0);
  useEffect(() => {
    const f = () => setV((v) => v + 1);
    listeners.add(f);
    loadPins().then(f).catch(() => {});
    return () => { listeners.delete(f); };
  }, []);
  return { ...(cache ?? EMPTY), ready: !!cache };
}
export const pinsVersion = () => version;

// ——— Boards ———

export interface BoardSummary { board: Board; count: number; cover: Pin | null; pins: Pin[] }

/** Worked out only when asked: the photo lists are big. */
const hasPhoto = (p: Pin) => (require('./placeGallery') as typeof import('./placeGallery')).hasKnownPhoto(pinAsPlace(p));
export function summarise(s: PinsState, b: Board): BoardSummary {
  const pins = boardPins(s, b.id);
  const cover = pins.find((p) => p.id === b.coverPinId) ?? pins.find((p) => p.photo) ?? pins.find((p) => hasPhoto(p)) ?? pins[0] ?? null;
  return { board: b, count: pins.length, cover, pins };
}
/** A board's pins, newest first. */
export function boardPins(s: PinsState, boardId: string): Pin[] {
  const es = s.entries.filter((e) => e.boardId === boardId).sort((a, b) => b.addedAt - a.addedAt);
  return es.map((e) => s.pins.find((p) => p.id === e.pinId)).filter((p): p is Pin => !!p);
}

/** Boards with their counts and covers: the most recently changed first, Want to go last unless it's the only one. */
export async function listBoards(): Promise<BoardSummary[]> {
  const s = await loadPins();
  return sortBoards(s).map((b) => summarise(s, b));
}
export const sortBoards = (s: PinsState) => [...s.boards].sort((a, b) => (a.system === 'wish' ? 1 : 0) - (b.system === 'wish' ? 1 : 0) || b.updatedAt - a.updatedAt);

type NewBoard = { name: string } & Partial<Pick<Board, 'country' | 'region' | 'startsAt' | 'endsAt' | 'someday' | 'start'>>;
function newBoard(init: NewBoard): Board {
  const name = init.name.trim().slice(0, 60) || 'New board';
  const now = Date.now();
  return { id: uuid(), name, country: init.country ?? null, region: init.region ?? null, startsAt: init.startsAt ?? null, endsAt: init.endsAt ?? null,
    someday: init.someday ?? !(init.startsAt || init.endsAt), start: init.start ?? null, createdAt: now, updatedAt: now };
}
export async function createBoard(init: NewBoard): Promise<Board> {
  return save(async () => { const b = newBoard(init); await writeBoard(b); await refresh(); return b; });
}

export async function updateBoard(id: string, patch: Partial<Omit<Board, 'id' | 'createdAt'>>): Promise<void> {
  await save(async () => {
    const b = (await readAll()).boards.find((x) => x.id === id);
    if (!b) return;
    const next = { ...b, ...patch, updatedAt: Date.now() };
    if (patch.name !== undefined) next.name = patch.name.trim().slice(0, 60) || b.name;
    await writeBoard(next);
    await refresh();
  });
}
export const renameBoard = (id: string, name: string) => updateBoard(id, { name });
export async function setCover(boardId: string, pinId: string): Promise<void> {
  await save(async () => {
    await together(async (d) => { await stillOn(d, boardId, pinId); await d.runAsync('UPDATE pin_boards SET cover_pin = ?, updated_at = ? WHERE id = ?', pinId, Date.now(), boardId); });
    await refresh();
  });
}

/** Delete a board (screens ask first). Its pins stay on any other board they're on; pins on no other board go. */
export async function deleteBoard(id: string): Promise<void> {
  // its trip story goes with it (never the journeys in it)
  await (require('./tripStories') as typeof import('./tripStories')).deleteTrip(id);
  await save(async () => {
    await together(async (d) => {
      const on = (await d.getAllAsync<{ pin_id: string }>('SELECT pin_id FROM board_pins WHERE board_id = ?', id)).map((r) => r.pin_id);
      await d.runAsync('DELETE FROM board_pins WHERE board_id = ?', id);
      await d.runAsync('DELETE FROM board_days WHERE board_id = ?', id);
      await d.runAsync('DELETE FROM pin_boards WHERE id = ?', id);
      for (const p of on) await dropIfNowhere(d, p);
    });
    await refresh();
  });
}

/** Only the pin that was just taken off: never another one. */
const dropIfNowhere = (d: Db, pinId: string) => d.runAsync('DELETE FROM pins WHERE id = ? AND id NOT IN (SELECT pin_id FROM board_pins)', pinId);
async function putOn(d: Db, boardId: string, pinId: string, at: number) {
  const n = await d.getFirstAsync<{ m: number | null }>('SELECT MAX(ord) AS m FROM board_pins WHERE board_id = ? AND day_id IS NULL', boardId);
  await d.runAsync('INSERT OR IGNORE INTO board_pins (board_id, pin_id, added_at, day_id, ord) VALUES (?, ?, ?, NULL, ?)', boardId, pinId, at, (n?.m ?? -1) + 1);
  await d.runAsync('UPDATE pin_boards SET updated_at = ? WHERE id = ?', at, boardId);
}

// ——— Pins ———

/**
 * Pin a place, post or route to one or more boards. The same place is never stored twice: an
 * existing pin (by canonical id, alias, post or route) is reused and placed on the extra boards.
 */
export async function pinTo(boardIds: string[], src: PinSource): Promise<Pin> { return (await keep(src, () => boardIds)).pin; }

/** The same, on the board `pick` chooses from those there now, or on a new one it names: board and pin are saved as one. */
export async function pinToOne(src: PinSource, pick: (s: PinsState) => { id: string } | NewBoard): Promise<{ pin: Pin; board: Board }> {
  const r = await keep(src, (s) => { const b = pick(s); return 'id' in b ? [b.id] : newBoard(b); });
  return { pin: r.pin, board: r.boards[0] };
}

/** It is on the phone, on its board, when this answers; until then nothing of it is, so "Saved" is never said too soon. */
async function keep(src: PinSource, pick: (s: PinsState) => string[] | Board): Promise<{ pin: Pin; boards: Board[] }> {
  return save(async (stop) => {
    let done: { pin: Pin; boards: Board[] } | null = null;
    // is the post still up, for this person?
    const gone = src.kind === 'post' && !(await postResolver(src.postId).catch(() => true));
    await together(async (d) => {
      if (stop()) return;
      const s = await readAll(d), to = pick(s), made = Array.isArray(to) ? null : to, now = Date.now();
      const boards = made ? [made] : s.boards.filter((b) => (to as string[]).includes(b.id));
      const found = findPin(s.pins, src), pin = gone && src.kind === 'post' ? pinGone(found, src, uuid(), now) : found ? absorb(found, src) : newPin(src, uuid(), now);
      if (!boards.length && !(found && s.entries.some((e) => e.pinId === found.id))) throw new Error('No board to save it on'); // it was deleted meanwhile
      // looked at before each one: nothing more is written once everything is being deleted
      if (made && !stop()) await writeBoard(made, d);
      if (pin !== found && !stop()) await writePin(pin, d);
      for (const b of boards) if (!stop()) await putOn(d, b.id, pin.id, now);
      done = { pin, boards };
    });
    await refresh();
    return done!;
  });
}

/** Take a pin off a board (it's deleted when it's on no board at all). */
export async function unpin(boardId: string, pinId: string): Promise<void> {
  await save(async () => { await together(async (d) => { await takeOff(d, boardId, pinId); await dropIfNowhere(d, pinId); }); await refresh(); });
}
async function takeOff(d: Db, boardId: string, pinId: string) {
  await d.runAsync('DELETE FROM board_pins WHERE board_id = ? AND pin_id = ?', boardId, pinId);
  await d.runAsync('UPDATE pin_boards SET cover_pin = NULL WHERE id = ? AND cover_pin = ?', boardId, pinId);
}
/** It can have been removed a moment ago, by a press just before this one: then nothing is said to have worked. */
const stillOn = async (d: Db, boardId: string | null, pinId: string) => {
  const r = await d.getFirstAsync(`SELECT 1 AS yes FROM pins p WHERE p.id = ? AND EXISTS (SELECT 1 FROM board_pins e WHERE e.pin_id = p.id${boardId ? ' AND e.board_id = ?' : ''})`, ...(boardId ? [pinId, boardId] : [pinId]));
  if (!r) throw new Error('That place was removed meanwhile');
};
const onBoard = async (d: Db, boardId: string) => { if (!(await d.getFirstAsync('SELECT id FROM pin_boards WHERE id = ?', boardId))) throw new Error('No board to save it on'); };

export async function copyPin(pinId: string, toBoardId: string): Promise<void> {
  await save(async () => { await together(async (d) => { await onBoard(d, toBoardId); await stillOn(d, null, pinId); await putOn(d, toBoardId, pinId, Date.now()); }); await refresh(); });
}

export async function movePin(pinId: string, fromBoardId: string, toBoardId: string): Promise<void> {
  if (fromBoardId === toBoardId) return;
  await save(async () => { await together(async (d) => { await onBoard(d, toBoardId); await stillOn(d, fromBoardId, pinId); await putOn(d, toBoardId, pinId, Date.now()); await takeOff(d, fromBoardId, pinId); }); await refresh(); });
}

export async function updatePin(pinId: string, patch: Partial<Pick<Pin, 'note' | 'visitedAt'>>): Promise<void> {
  await save(async () => {
    const p = (await readAll()).pins.find((x) => x.id === pinId);
    if (!p) throw new Error('That place was removed meanwhile');
    await writePin({ ...p, ...patch });
    await refresh();
  });
}

/** The pin for a source, if it's pinned anywhere (works from the in-memory copy: load first). */
export function pinFor(src: PinSource, s: PinsState = cache ?? EMPTY): Pin | null { return findPin(s.pins, src); }
/** The boards a source is pinned to. */
export function boardsWith(src: PinSource, s: PinsState = cache ?? EMPTY): string[] {
  const p = pinFor(src, s);
  return p ? s.entries.filter((e) => e.pinId === p.id).map((e) => e.boardId) : [];
}
export async function isPinned(src: PinSource): Promise<boolean> { return boardsWith(src, await loadPins()).length > 0; }

// ——— Itinerary (optional) ———

export async function addDay(boardId: string, label?: string): Promise<BoardDay> {
  return save(async () => {
    const mine = (await readAll()).days.filter((d) => d.boardId === boardId);
    const day: BoardDay = { id: uuid(), boardId, label: label?.trim() || `Day ${mine.length + 1}`, ord: mine.reduce((m, d) => Math.max(m, d.ord), -1) + 1 };
    await (await db()).runAsync('INSERT INTO board_days (id, board_id, label, ord) VALUES (?, ?, ?, ?)', day.id, boardId, day.label, day.ord);
    await refresh();
    return day;
  });
}
export async function renameDay(dayId: string, label: string) {
  await save(async () => { await (await db()).runAsync('UPDATE board_days SET label = ? WHERE id = ?', label.trim().slice(0, 40) || 'Day', dayId); await refresh(); });
}
/** Remove a day: its pins go back to unassigned (never off the board). */
export async function deleteDay(dayId: string) {
  await save(async () => {
    await together(async (d) => { await d.runAsync('UPDATE board_pins SET day_id = NULL WHERE day_id = ?', dayId); await d.runAsync('DELETE FROM board_days WHERE id = ?', dayId); });
    await refresh();
  });
}
async function saveEntries(boardId: string, change: (entries: BoardEntry[], days: BoardDay[]) => BoardEntry[]) {
  await save(async () => {
    await together(async (d) => {
      const s = await readAll(d), next = change(s.entries.filter((e) => e.boardId === boardId), s.days.filter((x) => x.boardId === boardId));
      for (const e of next) await d.runAsync('UPDATE board_pins SET day_id = ?, ord = ? WHERE board_id = ? AND pin_id = ?', e.dayId, e.ord, boardId, e.pinId);
    });
    await refresh();
  });
}
export async function moveInItinerary(boardId: string, pinId: string, by: -1 | 1) {
  await saveEntries(boardId, (entries, days) => moveEntryPure(entries, days, pinId, by));
}
export async function assignToDay(boardId: string, pinId: string, dayId: string | null) {
  await saveEntries(boardId, (entries, days) => assignDayPure(entries, days, pinId, dayId));
}

// ——— Plan from this board ———

/** Catalogue places near the start and the chosen pins, for one optional worthwhile extra. */
function extrasNear(pts: LonLat[]): OutingCandidate[] {
  try {
    const { catalogueIn, asPlace } = require('./catalogue') as typeof import('./catalogue');
    const { hasKnownPhoto } = require('./placeGallery') as typeof import('./placeGallery');
    const lons = pts.map((p) => p[0]), lats = pts.map((p) => p[1]);
    const pad = 0.05;
    const box: [number, number, number, number] = [Math.min(...lons) - pad, Math.min(...lats) - pad, Math.max(...lons) + pad, Math.max(...lats) + pad];
    const { isRecommendable } = require('./recommend') as typeof import('./recommend');
    // the one optional extra is a recommendation: verified or type-confirmed only
    return catalogueIn(box).slice(0, 400).map(asPlace).filter(isRecommendable).map((p) => ({ ...p, photo: hasKnownPhoto(p), exploredKmNear: 0 }));
  } catch {
    return [];
  }
}

export interface BoardPlanRequest { minutes: number; pinIds?: string[]; start?: { from: LonLat; name: string; pinId?: string } | null; extra?: boolean; here?: LonLat | null; finish?: { lonlat: LonLat; name: string } | null }

/**
 * "Plan from this board": the chosen pins (all by default), the time you have, and where to start
 * (given, the board's own start, your location if it's near the pins, or a pin on the board).
 */
/** The same minutes as every other page: to its car park, where one is known. */
export function withEnd(p: Pin): Pin { const { arrivalFor } = require('./curation') as typeof import('./curation'), a = arrivalFor(pinAsPlace(p)); return a ? { ...p, arrival: a.lonlat } : p; }

export async function planBoard(boardId: string, req: BoardPlanRequest): Promise<BoardPlan & { from: LonLat; startName: string } | null> {
  const s = await loadPins();
  const board = s.boards.find((b) => b.id === boardId);
  if (!board) return null;
  const all = boardPins(s, boardId);
  const pins = (req.pinIds ? all.filter((p) => req.pinIds!.includes(p.id)) : all).map(withEnd);
  const start = req.start ?? chooseStart(board, all, req.here ?? null);
  if (!start) return null;
  const prefs: OutingPrefs = withBudget(normalizePrefs(await kvGet<Partial<OutingPrefs> | null>('outings:prefs', null)), req.minutes);
  const extras = req.extra === false ? [] : extrasNear([start.from, ...(req.finish ? [req.finish.lonlat] : []), ...pins.map((p) => p.place.lonlat)].filter((p) => haversine(p, start.from) < 60_000));
  // a pin that is closed for now is left out, and says why
  const { closureFor } = require('./closures') as typeof import('./closures');
  const shut = pins.map((p) => ({ p, c: closureFor(pinAsPlace(p)) })).filter((x) => x.c?.hold);
  const plan = planFromBoard({ boardId, boardName: board.name, from: start.from, startName: start.name, startPinId: start.pinId, ...(req.finish ? { finish: req.finish } : {}), pins: pins.filter((p) => !shut.some((x) => x.p === p)), extras, prefs: { ...prefs, interests: [] } });
  return { ...plan, omitted: [...plan.omitted, ...shut.map(({ p, c }) => ({ pinId: p.id, name: pinLabel(p), reason: `${c!.label}. ${c!.reason}` }))], from: start.from, startName: start.name };
}

// ——— The pin picker (one sheet for the whole app; see components/PinButton.tsx) ———

let picker: PinSource | null = null, instead: string | null = null;
const pickerListeners = new Set<() => void>();
/** Open the "Pin to a board" sheet for a place, post or route. */
export function openPinPicker(source: PinSource, /** it was just put on this board for you: choosing another moves it */ from?: string) { picker = source; instead = from ?? null; pickerListeners.forEach((f) => f()); }
/** The board to move it from, once: after that, boards are added to as usual. */
export function pickerInstead() { const b = instead; instead = null; return b; }
const LAST = 'pins:lastBoard';
/** The board used last, for the next one-tap save. */
export const lastBoard = () => kvGet<string | null>(LAST, null);
export const usedBoard = (id: string) => kvSet(LAST, id).catch(() => {});
export function closePinPicker() { picker = null; instead = null; pickerListeners.forEach((f) => f()); }
onForget(closePinPicker);
/** what it is open for */
export const pickerNow = (): PinSource | null => picker;
export function usePinPicker(): PinSource | null {
  const [, setV] = useState(0);
  useEffect(() => { const f = () => setV((v) => v + 1); pickerListeners.add(f); return () => { pickerListeners.delete(f); }; }, []);
  return picker;
}

/** Test helper: forget the in-memory copy (a fresh app start). */
export function __resetPinsCache() { cache = null; waiting = null; schema = null; line = Promise.resolve(); }
