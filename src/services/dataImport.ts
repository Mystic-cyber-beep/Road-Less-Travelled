import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { getDb, inTransaction, kvGet, kvSet } from '../data/db';
import { bumpData, store } from '../state/store';

/**
 * Restore from a file made by "Export all my data" (dataExport.ts), on this phone or a new one.
 *
 * Additive only: nothing already on the phone is changed or deleted. A journey, discovery or
 * place that is already here (same id) is left exactly as it is; explored road pieces are merged
 * (earliest first visit, latest last visit, most times). Everything is restored under the person
 * using the app now. All database rows go in one transaction, so a damaged file changes nothing.
 *
 * Not in the export, so not restored: raw GPS points (journeys keep their simplified route and
 * totals), photo files that are no longer on this phone, and family members' roads (they come
 * back from the cloud backup).
 */

export interface ImportSummary {
  journeys: number;
  roadPieces: number;
  discoveries: number;
  places: number;
  challenges: number;
  placeStops: number;
  savedOutings: number;
  /** rows already on this phone (left unchanged) */
  alreadyHere: number;
  /** photos whose files are not on this phone (the rest of the item is restored) */
  photosMissing: number;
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
  savedOutings?: Rows;
  settings?: Record<string, unknown>;
  purposePrefs?: Record<string, unknown>;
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
  for (const k of ['journeys', 'exploredRoadPieces', 'discoveries', 'places', 'challenges', 'placeStops', 'journeyPieces', 'savedOutings'] as const) {
    if (data[k] != null && !Array.isArray(data[k])) throw new Error('This backup file is damaged, so nothing was restored.');
  }
  return data as BackupFile;
}

const num = (v: any, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const str = (v: any) => (v == null ? null : String(v));
const json = (v: any, d: any) => JSON.stringify(v ?? d);

/** Keep photos the phone can still show: uploaded ones, and local files that still exist. */
async function keepPhotos(list: any, summary: ImportSummary): Promise<any[]> {
  const out: any[] = [];
  for (const p of Array.isArray(list) ? list : []) {
    if (!p || typeof p !== 'object') continue;
    if (p.remote) { out.push(p.local ? { ...p, local: (await exists(p.local)) ? p.local : undefined } : p); continue; }
    if (p.local && (await exists(p.local))) { out.push(p); continue; }
    summary.photosMissing++;
  }
  return out.map((p) => JSON.parse(JSON.stringify(p))); // drops undefined fields
}
async function exists(uri: string) {
  return (await FileSystem.getInfoAsync(uri).catch(() => ({ exists: false }))).exists;
}

export async function importBackup(data: BackupFile): Promise<ImportSummary> {
  const me = store.get().me.id;
  const db = await getDb();
  const s: ImportSummary = { journeys: 0, roadPieces: 0, discoveries: 0, places: 0, challenges: 0, placeStops: 0, savedOutings: 0, alreadyHere: 0, photosMissing: 0 };
  const now = Date.now();

  // photos are checked first (file access isn't allowed to hold the transaction open)
  const journeys: Record<string, any>[] = [];
  for (const j of data.journeys ?? []) if (j?.id && j.started_at != null) journeys.push({ ...j, photos: await keepPhotos(j.photos, s) });
  const discoveries: Record<string, any>[] = [];
  for (const d of data.discoveries ?? []) if (d?.id && d.title) discoveries.push({ ...d, photos: await keepPhotos(d.photos, s) });

  const restoredJourneys = new Set<string>();
  await inTransaction(async () => {
    for (const j of journeys) {
      const r = await db.runAsync(
        `INSERT OR IGNORE INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, new_m, repeat_m, title, places, route, error, updated_at, synced, purpose, note, activity, steps, photos)
         VALUES (?, ?, ?, ?, 'complete', ?, ?, ?, ?, ?, ?, ?, NULL, ?, 0, ?, ?, ?, ?, ?)`,
        String(j.id), me, num(j.started_at), j.ended_at == null ? null : num(j.ended_at), j.role === 'passenger' ? 'passenger' : 'driver',
        num(j.distance_m), num(j.new_m), num(j.repeat_m), str(j.title), json(j.places, []), json(j.route, []), now,
        str(j.purpose), str(j.note), j.activity === 'walk' ? 'walk' : 'drive', j.steps == null ? null : num(j.steps), JSON.stringify(j.photos),
      );
      if (r.changes) { s.journeys++; restoredJourneys.add(String(j.id)); } else s.alreadyHere++;
    }
    for (const p of data.exploredRoadPieces ?? []) {
      if (!p?.piece_id) continue;
      const had = await db.getFirstAsync('SELECT 1 AS x FROM explored WHERE user_id = ? AND piece_id = ?', me, String(p.piece_id));
      await db.runAsync(
        `INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, name, highway, unsealed, first_at, last_at, times, first_journey, synced)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
         ON CONFLICT(user_id, piece_id) DO UPDATE SET times = MAX(times, excluded.times), last_at = MAX(last_at, excluded.last_at), first_at = MIN(first_at, excluded.first_at)`,
        me, String(p.piece_id), num(p.way_id), num(p.seq), num(p.lon1), num(p.lat1), num(p.lon2), num(p.lat2), num(p.len), str(p.name), str(p.highway),
        p.unsealed ? 1 : 0, num(p.first_at, now), num(p.last_at, now), Math.max(1, num(p.times, 1)), str(p.first_journey),
      );
      if (had) s.alreadyHere++; else s.roadPieces++;
    }
    // which journey explored which road piece (so deleting a journey later removes only its own roads)
    const links = data.journeyPieces ?? (data.exploredRoadPieces ?? []).filter((p) => p?.first_journey).map((p) => ({ journey_id: p.first_journey, piece_id: p.piece_id }));
    for (const l of links) {
      if (!restoredJourneys.has(String(l.journey_id))) continue;
      await db.runAsync('INSERT OR IGNORE INTO journey_pieces (journey_id, piece_id) VALUES (?, ?)', String(l.journey_id), String(l.piece_id));
    }
    for (const d of discoveries) {
      const r = await db.runAsync(
        `INSERT OR IGNORE INTO discoveries (id, user_id, title, note, category, lat, lon, visited_at, photos, shared, created_at, updated_at, synced, wish)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
        String(d.id), me, String(d.title), str(d.note), String(d.category ?? 'other'), num(d.lat), num(d.lon), num(d.visited_at, now),
        JSON.stringify(d.photos), d.shared === 0 || d.shared === false ? 0 : 1, num(d.created_at, now), num(d.updated_at, now), d.wish ? 1 : 0,
      );
      if (r.changes) s.discoveries++; else s.alreadyHere++;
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
  // preferences only where this phone has none of its own yet
  if (data.settings && typeof data.settings === 'object' && (await kvGet('settings', null)) == null) {
    await kvSet('settings', data.settings);
    store.set({ settings: { ...store.get().settings, ...(data.settings as any) } });
  }
  if (data.purposePrefs && typeof data.purposePrefs === 'object' && (await kvGet('purpose:prefs', null)) == null) {
    await kvSet('purpose:prefs', data.purposePrefs);
    store.set({ purposePrefs: { ...store.get().purposePrefs, ...(data.purposePrefs as any) } });
  }
  bumpData();
  if (store.get().cloud?.signedIn) require('./sync').requestBackup?.();
  return s;
}

/** A short sentence for the person: what came back. */
export function summaryText(s: ImportSummary): string {
  const words: [number, string, string][] = [
    [s.journeys, 'journey', 'journeys'], [s.roadPieces, 'road section', 'road sections'], [s.discoveries, 'discovery', 'discoveries'],
    [s.places, 'place', 'places'], [s.challenges, 'adventure', 'adventures'], [s.savedOutings, 'saved outing', 'saved outings'],
  ];
  const parts = words.filter(([n]) => n > 0).map(([n, one, many]) => `${n} ${n === 1 ? one : many}`);
  const added = parts.length ? `Restored ${parts.join(', ')}.` : 'Nothing new to restore: everything in this backup is already on this phone.';
  const kept = s.alreadyHere ? ` ${s.alreadyHere} item${s.alreadyHere === 1 ? ' was' : 's were'} already here and left unchanged.` : '';
  const photos = s.photosMissing ? ` ${s.photosMissing} photo${s.photosMissing === 1 ? ' isn’t' : 's aren’t'} on this phone any more, so ${s.photosMissing === 1 ? 'it was' : 'they were'} left out.` : '';
  return added + kept + photos;
}

/**
 * Android: let the person pick the folder they saved the export to (usually Downloads), and list
 * the backups in it, newest first. Returns null if they cancelled. iPhone needs a document picker
 * (not in this build), so it explains instead.
 */
export async function findBackupFiles(): Promise<{ uri: string; name: string }[] | null> {
  if (Platform.OS !== 'android') throw new Error('Restoring from a file is available on Android in this test build. On iPhone it comes with the TestFlight beta.');
  const SAF = (FileSystem as any).StorageAccessFramework;
  const perm = await SAF.requestDirectoryPermissionsAsync();
  if (!perm?.granted) return null;
  const uris: string[] = await SAF.readDirectoryAsync(perm.directoryUri);
  return uris
    .map((uri) => ({ uri, name: decodeURIComponent(uri).split(/[/:]/).pop() ?? '' }))
    .filter((f) => /^road-less-travelled-\d{4}-\d{2}-\d{2}.*\.json$/i.test(f.name))
    .sort((a, b) => b.name.localeCompare(a.name));
}

export async function importBackupFile(uri: string): Promise<ImportSummary> {
  const text = await FileSystem.readAsStringAsync(uri);
  return importBackup(parseBackup(text));
}
