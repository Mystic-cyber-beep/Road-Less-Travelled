import { File, FileMode } from 'expo-file-system';
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { isSecret } from '../core/postWords';
import { Entry, ZipReader } from '../core/zipStore';
import { getDb, inTransaction, kvGet, kvSet } from '../data/db';
import { ME } from '../data/pinOwner';
import { Kind, stopWaiting, waitingFor } from '../data/waitingDeletes';
import { KEEP_ONLINE } from '../config/release';
import { setReturned, setUnsure, unsureDrives } from './unsureDrives';
import { DEFAULT_ME, bumpData, store } from '../state/store';
import { BACKUP_JSON, clearOldExports, needRoom, photoNames } from './dataExport';

/**
 * Restore from a file made by "Export all my data" (dataExport.ts), on this phone or a new one.
 *
 * Additive only: nothing already on the phone is changed or deleted. A journey, discovery or
 * place that is already here (same id) is left exactly as it is; explored road pieces are merged
 * (earliest first visit, latest last visit, most times). Everything is restored under the person
 * using the app now. All database rows go in one transaction, so a damaged file changes nothing.
 *
 * My Pins come back too: boards, pins (one per place, even if this phone already pinned it under
 * another id), itinerary days, the private links each pin was saved from, shared posts still
 * waiting for a place, and your own cover photos while their files are still on this phone.
 *
 * Trips that hadn't been measured or matched to roads when they were backed up come back with their
 * own points and wait, like any trip saved without reception.
 *
 * An export made "with photos" is a .zip with the same .json inside and the photos beside it. They are put
 * back first, each under its own name only once it's whole, so a restore that is interrupted can simply be
 * run again. A trip or place already here gets back only the photos it is missing. The profile's name,
 * colour and picture come back where this phone has none of its own.
 *
 * Not restored: finished trips' raw GPS points (they keep their simplified route and totals; the .gpx has
 * the points), photos from an export without them, and family members' roads (they come back from the
 * cloud backup).
 */

export interface ImportSummary {
  journeys: number;
  roadPieces: number;
  discoveries: number;
  places: number;
  challenges: number;
  placeStops: number;
  savedOutings: number;
  /** My Pins boards and pins added */
  boards: number;
  pins: number;
  /** trip stories added */
  trips: number;
  /** rows already on this phone (left unchanged) */
  alreadyHere: number;
  /** photos whose files are not on this phone (the rest of the item is restored) */
  photosMissing: number;
  /** videos in trip stories whose files aren't on this phone or in the file */
  videosMissing?: number;
  /** photos and videos put back from the file, and whether the profile was */
  photosBack?: number;
  videosBack?: number;
  profile?: boolean;
}

type Rows = Record<string, any>[];
export interface BackupFile {
  app: string;
  exportedAt?: string;
  format?: number;
  journeys?: Rows;
  exploredRoadPieces?: Rows;
  discoveries?: Rows;
  places?: Rows;
  challenges?: Rows;
  placeStops?: Rows;
  journeyPieces?: { journey_id: string; piece_id: string }[];
  /** trips still waiting to be finished: [seg, t, lat, lon, acc, speed, heading] per fix */
  unfinishedTrips?: { journey_id: string; points: (number | null)[][] }[];
  savedOutings?: Rows;
  settings?: Record<string, unknown>;
  ownPlaces?: Record<string, unknown>;
  purposePrefs?: Record<string, unknown>;
  hideNumber?: unknown;
  stepDays?: unknown;
  foodNeeds?: unknown;
  /** notes and choices for work reports (services/workReport.ts) */
  workReport?: Record<string, unknown> | null;
  /** work hours forms (services/workForms.ts) */
  workForms?: unknown;
  /** My Pins (services/pins.ts loadPins) */
  pins?: { boards?: Rows; pins?: Rows; boardPins?: Rows; days?: Rows } | null;
  /** trip stories (services/tripStories.ts): links, stops, typed-in legs and which photo goes where */
  tripStories?: { trips?: Rows; events?: Rows; media?: Rows } | null;
  /** pinId → the link(s) the pin was saved from (services/linkImports.ts) */
  pinSourceLinks?: Record<string, unknown>;
  /** shared posts still waiting for their place */
  pinsToFind?: Rows;
  /** pinId → your own cover photo (services/pinCovers.ts) */
  pinOwnCovers?: Record<string, unknown>;
  /** where trips stay, who is coming, whose idea each pin was (services/trips.ts) */
  tripExtras?: { stays?: Rows; people?: Rows; ideas?: Rows } | null;
  profile?: { name?: unknown; color?: unknown; emoji?: unknown; shareHistory?: unknown; picture?: unknown };
  /** in a .zip: the photos beside this file */
  photoFiles?: { name: string; size: number }[];
}

const APP = 'Road Less Travelled';

/** Read and check a backup file's text. Throws a message a person can act on. */
export function parseBackup(text: string): BackupFile {
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('This file isn’t a Road Less Travelled backup (it couldn’t be read). Choose the .json file from “Export all my data”.');
  }
  if (!data || typeof data !== 'object' || data.app !== APP) {
    throw new Error('This file isn’t a Road Less Travelled backup. Choose the .json file from “Export all my data”, not the .gpx file.');
  }
  for (const k of ['journeys', 'exploredRoadPieces', 'discoveries', 'places', 'challenges', 'placeStops', 'journeyPieces', 'savedOutings', 'unfinishedTrips'] as const) {
    if (data[k] != null && !Array.isArray(data[k])) throw new Error('This backup file is damaged, so nothing was restored.');
  }
  for (const k of ['pins', 'pinSourceLinks', 'pinOwnCovers', 'tripStories', 'tripExtras'] as const) {
    if (data[k] != null && (typeof data[k] !== 'object' || Array.isArray(data[k]))) throw new Error('This backup file is damaged, so nothing was restored.');
  }
  if (data.pinsToFind != null && !Array.isArray(data.pinsToFind)) throw new Error('This backup file is damaged, so nothing was restored.');
  for (const k of ['boards', 'pins', 'boardPins', 'days'] as const) {
    if (data.pins?.[k] != null && !Array.isArray(data.pins[k])) throw new Error('This backup file is damaged, so nothing was restored.');
  }
  for (const k of ['stays', 'people', 'ideas'] as const) {
    if (data.tripExtras?.[k] != null && !Array.isArray(data.tripExtras[k])) throw new Error('This backup file is damaged, so nothing was restored.');
  }
  for (const k of ['trips', 'events', 'media'] as const) {
    if (data.tripStories?.[k] != null && !Array.isArray(data.tripStories[k])) throw new Error('This backup file is damaged, so nothing was restored.');
  }
  return data as BackupFile;
}

const num = (v: any, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const real = (...v: any[]) => v.every((x) => typeof x === 'number' && Number.isFinite(x));
const str = (v: any) => (v == null ? null : String(v));
const json = (v: any, d: any) => JSON.stringify(v ?? d);

const fileOf = (uri: unknown) => String(uri ?? '').split('/').pop() ?? '';
const photoDir = () => `${FileSystem.documentDirectory}photos/`;
/** Where a photo from the export is on this phone: at its old address, or in this phone's own photo folder. */
async function onThisPhone(uri: string): Promise<string> {
  const own = photoDir() + fileOf(uri);
  return !(await exists(uri)) && /^[\w-]+(\.[\w-]+)+$/.test(fileOf(uri)) && (await exists(own)) ? own : uri;
}

/** Keep photos the phone can still show: uploaded ones, and local files that still exist. */
async function keepPhotos(list: any, summary: ImportSummary): Promise<any[]> {
  const out: any[] = [];
  for (const x of Array.isArray(list) ? list : []) {
    if (!x || typeof x !== 'object') continue;
    const p = typeof x.local === 'string' ? { ...x, local: await onThisPhone(x.local) } : x;
    if (p.remote) { out.push(p.local ? { ...p, local: (await exists(p.local)) ? p.local : undefined } : p); continue; }
    if (p.local && (await exists(p.local))) { out.push(p); continue; }
    summary.photosMissing++;
  }
  return out.map((p) => JSON.parse(JSON.stringify(p))); // drops undefined fields
}
async function exists(uri: string) {
  return (await FileSystem.getInfoAsync(uri).catch(() => ({ exists: false }))).exists;
}

/** `came`: names of the photos that came in the same file. */
export async function importBackup(data: BackupFile, came: Set<string> = new Set()): Promise<ImportSummary> {
  const me = store.get().me.id;
  const db = await getDb();
  const s: ImportSummary = { journeys: 0, roadPieces: 0, discoveries: 0, places: 0, challenges: 0, placeStops: 0, savedOutings: 0, boards: 0, pins: 0, trips: 0, alreadyHere: 0, photosMissing: 0 };
  const now = Date.now();

  // photos are checked first (file access isn't allowed to hold the transaction open)
  const journeys: Record<string, any>[] = [];
  for (const j of data.journeys ?? []) if (j?.id && real(j.started_at)) journeys.push({ ...j, photos: await keepPhotos(j.photos, s) });
  const discoveries: Record<string, any>[] = [];
  for (const d of data.discoveries ?? []) if (d?.id && d.title) discoveries.push({ ...d, photos: await keepPhotos(d.photos, s) });

  // My Pins as they are before anything comes back (a restored Want to go discovery is the backup's own pin, not a second one)
  if (data.pins) await (require('./pins') as typeof import('./pins')).loadPins(true);

  const fixes = new Map<string, (number | null)[][]>();
  for (const u of data.unfinishedTrips ?? []) {
    const ok = Array.isArray(u?.points) ? u.points.filter((p) => Array.isArray(p) && real(p[0], p[1], p[2], p[3])) : [];
    if (ok.length) fixes.set(String(u.journey_id), ok);
  }
  const restoredJourneys = new Set<string>();
  // put back on purpose: a deletion still waiting to be told to the backup must not take it away again
  const wanted = (kind: Kind, id: unknown) => stopWaiting(db, kind, [String(id)], me);
  // something already here is left as it is, except for photos it is missing that came in this file
  const giveBack = async (table: 'journeys' | 'discoveries', id: string, photos: any[]) => {
    const r = came.size ? await db.getFirstAsync<{ photos: string | null }>(`SELECT photos FROM ${table} WHERE id = ? AND user_id = ?`, id, me) : null;
    if (!r) return;
    let mine: any[];
    try { mine = JSON.parse(r.photos || '[]'); } catch { return; }
    const has = new Set(mine.flatMap((p) => [fileOf(p?.local), fileOf(p?.remote)]));
    const add = photos.filter((p) => p.local && came.has(fileOf(p.local)) && !has.has(fileOf(p.local)) && !(p.remote && has.has(fileOf(p.remote))));
    if (add.length) await db.runAsync(`UPDATE ${table} SET photos = ?, synced = 0 WHERE id = ?`, JSON.stringify([...mine, ...add]), id);
  };
  await inTransaction(async () => {
    const unsure = await unsureDrives(db, me), again: string[] = [], held = new Set(KEEP_ONLINE ? await waitingFor(db, 'held', me) : []);
    for (const j of journeys) {
      const own = fixes.get(String(j.id));
      const r = await db.runAsync(
        `INSERT OR IGNORE INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, new_m, repeat_m, title, places, route, error, updated_at, synced, purpose, note, activity, steps, photos, moving_ms, stopped_ms, est_ms, est_m, own_from, own_to)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        String(j.id), me, num(j.started_at), real(j.ended_at) ? j.ended_at : own ? own[own.length - 1][1] : null, own ? 'pending' : 'complete', j.role === 'passenger' ? 'passenger' : 'driver',
        num(j.distance_m), num(j.new_m), num(j.repeat_m), str(j.title), json(j.places, []), json(j.route, []), now,
        str(j.purpose), str(j.note), j.activity === 'walk' ? 'walk' : 'drive', j.steps == null ? null : num(j.steps), JSON.stringify(j.photos),
        ...[j.moving_ms, j.stopped_ms, j.est_ms, j.est_m, j.own_from, j.own_to].map((v) => (real(v) ? v : null)),
      );
      if (!r.changes) { s.alreadyHere++; await giveBack('journeys', String(j.id), j.photos); continue; }
      s.journeys++;
      restoredJourneys.add(String(j.id));
      await wanted('journey', j.id);
      // their own copy says what it was for. Not if the phone that made it didn't know, or if it was work when it was deleted here and the
      // copy doesn't know of that. What the backup remembers of a deleted one is looked at as it is sent (services/keepOnline.ts)
      if (j.activity !== 'walk') { const id = String(j.id); if (j.unsure) unsure.add(id); else if (j.unsure === 0 || j.purpose) unsure.delete(id); if (j.unsure === 2 || (held.has(id) && j.purpose !== 'work')) again.push(id); }
      await wanted('held', j.id);
      for (const p of own ?? []) await db.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed, heading) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', String(j.id), p[0], p[1], p[2], p[3], ...[p[4], p[5], p[6]].map((v) => (real(v) ? v : null)));
    }
    await setUnsure(db, me, unsure); if (KEEP_ONLINE) await setReturned(db, me, again, true);
    for (const p of data.exploredRoadPieces ?? []) {
      if (!p?.piece_id || !real(p.lon1, p.lat1, p.lon2, p.lat2)) continue;
      // of a road worked out from the trips (guess) and one whose dates and count are known, the known one counts, whichever is the file's
      const had = await db.getFirstAsync('SELECT 1 AS x FROM explored WHERE user_id = ? AND piece_id = ?', me, String(p.piece_id));
      await db.runAsync(
        `INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, name, highway, unsealed, first_at, last_at, times, first_journey, synced, guess)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
         ON CONFLICT(user_id, piece_id) DO UPDATE SET
           guess = CASE WHEN explored.guess > 0 AND excluded.guess > 0 THEN explored.guess + MAX(0, excluded.times - explored.times) WHEN explored.guess > 0 THEN -1 ELSE explored.guess END,
           synced = CASE WHEN explored.guess > 0 AND excluded.guess <= 0 THEN 0 ELSE explored.synced END,
           times = CASE WHEN (explored.guess > 0) = (excluded.guess > 0) THEN MAX(explored.times, excluded.times)
             WHEN excluded.guess > 0 THEN explored.times ELSE excluded.times + MAX(0, explored.times - explored.guess) END,
           last_at = CASE WHEN (explored.guess > 0) = (excluded.guess > 0) OR (explored.guess > 0 AND explored.times > explored.guess) THEN MAX(explored.last_at, excluded.last_at)
             WHEN excluded.guess > 0 THEN explored.last_at ELSE excluded.last_at END,
           first_at = CASE WHEN (explored.guess > 0) = (excluded.guess > 0) THEN MIN(explored.first_at, excluded.first_at)
             WHEN excluded.guess > 0 THEN explored.first_at ELSE excluded.first_at END`,
        me, String(p.piece_id), num(p.way_id), num(p.seq), num(p.lon1), num(p.lat1), num(p.lon2), num(p.lat2), num(p.len), str(p.name), str(p.highway),
        p.unsealed ? 1 : 0, num(p.first_at, now), num(p.last_at, now), Math.max(1, num(p.times, 1)), str(p.first_journey), num(p.guess, 0) > 0 ? num(p.guess, 0) : -1,
      );
      if (had) s.alreadyHere++; else { s.roadPieces++; await wanted('piece', p.piece_id); }
    }
    // which journey explored which road piece (so deleting a journey later removes only its own roads)
    const links = data.journeyPieces ?? (data.exploredRoadPieces ?? []).filter((p) => p?.first_journey).map((p) => ({ journey_id: p.first_journey, piece_id: p.piece_id }));
    for (const l of links) {
      if (!l?.piece_id || !restoredJourneys.has(String(l.journey_id))) continue;
      await db.runAsync('INSERT OR IGNORE INTO journey_pieces (journey_id, piece_id) VALUES (?, ?)', String(l.journey_id), String(l.piece_id));
    }
    for (const d of discoveries) {
      const r = await db.runAsync(
        `INSERT OR IGNORE INTO discoveries (id, user_id, title, note, category, lat, lon, visited_at, photos, shared, created_at, updated_at, synced, wish)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
        String(d.id), me, String(d.title), str(d.note), String(d.category ?? 'other'), num(d.lat), num(d.lon), num(d.visited_at, now),
        JSON.stringify(d.photos), d.shared === 0 || d.shared === false ? 0 : 1, num(d.created_at, now), num(d.updated_at, now), d.wish ? 1 : 0,
      );
      if (r.changes) { s.discoveries++; await wanted('discovery', d.id); } else { s.alreadyHere++; await giveBack('discoveries', String(d.id), d.photos); }
    }
    for (const p of data.places ?? []) {
      if (!p?.place) continue;
      const r = await db.runAsync('INSERT OR IGNORE INTO place_visits (user_id, place, state, first_at, synced) VALUES (?, ?, ?, ?, 0)', me, String(p.place), str(p.state), num(p.first_at, now));
      if (r.changes) s.places++; else s.alreadyHere++;
    }
    for (const c of data.challenges ?? []) {
      if (!c?.id || !c.kind) continue;
      const r = await db.runAsync(
        'INSERT OR IGNORE INTO challenges (id, user_id, kind, spec, started_at, ends_at, completed_at, ended) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        String(c.id), me, String(c.kind), typeof c.spec === 'string' ? c.spec : json(c.spec, {}), num(c.started_at, now),
        c.ends_at == null ? null : num(c.ends_at), c.completed_at == null ? null : num(c.completed_at), c.ended ? 1 : 0,
      );
      if (r.changes) s.challenges++; else s.alreadyHere++;
    }
    for (const p of data.placeStops ?? []) {
      if (!p?.place_id || !p.journey_id) continue;
      const r = await db.runAsync(
        'INSERT OR IGNORE INTO place_stops (user_id, place_id, kind, name, at, journey_id, lat, lon) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        me, String(p.place_id), String(p.kind ?? 'place'), str(p.name), num(p.at, now), String(p.journey_id), p.lat ?? null, p.lon ?? null,
      );
      if (r.changes) s.placeStops++; else s.alreadyHere++;
    }
  });

  // saved outings: added by id, never replacing one already here
  if (data.savedOutings?.length) {
    const have = await kvGet<any[]>('outings:saved', []);
    const ids = new Set(have.map((o) => o?.id));
    const add = data.savedOutings.filter((o) => o?.id && o.outing && !ids.has(o.id));
    s.savedOutings = add.length;
    s.alreadyHere += data.savedOutings.length - add.length;
    if (add.length) await kvSet('outings:saved', [...have, ...add]);
  }
  await restorePins(data, s);
  if (data.tripStories?.trips?.length) {
    const wish = (data.pins?.boards ?? []).find((b) => b?.system === 'wish')?.id;
    const mine = (await (require('./pins') as typeof import('./pins')).loadPins()).boards;
    const have = new Set((await (await getDb()).getAllAsync<{ id: string }>('SELECT id FROM journeys')).map((j) => `journey:${j.id}`)); // what was added to one journey
    const r = await (require('./tripStories') as typeof import('./tripStories')).restoreStories(data.tripStories, (id) => (have.has(id) || mine.some((b) => b.id === id) ? id : id === wish ? mine.find((b) => b.system === 'wish')?.id ?? null : null), came);
    s.trips = r.trips; s.alreadyHere += r.alreadyHere; s.photosMissing += r.photosMissing; if (r.videosMissing) s.videosMissing = r.videosMissing;
  }
  // preferences only where this phone has none of its own yet
  if (data.settings && typeof data.settings === 'object' && (await kvGet('settings', null)) == null) {
    await kvSet('settings', data.settings);
    store.set({ settings: { ...store.get().settings, ...(data.settings as any) } });
  }
  if (data.ownPlaces && typeof data.ownPlaces === 'object') {
    // what is saved on this phone stays; only a missing home or work comes back
    const have = await kvGet<Record<string, any>>('own:places', {}), add = Object.entries(data.ownPlaces as Record<string, any>).filter(([k, v]) => /^(home|work)$/.test(k) && !have[k] && Array.isArray(v?.lonlat) && v.lonlat.length === 2 && v.lonlat.every(Number.isFinite));
    if (add.length) await kvSet('own:places', { ...have, ...Object.fromEntries(add.map(([k, v]) => [k, { lonlat: v.lonlat, detail: typeof v.detail === 'string' ? v.detail.slice(0, 200) : '' }])) });
  }
  await (require('./foodNeeds') as typeof import('./foodNeeds')).restoreFoodNeeds(data.foodNeeds);
  await (require('./stepDays') as typeof import('./stepDays')).restoreStepDays(data.stepDays);
  await (require('./hideSecret') as typeof import('./hideSecret')).restoreHideSecret(data.hideNumber);
  if (data.purposePrefs && typeof data.purposePrefs === 'object' && (await kvGet('purpose:prefs', null)) == null) {
    await kvSet('purpose:prefs', data.purposePrefs);
    store.set({ purposePrefs: { ...store.get().purposePrefs, ...(data.purposePrefs as any) } });
    (require('../core/purpose') as typeof import('../core/purpose')).applyPurposePrefs(store.get().purposePrefs);
  }
  { // trips marked Work came back: so does the rest of it
    const { settleWork } = require('./journal') as typeof import('./journal'), next = await settleWork(store.get().purposePrefs);
    if (next !== store.get().purposePrefs) { store.set({ purposePrefs: next }); (require('../core/purpose') as typeof import('../core/purpose')).applyPurposePrefs(next); }
  }
  if (data.workReport) await (require('./workReport') as typeof import('./workReport')).restoreWorkReport(data.workReport);
  if (data.workForms) await (require('./workForms') as typeof import('./workForms')).restoreForms(data.workForms);
  if (await restoreProfile(data.profile).catch(() => false)) s.profile = true;
  bumpData();
  if (store.get().cloud?.signedIn) require('./sync').requestBackup?.();
  return s;
}

/** Each part only where this phone still has what the app starts with. Someone who had turned sharing off keeps it off. */
async function restoreProfile(p: BackupFile['profile']): Promise<boolean> {
  if (!p || typeof p !== 'object') return false;
  const me = store.get().me, back: Partial<typeof me> = {};
  if (!me.name.trim() && typeof p.name === 'string' && p.name.trim()) back.name = p.name.trim().slice(0, 30);
  if (me.color === DEFAULT_ME.color && typeof p.color === 'string' && /^#[0-9a-f]{6}$/i.test(p.color) && p.color !== me.color) back.color = p.color;
  if (me.emoji === DEFAULT_ME.emoji && typeof p.emoji === 'string' && p.emoji && p.emoji.length <= 16 && p.emoji !== me.emoji) back.emoji = p.emoji;
  const seen = Object.keys(back).length > 0;
  if (p.shareHistory === false && me.shareHistory && !store.get().cloud?.familyId) back.shareHistory = false;
  if (Object.keys(back).length) {
    store.set({ me: { ...me, ...back } });
    await kvSet('me', store.get().me);
    if (store.get().cloud?.signedIn) (require('./cloud') as typeof import('./cloud')).pushProfile().catch(() => {});
  }
  const picture = await (require('./profilePicture') as typeof import('./profilePicture')).bringPicture(p.picture);
  return seen || picture;
}

const WISH_DONE = 'pins:wishImported';
const WISH_BOARD = 'pins:wishBoard';

/**
 * My Pins, additively. A board or pin already here (same id) is left as it is. A restored pin for
 * a place this phone has already pinned (another id: a fresh install that pinned it again) joins
 * that pin instead of making a second one; a restored "Want to go" board joins this phone's own.
 * Links, waiting shares and covers follow their pin; a cover already chosen here is kept.
 */
async function restorePins(data: BackupFile, s: ImportSummary) {
  const src = data.pins;
  const links = data.pinSourceLinks && typeof data.pinSourceLinks === 'object' ? data.pinSourceLinks : {};
  const covers = data.pinOwnCovers && typeof data.pinOwnCovers === 'object' ? data.pinOwnCovers : {};
  const pending = Array.isArray(data.pinsToFind) ? data.pinsToFind : [];
  if (!src && !Object.keys(links).length && !Object.keys(covers).length && !pending.length) return;
  const P = require('./pins') as typeof import('./pins');
  const C = require('../core/pins') as typeof import('../core/pins');
  const here = await P.loadPins(); // read before the rows above were restored (importBackup)
  const db = await getDb();
  const pinId = new Map<string, string>(); // backup pin id → the pin it is on this phone
  const boardId = new Map<string, string>();
  const known = [...here.pins];
  const wishHere = here.boards.find((b) => b.system === 'wish');
  const now = Date.now();
  const okPin = (p: any): p is import('./pins').Pin =>
    !!p && typeof p.id === 'string' && p.place && typeof p.place.id === 'string' && Array.isArray(p.place.lonlat) && p.place.lonlat.length === 2;
  await inTransaction(async () => {
    for (const b of src?.boards ?? []) {
      if (!b?.id || typeof b.name !== 'string') continue;
      if (here.boards.some((x) => x.id === b.id)) { boardId.set(b.id, b.id); s.alreadyHere++; continue; }
      if (b.system === 'wish' && wishHere) { boardId.set(b.id, wishHere.id); s.alreadyHere++; continue; }
      await db.runAsync(
        `INSERT OR IGNORE INTO pin_boards (id, name, cover_pin, country, region, starts_at, ends_at, someday, start, system, created_at, updated_at, user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${ME})`,
        String(b.id), b.name, str(b.coverPinId), str(b.country), str(b.region), b.startsAt == null ? null : num(b.startsAt), b.endsAt == null ? null : num(b.endsAt),
        b.someday ? 1 : 0, b.start ? JSON.stringify(b.start) : null, b.system === 'wish' ? 'wish' : null, num(b.createdAt, now), num(b.updatedAt, now),
      );
      boardId.set(b.id, b.id);
      s.boards++;
    }
    for (const p of src?.pins ?? []) {
      if (!okPin(p)) continue;
      const same = known.find((x) => x.id === p.id)
        ?? (p.origin === 'route' ? known.find((x) => x.origin === 'route' && !!p.routeId && x.routeId === p.routeId)
          : known.find((x) => x.origin !== 'route' && (!isSecret(p.place) || x.postId === p.postId) && C.samePinPlace(x.place, p.place)));
      if (same) { pinId.set(p.id, same.id); s.alreadyHere++; continue; }
      await db.runAsync(
        `INSERT OR IGNORE INTO pins (id, place_id, place, origin, post_id, route_id, title, discovery_id, photo, credit, note, visited_at, withdrawn, lon, lat, created_at, user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${ME})`,
        p.id, p.place.id, JSON.stringify(p.place), String(p.origin ?? 'place'), str(p.postId), str(p.routeId), str(p.title), str(p.discoveryId),
        str(p.photo), str(p.credit), str(p.note), p.visitedAt == null ? null : num(p.visitedAt), p.withdrawn ? 1 : 0, num(p.place.lonlat[0]), num(p.place.lonlat[1]), num(p.createdAt, now),
      );
      known.push(p);
      pinId.set(p.id, p.id);
      s.pins++;
    }
    const dayId = new Map<string, string>();
    for (const d of src?.days ?? []) {
      const b = boardId.get(d?.boardId);
      if (!d?.id || !b) continue;
      if (here.days.some((x) => x.id === d.id)) { dayId.set(d.id, d.id); continue; }
      await db.runAsync('INSERT OR IGNORE INTO board_days (id, board_id, label, ord) VALUES (?, ?, ?, ?)', String(d.id), b, String(d.label ?? 'Day'), num(d.ord));
      dayId.set(d.id, d.id);
    }
    for (const e of src?.boardPins ?? []) {
      const b = boardId.get(e?.boardId), p = pinId.get(e?.pinId);
      if (!b || !p) continue;
      await db.runAsync('INSERT OR IGNORE INTO board_pins (board_id, pin_id, added_at, day_id, ord) VALUES (?, ?, ?, ?, ?)',
        b, p, num(e.addedAt, now), (e.dayId && dayId.get(e.dayId)) ?? null, num(e.ord));
    }
  });

  // the Want to go entries these pins came from aren't brought over a second time
  const fromWish = (src?.pins ?? []).filter((p) => p?.discoveryId).map((p) => String(p.discoveryId));
  if (fromWish.length) await kvSet(WISH_DONE, [...new Set([...(await kvGet<string[]>(WISH_DONE, [])), ...fromWish])]);
  const wishBoard = (src?.boards ?? []).find((b) => b?.system === 'wish');
  if (wishBoard && !wishHere && (await kvGet<string | null>(WISH_BOARD, null)) == null) await kvSet(WISH_BOARD, wishBoard.id);

  // the links each pin was saved from: merged by address, this phone's own first
  const pinExists = async (id: string) => !!(await db.getFirstAsync('SELECT 1 AS x FROM pins WHERE id = ?', id));
  const target = async (id: string) => pinId.get(id) ?? ((await pinExists(id)) ? id : null);
  if (Object.keys(links).length) {
    const have = await kvGet<Record<string, any>>('pins:links', {});
    let changed = false;
    for (const [id, v] of Object.entries(links)) {
      const to = await target(id);
      if (!to) continue;
      const list = (Array.isArray(v) ? v : v ? [v] : []).filter((l: any) => l && typeof l === 'object' && typeof l.app === 'string');
      const mine: any[] = Array.isArray(have[to]) ? have[to] : have[to] ? [have[to]] : [];
      const add = list.filter((l: any) => !mine.some((m) => m?.url === l.url && m?.app === l.app));
      if (add.length) { have[to] = [...mine, ...add]; changed = true; }
    }
    if (changed) await kvSet('pins:links', have);
  }
  if (pending.length) {
    const have = await kvGet<any[]>('pins:pending', []);
    const ids = new Set(have.map((p) => p?.id));
    const add = pending.filter((p) => p?.id && p.link && !ids.has(p.id));
    if (add.length) await kvSet('pins:pending', [...have, ...add]);
  }
  if (Object.keys(covers).length) {
    const have = await kvGet<Record<string, any>>('pins:covers', {});
    let changed = false;
    for (const [id, c] of Object.entries(covers) as [string, any][]) {
      const to = await target(id);
      if (!to || have[to] || !c || typeof c.local !== 'string') continue;
      const local = await onThisPhone(c.local);
      if (!(await exists(local))) { s.photosMissing++; continue; }
      have[to] = { local, at: num(c.at, now) };
      changed = true;
    }
    if (changed) await kvSet('pins:covers', have);
  }
  if (data.tripExtras) await (require('./trips') as typeof import('./trips')).restoreExtras(data.tripExtras, (id) => boardId.get(id) ?? null, (id) => pinId.get(id) ?? null);
  await P.refreshPins();
  (require('./linkImports') as typeof import('./linkImports')).notifyPinLinks();
  (require('./pinCovers') as typeof import('./pinCovers')).notifyPinCovers();
}

/** A short sentence for the person: what came back. */
export function summaryText(s: ImportSummary): string {
  const words: [number, string, string][] = [
    [s.journeys, 'journey', 'journeys'], [s.roadPieces, 'road section', 'road sections'], [s.discoveries, 'discovery', 'discoveries'],
    [s.places, 'place', 'places'], [s.challenges, 'adventure', 'adventures'], [s.savedOutings, 'saved outing', 'saved outings'],
    [s.boards, 'board', 'boards'], [s.pins, 'pin', 'pins'], [s.trips, 'trip story', 'trip stories'],
  ];
  const parts = words.filter(([n]) => n > 0).map(([n, one, many]) => `${n} ${n === 1 ? one : many}`);
  if (s.photosBack) parts.push(`${s.photosBack} photo${s.photosBack === 1 ? '' : 's'}`);
  if (s.videosBack) parts.push(`${s.videosBack} video${s.videosBack === 1 ? '' : 's'}`);
  if (s.profile) parts.push('your profile');
  const added = parts.length ? `Restored ${parts.join(', ')}.` : 'Nothing new to restore: everything in this backup is already on this phone.';
  const kept = s.alreadyHere ? ` ${s.alreadyHere} item${s.alreadyHere === 1 ? ' was' : 's were'} already here and left unchanged.` : '';
  // a backup file lists your own photos but doesn't hold them: say so, rather than let a cover quietly vanish
  const photos = s.photosMissing ? ` ${s.photosMissing} of your own photo${s.photosMissing === 1 ? ' isn’t' : 's aren’t'} ${s.photosBack == null ? 'on this phone, and the backup file doesn’t contain photos themselves (only which photo goes where)' : 'in the file, or couldn’t be read from it'}, so ${s.photosMissing === 1 ? 'it was' : 'they were'} left out. Everything else from the backup is back. ${s.photosBack == null ? 'If you still have the old phone, export there again with photos and restore that file: they’ll be added.' : 'If you have another copy of the file, restore it too: they’ll be added.'}` : '';
  const v = s.videosMissing ?? 0, videos = v ? ` ${v} of your own video${v === 1 ? ' isn’t' : 's aren’t'} on this phone ${s.photosBack == null ? 'and this kind of backup file doesn’t hold videos' : 'or in the file'}, so ${v === 1 ? 'it was' : 'they were'} left out. Exporting again with videos, where they still are, brings them back.` : '';
  return added + kept + photos + videos;
}

/**
 * Android: let the person pick the folder they saved the export to (usually Downloads), and list
 * the backups in it, newest first. iPhone: pick the file itself in Files. Returns null if they cancelled.
 */
export async function findBackupFiles(): Promise<{ uri: string; name: string }[] | null> {
  if (Platform.OS === 'ios') {
    const { File } = require('expo-file-system') as typeof import('expo-file-system');
    const r = await File.pickFileAsync({ mimeTypes: ['application/json', 'application/zip'] });
    return r.canceled ? null : [{ uri: r.result.uri, name: decodeURIComponent(r.result.uri).split('/').pop() ?? '' }];
  }
  const SAF = (FileSystem as any).StorageAccessFramework;
  const perm = await SAF.requestDirectoryPermissionsAsync();
  if (!perm?.granted) return null;
  const uris: string[] = await SAF.readDirectoryAsync(perm.directoryUri);
  return uris
    .map((uri) => ({ uri, name: decodeURIComponent(uri).split(/[/:]/).pop() ?? '' }))
    .filter((f) => /^road-less-travelled-\d{4}-\d{2}-\d{2}.*\.(json|zip)$/i.test(f.name))
    .sort((a, b) => b.name.localeCompare(a.name));
}

export async function importBackupFile(uri: string, onProgress?: (part: number) => void): Promise<ImportSummary> {
  if (/\.zip$/i.test(decodeURIComponent(uri))) return importFullBackup(uri, onProgress);
  const text = await FileSystem.readAsStringAsync(uri);
  return importBackup(parseBackup(text));
}

/** An export "with photos". The photos first, then everything that refers to them, as one step. */
async function importFullBackup(uri: string, onProgress?: (part: number) => void): Promise<ImportSummary> {
  await clearOldExports();
  const h = new File(uri).open(FileMode.ReadOnly), zip = new ZipReader(h), temp = `${FileSystem.cacheDirectory}export-restore.json`;
  /** Written under another name until it's whole. */
  const save = async (e: Entry, to: string, each?: (n: number) => void): Promise<boolean> => {
    const part = `${to}.part`;
    await FileSystem.writeAsStringAsync(part, '');
    const out = new File(part).open(FileMode.WriteOnly);
    let ok = false;
    try { ok = await zip.read(e, async (b) => { await out.writeBytes(b); each?.(b.length); }); } finally {
      out.close();
      if (!ok) await FileSystem.deleteAsync(part, { idempotent: true }).catch(() => {});
    }
    if (ok) await FileSystem.moveAsync({ from: part, to });
    return ok;
  };
  const added: string[] = [];
  try {
    const first = await zip.next();
    if (typeof first === 'string' || first.name !== BACKUP_JSON) throw new Error('This file isn’t a Road Less Travelled backup, or it has been unpacked and packed again. Choose the original .zip from “Export all my data”.');
    await needRoom(first.size, 'to restore this backup');
    if (!(await save(first, temp))) throw new Error('This backup file is damaged, so nothing was restored.');
    const data = parseBackup(await FileSystem.readAsStringAsync(temp));
    await FileSystem.deleteAsync(temp, { idempotent: true }).catch(() => {});
    // only photos the export itself uses are taken from the file, and none already here is replaced
    const used = new Set(photoNames({ journeys: [], discoveries: [], tripStories: null, ...data } as any).names), came = new Set<string>();
    const wait: { name: string; size: number }[] = [];
    for (const f of Array.isArray(data.photoFiles) ? data.photoFiles : []) if (used.has(f?.name) && !(await exists(photoDir() + f.name))) wait.push({ name: f.name, size: num(f.size) });
    const total = wait.reduce((n, f) => n + f.size, 0);
    await needRoom(total, 'for the photos in this backup');
    await FileSystem.makeDirectoryAsync(photoDir(), { intermediates: true }).catch(() => {});
    let done = 0;
    for (let e = await zip.next(); typeof e !== 'string'; e = await zip.next()) {
      const name = e.name.startsWith('photos/') ? e.name.slice(7) : '';
      if (!used.has(name)) continue;
      if (await exists(photoDir() + name)) { came.add(name); continue; }
      if (await save(e, photoDir() + name, (n) => { done += n; onProgress?.(Math.min(1, done / Math.max(1, total))); })) { came.add(name); added.push(name); }
    }
    const s = await importBackup(data, came);
    const { videos, stills } = photoNames({ journeys: [], discoveries: [], tripStories: null, ...data } as any);
    s.photosBack = added.filter((n) => !videos.has(n) && !stills.has(n)).length; s.videosBack = added.filter((n) => videos.has(n)).length;
    return s;
  } catch (e: any) {
    if (/no space|out of space|enough space|ENOSPC|disk is full|SQLITE_FULL/i.test(e?.message ?? '')) {
      // leave the phone as it was, rather than full of photos nothing refers to yet
      for (const n of added) await FileSystem.deleteAsync(photoDir() + n, { idempotent: true }).catch(() => {});
      throw new Error('The phone ran out of space, so nothing was restored. Free some space and restore the same file again.');
    }
    throw e;
  } finally {
    h.close();
    await FileSystem.deleteAsync(temp, { idempotent: true }).catch(() => {});
  }
}
