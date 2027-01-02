import * as FileSystem from 'expo-file-system/legacy';
import { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { driveTimeSteps } from '../core/driveTime';
import { LonLat, decodePolyline } from '../core/geo';
import type { Board } from '../core/pins';
import { ClipFacts, clipFacts, clipWarning, mediaWords } from '../core/tripVideo';
import { Purpose, isPurpose } from '../core/purpose';
import { LegPart, Media, Mode, Spot, StoryLeg, StoryStop, TrackPoint, findStopsSteps, goodSteps, isMode, notKept, recordedMode, parkedAfter, parkedHow, takenFrom } from '../core/tripStory';
import { walkedThrough } from '../core/chase';
import { inSteps } from './pauses';
import { dayAt, dayLabel, isZone, phoneZone, toUtc } from '../core/tripTime';
import { deviceLocale } from '../core/units';
import { OWN, getDb, getDbBeside, inTransaction, uuid } from '../data/db';
import { bumpData, store, toast, useApp } from '../state/store';
import { canPlayVideos, clipStill } from './videoPlayer';

/**
 * Trip stories (on this phone, private): a named board plus what happened on it. A trip only ever
 * POINTS at journeys: they are never changed, copied, counted again or deleted from here. A
 * correction ("I was the passenger") belongs to the story, not to the journey.
 *
 * Additive tables, made on first use, like My Pins: nothing that exists is altered. Times are UTC with
 * the time zone they are shown in. Photos and videos are the person's own picked files; a story holds only
 * their file names, and backup files don't contain the pictures or videos themselves. Nothing here is uploaded.
 */
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS trip_stories (
    board_id TEXT PRIMARY KEY NOT NULL, tz TEXT NOT NULL, stop_min INTEGER NOT NULL DEFAULT 10,
    started_at INTEGER, finished_at INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS trip_events (
    id TEXT PRIMARY KEY NOT NULL, board_id TEXT NOT NULL, type TEXT NOT NULL, ord REAL NOT NULL, journey_id TEXT,
    status TEXT NOT NULL DEFAULT 'completed', source TEXT NOT NULL, mode TEXT, role TEXT, title TEXT, note TEXT,
    starts_at INTEGER, ends_at INTEGER, start_tz TEXT, end_tz TEXT, from_spot TEXT, to_spot TEXT, flight_no TEXT,
    lon REAL, lat REAL, hidden INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS trip_events_board ON trip_events(board_id);
  CREATE UNIQUE INDEX IF NOT EXISTS trip_events_once ON trip_events(board_id, journey_id) WHERE type = 'journey';
  CREATE TABLE IF NOT EXISTS trip_media (
    id TEXT PRIMARY KEY NOT NULL, board_id TEXT NOT NULL, event_id TEXT, kind TEXT NOT NULL DEFAULT 'photo', file TEXT NOT NULL,
    owned INTEGER NOT NULL DEFAULT 1, imported_at INTEGER NOT NULL, taken_at INTEGER, zone_assumed INTEGER NOT NULL DEFAULT 0,
    caption TEXT, duration_ms INTEGER, poster TEXT, width INTEGER, height INTEGER, ord REAL NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS trip_media_board ON trip_media(board_id);
`;
let schema: Promise<void> | null = null;
async function db() {
  const d = await getDb();
  if (!schema) schema = (await getDbBeside()).execAsync(SCHEMA).catch((e) => { schema = null; throw e; });
  await schema;
  return d;
}

export interface TripInfo { boardId: string; tz: string; stopMin: 10 | 20; startedAt: number | null; finishedAt: number | null }
const infoOf = (r: any): TripInfo => ({ boardId: r.board_id, tz: isZone(r.tz) ? r.tz : phoneZone(), stopMin: r.stop_min === 20 ? 20 : 10, startedAt: r.started_at, finishedAt: r.finished_at });
/** A stop's row in the story, or one only found in the recording (`kept: false`) until something is done with it. */
export interface TripStop extends StoryStop { kept: boolean }
export interface TripLeg extends StoryLeg { purpose: Purpose | null }
export interface TripStory {
  board: Pick<Board, 'id' | 'name' | 'startsAt' | 'endsAt' | 'region'>; info: TripInfo; legs: TripLeg[]; stops: TripStop[]; loose: Media[]; demo?: boolean;
  /** no trip was made: one journey, or one day of them, played as they are */
  outing?: 'journey' | 'day';
  /** a day's journeys tagged Work, and whether they are in it now */
  work?: { count: number; shown: boolean };
}

const boards = async (): Promise<Board[]> => (await (require('./pins') as typeof import('./pins')).loadPins()).boards;
/**
 * One journey's own story: what somebody added to it (a stop's name, a photo). It hangs off the journey and
 * is there however the journey is played, alone or in its day. No row exists until something is added, and
 * it goes again when the last thing is taken out.
 */
export const journeyStory = (journeyId: string) => `journey:${journeyId}`;
const journeyOf = (boardId: string) => (boardId.startsWith('journey:') ? boardId.slice(8) : null);
const touch = async (boardId: string) => {
  const d = await db(), now = Date.now();
  if (journeyOf(boardId)) {
    const n = await d.getFirstAsync<{ n: number }>('SELECT (SELECT COUNT(*) FROM trip_events WHERE board_id = ?) + (SELECT COUNT(*) FROM trip_media WHERE board_id = ?) AS n', boardId, boardId);
    if (n?.n) await d.runAsync('INSERT OR IGNORE INTO trip_stories (board_id, tz, created_at, updated_at) VALUES (?, ?, ?, ?)', boardId, phoneZone(), now, now);
    else await d.runAsync('DELETE FROM trip_stories WHERE board_id = ?', boardId);
  }
  await d.runAsync('UPDATE trip_stories SET updated_at = ? WHERE board_id = ?', now, boardId);
  bumpData();
};
const nextOrd = async (boardId: string) => ((await (await db()).getFirstAsync<{ m: number | null }>('SELECT MAX(ord) AS m FROM trip_events WHERE board_id = ?', boardId))?.m ?? -1) + 1;

// ───────────────────────── trips
/** Turn a board into a trip (before, during or after it). The board, its pins and its days stay as they are. */
export async function makeTrip(boardId: string, tz = phoneZone()): Promise<void> {
  await beTrip(await db(), boardId, tz);
  bumpData();
}
type Storage = Awaited<ReturnType<typeof getDb>>;
/** The same, inside somebody's own transaction (after `storyReady`). */
export async function beTrip(d: Storage, boardId: string, tz = phoneZone()): Promise<void> {
  const now = Date.now();
  await d.runAsync('INSERT OR IGNORE INTO trip_stories (board_id, tz, created_at, updated_at) VALUES (?, ?, ?, ?)', boardId, isZone(tz) ? tz : phoneZone(), now, now);
}
export const storyReady = async (): Promise<void> => { await db(); };
export async function setTrip(boardId: string, p: Partial<Omit<TripInfo, 'boardId'>>): Promise<void> {
  if (p.tz !== undefined && !isZone(p.tz)) return;
  // only what was changed: another change made just before stays
  const set = ([['tz', p.tz], ['stop_min', p.stopMin], ['started_at', p.startedAt], ['finished_at', p.finishedAt]] as const).filter(([, v]) => v !== undefined);
  if (!set.length || !(await (await db()).runAsync(`UPDATE trip_stories SET ${set.map(([k]) => `${k} = ?`).join(', ')} WHERE board_id = ?`, ...set.map(([, v]) => v as string | number | null), boardId)).changes) return;
  await touch(boardId);
}
export interface TripRow { board: Board; info: TripInfo; journeys: number; /** "2 photos, 1 video" */ media: string }
/** Trips, the most recently changed first, with how much is in each. */
export async function listTrips(): Promise<TripRow[]> {
  const d = await db(), bs = await boards();
  const rows = await d.getAllAsync<any>(`SELECT s.*, (SELECT COUNT(*) FROM trip_events e WHERE e.board_id = s.board_id AND e.type = 'journey') AS journeys,
    (SELECT COUNT(*) FROM trip_media m WHERE m.board_id = s.board_id) AS photos,
    (SELECT COUNT(*) FROM trip_media m WHERE m.board_id = s.board_id AND m.kind = 'video') AS videos FROM trip_stories s ORDER BY s.updated_at DESC`);
  return rows.flatMap((r) => { const board = bs.find((b) => b.id === r.board_id); return board ? [{ board, info: infoOf(r), journeys: r.journeys, media: mediaWords(Array.from({ length: r.photos }, (_, i) => ({ kind: i < r.videos ? 'video' : 'photo' }))) }] : []; });
}
/** Remove the story from a board: its links, stops and the photo copies made for it. The board and every journey stay. */
export async function deleteTrip(boardId: string): Promise<void> {
  const d = await db();
  let files: Files[] = [];
  await inTransaction(async () => { files = await takeStory(d, boardId); });
  await storyGone(files);
}
/** All a trip has beside its board, gone inside one transaction: so either every bit of it goes, or none. Its photo copies are for `storyGone`, once that is saved. */
export async function takeStory(d: Storage, boardId: string): Promise<Files[]> {
  const files = await d.getAllAsync<Files>('SELECT file, poster FROM trip_media WHERE board_id = ? AND owned = 1', boardId);
  await (require('./trips') as typeof import('./trips')).forgetExtras(d, boardId);
  for (const t of ['trip_media', 'trip_events', 'trip_stories']) await d.runAsync(`DELETE FROM ${t} WHERE board_id = ?`, boardId);
  return files;
}
export async function storyGone(files: Files[]): Promise<void> {
  for (const f of files) await dropFiles(f);
  bumpData();
}

// ───────────────────────── journeys
export interface Candidate { id: string; title: string | null; started_at: number; ended_at: number | null; distance_m: number; activity: string; role: string; purpose: Purpose | null }
/** Finished journeys inside the trip's dates (or since it was started) that aren't in it yet. Offered, never added by themselves. */
export async function journeysToOffer(boardId: string): Promise<Candidate[]> {
  const d = await db();
  const r = await d.getFirstAsync<any>('SELECT * FROM trip_stories WHERE board_id = ?', boardId), b = (await boards()).find((x) => x.id === boardId);
  if (!r || !b) return [];
  const info = infoOf(r), day = (ms: number) => toUtc(dayAt(ms, 'UTC'), '00:00', info.tz) ?? ms, H = 3600_000;
  // board dates are whole days, with 14 hours' grace each side: a trip often starts in another time zone
  const from = info.startedAt ?? (b.startsAt ? day(b.startsAt) - 14 * H : 0);
  const to = info.finishedAt ?? (info.startedAt ? Date.now() : b.endsAt || b.startsAt ? day((b.endsAt || b.startsAt)!) + 38 * H : Date.now());
  const rows = await d.getAllAsync<any>(`SELECT id, title, started_at, ended_at, distance_m, activity, role, purpose FROM journeys
    WHERE user_id = ? AND ended_at IS NOT NULL AND status NOT IN ('recording', 'paused') AND started_at >= ? AND started_at <= ?
      AND id NOT IN (SELECT journey_id FROM trip_events WHERE board_id = ? AND type = 'journey') ORDER BY started_at DESC LIMIT 300`, store.get().me.id, from, to, boardId);
  return rows.map((x) => ({ ...x, purpose: isPurpose(x.purpose) ? x.purpose : null }));
}
/** Add journeys by reference. Adding one twice does nothing. */
export async function addJourneys(boardId: string, ids: string[], tz?: string): Promise<number> {
  const d = await db(), now = Date.now(), me = store.get().me.id;
  let n = 0, ord = await nextOrd(boardId);
  for (const id of ids) {
    if (!(await d.getFirstAsync('SELECT id FROM journeys WHERE id = ? AND user_id = ?', id, me))) continue;
    const r = await d.runAsync(`INSERT OR IGNORE INTO trip_events (id, board_id, type, ord, journey_id, source, start_tz, end_tz, created_at, updated_at) VALUES (?, ?, 'journey', ?, ?, 'recorded', ?, ?, ?, ?)`,
      uuid(), boardId, ord++, id, tz ?? null, tz ?? null, now, now);
    n += r.changes;
  }
  await touch(boardId);
  return n;
}

// ───────────────────────── legs typed in, and corrections
export interface HandLeg { mode: Mode; status: 'planned' | 'completed'; role?: 'driver' | 'passenger'; title?: string | null; note?: string | null; flightNo?: string | null; from?: Spot | null; to?: Spot | null; start?: number | null; end?: number | null; startTz: string; endTz: string; ord?: number }
export async function saveLeg(boardId: string, l: HandLeg, id?: string): Promise<string> {
  const d = await db(), now = Date.now(), key = id ?? uuid();
  const vals = [l.status, l.mode, l.role ?? (l.mode === 'flight' ? 'passenger' : 'driver'), l.title?.trim() || null, l.note?.trim() || null, l.start ?? null, l.end ?? null, l.startTz, l.endTz,
    l.from ? JSON.stringify(l.from) : null, l.to ? JSON.stringify(l.to) : null, l.flightNo?.trim() || null];
  if (id) await d.runAsync(`UPDATE trip_events SET status = ?, mode = ?, role = ?, title = ?, note = ?, starts_at = ?, ends_at = ?, start_tz = ?, end_tz = ?, from_spot = ?, to_spot = ?, flight_no = ?, updated_at = ? WHERE id = ? AND type = 'leg'`, ...vals, now, id);
  else await d.runAsync(`INSERT INTO trip_events (status, mode, role, title, note, starts_at, ends_at, start_tz, end_tz, from_spot, to_spot, flight_no, updated_at, id, board_id, type, ord, source, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'leg', ?, 'manual', ?)`, ...vals, now, key, boardId, l.ord ?? await nextOrd(boardId), now);
  await touch(boardId);
  return key;
}
/** Correct how a leg was travelled, for this story only. `null` puts back what the journey itself says. */
export async function correctLeg(eventId: string, p: { mode?: Mode | null; role?: 'driver' | 'passenger' | null; title?: string | null; tz?: string }): Promise<void> {
  const d = await db(), r = await d.getFirstAsync<any>('SELECT * FROM trip_events WHERE id = ?', eventId);
  if (!r) return;
  await d.runAsync('UPDATE trip_events SET mode = ?, role = ?, title = ?, start_tz = ?, end_tz = ?, updated_at = ? WHERE id = ?', p.mode === undefined ? r.mode : p.mode, p.role === undefined ? r.role : p.role,
    p.title === undefined ? r.title : p.title?.trim() || null, isZone(p.tz) ? p.tz : r.start_tz, isZone(p.tz) ? p.tz : r.end_tz, Date.now(), eventId);
  await touch(r.board_id);
}
/** Take something out of the story. Its photos wait to be put somewhere else; the journey itself is untouched. */
export async function removeEvent(eventId: string): Promise<void> {
  const d = await db(), r = await d.getFirstAsync<any>('SELECT board_id FROM trip_events WHERE id = ?', eventId);
  if (!r) return;
  await inTransaction(async () => {
    await d.runAsync('UPDATE trip_media SET event_id = NULL WHERE event_id = ?', eventId);
    await d.runAsync('DELETE FROM trip_events WHERE id = ?', eventId);
  });
  await touch(r.board_id);
}

/** Say how a stretch of a recorded journey was travelled, in this story only. Nothing here is ever guessed. */
export async function savePart(boardId: string, journeyId: string, p: Omit<LegPart, 'id'>): Promise<string | null> {
  if (!(p.end > p.start) || !isMode(p.mode)) return null;
  const d = await db(), now = Date.now(), id = uuid();
  await d.runAsync("INSERT INTO trip_events (id, board_id, type, ord, journey_id, source, mode, role, title, starts_at, ends_at, created_at, updated_at) VALUES (?, ?, 'part', ?, ?, 'manual', ?, ?, ?, ?, ?, ?, ?)",
    id, boardId, await nextOrd(boardId), journeyId, p.mode, p.role, p.title?.trim() || null, p.start, p.end, now, now);
  await touch(boardId);
  return id;
}
const partsOf = (rows: any[], journeyId: string): LegPart[] => rows.filter((r) => r.type === 'part' && r.journey_id === journeyId && isMode(r.mode) && r.starts_at < r.ends_at)
  .map((r) => ({ id: r.id, start: r.starts_at, end: r.ends_at, mode: r.mode, role: r.role === 'driver' ? 'driver' : 'passenger', title: r.title }));

// ───────────────────────── stops
export interface StopEdit { name?: string | null; note?: string | null; start?: number | null; end?: number | null; tz?: string; lonlat?: LonLat | null; hidden?: boolean; ord?: number }
/** A stop found in a recording and then kept: which row it became, for a page that still has it as only found. */
const became = new Map<string, string>();
/** What is saved now for a stop on a page, whose list may be older. Null: nothing is. */
async function rowOf(boardId: string, s: TripStop | null): Promise<TripStop | null> {
  const id = !s ? undefined : s.kept ? s.id : became.get(`${boardId} ${s.id}`);
  const r = id ? await (await db()).getFirstAsync<any>("SELECT * FROM trip_events WHERE id = ? AND type = 'stop'", id) : null;
  const now = r ? stopOf(r, new Map(), phoneZone()) : null;
  // its times were changed and it no longer covers the one found: that one is found again, under the same id, and is a stop of its own
  if (now && !s!.kept && s!.start != null && notKept([{ start: s!.start, end: s!.end ?? s!.start }], [now], s!.journeyId ?? '').length) return null;
  return now;
}
let saving: Promise<unknown> = Promise.resolve();
/** Keep, change or hide a stop. One only found so far becomes a row of the story; the recording is not touched. One after another, from what is saved by then. */
export function saveStop(boardId: string, s: TripStop | { id: string; kept: true } | null, e: StopEdit): Promise<string> {
  const run = saving.then(() => writeStop(boardId, s as TripStop | null, e));
  saving = run.catch(() => {});
  return run;
}
async function writeStop(boardId: string, was: TripStop | null, e: StopEdit): Promise<string> {
  const s = (await rowOf(boardId, was)) ?? was;
  const d = await db(), now = Date.now(), n = { name: null, note: null, start: null, end: null, tz: phoneZone(), lonlat: null as LonLat | null, hidden: false, ...(s ?? {}), ...e };
  const id = s?.kept ? s.id : uuid();
  if (s?.id && !s.kept) became.set(`${boardId} ${s.id}`, id);
  const vals = [n.name?.trim() || null, n.note?.trim() || null, n.start ?? null, n.end ?? null, n.tz, n.lonlat?.[0] ?? null, n.lonlat?.[1] ?? null, n.hidden ? 1 : 0, now];
  if (s?.kept) await d.runAsync('UPDATE trip_events SET title = ?, note = ?, starts_at = ?, ends_at = ?, start_tz = ?, lon = ?, lat = ?, hidden = ?, updated_at = ? WHERE id = ?', ...vals, id);
  else await d.runAsync(`INSERT INTO trip_events (title, note, starts_at, ends_at, start_tz, lon, lat, hidden, updated_at, id, board_id, type, ord, source, journey_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'stop', ?, ?, ?, ?)`,
    ...vals, id, boardId, e.ord ?? await nextOrd(boardId), s?.source === 'found' ? 'found' : 'manual', s?.journeyId ?? null, now);
  await touch(boardId);
  return id;
}
/** Two stops that were really one: the first keeps its name and takes the time and photos of both. */
export async function mergeStops(boardId: string, one: TripStop, two: TripStop): Promise<string> {
  const a = (await rowOf(boardId, one)) ?? one, b = (await rowOf(boardId, two)) ?? two;
  const times = [a.start, a.end, b.start, b.end].filter((x): x is number => x != null);
  const id = await saveStop(boardId, a, { name: a.name ?? b.name, start: times.length ? Math.min(...times) : null, end: times.length ? Math.max(...times) : null });
  if (b.kept) {
    await (await db()).runAsync('UPDATE trip_media SET event_id = ? WHERE event_id = ?', id, b.id);
    await removeEvent(b.id);
  } else if (!b.journeyId || b.journeyId !== a.journeyId) await saveStop(boardId, b, { hidden: true }); // found on another recording: it would be found again
  return id;
}
/** One stop that was really two, cut at a time inside it. Photos stay with the first until moved. */
export async function splitStop(boardId: string, was: TripStop, when: number): Promise<string | null> {
  const s = (await rowOf(boardId, was)) ?? was;
  if (s.start == null || s.end == null || when <= s.start || when >= s.end) return null;
  await saveStop(boardId, s, { end: when });
  return saveStop(boardId, { ...s, id: '', kept: false, name: null, note: null, media: [] }, { start: when, end: s.end });
}

// ───────────────────────── photos and videos
/** Only the file's name is stored: an iPhone moves the app's folder at every update. */
const uriOf = (file: string) => `${FileSystem.documentDirectory}photos/${file}`;
const fileOf = (uri: string) => uri.split('/').pop() ?? uri;
export interface Picked { uri: string; kind?: 'photo' | 'video'; exif?: Record<string, unknown> | null; width?: number; height?: number; durationMs?: number | null }
interface Files { file: string; poster?: string | null }
const dropFile = (uri: string) => FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
/** The story's own copy, and the still made from it. */
const dropFiles = async (f: Files) => { for (const x of [f.file, f.poster]) if (x) await dropFile(uriOf(x)); };

/** What a video's own header says. Never throws: a file nobody can read just says nothing. */
async function factsOf(uri: string): Promise<ClipFacts> {
  let h: { offset: number | null; size: number | null; readBytes(n: number): Promise<Uint8Array>; close(): void } | null = null;
  try {
    const { File, FileMode } = require('expo-file-system') as typeof import('expo-file-system'), open = (h = new File(uri).open(FileMode.ReadOnly));
    return await clipFacts(async (at, n) => { open.offset = at; return open.readBytes(n); }, open.size ?? 0);
  } catch { return { takenAt: null, durationMs: null }; } finally { try { h?.close(); } catch {} }
}
const bytesOf = async (uri: string): Promise<number> => { const i = await FileSystem.getInfoAsync(uri).catch(() => null); return i?.exists ? (i as { size?: number }).size ?? 0 : 0; };
/** The chooser already made a copy for the app: that one is kept, at full size, so it doesn't take the space twice. */
async function keepClip(uri: string): Promise<string> {
  const ext = /\.(mp4|mov|m4v|webm|3gp|mkv)$/i.exec(uri.split('?')[0])?.[1].toLowerCase() ?? 'mp4', to = uriOf(`${uuid()}.${ext}`);
  await FileSystem.makeDirectoryAsync(uriOf(''), { intermediates: true }).catch(() => {});
  try { await FileSystem.moveAsync({ from: uri, to }); } catch {
    try { await FileSystem.copyAsync({ from: uri, to }); await dropFile(uri); } catch (e) { await dropFile(to); throw e; } // no half a video
  }
  return to;
}
/**
 * The photos and videos somebody chose, in the app's own folder: photos made smaller, videos as they are. `imported_at`
 * is now; `taken_at` only what the picture or video itself says. Where it was taken is not read.
 */
export async function addPhotos(boardId: string, stopId: string | null, picks: Picked[], tz: string): Promise<string[]> {
  const d = await db(), { keepPhoto } = require('./discoveries') as typeof import('./discoveries'), ids: string[] = [];
  for (const p of picks) {
    if (p.kind === 'video') {
      const file = await keepClip(p.uri), facts = await factsOf(file), ms = p.durationMs || facts.durationMs, still = await clipStill(file, ms);
      const poster = still ? (await keepPhoto(still).catch(() => null))?.local ?? null : null, id = uuid(), now = Date.now();
      if (still) await dropFile(still);
      try {
        await d.runAsync('INSERT INTO trip_media (id, board_id, event_id, kind, file, owned, imported_at, taken_at, zone_assumed, duration_ms, poster, width, height, ord) VALUES (?, ?, ?, ?, ?, 1, ?, ?, 0, ?, ?, ?, ?, ?)',
          id, boardId, stopId, 'video', fileOf(file), now, facts.takenAt, ms ?? null, poster ? fileOf(poster) : null, p.width || null, p.height || null, now + ids.length);
      } catch (e) { await dropFiles({ file: fileOf(file), poster: poster ? fileOf(poster) : null }); throw e; }
      ids.push(id);
      continue;
    }
    const kept = await keepPhoto(p.uri);
    if (!kept.local) continue;
    const taken = takenFrom(p.exif, tz), id = uuid(), now = Date.now();
    await d.runAsync('INSERT INTO trip_media (id, board_id, event_id, kind, file, owned, imported_at, taken_at, zone_assumed, width, height, ord) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?)',
      id, boardId, stopId, 'photo', fileOf(kept.local), now, taken?.at ?? null, taken?.assumed ? 1 : 0, p.width ?? null, p.height ?? null, now + ids.length);
    ids.push(id);
  }
  await touch(boardId);
  return ids;
}
const askKeep = (text: string) => new Promise<boolean>((ok) => Alert.alert('Keep this video in the trip?', text, [{ text: 'Leave it out', style: 'cancel', onPress: () => ok(false) }, { text: 'Keep it', onPress: () => ok(true) }], { onDismiss: () => ok(false) }));
/**
 * Photos, and videos where this build can play them, picked in the phone's own chooser. The app never sees the rest of
 * the library, so it asks for no permission. Returns what was added; says so when something couldn't be.
 */
export async function pickPhotos(boardId: string, stop: string | null | (() => Promise<string>), tz: string): Promise<string[]> {
  const P = require('expo-image-picker') as typeof import('expo-image-picker'), ids: string[] = [];
  let failed = 0, stopId = typeof stop === 'function' ? null : stop;
  try {
    const r = await P.launchImageLibraryAsync({ mediaTypes: canPlayVideos() ? ['images', 'videos'] : ['images'], quality: 0.9, allowsMultipleSelection: true, selectionLimit: 20, exif: true,
      preferredAssetRepresentationMode: P.UIImagePickerPreferredAssetRepresentationMode?.Current }); // an iPhone would otherwise convert each video first
    if (r.canceled || !r.assets?.length) return ids;
    for (const a of r.assets) {
      const video = a.type === 'video';
      if (video) {
        const free = await FileSystem.getFreeDiskStorageAsync().catch(() => null), text = clipWarning({ bytes: a.fileSize ?? (await bytesOf(a.uri)), ms: a.duration ?? null, free });
        if (text && !(await askKeep(text))) { await dropFile(a.uri); continue; }
      }
      if (typeof stop === 'function' && !stopId) stopId = await stop(); // only now: looking and choosing nothing leaves no trace
      try { ids.push(...(await addPhotos(boardId, stopId, [{ uri: a.uri, kind: video ? 'video' : 'photo', exif: a.exif, width: a.width, height: a.height, durationMs: a.duration }], tz))); }
      catch { failed++; if (video) await dropFile(a.uri); }
    }
  } catch { failed++; }
  if (typeof stop === 'function' && stopId && !ids.length) await removeEvent(stopId);
  if (failed) toast(ids.length ? `${failed} of them couldn’t be added. There may not be enough room on this phone.` : 'That couldn’t be added. There may not be enough room on this phone, or it is still in the cloud.', 'alert-circle-outline');
  return ids;
}
/** "Add photos or video" at a stop: straight to the phone's chooser, and what is picked stays with that stop. */
export const addToStop = (boardId: string, s: TripStop): Promise<string[]> => pickPhotos(boardId, s.kept ? s.id : () => saveStop(boardId, s, {}), s.tz);
/** Where what is added to this stop is kept: in the trip, or else with the journey it happened on. */
export const storyFor = (id: string, outing: TripStory['outing'], journeyId?: string | null): string | null => (outing ? (journeyId ? journeyStory(journeyId) : null) : id);
/** Photos already on a journey, shown in the story too. The journey keeps them: nothing is copied. */
export async function addJourneyPhotos(boardId: string, stopId: string | null, journeyId: string): Promise<number> {
  const d = await db(), { tripPhotos } = require('./tripPhotos') as typeof import('./tripPhotos');
  let n = 0;
  for (const p of await tripPhotos(journeyId)) {
    if (!p.local || (await d.getFirstAsync('SELECT id FROM trip_media WHERE board_id = ? AND file = ?', boardId, fileOf(p.local)))) continue;
    const at = p.at ?? Date.now(); // when it was added to the journey, not when it was taken
    await d.runAsync('INSERT INTO trip_media (id, board_id, event_id, kind, file, owned, imported_at, ord) VALUES (?, ?, ?, ?, ?, 0, ?, ?)', uuid(), boardId, stopId, 'photo', fileOf(p.local), at, at + n);
    n++;
  }
  if (n) await touch(boardId);
  return n;
}
export async function movePhoto(id: string, stopId: string | null): Promise<void> {
  const d = await db(), r = await d.getFirstAsync<any>('SELECT board_id FROM trip_media WHERE id = ?', id);
  if (r) { await d.runAsync('UPDATE trip_media SET event_id = ? WHERE id = ?', stopId, id); await touch(r.board_id); }
}
/** Take a photo out of the story. The story's own copy goes; one that belongs to a journey (or your photo library) stays. */
export async function removePhoto(id: string): Promise<void> {
  const d = await db(), r = await d.getFirstAsync<any>('SELECT * FROM trip_media WHERE id = ?', id);
  if (!r) return;
  await d.runAsync('DELETE FROM trip_media WHERE id = ?', id);
  if (r.owned) await dropFiles(r);
  await touch(r.board_id);
}

// ───────────────────────── reading a story
export interface PhotoStop { id: string; boardId: string; lonlat: LonLat; name: string | null; uri: string }
/** Stops with a photo and a known spot, newest first: the first photo of each, for standing on the map. */
export async function photoStops(limit = 60): Promise<PhotoStop[]> {
  const rows = await (await db()).getAllAsync<any>(`SELECT e.id, e.board_id, e.lon, e.lat, e.title, (SELECT m.file FROM trip_media m WHERE m.event_id = e.id AND m.kind = 'photo' ORDER BY m.ord LIMIT 1) AS file
    FROM trip_events e WHERE e.hidden = 0 AND e.lon IS NOT NULL AND e.lat IS NOT NULL ORDER BY e.updated_at DESC LIMIT ?`, limit);
  return rows.filter((r) => r.file).map((r) => ({ id: r.id, boardId: r.board_id, lonlat: [r.lon, r.lat], name: r.title, uri: uriOf(r.file) }));
}
const json = <X>(v: any): X | null => { try { return v ? JSON.parse(v) : null; } catch { return null; } };
const exists = async (uri: string) => (await FileSystem.getInfoAsync(uri).catch(() => ({ exists: false }))).exists;

async function mediaOf(boardId: string, rows: any[]): Promise<Map<string | null, Media[]>> {
  const media = new Map<string | null, Media[]>();
  for (const m of await (await db()).getAllAsync<any>('SELECT * FROM trip_media WHERE board_id = ? ORDER BY ord', boardId)) {
    const uri = uriOf(m.file), poster = m.poster ? uriOf(m.poster) : null, key = rows.some((r) => r.id === m.event_id) ? (m.event_id as string) : null;
    media.set(key, [...(media.get(key) ?? []), { id: m.id, kind: m.kind === 'video' ? 'video' : 'photo', uri, importedAt: m.imported_at, takenAt: m.taken_at, takenZoneAssumed: !!m.zone_assumed, caption: m.caption, durationMs: m.duration_ms, poster: poster && (await exists(poster)) ? poster : null, missing: !(await exists(uri)) }]);
  }
  return media;
}
const stopOf = (r: any, media: Map<string | null, Media[]>, tz: string): TripStop => ({ id: r.id, ord: r.ord, start: r.starts_at, end: r.ends_at, tz: isZone(r.start_tz) ? r.start_tz : tz, lonlat: r.lon != null && r.lat != null ? [r.lon, r.lat] : null,
  name: r.title, note: r.note, source: r.source === 'found' ? 'found' : 'manual', journeyId: r.journey_id, media: media.get(r.id) ?? [], hidden: !!r.hidden, kept: true });
const JOURNEY = 'SELECT id, started_at, ended_at, role, activity, title, route, distance_m, moving_ms, purpose FROM journeys';
/** A recorded journey as a leg, with the stops its recording shows that nobody has kept, changed or hidden. */
async function recordedLeg(j: any, base: Pick<TripLeg, 'id' | 'ord' | 'status' | 'startTz' | 'endTz' | 'note'>, fix: { mode?: any; role?: any; title?: any }, stopMin: number, kept: TripStop[]): Promise<{ leg: TripLeg; found: TripStop[] }> {
  const d = await db(), mode: Mode = isMode(fix.mode) ? fix.mode : recordedMode(j.activity), role = (fix.role ?? j.role) === 'passenger' ? 'passenger' as const : 'driver' as const;
  // a fix every few seconds is plenty to draw and play, and keeps a fortnight's trip light. `seg` changes at each pause.
  const points = await d.getAllAsync<TrackPoint>(`SELECT seg, MIN(t) AS t, lat, lon, acc, speed FROM points WHERE journey_id = ? AND (acc IS NULL OR acc <= 100) AND ${OWN} GROUP BY seg, t / 4000 ORDER BY t`, j.id);
  const good = (await inSteps('measuring a trip', goodSteps(points, mode)))!, lines = good.length > 1 ? undefined : (json<string[]>(j.route) ?? []).map((e) => decodePolyline(e));
  const movingMs = j.moving_ms ?? (points.length > 1 ? (await inSteps('measuring a trip', driveTimeSteps(points)))!.movingMs : Math.max(0, (j.ended_at ?? j.started_at) - j.started_at)), purpose = isPurpose(j.purpose) ? j.purpose : null;
  return {
    leg: { ...base, source: lines ? 'restored' : 'recorded', mode, role, title: fix.title ?? j.title ?? '', start: j.started_at, end: j.ended_at, points: good, lines, meters: j.distance_m ?? 0, movingMs, journeyId: j.id, purpose, work: purpose === 'work' },
    found: notKept((await inSteps('measuring a trip', findStopsSteps(points, stopMin * 60_000, mode)))!, kept, j.id).map((f) => ({ id: `found:${j.id}:${f.start}`, ord: base.ord, start: f.start, end: f.end, tz: base.startTz, lonlat: f.lonlat, name: null, source: 'found' as const, journeyId: j.id, media: [], kept: false })),
  };
}
/** Where a recording ended, or null when nothing says. */
const endOf = (l: TripLeg): LonLat | null => { const p = l.points[l.points.length - 1], r = l.lines?.[l.lines.length - 1]; return p ? [p.lon, p.lat] : r?.[r.length - 1] ?? null; };
const startOf = (l: TripLeg): LonLat | null => (l.points[0] ? [l.points[0].lon, l.points[0].lat] : l.lines?.[0]?.[0] ?? null);
/**
 * Adds the time parked between this journey and the next, as one stop with any the recording already shows at
 * its end. What the person has kept, changed or left out there is never touched, only told apart (`parked`).
 */
function withParked(leg: TripLeg, stops: { found: TripStop[]; kept: TripStop[] }, next: { start: number | null; at: LonLat | null } | null, stopMin: number): TripStop[] {
  const at = endOf(leg), end = leg.end;
  if (end == null || !leg.journeyId) return stops.found;
  for (const k of stops.kept) if (k.journeyId === leg.journeyId && k.start != null && k.end != null && k.end > end + 60_000) k.parked = parkedHow(k.lonlat ?? at, next?.at);
  const p = parkedAfter({ end, tz: leg.startTz, at }, next, stopMin * 60_000, stops.kept);
  if (!p) return stops.found;
  const same = stops.found.find((f) => f.end! >= end - 2 * 60_000 && !walkedThrough(f, [leg]));
  return [...stops.found.filter((f) => f !== same), { id: `parked:${leg.journeyId}`, ord: leg.ord, start: same?.start ?? p.start, end: p.end, tz: leg.startTz, lonlat: same?.lonlat ?? p.lonlat, name: null, source: 'found', journeyId: leg.journeyId, media: [], kept: false, parked: p.parked }];
}
const inTime = (stops: TripStop[]) => stops.sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity) || a.ord - b.ord);

export async function loadStory(boardId: string): Promise<TripStory | null> {
  const d = await db(), board = (await boards()).find((b) => b.id === boardId), t = await d.getFirstAsync<any>('SELECT * FROM trip_stories WHERE board_id = ?', boardId);
  if (!board || !t) return null;
  const info = infoOf(t), rows = await d.getAllAsync<any>('SELECT * FROM trip_events WHERE board_id = ? ORDER BY ord', boardId), media = await mediaOf(boardId, rows);
  const zone = (z: any) => (isZone(z) ? z : info.tz);
  const kept = rows.filter((r) => r.type === 'stop').map((r) => stopOf(r, media, info.tz)), stops = [...kept], legs: TripLeg[] = [], found = new Map<TripLeg, TripStop[]>();
  for (const r of rows.filter((x) => x.type === 'leg' || x.type === 'journey')) {
    const base = { id: r.id as string, ord: r.ord as number, status: r.status === 'planned' ? 'planned' as const : 'completed' as const, startTz: zone(r.start_tz), endTz: zone(r.end_tz), note: r.note };
    if (r.type === 'leg') {
      const mode: Mode = isMode(r.mode) ? r.mode : 'car';
      legs.push({ ...base, source: 'manual', mode, role: r.role === 'passenger' ? 'passenger' : 'driver', title: r.title ?? '', start: r.starts_at, end: r.ends_at, points: [], from: json<Spot>(r.from_spot), to: json<Spot>(r.to_spot), meters: 0, movingMs: 0, flightNo: r.flight_no, purpose: null });
      continue;
    }
    const j = await d.getFirstAsync<any>(`${JOURNEY} WHERE id = ?`, r.journey_id);
    if (!j) { legs.push({ ...base, source: 'recorded', mode: isMode(r.mode) ? r.mode : 'car', role: r.role === 'passenger' ? 'passenger' : 'driver', title: r.title ?? 'A deleted journey', start: null, end: null, points: [], meters: 0, movingMs: 0, journeyId: r.journey_id, missing: true, purpose: null }); continue; }
    const x = await recordedLeg(j, base, r, info.stopMin, kept);
    const leg = { ...x.leg, parts: partsOf(rows, j.id) };
    legs.push(leg); found.set(leg, x.found);
  }
  const went = legs.filter((l) => l.status === 'completed' && l.start != null).sort((a, b) => a.start! - b.start!);
  for (const [leg, x] of found) {
    const n = went.find((l) => l !== leg && l.end !== leg.end && l.start! >= (leg.end ?? Infinity));
    stops.push(...withParked(leg, { found: x, kept }, n ? { start: n.start, at: n.source === 'manual' ? n.from?.lonlat ?? null : startOf(n) } : null, info.stopMin));
  }
  return { board, info, legs, stops: inTime(stops), loose: media.get(null) ?? [] };
}

/** The card at a journey's end for photos that belong to it but to no particular stop. Nobody knows where they were taken. */
export const isPhotosCard = (s: { id: string }) => s.id.startsWith('photos:');
async function journeyPhotos(journeyId: string, used: Set<string>): Promise<Media[]> {
  const { tripPhotos } = require('./tripPhotos') as typeof import('./tripPhotos'), out: Media[] = [];
  for (const [i, p] of (await tripPhotos(journeyId)).entries()) {
    const file = p.local ? fileOf(p.local) : null;
    if (file && used.has(file)) continue;
    let uri: string | null = file ? uriOf(file) : null, missing = !uri || !(await exists(uri));
    if (missing && p.remote) { // after moving phones: from the person's own private backup
      const { photoUrl } = require('./sync') as typeof import('./sync');
      const u = await Promise.race([photoUrl(p.remote).catch(() => null), new Promise<null>((ok) => setTimeout(() => ok(null), 4000))]);
      if (u) { uri = u; missing = false; }
    }
    out.push({ id: `own:${journeyId}:${i}`, kind: 'photo', uri, importedAt: p.at ?? 0, takenAt: null, missing });
  }
  return out;
}
/**
 * One finished journey, or a day of them, ready to play as recorded: nobody has to make a trip first, and
 * reading it writes nothing. A day leaves Work out unless asked.
 */
export async function loadOuting(what: { journey: string } | { day: number }, work = false): Promise<TripStory | null> {
  const d = await db(), me = store.get().me.id, done = "user_id = ? AND ended_at IS NOT NULL AND status NOT IN ('recording', 'paused')";
  let js: any[];
  if ('journey' in what) js = await d.getAllAsync<any>(`${JOURNEY} WHERE id = ? AND ${done}`, what.journey, me);
  else { const n = new Date(what.day); n.setDate(n.getDate() + 1); js = await d.getAllAsync<any>(`${JOURNEY} WHERE started_at >= ? AND started_at < ? AND ${done} ORDER BY started_at`, what.day, n.getTime(), me); }
  if (!js.length) return null;
  const tz = phoneZone(), isDay = 'day' in what, count = js.filter((j) => j.purpose === 'work').length, name = isDay ? dayLabel(dayAt(what.day, tz), deviceLocale()) : js[0].title ?? (js[0].activity === 'walk' ? 'Walk' : 'Drive');
  const legs: TripLeg[] = [], stops: TripStop[] = [];
  // the journey after this one, whatever it was, so a time between two never runs over a third. Where it began, but nothing else about it.
  const after = async (j: any) => {
    if (j.ended_at == null) return null;
    const n = await d.getFirstAsync<any>(`${JOURNEY} WHERE started_at >= ? AND id != ? AND user_id = ? ORDER BY started_at LIMIT 1`, j.ended_at, j.id, me);
    if (!n || (isDay && !work && n.purpose === 'work')) return null;
    const p = await d.getFirstAsync<{ lat: number; lon: number }>(`SELECT lat, lon FROM points WHERE journey_id = ? AND (acc IS NULL OR acc <= 100) AND ${OWN} ORDER BY t LIMIT 1`, n.id);
    return { start: n.started_at as number, at: p ? [p.lon, p.lat] as LonLat : (json<string[]>(n.route) ?? []).flatMap((e) => decodePolyline(e))[0] ?? null };
  };
  for (const [i, j] of js.filter((x) => !isDay || work || x.purpose !== 'work').entries()) {
    const own = journeyStory(j.id), all = await d.getAllAsync<any>("SELECT * FROM trip_events WHERE board_id = ? AND type IN ('stop', 'part') ORDER BY ord", own), rows = all.filter((r) => r.type === 'stop'), media = await mediaOf(own, rows);
    const kept = rows.map((r) => ({ ...stopOf(r, media, tz), journeyId: j.id as string }));
    const x = await recordedLeg(j, { id: j.id, ord: i, status: 'completed', startTz: tz, endTz: tz, note: null }, {}, 10, kept);
    const leg = { ...x.leg, parts: partsOf(all, j.id) };
    legs.push(leg); stops.push(...kept, ...withParked(leg, { found: x.found, kept }, await after(j), 10));
    const used = new Set((await d.getAllAsync<{ file: string }>('SELECT file FROM trip_media WHERE board_id = ?', own)).map((m) => m.file));
    const rest = [...(media.get(null) ?? []), ...(await journeyPhotos(j.id, used))];
    // just after the end, so it comes before the next journey
    if (rest.length) stops.push({ id: `photos:${j.id}`, ord: i + 0.5, start: j.ended_at + 1500, end: null, tz, lonlat: null, name: rest.some((m) => m.kind === 'video') ? 'Photos and videos from this journey' : 'Photos from this journey', source: 'manual', journeyId: null, media: rest, kept: false });
  }
  return { board: { id: isDay ? `day:${what.day}` : journeyStory(what.journey), name, startsAt: null, endsAt: null, region: null } as TripStory['board'], info: { boardId: '', tz, stopMin: 10, startedAt: null, finishedAt: null }, legs, stops: inTime(stops), loose: [],
    outing: isDay ? 'day' : 'journey', work: isDay && count ? { count, shown: work } : undefined };
}

export const DEMO_ID = 'demo';
const read = (id: string, work: boolean): Promise<TripStory | null> => {
  const j = journeyOf(id);
  return j ? loadOuting({ journey: j }) : id.startsWith('day:') ? loadOuting({ day: Number(id.slice(4)) }, work) : loadStory(id);
};
/** The story behind an address: a board's, one journey's (`journey:id`), a day's (`day:start`), or (test builds) the made-up one. */
export function useStory(id: string, work = false): { story: TripStory | null; ready: boolean; /** it is there, but couldn't be read */ failed: boolean; again: () => void } {
  const version = useApp((s) => s.dataVersion);
  const [x, setX] = useState<{ story: TripStory | null; ready: boolean; failed: boolean }>({ story: null, ready: false, failed: false }), [n, setN] = useState(0);
  useEffect(() => {
    let on = true;
    (async () => (id === DEMO_ID ? (require('../data/tripDemo') as typeof import('../data/tripDemo')).demoStory() : read(id, work)))()
      .then((story) => { if (on) setX({ story, ready: true, failed: false }); }, () => { if (on) setX({ story: null, ready: true, failed: true }); });
    return () => { on = false; };
  }, [id, version, work, n]);
  return { ...x, again: () => { setX({ story: null, ready: false, failed: false }); setN((y) => y + 1); } };
}

// ───────────────────────── backup
/** Its tables are there (services/keepOnline.ts). */
export const storyTables = async () => { await db(); };
export interface StoryRows { trips?: any[]; events?: any[]; media?: any[] }
/** Every trip row for "Export all my data". The pictures and videos themselves go in the .zip beside it, if they were asked for. */
export async function exportStories(): Promise<StoryRows> {
  const d = await db();
  return { trips: await d.getAllAsync('SELECT * FROM trip_stories'), events: await d.getAllAsync('SELECT * FROM trip_events'), media: await d.getAllAsync('SELECT * FROM trip_media') };
}
const num = (v: any) => (typeof v === 'number' && Number.isFinite(v) ? v : null), str = (v: any) => (v == null ? null : String(v));
/**
 * Put trips back, after their boards and journeys. Additive: a trip already on this phone is left exactly
 * as it is, but for photos and videos it is missing that `came` in the same file. Photos and videos whose files aren't on this phone are left out and counted.
 */
export async function restoreStories(x: StoryRows, boardFor: (id: string) => string | null, came: Set<string> = new Set()): Promise<{ trips: number; alreadyHere: number; photosMissing: number; videosMissing: number }> {
  const d = await db(), s = { trips: 0, alreadyHere: 0, photosMissing: 0, videosMissing: 0 }, now = Date.now();
  const here = new Set<string>();
  for (const m of x.media ?? []) if (m?.id && typeof m.file === 'string' && (await exists(uriOf(fileOf(m.file))))) here.add(String(m.id));
  const addMedia = async (m: any, to: string) => {
    await d.runAsync('INSERT OR IGNORE INTO trip_media (id, board_id, event_id, kind, file, owned, imported_at, taken_at, zone_assumed, caption, duration_ms, poster, width, height, ord) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      String(m.id), to, str(m.event_id), m.kind === 'video' ? 'video' : 'photo', fileOf(m.file), m.owned ? 1 : 0, num(m.imported_at) ?? now, num(m.taken_at), m.zone_assumed ? 1 : 0, str(m.caption), num(m.duration_ms), typeof m.poster === 'string' ? fileOf(m.poster) : null, num(m.width), num(m.height), num(m.ord) ?? 0);
  };
  await inTransaction(async () => {
    for (const t of x.trips ?? []) {
      const to = t?.board_id ? boardFor(String(t.board_id)) : null;
      if (!to) continue;
      const r = await d.runAsync('INSERT OR IGNORE INTO trip_stories (board_id, tz, stop_min, started_at, finished_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        to, isZone(t.tz) ? t.tz : phoneZone(), t.stop_min === 20 ? 20 : 10, num(t.started_at), num(t.finished_at), num(t.created_at) ?? now, num(t.updated_at) ?? now);
      const mine = (x.media ?? []).filter((v) => v?.board_id === t.board_id && v.id);
      if (!r.changes) {
        s.alreadyHere++; // only photos it is missing, that came in the same file, are added
        for (const m of mine) if (here.has(String(m.id)) && came.has(fileOf(m.file))) await addMedia(m, to);
        continue;
      }
      if (!journeyOf(to)) s.trips++;
      for (const e of (x.events ?? []).filter((v) => v?.board_id === t.board_id && v.id && ['journey', 'leg', 'stop', 'part'].includes(v.type)))
        await d.runAsync(`INSERT OR IGNORE INTO trip_events (id, board_id, type, ord, journey_id, status, source, mode, role, title, note, starts_at, ends_at, start_tz, end_tz, from_spot, to_spot, flight_no, lon, lat, hidden, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, String(e.id), to, e.type, num(e.ord) ?? 0, str(e.journey_id), e.status === 'planned' ? 'planned' : 'completed', String(e.source ?? 'manual'), isMode(e.mode) ? e.mode : null,
          e.role === 'passenger' || e.role === 'driver' ? e.role : null, str(e.title), str(e.note), num(e.starts_at), num(e.ends_at), str(e.start_tz), str(e.end_tz), str(e.from_spot), str(e.to_spot), str(e.flight_no), num(e.lon), num(e.lat), e.hidden ? 1 : 0, num(e.created_at) ?? now, num(e.updated_at) ?? now);
      for (const m of mine) {
        if (!here.has(String(m.id))) { s[m.kind === 'video' ? 'videosMissing' : 'photosMissing']++; continue; }
        await addMedia(m, to);
      }
    }
  });
  return s;
}
