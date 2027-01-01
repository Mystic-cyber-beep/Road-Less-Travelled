import * as FileSystem from 'expo-file-system/legacy';
import { useEffect, useState } from 'react';
import { DRIVE_URL, DRIVE_WEB_READY } from '../config/links';
import { turnsSteps } from '../core/driveTurns';
import { LonLat } from '../core/geo';
import { areaOf, sha256 } from '../core/hidden';
import { cleanJpeg, fromBase64, toBase64 } from '../core/jpeg';
import { FITS, LINK_MOST, OpenedDrive, SharedDrive, asSent, codeIn, driveLength, lengthOf, linkOf, openDrive, packDrive, plain, plainer, DRIVE_RULES } from '../core/sharedDrive';
import { getDb, kvGet, kvSet } from '../data/db';
import { onAccountChange } from '../state/accountChange';
import { onForget } from '../state/forget';
import { store } from '../state/store';
import { fmtKm } from '../theme';
import { changeHeld, holder } from './heldSetting';
import { inSteps } from './pauses';
import { copyToShare, readyToSend } from './photoSafety';
import { Stopped, wayToShare } from './tripCard';

/**
 * Drives passed from phone to phone. One made from a trip holds only what core/sharedDrive.ts has room for, cut by the same rule as everything
 * else that is shared (services/tripCard.ts, wayToShare), and goes inside the link itself through the phone's own share sheet: nothing is
 * put on a server and nothing is fetched. One that was sent is read the same careful way whoever it came from, and kept only when they say so.
 */
export interface KeptDrive { id: string; code: string; at: number; /** made here, from a trip of theirs */ mine?: boolean }
export type Opened = { id: string; drive: SharedDrive; code: string; mine: boolean; kept: boolean; photo: string | null };
const KEY = 'drives:kept', PHOTO = (id: string) => `drives:photo:${id}`, MOST = 200;
export const PHOTO_SIDE = 1000, PHOTO_MOST = 450_000, FILE_MOST = 900_000;
const idOf = (code: string) => sha256(code).slice(0, 20);

// ───────────────────────── from a trip
export type Ready = { drive: SharedDrive; code: string; link: string | null; /** metres of the trip that are left out */ leftOut: number; photos: string[]; stops: Stopped[]; /** how far the line may be from where they went, in metres */ within: number };
export type NotReady = { why: string; /** what was left out of it: showing some may leave enough */ stops?: Stopped[] };
const WHY = {
  gone: 'This trip is no longer here.', work: 'This trip is private, so it can’t be shared.', walk: 'Only drives can be shared this way for now.', unfinished: 'Finish this trip first, then share it.',
  away: 'Only the line of this trip is here. The rest of its recording isn’t on this phone, so the app can’t tell where you stopped. So that it never shows somebody’s door, it can’t be shared from here.',
} as const;
export const TOO_LITTLE = 'Once we leave out where you started, finished and stopped for long, and your usual places, there isn’t enough of this drive left to share. A longer one will work.';
const LEAST_PART = 800, LEAST = 2000;
/** Everything about it that would be sent, ready to be looked at. The name can be changed afterwards (`named`). */
/** `show`: the stops they pressed to have left in. */
export async function driveFromTrip(id: string, stopped?: () => boolean, show: string[] = []): Promise<Ready | NotReady | null> {
  const w = await wayToShare(id, show);
  if (typeof w === 'string') return { why: WHY[w] };
  const parts = w.parts.filter((l) => lengthOf(l) >= LEAST_PART), metres = parts.reduce((m, l) => m + lengthOf(l), 0);
  if (stopped?.()) return null;
  if (metres < LEAST || parts.length > DRIVE_RULES.parts) return { why: TOO_LITTLE, ...(w.stops.length ? { stops: w.stops } : {}) };
  const db = await getDb(), me = store.get().me.id;
  const bits = (await db.getAllAsync<{ lon1: number; lat1: number; lon2: number; lat2: number; name: string | null; unsealed: number }>('SELECT e.lon1, e.lat1, e.lon2, e.lat2, e.name, e.unsealed FROM journey_pieces jp JOIN explored e ON e.piece_id = jp.piece_id AND e.user_id = ? WHERE jp.journey_id = ?', me, id))
    .map((r) => ({ a: [r.lon1, r.lat1] as LonLat, b: [r.lon2, r.lat2] as LonLat, name: r.name, unsealed: !!r.unsealed }));
  const hidden = areaOf(w.hidden);
  let best: Omit<Ready, 'leftOut' | 'photos' | 'stops'> | null = null;
  // as true to the road as a link has room for; a very long one is a little plainer, and failing that goes as a file
  for (const within of FITS) {
    const way = (await inSteps('measuring a trip', plainer(parts, within, hidden), stopped))?.filter((l) => lengthOf(l) >= 100);
    if (!way) return null;
    if (!way.length || way.length > DRIVE_RULES.parts) continue;
    const told = await inSteps('measuring a trip', turnsSteps(way, bits), stopped);
    if (!told) return null;
    // named after the road most of what is sent is on: a town could be one that is left out
    const drive = asSent({ name: told.most ? `${told.most} drive` : 'A good drive', parts: way, dirt: told.dirt, turns: told.turns.slice(0, DRIVE_RULES.turns) });
    if (!drive) continue;
    const code = packDrive(drive), link = linkOf(DRIVE_URL, code);
    const fits = link.length + 80 <= LINK_MOST;
    if (fits || !best) best = { drive, code, link: fits ? link : null, within }; // a file has room for the finest
    if (fits) break;
  }
  return best ? { ...best, leftOut: Math.max(0, w.metres - driveLength(best.drive)), photos: w.photos, stops: w.stops } : { why: 'This drive is too long to send in one go.' };
}
/** The same with another name: what is sent is made again from it, and is what the page then shows. */
export function named(r: Ready, name: string): Ready {
  const drive = { ...r.drive, name: plain(name, DRIVE_RULES.name) || r.drive.name }, code = packDrive(drive), link = linkOf(DRIVE_URL, code);
  return { ...r, drive, code, link: r.link && link.length <= LINK_MOST ? link : null };
}

/** All the words that go with it. */
export function messageFor(r: Pick<Ready, 'drive' | 'link'>): string {
  const km = fmtKm(driveLength(r.drive), 0);
  return `${r.drive.name}: ${km} to follow on your own map.\n\n${r.link}\n\n${DRIVE_WEB_READY ? 'Tap the link to see it in Road Less Travelled.' : 'Tap it on a phone with the Road Less Travelled app. If it doesn’t open, copy this whole message, then in the app go to Discover, the three dots, Cool drives, Open one you were sent.'}`;
}

/** A photo of theirs, small, and without where or when it was taken. Null: it can't go. */
export async function photoToSend(uri: string): Promise<{ uri: string; data: string } | null> {
  const small = await copyToShare(uri, PHOTO_SIDE), b = await readyToSend(small.uri), j = b && cleanJpeg(b, PHOTO_SIDE);
  return j && j.bytes.length <= PHOTO_MOST ? { uri: small.uri, data: toBase64(j.bytes) } : null;
}

// ───────────────────────── as a file, for one too long for a link
const DIR = `${FileSystem.cacheDirectory}drives/`, TYPE = 'road-less-travelled-drive';
export const fileText = (code: string, photo: string | null): string => JSON.stringify({ type: TYPE, v: 1, d: code, ...(photo ? { photo } : {}) });
export async function makeFile(r: Ready, photo: string | null): Promise<string> {
  await FileSystem.deleteAsync(DIR, { idempotent: true }).catch(() => {});
  await FileSystem.makeDirectoryAsync(DIR, { intermediates: true });
  const uri = `${DIR}${r.drive.name.normalize('NFD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'drive'}.json`;
  await FileSystem.writeAsStringAsync(uri, fileText(r.code, photo));
  return uri;
}

// ───────────────────────── one that was sent
let holding: { id: string; code: string; photo: string | null } | null = null;
onForget(() => { holding = null; });
const BROKEN = 'That link is cut short or changed, so the drive can’t be read. Ask for it again, and copy the whole message.', NEWER = 'This drive was made with a newer version of the app. Update yours, then try again.';
const told = (r: Extract<OpenedDrive, { ok: false }>) => (r.why === 'newer' ? NEWER : BROKEN);
/** A link, a whole message or a file's words. What is in it is held, not kept: nothing is saved until they press Save. */
export function takeIn(text: string): { id: string } | { why: string } {
  if (text.length > FILE_MOST) return { why: 'That is too big to be a drive.' };
  let code = codeIn(text), photo: string | null = null;
  if (!code && /^\s*\{/.test(text)) try {
    const f = JSON.parse(text);
    if (f?.type === TYPE && typeof f.d === 'string') { code = f.d; const b = typeof f.photo === 'string' && f.photo.length <= Math.ceil(PHOTO_MOST / 3) * 4 ? fromBase64(f.photo) : null, j = b && cleanJpeg(b, PHOTO_SIDE); photo = j ? toBase64(j.bytes) : null; }
  } catch { /* not one of ours */ }
  if (!code) return { why: 'There’s no drive in that. Copy the whole message you were sent.' };
  const r = openDrive(code);
  if (!r.ok) return { why: told(r) };
  holding = { id: idOf(code), code, photo };
  return { id: holding.id };
}
/** They choose the file in the phone's own picker, which shows us that one file only. Null: changed their mind. */
export async function takeFile(): Promise<{ id: string } | { why: string } | null> {
  const { File } = require('expo-file-system') as typeof import('expo-file-system');
  const r = await File.pickFileAsync({ mimeTypes: ['application/json', 'text/plain', 'application/octet-stream'] });
  if (r.canceled) return null;
  if ((r.result.size ?? 0) > FILE_MOST) return { why: 'That file is too big to be a drive.' }; // its size first: a big one is never read
  return takeIn(await r.result.text());
}

// ───────────────────────── the ones kept
type Listener = () => void;
const listeners = new Set<Listener>(), changed = () => listeners.forEach((l) => l());
onAccountChange(changed);
export const keptDrives = () => kvGet<KeptDrive[]>(KEY, []);
export async function findDrive(id: string): Promise<Opened | null> {
  const kept = (await keptDrives()).find((x) => x.id === id), held = holding?.id === id ? holding : null, code = kept?.code ?? held?.code;
  if (!code) return null;
  const r = openDrive(code);
  if (!r.ok) return null;
  const photo = held?.photo ?? (await kvGet<string | null>(PHOTO(id), null));
  return { id, drive: r.drive, code, mine: !!kept?.mine, kept: !!kept, photo: photo ? `data:image/jpeg;base64,${photo}` : null };
}
/** Once only, however often it is saved. */
export async function keepDrive(code: string, o: { mine?: boolean; photo?: string | null } = {}): Promise<string> {
  const id = idOf(code), who = holder(), photo = o.photo ?? (holding?.id === id ? holding.photo : null);
  if (!openDrive(code).ok) throw new Error('not a drive');
  if (photo) await changeHeld<string>(who, PHOTO(id), () => photo);
  await changeHeld<KeptDrive[]>(who, KEY, (was) => { const l = was ?? [], had = l.find((x) => x.id === id); return had ? l : [{ id, code, at: Date.now(), ...(o.mine ? { mine: true } : {}) }, ...l].slice(0, MOST); });
  changed();
  return id;
}
export async function dropDrive(id: string): Promise<void> {
  const who = holder();
  await changeHeld<KeptDrive[]>(who, KEY, (was) => (was ?? []).filter((x) => x.id !== id));
  await kvSet(PHOTO(id), null);
  changed();
}
export function useKeptDrives(): Opened[] | null {
  const [list, set] = useState<Opened[] | null>(null);
  useEffect(() => {
    let live = true;
    const load = async () => { const all = await Promise.all((await keptDrives()).map((x) => findDrive(x.id))); if (live) set(all.filter((x): x is Opened => !!x)); };
    load().catch(() => live && set([])); const again = () => { load().catch(() => {}); };
    listeners.add(again);
    return () => { live = false; listeners.delete(again); };
  }, []);
  return list;
}
