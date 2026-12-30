import * as FileSystem from 'expo-file-system/legacy';
import { useEffect, useState } from 'react';
import { driveTime } from '../core/driveTime';
import { LonLat, decodePolyline } from '../core/geo';
import type { Board } from '../core/pins';
import { Purpose, isPurpose } from '../core/purpose';
import { Media, Mode, Spot, StoryLeg, StoryStop, TrackPoint, findStops, goodPoints, isMode, notKept, recordedMode, takenFrom } from '../core/tripStory';
import { dayAt, isZone, phoneZone, toUtc } from '../core/tripTime';
import { getDb, inTransaction, uuid } from '../data/db';
import { bumpData, store, useApp } from '../state/store';

/**
 * Trip stories (on this phone, private): a named board plus what happened on it. A trip only ever
 * POINTS at journeys: they are never changed, copied, counted again or deleted from here. A
 * correction ("I was the passenger") belongs to the story, not to the journey.
 *
 * Additive tables, made on first use, like My Pins: nothing that exists is altered. Times are UTC with
 * the time zone they are shown in. Photos are the person's own picked files; a story holds only their
 * file names, and backup files don't contain the pictures themselves.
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
  if (!schema) schema = d.execAsync(SCHEMA).catch((e) => { schema = null; throw e; });
  await schema;
  return d;
}

export interface TripInfo { boardId: string; tz: string; stopMin: 10 | 20; startedAt: number | null; finishedAt: number | null }
const infoOf = (r: any): TripInfo => ({ boardId: r.board_id, tz: isZone(r.tz) ? r.tz : phoneZone(), stopMin: r.stop_min === 20 ? 20 : 10, startedAt: r.started_at, finishedAt: r.finished_at });
/** A stop's row in the story, or one only found in the recording (`kept: false`) until something is done with it. */
export interface TripStop extends StoryStop { kept: boolean }
export interface TripLeg extends StoryLeg { purpose: Purpose | null }
export interface TripStory { board: Pick<Board, 'id' | 'name' | 'startsAt' | 'endsAt' | 'region'>; info: TripInfo; legs: TripLeg[]; stops: TripStop[]; loose: Media[]; demo?: boolean }

const boards = async (): Promise<Board[]> => (await (require('./pins') as typeof import('./pins')).loadPins()).boards;
const touch = async (boardId: string) => { await (await db()).runAsync('UPDATE trip_stories SET updated_at = ? WHERE board_id = ?', Date.now(), boardId); bumpData(); };
const nextOrd = async (boardId: string) => ((await (await db()).getFirstAsync<{ m: number | null }>('SELECT MAX(ord) AS m FROM trip_events WHERE board_id = ?', boardId))?.m ?? -1) + 1;

// ───────────────────────── trips
/** Turn a board into a trip (before, during or after it). The board, its pins and its days stay as they are. */
export async function makeTrip(boardId: string, tz = phoneZone()): Promise<void> {
  const now = Date.now();
  await (await db()).runAsync('INSERT OR IGNORE INTO trip_stories (board_id, tz, created_at, updated_at) VALUES (?, ?, ?, ?)', boardId, isZone(tz) ? tz : phoneZone(), now, now);
  bumpData();
}
export async function setTrip(boardId: string, p: Partial<Omit<TripInfo, 'boardId'>>): Promise<void> {
  const r = await (await db()).getFirstAsync<any>('SELECT * FROM trip_stories WHERE board_id = ?', boardId);
  if (!r) return;
  const n = { ...infoOf(r), ...p };
  if (!isZone(n.tz)) return;
  await (await db()).runAsync('UPDATE trip_stories SET tz = ?, stop_min = ?, started_at = ?, finished_at = ? WHERE board_id = ?', n.tz, n.stopMin, n.startedAt, n.finishedAt, boardId);
  await touch(boardId);
}
export interface TripRow { board: Board; info: TripInfo; journeys: number; photos: number }
/** Trips, the most recently changed first, with how much is in each. */
export async function listTrips(): Promise<TripRow[]> {
  const d = await db(), bs = await boards();
  const rows = await d.getAllAsync<any>(`SELECT s.*, (SELECT COUNT(*) FROM trip_events e WHERE e.board_id = s.board_id AND e.type = 'journey') AS journeys,
    (SELECT COUNT(*) FROM trip_media m WHERE m.board_id = s.board_id) AS photos FROM trip_stories s ORDER BY s.updated_at DESC`);
  return rows.flatMap((r) => { const board = bs.find((b) => b.id === r.board_id); return board ? [{ board, info: infoOf(r), journeys: r.journeys, photos: r.photos }] : []; });
}
/** Remove the story from a board: its links, stops and the photo copies made for it. The board and every journey stay. */
export async function deleteTrip(boardId: string): Promise<void> {
  const d = await db();
  const files = await d.getAllAsync<{ file: string }>('SELECT file FROM trip_media WHERE board_id = ? AND owned = 1', boardId);
  await inTransaction(async () => {
    await d.runAsync('DELETE FROM trip_media WHERE board_id = ?', boardId);
    await d.runAsync('DELETE FROM trip_events WHERE board_id = ?', boardId);
    await d.runAsync('DELETE FROM trip_stories WHERE board_id = ?', boardId);
  });
  for (const f of files) await FileSystem.deleteAsync(uriOf(f.file), { idempotent: true }).catch(() => {});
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

// ───────────────────────── stops
export interface StopEdit { name?: string | null; note?: string | null; start?: number | null; end?: number | null; tz?: string; lonlat?: LonLat | null; hidden?: boolean; ord?: number }
/** Keep, change or hide a stop. One only found so far becomes a row of the story; the recording is not touched. */
export async function saveStop(boardId: string, s: TripStop | null, e: StopEdit): Promise<string> {
  const d = await db(), now = Date.now(), n = { name: null, note: null, start: null, end: null, tz: phoneZone(), lonlat: null as LonLat | null, hidden: false, ...(s ?? {}), ...e };
  const id = s?.kept ? s.id : uuid();
  const vals = [n.name?.trim() || null, n.note?.trim() || null, n.start ?? null, n.end ?? null, n.tz, n.lonlat?.[0] ?? null, n.lonlat?.[1] ?? null, n.hidden ? 1 : 0, now];
  if (s?.kept) await d.runAsync('UPDATE trip_events SET title = ?, note = ?, starts_at = ?, ends_at = ?, start_tz = ?, lon = ?, lat = ?, hidden = ?, updated_at = ? WHERE id = ?', ...vals, id);
  else await d.runAsync(`INSERT INTO trip_events (title, note, starts_at, ends_at, start_tz, lon, lat, hidden, updated_at, id, board_id, type, ord, source, journey_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'stop', ?, ?, ?, ?)`,
    ...vals, id, boardId, e.ord ?? await nextOrd(boardId), s?.source === 'found' ? 'found' : 'manual', s?.journeyId ?? null, now);
  await touch(boardId);
  return id;
}
/** Two stops that were really one: the first keeps its name and takes the time and photos of both. */
export async function mergeStops(boardId: string, a: TripStop, b: TripStop): Promise<string> {
  const times = [a.start, a.end, b.start, b.end].filter((x): x is number => x != null);
  const id = await saveStop(boardId, a, { name: a.name ?? b.name, start: times.length ? Math.min(...times) : null, end: times.length ? Math.max(...times) : null });
  if (b.kept) {
    await (await db()).runAsync('UPDATE trip_media SET event_id = ? WHERE event_id = ?', id, b.id);
    await removeEvent(b.id);
  } else if (!b.journeyId || b.journeyId !== a.journeyId) await saveStop(boardId, b, { hidden: true }); // found on another recording: it would be found again
  return id;
}
/** One stop that was really two, cut at a time inside it. Photos stay with the first until moved. */
export async function splitStop(boardId: string, s: TripStop, when: number): Promise<string | null> {
  if (s.start == null || s.end == null || when <= s.start || when >= s.end) return null;
  await saveStop(boardId, s, { end: when });
  return saveStop(boardId, { ...s, kept: false, name: null, note: null, media: [] }, { start: when, end: s.end });
}

// ───────────────────────── photos
/** Only the file's name is stored: an iPhone moves the app's folder at every update. */
const uriOf = (file: string) => `${FileSystem.documentDirectory}photos/${file}`;
const fileOf = (uri: string) => uri.split('/').pop() ?? uri;
export interface Picked { uri: string; exif?: Record<string, unknown> | null; width?: number; height?: number }
/**
 * The photos somebody chose, copied (made smaller) into the app's own folder. `imported_at` is now;
 * `taken_at` only what the picture itself says. A photo's place is not read.
 */
export async function addPhotos(boardId: string, stopId: string | null, picks: Picked[], tz: string): Promise<string[]> {
  const d = await db(), { keepPhoto } = require('./discoveries') as typeof import('./discoveries'), ids: string[] = [];
  for (const p of picks) {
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
/** Photos picked in the phone's own chooser. The app never sees the rest of the library, so it asks for no permission. */
export async function pickPhotos(boardId: string, stopId: string | null, tz: string): Promise<number> {
  const P = require('expo-image-picker') as typeof import('expo-image-picker');
  const r = await P.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9, allowsMultipleSelection: true, selectionLimit: 20, exif: true });
  if (r.canceled || !r.assets?.length) return 0;
  return (await addPhotos(boardId, stopId, r.assets.map((a) => ({ uri: a.uri, exif: a.exif, width: a.width, height: a.height })), tz)).length;
}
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
  if (r.owned) await FileSystem.deleteAsync(uriOf(r.file), { idempotent: true }).catch(() => {});
  await touch(r.board_id);
}

// ───────────────────────── reading a story
const json = <X>(v: any): X | null => { try { return v ? JSON.parse(v) : null; } catch { return null; } };
const exists = async (uri: string) => (await FileSystem.getInfoAsync(uri).catch(() => ({ exists: false }))).exists;

export async function loadStory(boardId: string): Promise<TripStory | null> {
  const d = await db(), board = (await boards()).find((b) => b.id === boardId), t = await d.getFirstAsync<any>('SELECT * FROM trip_stories WHERE board_id = ?', boardId);
  if (!board || !t) return null;
  const info = infoOf(t), rows = await d.getAllAsync<any>('SELECT * FROM trip_events WHERE board_id = ? ORDER BY ord', boardId);
  const media = new Map<string | null, Media[]>();
  for (const m of await d.getAllAsync<any>('SELECT * FROM trip_media WHERE board_id = ? ORDER BY ord', boardId)) {
    const uri = uriOf(m.file), key = rows.some((r) => r.id === m.event_id) ? (m.event_id as string) : null;
    media.set(key, [...(media.get(key) ?? []), { id: m.id, kind: m.kind === 'video' ? 'video' : 'photo', uri, importedAt: m.imported_at, takenAt: m.taken_at, takenZoneAssumed: !!m.zone_assumed, caption: m.caption, durationMs: m.duration_ms, poster: m.poster, missing: !(await exists(uri)) }]);
  }
  const zone = (z: any) => (isZone(z) ? z : info.tz);
  const stops: TripStop[] = rows.filter((r) => r.type === 'stop').map((r) => ({ id: r.id, ord: r.ord, start: r.starts_at, end: r.ends_at, tz: zone(r.start_tz), lonlat: r.lon != null && r.lat != null ? [r.lon, r.lat] : null,
    name: r.title, note: r.note, source: r.source === 'found' ? 'found' : 'manual', journeyId: r.journey_id, media: media.get(r.id) ?? [], hidden: !!r.hidden, kept: true }));
  const kept = [...stops], legs: TripLeg[] = [];
  for (const r of rows.filter((x) => x.type !== 'stop')) {
    const base = { id: r.id as string, ord: r.ord as number, status: r.status === 'planned' ? 'planned' as const : 'completed' as const, startTz: zone(r.start_tz), endTz: zone(r.end_tz), note: r.note };
    if (r.type === 'leg') {
      const mode: Mode = isMode(r.mode) ? r.mode : 'car';
      legs.push({ ...base, source: 'manual', mode, role: r.role === 'passenger' ? 'passenger' : 'driver', title: r.title ?? '', start: r.starts_at, end: r.ends_at, points: [], from: json<Spot>(r.from_spot), to: json<Spot>(r.to_spot), meters: 0, movingMs: 0, flightNo: r.flight_no, purpose: null });
      continue;
    }
    const j = await d.getFirstAsync<any>('SELECT id, started_at, ended_at, role, activity, title, route, distance_m, moving_ms, purpose FROM journeys WHERE id = ?', r.journey_id);
    const mode: Mode = isMode(r.mode) ? r.mode : recordedMode(j?.activity), role = (r.role ?? j?.role) === 'passenger' ? 'passenger' as const : 'driver' as const;
    if (!j) { legs.push({ ...base, source: 'recorded', mode, role, title: r.title ?? 'A deleted journey', start: null, end: null, points: [], meters: 0, movingMs: 0, journeyId: r.journey_id, missing: true, purpose: null }); continue; }
    // a fix every few seconds is plenty to draw and play, and keeps a fortnight's trip light. `seg` changes at each pause.
    const points = await d.getAllAsync<TrackPoint>('SELECT seg, MIN(t) AS t, lat, lon, acc, speed FROM points WHERE journey_id = ? AND (acc IS NULL OR acc <= 100) GROUP BY seg, t / 4000 ORDER BY t', j.id);
    const lines = points.length > 1 ? undefined : (json<string[]>(j.route) ?? []).map((e) => decodePolyline(e));
    const movingMs = j.moving_ms ?? (points.length > 1 ? driveTime(points).movingMs : Math.max(0, (j.ended_at ?? j.started_at) - j.started_at));
    legs.push({ ...base, source: lines ? 'restored' : 'recorded', mode, role, title: r.title ?? j.title ?? '', start: j.started_at, end: j.ended_at, points: goodPoints(points, mode), lines, meters: j.distance_m ?? 0, movingMs, journeyId: j.id, purpose: isPurpose(j.purpose) ? j.purpose : null });
    for (const f of notKept(findStops(points, info.stopMin * 60_000, mode), kept, j.id))
      stops.push({ id: `found:${j.id}:${f.start}`, ord: r.ord, start: f.start, end: f.end, tz: base.startTz, lonlat: f.lonlat, name: null, source: 'found', journeyId: j.id, media: [], kept: false });
  }
  return { board, info, legs, stops: stops.sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity) || a.ord - b.ord), loose: media.get(null) ?? [] };
}

export const DEMO_ID = 'demo';
/** The story behind an address: a board's, or (test builds) the made-up one. */
export function useStory(id: string): { story: TripStory | null; ready: boolean } {
  const version = useApp((s) => s.dataVersion);
  const [x, setX] = useState<{ story: TripStory | null; ready: boolean }>({ story: null, ready: false });
  useEffect(() => {
    let on = true;
    (async () => (id === DEMO_ID ? (require('../data/tripDemo') as typeof import('../data/tripDemo')).demoStory() : loadStory(id)))()
      .then((story) => { if (on) setX({ story, ready: true }); }, () => { if (on) setX({ story: null, ready: true }); });
    return () => { on = false; };
  }, [id, version]);
  return x;
}

// ───────────────────────── backup
export interface StoryRows { trips?: any[]; events?: any[]; media?: any[] }
/** Every trip row for "Export all my data". The pictures themselves are not in it: only which one goes where. */
export async function exportStories(): Promise<StoryRows> {
  const d = await db();
  return { trips: await d.getAllAsync('SELECT * FROM trip_stories'), events: await d.getAllAsync('SELECT * FROM trip_events'), media: await d.getAllAsync('SELECT * FROM trip_media') };
}
const num = (v: any) => (typeof v === 'number' && Number.isFinite(v) ? v : null), str = (v: any) => (v == null ? null : String(v));
/**
 * Put trips back, after their boards and journeys. Additive: a trip already on this phone is left exactly
 * as it is. Photos whose files aren't on this phone are left out and counted.
 */
export async function restoreStories(x: StoryRows, boardFor: (id: string) => string | null): Promise<{ trips: number; alreadyHere: number; photosMissing: number }> {
  const d = await db(), s = { trips: 0, alreadyHere: 0, photosMissing: 0 }, now = Date.now();
  const here = new Set<string>();
  for (const m of x.media ?? []) if (m?.id && typeof m.file === 'string' && (await exists(uriOf(fileOf(m.file))))) here.add(String(m.id));
  await inTransaction(async () => {
    for (const t of x.trips ?? []) {
      const to = t?.board_id ? boardFor(String(t.board_id)) : null;
      if (!to) continue;
      const r = await d.runAsync('INSERT OR IGNORE INTO trip_stories (board_id, tz, stop_min, started_at, finished_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        to, isZone(t.tz) ? t.tz : phoneZone(), t.stop_min === 20 ? 20 : 10, num(t.started_at), num(t.finished_at), num(t.created_at) ?? now, num(t.updated_at) ?? now);
      if (!r.changes) { s.alreadyHere++; continue; }
      s.trips++;
      for (const e of (x.events ?? []).filter((v) => v?.board_id === t.board_id && v.id && ['journey', 'leg', 'stop'].includes(v.type)))
        await d.runAsync(`INSERT OR IGNORE INTO trip_events (id, board_id, type, ord, journey_id, status, source, mode, role, title, note, starts_at, ends_at, start_tz, end_tz, from_spot, to_spot, flight_no, lon, lat, hidden, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, String(e.id), to, e.type, num(e.ord) ?? 0, str(e.journey_id), e.status === 'planned' ? 'planned' : 'completed', String(e.source ?? 'manual'), isMode(e.mode) ? e.mode : null,
          e.role === 'passenger' || e.role === 'driver' ? e.role : null, str(e.title), str(e.note), num(e.starts_at), num(e.ends_at), str(e.start_tz), str(e.end_tz), str(e.from_spot), str(e.to_spot), str(e.flight_no), num(e.lon), num(e.lat), e.hidden ? 1 : 0, num(e.created_at) ?? now, num(e.updated_at) ?? now);
      for (const m of (x.media ?? []).filter((v) => v?.board_id === t.board_id && v.id)) {
        if (!here.has(String(m.id))) { s.photosMissing++; continue; }
        await d.runAsync('INSERT OR IGNORE INTO trip_media (id, board_id, event_id, kind, file, owned, imported_at, taken_at, zone_assumed, caption, duration_ms, poster, width, height, ord) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          String(m.id), to, str(m.event_id), m.kind === 'video' ? 'video' : 'photo', fileOf(m.file), m.owned ? 1 : 0, num(m.imported_at) ?? now, num(m.taken_at), m.zone_assumed ? 1 : 0, str(m.caption), num(m.duration_ms), str(m.poster), num(m.width), num(m.height), num(m.ord) ?? 0);
      }
    }
  });
  return s;
}
