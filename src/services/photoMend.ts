import * as FileSystem from 'expo-file-system/legacy';
import { PHOTO_MEND } from '../config/release';
import { sameBytes, samePicture, saysNothing, startsPlain, withoutDetails } from '../core/photoMeta';
import { getDb, kvGet, kvSet } from '../data/db';
import { fileName, readPhoto, writePhoto } from './photoSafety';
import type { Photo } from './sync';

/**
 * Photos people already have, gone over once to take out where they were taken. OFF until Kara says yes
 * (PHOTO_MEND in config/release.ts); how it works, and how to undo it, is written down in docs/PHOTO_MEND.md.
 * The only file that may change a stored photo or a copy in the backup. Its rules:
 *   · the new one is proven first: it opens, has as many dots each way, is the same way up, and its drawing is the
 *     same to the last byte. Anything that can't be proven is left exactly as it is;
 *   · the original is copied to BEFORE and checked there before anything is replaced, and stays there;
 *   · stopped at any moment, the next start finds the original and finishes or puts it back;
 *   · nothing is ever removed from the backup.
 */
export const BEFORE = () => `${FileSystem.documentDirectory}photos-before/`;
const DIR = () => `${FileSystem.documentDirectory}photos/`, LOOKED = 'photos:online:v1', LEFT = 'photos:left:v1', ONLINE = 'on-', MOST = 20;
const PICTURE = /\.(jpe?g|png|heic|webp)$/i;
const there = async (u: string) => (await FileSystem.getInfoAsync(u)).exists;
const drop = (u: string) => FileSystem.deleteAsync(u, { idempotent: true }).catch(() => {});
const names = (d: string) => FileSystem.readDirectoryAsync(d).catch(() => [] as string[]);
const isSame = async (u: string, b: Uint8Array) => { try { return sameBytes(await readPhoto(u), b); } catch { return false; } };

/** Its size as the phone itself draws it, or null if the phone can't open it. */
async function opens(uri: string): Promise<string | null> {
  try {
    const { ImageManipulator } = require('expo-image-manipulator') as typeof import('expo-image-manipulator');
    const img = await ImageManipulator.manipulate(uri).renderAsync(), size = `${img.width}x${img.height}`;
    img.release?.();
    return img.width > 0 && img.height > 0 ? size : null;
  } catch { return null; }
}
/** The photo at `uri` with nothing said about it, written at `next` and proven there; null, with nothing left behind, if it can't be. */
async function proven(uri: string, old: Uint8Array, next: string): Promise<Uint8Array | null> {
  const c = withoutDetails(old);
  if (!c || !saysNothing(c) || !samePicture(old, c)) return null;
  try {
    await writePhoto(next, c);
    const size = await opens(uri);
    if (size && size === (await opens(next)) && (await isSame(next, c))) return c;
  } catch (e) { await drop(next); throw e; }
  await drop(next);
  return null;
}
/** The original, kept beside. It only gets its name there once it is whole. */
async function keepBefore(uri: string, old: Uint8Array, name: string) {
  const to = BEFORE() + name;
  if (await there(to)) return;
  await FileSystem.makeDirectoryAsync(BEFORE(), { intermediates: true }).catch(() => {});
  await FileSystem.copyAsync({ from: uri, to: `${to}.part` });
  if (!(await isSame(`${to}.part`, old))) { await drop(`${to}.part`); throw new Error('the original wasn’t kept'); }
  await FileSystem.moveAsync({ from: `${to}.part`, to });
}

async function mendOne(name: string) {
  const uri = DIR() + name, next = `${uri}.tidy`;
  if (startsPlain(await readPhoto(uri, 'ends'))) return; // nearly every photo: only its beginning and end are read
  const old = await readPhoto(uri);
  if (saysNothing(old)) return;
  const c = await proven(uri, old, next);
  if (!c) return;
  try { await keepBefore(uri, old, name); } catch (e) { await drop(next); throw e; }
  if (!(await isSame(uri, old))) { await drop(next); return; } // taken away or changed meanwhile: not ours to put anything there
  await FileSystem.moveAsync({ from: next, to: uri });
  if (!(await isSame(uri, c))) await putBack(name);
}
/** The original takes its place again. */
async function putBack(name: string) {
  const old = await readPhoto(BEFORE() + name), uri = DIR() + name, next = `${uri}.tidy`;
  await FileSystem.copyAsync({ from: BEFORE() + name, to: next });
  if (!(await isSame(next, old))) { await drop(next); throw new Error('couldn’t put it back'); }
  await FileSystem.moveAsync({ from: next, to: uri });
  if (!(await isSame(uri, old))) throw new Error('couldn’t put it back');
}
/** After a stop halfway: a photo whose place is empty gets one of its two whole copies back. */
async function finish(kept: string[]) {
  for (const f of (await names(DIR())).filter((x) => x.endsWith('.tidy'))) {
    const name = f.slice(0, -5), uri = DIR() + name;
    if (await there(uri)) { await drop(DIR() + f); continue; }
    if (!kept.includes(name)) continue;
    const old = await readPhoto(BEFORE() + name), c = withoutDetails(old);
    if (c && (await isSame(DIR() + f, c))) await FileSystem.moveAsync({ from: DIR() + f, to: uri }); else await putBack(name);
  }
}

let going: Promise<void> | null = null;
/** Every photo on this phone, once at each start. With the switch off, and never having been on, it does nothing at all. */
export const mendStored = () => (going ??= stored().finally(() => { going = null; }));
async function stored() {
  const kept = (await names(BEFORE())).filter((f) => PICTURE.test(f));
  if (!kept.length && PHOTO_MEND !== 'on') return;
  await finish(kept);
  const here = new Set(await names(DIR()));
  // somebody who deletes a photo deletes it here too
  for (const f of kept) if (!f.startsWith(ONLINE) && !here.has(f)) await drop(BEFORE() + f);
  if (PHOTO_MEND === 'undo') return undo(kept, here);
  if (PHOTO_MEND !== 'on') return;
  for (const f of here) {
    if (!PICTURE.test(f)) continue;
    try { await mendOne(f); } catch { /* left as it was; looked at again next time */ }
    await new Promise((ok) => setTimeout(ok, 0));
  }
}

/** Photos put back exactly as they were. A copy online is the same picture either way, so it isn't sent again: its original comes back to this phone. */
async function undo(kept: string[], here: Set<string>) {
  for (const f of kept) {
    try {
      if (f.startsWith(ONLINE)) await homeAgain(f.slice(ONLINE.length));
      else if (here.has(f)) { await putBack(f); await drop(BEFORE() + f); }
    } catch { /* its original stays where it is, for next time */ }
  }
  await kvSet(LOOKED, []);
}
async function homeAgain(name: string) {
  const db = await getDb(), from = BEFORE() + ONLINE + name, to = DIR() + name;
  for (const table of ['journeys', 'discoveries'] as const) for (const r of await db.getAllAsync<{ id: string; photos: string }>(`SELECT id, photos FROM ${table} WHERE photos LIKE ?`, `%${name}%`)) {
    const l = JSON.parse(r.photos) as Photo[], p = l.find((x) => x.remote && fileName(x.remote) === name);
    if (!p) continue;
    if (!p.local || !(await there(p.local))) {
      await FileSystem.makeDirectoryAsync(DIR(), { intermediates: true }).catch(() => {});
      await FileSystem.copyAsync({ from, to });
      if (!(await isSame(to, await readPhoto(from)))) { await drop(to); throw new Error('couldn’t put it back'); }
      p.local = to;
      if (!(await db.runAsync(`UPDATE ${table} SET photos = ? WHERE id = ? AND photos = ?`, JSON.stringify(l), r.id, r.photos)).changes) throw new Error('changed meanwhile');
    }
  }
  await drop(from);
}

/** Photos somebody deleted: an original kept here goes with its copy online. */
export async function forget(paths: string[]) { for (const p of paths) if (await there(BEFORE() + ONLINE + fileName(p))) await drop(BEFORE() + ONLINE + fileName(p)); }

/** Copies in the person's own backup, a few at each backup. Replaced in the same place with one proven the same, then read back. One that can't be proven is left there, and noted. */
export async function mendOnline(uid: string, to: { url: (path: string) => Promise<string | null>; send: (path: string, b: Uint8Array) => Promise<void> }) {
  if (PHOTO_MEND !== 'on') return;
  await mendStored();
  const db = await getDb(), looked = new Set(await kvGet<string[]>(LOOKED, [])), left = new Set(await kvGet<string[]>(LEFT, []));
  await FileSystem.makeDirectoryAsync(FileSystem.cacheDirectory!, { intermediates: true }).catch(() => {});
  let fetched = 0;
  for (const table of ['journeys', 'discoveries'] as const) for (const r of await db.getAllAsync<{ id: string; photos: string }>(`SELECT id, photos FROM ${table} WHERE user_id = ? AND photos LIKE '%"remote"%'`, uid)) {
    for (const ph of JSON.parse(r.photos) as Photo[]) {
      const path = ph.remote;
      if (!path?.startsWith(`${uid}/`) || looked.has(path)) continue;
      const name = fileName(path), kept = BEFORE() + ONLINE + name, look = `${FileSystem.cacheDirectory}look-${name}`, next = `${look}.tidy`;
      const get = async () => { const u = await to.url(path); if (!u) return null; const d = await FileSystem.downloadAsync(u, look); return d.status === 200 ? readPhoto(look) : null; };
      const done = async () => { looked.add(path); await kvSet(LOOKED, [...looked]); };
      try {
        // sent from this very file, which says nothing and never did
        if (ph.local && (await there(ph.local)) && !(await there(BEFORE() + fileName(ph.local))) && startsPlain(await readPhoto(ph.local, 'ends'))) { await done(); continue; }
        if (fetched++ >= MOST) continue; // the rest next time
        const now = await get(), before = await there(kept);
        if (!now) continue;
        if (!before && saysNothing(now)) { await done(); continue; }
        const old = before ? await readPhoto(kept) : now;
        if (before && sameBytes(now, withoutDetails(old)!)) { await done(); continue; } // stopped just after it was sent
        const c = await proven(before ? kept : look, old, next);
        if (!c) { left.add(path); await kvSet(LEFT, [...left]); await done(); continue; }
        await keepBefore(look, old, ONLINE + name);
        const still = (await db.getFirstAsync<{ photos: string | null }>(`SELECT photos FROM ${table} WHERE id = ?`, r.id))?.photos;
        if (!still?.includes(path)) { await drop(kept); continue; } // deleted meanwhile
        await to.send(path, c);
        const back = await get();
        if (back && sameBytes(back, c)) await done(); // if not, it is sent again next time, from the original kept here
      } finally { await drop(look); await drop(next); }
    }
  }
}
