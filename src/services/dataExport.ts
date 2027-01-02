import { KEEP_ONLINE } from '../config/release';
import { PurposePrefs, applyPurposePrefs } from '../core/purpose';
import { File, FileMode } from 'expo-file-system';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { strToU8 } from 'fflate';
import { bounded } from '../core/bounded';
import { CHUNK, ZipWriter } from '../core/zipStore';
import { decodePolyline } from '../core/geo';
import { Picture } from '../core/profilePicture';
import { OWN, getDb, alone, inTransaction, kvGet, uuid } from '../data/db';
import { STILL_DELETING, ask, carryOut, isDeleting, setDeleting, takeBack } from '../data/deleting';
import { waitToDelete } from '../data/waitingDeletes';
import { forgetWhere } from '../state/forget';
import { DEFAULT_ME, bumpData, setCloud, store } from '../state/store';
import { deleteAccountRemote, signOut } from './cloud';
import { discardJourney, finishJourney } from './tracking';
import { forgetView } from '../state/mapState';
import { CAR } from '../config/release';
import { accountChanged } from '../state/accountChange';
import { forOwnFile, readyToSend } from './photoSafety';
import { deletedAsHeld, returnedDrives, unsureDrives } from './unsureDrives';

/**
 * Everything that's yours, as one JSON object. `format` 2 added journeyPieces, savedOutings,
 * settings and purposePrefs, later unfinishedTrips and profile.picture; Profile › Privacy › Restore reads both 1 and 2 (dataImport.ts).
 */
export async function exportData() {
  const picture = await (require('./profilePicture') as typeof import('./profilePicture')).myPicture().catch(() => null);
  const db = await getDb();
  const me = store.get().me;
  const journeys = await db.getAllAsync<any>('SELECT * FROM journeys WHERE user_id = ? ORDER BY started_at', me.id);
  const explored = await db.getAllAsync<any>('SELECT * FROM explored WHERE user_id = ?', me.id);
  const discoveries = await db.getAllAsync<any>('SELECT * FROM discoveries WHERE user_id = ?', me.id);
  const places = await db.getAllAsync<any>('SELECT * FROM place_visits WHERE user_id = ?', me.id);
  const unsure = await unsureDrives(db, me.id), back = await returnedDrives(db, me.id);
  const data = {
    app: 'Road Less Travelled',
    format: 2,
    exportedAt: new Date().toISOString(),
    profile: { name: me.name, color: me.color, emoji: me.emoji, shareHistory: me.shareHistory, picture: picture && withoutPhoto(picture) },
    journeys: journeys.map((j) => ({ ...j, places: j.places ? JSON.parse(j.places) : [], route: j.route ? JSON.parse(j.route) : [], photos: JSON.parse(j.photos || '[]'),
      // 1, 2: what it was for isn't known on this phone (services/unsureDrives.ts). 0: it is, also when nothing was picked
      unsure: j.activity === 'walk' || j.purpose === 'work' ? 0 : back.has(j.id) ? 2 : unsure.has(j.id) && !j.purpose ? 1 : 0 })),
    exploredRoadPieces: explored,
    // trips not measured or matched to roads yet (saved without reception, say) are nothing but their points
    unfinishedTrips: await Promise.all(journeys.filter((j) => j.status !== 'complete').map(async (j) => ({
      journey_id: j.id as string,
      points: (await db.getAllAsync<any>('SELECT seg, t, lat, lon, acc, speed, heading FROM points WHERE journey_id = ? ORDER BY t', j.id)).map((p) => [p.seg, p.t, p.lat, p.lon, p.acc, p.speed, p.heading]),
    }))),
    discoveries: discoveries.map((d) => ({ ...d, photos: JSON.parse(d.photos || '[]') })),
    places,
    challenges: (await db.getAllAsync<any>('SELECT * FROM challenges WHERE user_id = ?', me.id)).map((c) => ({ ...c, spec: JSON.parse(c.spec) })),
    placeStops: await db.getAllAsync<any>('SELECT * FROM place_stops WHERE user_id = ?', me.id),
    hiddenGemSuggestions: await kvGet<any[]>('gems:test', []),
    placePhotoContributions: (await kvGet<any[]>('contrib:test', [])).map(({ local, ...rest }: any) => rest),
    journeyPieces: await db.getAllAsync<{ journey_id: string; piece_id: string }>(
      'SELECT jp.journey_id, jp.piece_id FROM journey_pieces jp JOIN journeys j ON j.id = jp.journey_id WHERE j.user_id = ?', me.id),
    savedOutings: await kvGet<any[]>('outings:saved', []),
    settings: await kvGet<Record<string, unknown> | null>('settings', null),
    purposePrefs: await kvGet<Record<string, unknown> | null>('purpose:prefs', null),
    workReport: await kvGet<Record<string, unknown> | null>('work:report', null), // notes and choices typed for work reports
    workForms: await (require('./workForms') as typeof import('./workForms')).formsForExport(), // work hours forms, and what was typed in their boxes
    // My Pins: boards, pins, which board each pin is on, itinerary days
    // links each pin was saved from (kept privately), and shared posts still waiting for a place
    ownPlaces: await kvGet<Record<string, unknown>>('own:places', {}), // home and work, when saved for "take me home"
    foodNeeds: await (require('./foodNeeds') as typeof import('./foodNeeds')).foodNeeds(), // what they can eat, kept only on this phone
    stepDays: await (require('./stepDays') as typeof import('./stepDays')).stepDays(), // steps on each day, kept only on this phone
    hideNumber: await (require('./hideSecret') as typeof import('./hideSecret')).hideSecretForExport(), // so what is shared after restoring hides the same circles as before (core/hidden.ts)
    pinSourceLinks: await kvGet<Record<string, unknown>>('pins:links', {}),
    pinsToFind: await kvGet<unknown[]>('pins:pending', []),
    pinOwnCovers: await kvGet<Record<string, unknown>>('pins:covers', {}),
    pins: await (async () => { const { boards, pins, entries, days } = await require('./pins').loadPins(true); return { boards, pins, boardPins: entries, days }; })().catch(() => null),
    // trip stories: links to the journeys above, stops, typed-in legs, and which photo or video goes where (not the files)
    // where a trip stays, who is coming (names written down here), and whose idea each pin was
    tripExtras: await (require('./trips') as typeof import('./trips')).exportExtras().catch(() => null),
    tripStories: await (require('./tripStories') as typeof import('./tripStories')).exportStories().catch(() => null),
  };
  return { data, journeyIds: journeys.map((j) => j.id as string), picture };
}
/** An export without photos says which emblem you chose, but doesn't mention your photo. */
const withoutPhoto = ({ photo, ...p }: Picture): Picture => ({ ...p, use: p.use !== 'photo' ? p.use : p.emblem ? 'emblem' : 'emoji' });

const PHOTOS = () => `${FileSystem.documentDirectory}photos/`;
export const BACKUP_JSON = 'road-less-travelled.json';
type ExportData = Awaited<ReturnType<typeof exportData>>['data'];
/** Your own photos and videos anywhere in an export, by file name: trips, places, pin covers, trip stories, profile. `stills`: made by the app from a video, so never counted. */
export function photoNames(d: Pick<ExportData, 'journeys' | 'discoveries' | 'pinOwnCovers' | 'tripStories' | 'profile'>): { names: string[]; online: number; videos: Set<string>; stills: Set<string> } {
  const names = new Set<string>(), videos = new Set<string>(), stills = new Set<string>();
  let online = 0;
  const add = (uri: unknown, also?: Set<string>) => { const n = typeof uri === 'string' ? uri.split('/').pop()! : ''; if (/^[\w-]+(\.[\w-]+)+$/.test(n)) { names.add(n); also?.add(n); } };
  for (const row of [...d.journeys, ...d.discoveries]) for (const p of row.photos ?? []) { if (p?.local) add(p.local); else if (p?.remote) online++; }
  for (const c of Object.values(d.pinOwnCovers ?? {}) as any[]) add(c?.local);
  for (const m of (d.tripStories?.media ?? []) as any[]) { add(m?.file, m?.kind === 'video' ? videos : undefined); add(m?.poster, stills); }
  add(d.profile?.picture?.photo);
  return { names: [...names], online, videos, stills };
}

export interface ExportPlan {
  data: ExportData; journeyIds: string[]; picture: Picture | null; files: { name: string; size: number; /** goes in as a copy with where it was taken left out */ clean?: true }[];
  /** which of the files are videos, and which are only the app's stills of them */
  videos: string[]; stills: string[];
  /** too big for one file of this kind (4 GB) */
  tooBig: number;
  /** about how much each choice comes to, in bytes: `photos` is all the files, videos too */
  words: number; photos: number;
  /** photos listed but gone from this phone · photos only in the online backup */
  missing: number; online: number;
  /** photos going in just as they are, that say where they were taken (or can't be told not to) */
  says: number;
}
/** A size in this kind of file is written in four bytes. */
const MOST = 0xffffffff;
/** Everything the person needs to know before choosing: how many photos there are, and how big it all is. */
export async function planExport(): Promise<ExportPlan> {
  const { data, journeyIds, picture } = await exportData();
  const { names, online, videos, stills } = photoNames({ ...data, profile: { ...data.profile, picture } }), files: ExportPlan['files'] = [];
  let tooBig = 0, says = 0;
  for (const name of names) {
    const i = await FileSystem.getInfoAsync(PHOTOS() + name).catch(() => null);
    if (!i?.exists || i.isDirectory) continue;
    if (!videos.has(name)) {
      const how = await forOwnFile(PHOTOS() + name, i.size ?? 0);
      if (how.says) says++;
      files.push({ name, size: how.size, ...(how.clean ? { clean: true as const } : {}) });
      continue;
    }
    if ((i.size ?? 0) >= MOST) tooBig++; else files.push({ name, size: i.size ?? 0 });
  }
  const points = (await (await getDb()).getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM points WHERE journey_id IN (SELECT id FROM journeys WHERE user_id = ?)', store.get().me.id))?.n ?? 0;
  return { data, journeyIds, picture, files, words: JSON.stringify(data).length + points * 115, photos: files.reduce((n, f) => n + f.size, 0), missing: names.length - files.length - tooBig, online, says, tooBig, videos: files.filter((f) => videos.has(f.name)).map((f) => f.name), stills: files.filter((f) => stills.has(f.name)).map((f) => f.name) };
}
/** The same export with the photos but not the videos. */
export function withoutVideos(p: ExportPlan): ExportPlan {
  const out = new Set(p.videos), files = p.files.filter((f) => !out.has(f.name));
  return { ...p, files, videos: [], photos: files.reduce((n, f) => n + f.size, 0) };
}
export const sizeText = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b >= 1e6 ? `${Math.round(b / 1e6)} MB` : 'under 1 MB');

/** Said before anything is made or shared. */
export function exportWarning(p: ExportPlan): string {
  const v = p.videos.length, n = p.files.length - v - p.stills.length, some = p.files.length > 0;
  const list = [n ? `${n} photo${n === 1 ? '' : 's'}` : '', v ? `${v} video${v === 1 ? '' : 's'}` : ''].filter(Boolean).join(' and ');
  const own = list ? `You have ${list} of your own (${sizeText(p.photos)}). ` : '';
  const place = p.says ? ` ${p.says === 1 ? '1 of the photos shows where it was' : `${p.says} of the photos show where they were`} taken.` : '';
  const big = p.tooBig ? ` ${p.tooBig} video${p.tooBig === 1 ? ' is' : 's are'} over 4 GB, too big for the file: keep your own copy.` : '';
  const not = p.online ? ` ${p.online} photo${p.online === 1 ? ' is' : 's are'} only in your online backup, so ${p.online === 1 ? 'it isn’t' : 'they aren’t'} in the file.` : '';
  return `${own}The file shows where you’ve been and when, places you saved, and probably where you live${some ? `. With ${v ? 'photos and videos' : 'photos'}, those too` : ''}. It isn’t locked: anyone who gets it can read it. Save it somewhere only you can open, and don’t send it to anyone you wouldn’t show all of this.${place}${not}${big}`;
}

/** Copies made for earlier exports, once whatever they were shared with has had time to take them. */
export async function clearOldExports(olderThanMs = 3600_000) {
  const root = FileSystem.cacheDirectory;
  if (!root) return;
  for (const f of await FileSystem.readDirectoryAsync(root).catch(() => [] as string[])) {
    if (!f.startsWith('export-')) continue;
    const i: any = await FileSystem.getInfoAsync(root + f).catch(() => null);
    if (i?.exists && Date.now() - (i.modificationTime ?? 0) * 1000 >= olderThanMs) await FileSystem.deleteAsync(root + f, { idempotent: true }).catch(() => {});
  }
}

const open = (uri: string, mode: FileMode) => new File(uri).open(mode);
/** Text a piece at a time, never cutting a character in two. */
async function putText(text: string, put: (b: Uint8Array) => Promise<void>) {
  for (let i = 0; i < text.length;) {
    let to = Math.min(text.length, i + 100_000);
    if (to < text.length && (text.charCodeAt(to - 1) & 0xfc00) === 0xd800) to--;
    await put(strToU8(text.slice(i, to)));
    i = to;
  }
}

/** Is there room? Says how much is needed when there isn't. */
export async function needRoom(bytes: number, what: string) {
  const r = await bounded(() => FileSystem.getFreeDiskStorageAsync(), 4000), free = r.state === 'done' && r.value > 0 ? r.value : null; // a phone that doesn't say isn't held back
  if (free != null && free < bytes + 100e6) throw new Error(`There isn’t enough free space ${what}. It needs about ${sizeText(bytes + 100e6)} and this phone has ${sizeText(free)}. Free some space and try again. Nothing has been changed.`);
}

/**
 * One .zip holding everything: the same .json as the smaller export, journeys as .gpx, and the photos as
 * ordinary pictures. Made under another name until it's whole, so a half-made one is never shared.
 */
export async function makeFullExport(p: ExportPlan, onProgress?: (part: number) => void): Promise<{ uri: string; unread: number }> {
  await clearOldExports();
  await needRoom(p.words + p.photos, 'to make this file');
  const now = new Date(), dir = `${FileSystem.cacheDirectory}export-${now.getTime()}/`;
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
  const uri = `${dir}road-less-travelled-${now.toISOString().slice(0, 10)}-with-photos.zip`, part = `${uri}.part`;
  let h: ReturnType<typeof open> | null = null, unread = 0, done = 0;
  try {
    await FileSystem.writeAsStringAsync(part, '');
    h = open(part, FileMode.WriteOnly);
    const zip = new ZipWriter(h);
    const must = async (ok: Promise<boolean>) => { if (!(await ok)) throw new Error('Your data couldn’t be written to the file. Nothing was shared.'); };
    await must(zip.add(BACKUP_JSON, (put) => putText(JSON.stringify({ ...p.data, profile: { ...p.data.profile, picture: p.picture }, photoFiles: p.files.map(({ name, size }) => ({ name, size })) }), put)));
    await must(zip.add('journeys.gpx', (put) => gpxPieces(p.journeyIds, (t) => putText(t, put))));
    for (const f of p.files) {
      const ok = await zip.add(`photos/${f.name}`, async (put) => {
        const b = f.clean ? await readyToSend(PHOTOS() + f.name) : null; // without where it was taken; if that fails after all, it goes in as it is
        if (b) { for (let i = 0; i < b.length; i += CHUNK) await put(b.subarray(i, i + CHUNK)); return; }
        const from = open(PHOTOS() + f.name, FileMode.ReadOnly);
        try {
          for (let left = f.size; left > 0;) {
            const b = await from.readBytes(Math.min(CHUNK, left));
            if (!b.length) throw new Error('cut short');
            await put(b);
            left -= b.length;
          }
        } finally { from.close(); }
      });
      if (!ok) unread++;
      done += f.size;
      onProgress?.(done / Math.max(1, p.photos));
    }
    await zip.finish();
    h.close(); h = null;
    await FileSystem.moveAsync({ from: part, to: uri });
    return { uri, unread };
  } catch (e: any) {
    try { h?.close(); } catch {}
    await FileSystem.deleteAsync(dir, { idempotent: true }).catch(() => {});
    if (/space|ENOSPC|full/i.test(e?.message ?? '') && !/^There isn’t/.test(e.message)) throw new Error('The phone ran out of space while making the file, so it was removed. Free some space and try again. Nothing of yours has been changed.');
    throw e;
  }
}

/** Export everything that's yours: with your photos as one .zip, or without them as JSON (all data) and GPX (journeys, for other apps). */
export async function exportAll(p: ExportPlan, withPhotos: boolean, onProgress?: (part: number) => void): Promise<{ unread: number }> {
  if (withPhotos) {
    const { uri, unread } = await makeFullExport(p, onProgress);
    await Sharing.shareAsync(uri, { mimeType: 'application/zip', UTI: 'public.zip-archive', dialogTitle: 'Save your Road Less Travelled data' });
    return { unread };
  }
  await clearOldExports();
  await needRoom(p.words, 'to make this file');
  const now = new Date(), stamp = now.toISOString().slice(0, 10), dir = `${FileSystem.cacheDirectory}export-${now.getTime()}/`;
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
  const jsonPath = `${dir}road-less-travelled-${stamp}.json`;
  await FileSystem.writeAsStringAsync(jsonPath, JSON.stringify(p.data, null, 1));
  const gpxPath = `${dir}road-less-travelled-journeys-${stamp}.gpx`;
  await FileSystem.writeAsStringAsync(gpxPath, '');
  const h = open(gpxPath, FileMode.WriteOnly);
  try { await gpxPieces(p.journeyIds, (t) => putText(t, (b) => h.writeBytes(b))); } finally { h.close(); }
  await Sharing.shareAsync(jsonPath, { mimeType: 'application/json', dialogTitle: 'Export your Road Less Travelled data' });
  await Sharing.shareAsync(gpxPath, { mimeType: 'application/gpx+xml', dialogTitle: 'Export your journeys (GPX)' });
  return { unread: 0 };
}

const esc = (s: string) => s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!);

export async function journeysGpx(ids: string[]): Promise<string> {
  const all: string[] = [];
  await gpxPieces(ids, async (t) => { all.push(t); });
  return all.join('');
}
/** The same, handed over a journey at a time: years of raw points don't fit in memory together. */
async function gpxPieces(ids: string[], emit: (text: string) => Promise<void>) {
  const db = await getDb();
  let out = '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Road Less Travelled" xmlns="http://www.topografix.com/GPX/1/1">\n';
  for (const id of ids) {
    const j = await db.getFirstAsync<any>('SELECT * FROM journeys WHERE id = ?', id);
    if (!j) continue;
    out += `<trk><name>${esc(j.title ?? 'Journey')}</name><time>${new Date(j.started_at).toISOString()}</time>\n`;
    const pts = await db.getAllAsync<any>(`SELECT seg, t, lat, lon FROM points WHERE journey_id = ? AND ${OWN} ORDER BY t`, id);
    if (pts.length) {
      let seg = -1;
      for (const p of pts) {
        if (p.seg !== seg) {
          if (seg !== -1) out += '</trkseg>\n';
          out += '<trkseg>\n';
          seg = p.seg;
        }
        out += `<trkpt lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}"><time>${new Date(p.t).toISOString()}</time></trkpt>\n`;
      }
      out += '</trkseg>\n';
    } else if (j.route) {
      // restored from backup: only the simplified route is available
      for (const enc of JSON.parse(j.route) as string[]) {
        out += '<trkseg>\n' + decodePolyline(enc).map(([lon, lat]) => `<trkpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"/>`).join('\n') + '\n</trkseg>\n';
      }
    }
    await emit(`${out}</trk>\n`);
    out = '';
  }
  await emit(`${out}</gpx>\n`);
}

export async function shareJourneyGpx(id: string, title: string) {
  const path = `${FileSystem.cacheDirectory}${title.replace(/[^\w-]+/g, '_').slice(0, 40) || 'journey'}.gpx`;
  await FileSystem.writeAsStringAsync(path, await journeysGpx([id]));
  await Sharing.shareAsync(path, { mimeType: 'application/gpx+xml' });
}

const forgetTrips = () => (require('./longTrip') as typeof import('./longTrip')).forgetTrips();
/** The trip being recorded goes with the rest. One that somebody else began on this phone is theirs: that is saved. */
async function dropRecording(me: string) {
  const id = store.get().recording?.journeyId, j = id ? await (await getDb()).getFirstAsync<{ user_id: string }>('SELECT user_id FROM journeys WHERE id = ?', id) : null;
  if (j && j.user_id !== me && j.user_id !== 'local') await finishJourney({ by: 'auto' }); else await discardJourney();
}

/**
 * Delete every journey and all exploration (keeps profile and discoveries), here and in the backup: also trips their other
 * phones have sent. With no reception that is done later, for what the backup had when this phone last reached it: `reached` false.
 */
export async function deleteAllJourneys(): Promise<{ reached: boolean }> {
  const db = await getDb();
  const me = store.get().me.id;
  const { lastMet, pushProfile } = require('./cloud') as typeof import('./cloud');
  const before = await lastMet(me);
  const unsent = await db.getAllAsync<{ id: string }>('SELECT id FROM journeys WHERE user_id = ? AND synced <> 1', me); // one may be on its way right now, and arrive after that moment
  if (store.get().cloud.signedIn) await bounded(() => pushProfile(true), 8000);
  const by = await lastMet(me), reached = !!by && by !== before;
  await dropRecording(me);
  const js = await db.getAllAsync<{ id: string }>('SELECT id FROM journeys WHERE user_id = ?', me);
  const ps = await db.getAllAsync<{ piece_id: string }>('SELECT piece_id FROM explored WHERE user_id = ?', me);
  for (const j of js) { await require('./tripPhotos').forgetTripPhotos(j.id); await require('./tripStories').deleteTrip(`journey:${j.id}`); }
  await require('./workReport').forgetWorkNotes().catch(() => {});
  await inTransaction(async () => {
    if (by) { await waitToDelete(db, 'all', by, me); if (KEEP_ONLINE) await waitToDelete(db, 'kept_all', by, me); }
    for (const j of unsent) await waitToDelete(db, 'journey', j.id, me);
    if (KEEP_ONLINE) await deletedAsHeld(db, me, null);
    // the ones that moment may not cover: sent just now, changed since, or from before it was kept
    for (const j of await db.getAllAsync<{ id: string }>(`SELECT id FROM journeys WHERE user_id = ?${reached ? ' AND synced <> 1' : ''}`, me)) await waitToDelete(db, 'journey', j.id, me);
    for (const p of ps) await waitToDelete(db, 'piece', p.piece_id, me);
    await db.runAsync('DELETE FROM points WHERE journey_id IN (SELECT id FROM journeys WHERE user_id = ?)', me);
    await db.runAsync('DELETE FROM journey_pieces WHERE journey_id IN (SELECT id FROM journeys WHERE user_id = ?)', me);
    await db.runAsync('DELETE FROM journeys WHERE user_id = ?', me);
    await db.runAsync('DELETE FROM explored WHERE user_id = ?', me);
    await db.runAsync('DELETE FROM place_visits WHERE user_id = ?', me);
    await db.runAsync('DELETE FROM place_stops WHERE user_id = ?', me);
  });
  forgetTrips();
  bumpData();
  return { reached };
}

/**
 * Permanently delete the account (cloud + this phone). When this answers it is done, and nothing brings any of it back (data/deleting.ts).
 * With one exception, which it answers: how many photos the phone wouldn't let go of yet. Everything else is gone, and each opening tries those again.
 * `waiting`: it is taking long, because something else has the phone's storage. True: it is finished even if the app is closed now.
 */
export async function deleteEverything(waiting?: (kept: boolean) => void): Promise<number> {
  if (isDeleting()) throw new Error(STILL_DELETING);
  setDeleting(true);
  let kept = false, photosLeft = 0;
  const t = setTimeout(() => { waiting?.(kept); }, 4000);
  try {
    const db = await getDb(), me = store.get().me.id;
    const dropped = await bounded(() => dropRecording(me), 5000); // storage that is stuck mustn't keep somebody from deleting what is theirs
    if (dropped.state === 'failed') throw dropped.error;
    if (store.get().cloud.signedIn) await deleteAccountRemote();
    else await signOut(true).catch(() => {});
    const asked = await ask(db, me, uuid());
    kept = asked.kept;
    // now, not only when the app is next opened: what it recorded would be the next person's
    const auto = require('./autoTrack') as typeof import('./autoTrack');
    await Promise.all([
      bounded(() => auto.forgetAutoTrack(), 8000),
      bounded(() => (require('./sync') as typeof import('./sync')).backupDone(), 8000), // one still running would write down, after this, that everything is here
    ]);
    await FileSystem.deleteAsync(`${FileSystem.cacheDirectory}films`, { idempotent: true }).catch(() => {}); // a story's video still being looked at
    await clearOldExports(0);
    await (require('./workReport') as typeof import('./workReport')).forgetCopies(); // a work report made for sharing
    if (CAR) await (require('./carRoads') as typeof import('./carRoads')).forgetCarRoads(); // their roads on the car's screen
    const pins = require('./pins') as typeof import('./pins');
    pins.forgetPins(); // a save still waiting puts nothing back
    await alone(async (d) => { photosLeft = await carryOut(d, asked.request); }, (d) => takeBack(d, asked.request), () => {
      pins.forgetPins(); // nor is any still held in memory
      (require('./profilePicture') as typeof import('./profilePicture')).forgetPicture();
      const purposePrefs: PurposePrefs = { workPrivate: true }; // as on a new phone: work is off until somebody turns it on
      applyPurposePrefs(purposePrefs);
      store.set({ entitlement: null, wandererPreview: false, me: DEFAULT_ME, onboarded: false, recording: null, purposePrefs });
      setCloud({ signedIn: false, email: null });
      forgetWhere();
      forgetView(); // where the map was: it is written down again a moment after it last moved
    }, me);
    setDeleting(false); // what is made from here on is new
    require('./howLong'); // a "Head back" reminder set when the app was last open would still come, and name the place
    await bounded(accountChanged, 2000); // whatever still has theirs in memory forgets it, or would write it down again
    // the phone isn't asked to count steps any more. Only now: a deletion that can't be finished changes nothing, and the days are gone already
    await bounded(() => (require('./stepDays') as typeof import('./stepDays')).stopStepDays(), 5000);
    bumpData();
    pins.refreshPins().catch(() => {}); // not waited for
    return photosLeft;
  } finally { clearTimeout(t); setDeleting(false); }
}
