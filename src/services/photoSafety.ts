import { File, FileMode } from 'expo-file-system';
import * as FileSystem from 'expo-file-system/legacy';
import { samePicture, saysNothing, startsPlain, withoutDetails } from '../core/photoMeta';
import { kvGet, kvSet, uuid } from '../data/db';

/**
 * Where a photo was taken never leaves this phone with it. Three parts:
 *   · a photo the app keeps has its details taken out as it comes in. If that can't be done the photo is still kept,
 *     exactly as it was, and held: noted here as one that stays on this phone.
 *   · photos already kept are never changed here (that is photoMend.ts, off until Kara agrees). One that says where it
 *     was is cleaned as a copy on its way out, and the original left alone.
 *   · whatever the note says, every way out reads the file itself first (`readyToSend`) and refuses one it isn't sure of.
 */
const HELD = 'photos:held';
export const fileName = (uri: string) => uri.split('/').pop()!;
export const HELD_WORDS = 'We couldn’t take out where this photo was taken, so it won’t be shared. It’s safe on this phone. Account and privacy shows if it isn’t backed up.';
export class PhotoSaysWhere extends Error { constructor() { super('That photo still says where it was taken, and we couldn’t take that out. Please choose another one.'); } }

export async function readPhoto(uri: string, part?: 'ends'): Promise<Uint8Array> {
  const f = new File(uri).open(FileMode.ReadOnly);
  try {
    const n = f.size ?? 0, get = async (from: number, many: number) => { f.offset = from; const b = await f.readBytes(many); if (b.length !== many) throw new Error('cut short'); return b; };
    if (part !== 'ends' || n < 200_000) return await get(0, n);
    const a = await get(0, 131_072), z = await get(n - 2, 2), out = new Uint8Array(a.length + 2);
    out.set(a); out.set(z, a.length);
    return out;
  } finally { f.close(); }
}
export async function writePhoto(uri: string, b: Uint8Array) {
  await FileSystem.writeAsStringAsync(uri, '');
  const f = new File(uri).open(FileMode.WriteOnly);
  try { await f.writeBytes(b); } finally { f.close(); }
}

/** A photo's bytes for sending anywhere, or null: then it must not be sent. The one way out of the phone for a photo's file. */
export async function readyToSend(uri: string): Promise<Uint8Array | null> {
  try { return withoutDetails(await readPhoto(uri)); } catch { return null; }
}
/** Is this file, just as it is, fine to hand to somebody? */
export async function fineToSend(uri: string): Promise<boolean> {
  try { return saysNothing(await readPhoto(uri)); } catch { return false; }
}

// ───────────────────────── the note of what is held
export const heldPhotos = async () => new Set(await kvGet<string[]>(HELD, []));
export const isHeld = async (uri: string) => (await heldPhotos()).has(fileName(uri));
let line: Promise<unknown> = Promise.resolve();
export const holdPhoto = (f: string) => (line = line.catch(() => {}).then(async () => kvSet(HELD, [...(await heldPhotos()).add(f)])));

export const letGo = (f: string) => (line = line.catch(() => {}).then(async () => { const s = await heldPhotos(); if (s.delete(f)) await kvSet(HELD, [...s]); }));
/** For the backup: its own bytes with nothing said about it, or the phone's fresh drawing of it. The photo itself isn't touched. Null: it can't go yet. */
export async function readyForBackup(uri: string): Promise<Uint8Array | null> {
  const b = await readyToSend(uri);
  if (b) return b;
  const drawn = await redraw(uri, 2048, 0.8).catch(() => null);
  if (!drawn) return null;
  try { return await readyToSend(drawn.uri); } finally { await FileSystem.deleteAsync(drawn.uri, { idempotent: true }).catch(() => {}); }
}

/**
 * For the person's own copy online (keepOnline.ts): the photo as it is, to the last dot, with only what it says about itself left out.
 * `less`: it was too big for that, or couldn't be cleaned so, and is drawn again a little smaller. Null: it can't go.
 */
export async function forOwnCopy(uri: string, most: number): Promise<{ bytes: Uint8Array; less: boolean } | null> {
  const b = await readyToSend(uri);
  if (b && b.length <= most) return { bytes: b, less: false };
  for (const [edge, quality] of [[2048, 0.8], [1600, 0.7]]) {
    const drawn = await redraw(uri, edge, quality).catch(() => null);
    if (!drawn) return null;
    try { const small = await readyToSend(drawn.uri); if (small && small.length <= most) return { bytes: small, less: true }; } finally { await FileSystem.deleteAsync(drawn.uri, { idempotent: true }).catch(() => {}); }
  }
  return null;
}

/** A photo about to be shown to others: itself if it says nothing, or a cleaned copy (the original is left alone), or a kind refusal. Pictures that came with the app are fine. */
export async function asShared(uri: string): Promise<string> {
  if (!uri.startsWith('file:') || !(await FileSystem.getInfoAsync(uri)).exists || (await fineToSend(uri))) return uri;
  const to = `${FileSystem.documentDirectory}photos/${uuid()}.jpg`, copy = await copyToShare(uri);
  await FileSystem.makeDirectoryAsync(`${FileSystem.documentDirectory}photos/`, { intermediates: true }).catch(() => {});
  await FileSystem.copyAsync({ from: copy.uri, to });
  return to;
}
/**
 * How one of the person's own photos goes in the file they make for themselves. Always in: without where it was taken
 * if that takes nothing else away, or else exactly as it is, and `says`. The photo itself isn't touched.
 */
export async function forOwnFile(uri: string, size: number): Promise<{ size: number; clean?: true; says?: true }> {
  try {
    if (startsPlain(await readPhoto(uri, 'ends'))) return { size };
    const old = await readPhoto(uri), c = withoutDetails(old);
    if (c && saysNothing(old)) return { size };
    return c && samePicture(old, c) ? { size: c.length, clean: true } : { size, says: true };
  } catch { return { size, says: true }; }
}

// ───────────────────────── coming in
/** Take what it says about itself out of a copy just made at `uri`. Only ever for a new copy, never a photo already kept. */
async function takeOut(uri: string): Promise<'nothing' | 'taken' | 'cannot'> {
  if (startsPlain(await readPhoto(uri, 'ends'))) return 'nothing'; // nearly every photo: only its beginning and end are read
  const b = await readPhoto(uri), c = withoutDetails(b);
  if (!c) return 'cannot';
  if (saysNothing(b)) return 'nothing';
  const next = `${uri}.new`;
  await writePhoto(next, c);
  if (!(await fineToSend(next))) { await FileSystem.deleteAsync(next, { idempotent: true }).catch(() => {}); return 'cannot'; }
  await FileSystem.moveAsync({ from: next, to: uri });
  return 'taken';
}
/** Drawn again by the phone, which leaves everything but the picture behind. */
async function redraw(uri: string, most: number, compress: number): Promise<{ uri: string; ratio: number }> {
  const { ImageManipulator, SaveFormat } = require('expo-image-manipulator') as typeof import('expo-image-manipulator');
  const ctx = ImageManipulator.manipulate(uri);
  let img = await ctx.renderAsync();
  if (Math.max(img.width, img.height) > most) { ctx.resize(img.width >= img.height ? { width: most } : { height: most }); img = await ctx.renderAsync(); }
  const out = await img.saveAsync({ compress, format: SaveFormat.JPEG });
  if (out.uri === uri) throw new Error('not a copy');
  return { uri: out.uri, ratio: img.height ? img.width / img.height : 1.5 };
}
/** Keep somebody's photo at `to`, saying nothing about where it was if that can be done. Never loses it: at worst it is kept as it was, and held. */
export async function keepAt(uri: string, to: string, most: number): Promise<{ held: boolean }> {
  const small = await redraw(uri, most, 0.8).catch(() => null);
  if (small) await FileSystem.moveAsync({ from: small.uri, to }).catch(() => FileSystem.copyAsync({ from: small.uri, to }));
  else await FileSystem.copyAsync({ from: uri, to });
  const held = (await takeOut(to).catch(() => 'cannot' as const)) === 'cannot';
  if (held) await holdPhoto(fileName(to));
  return { held };
}
/** A copy that may be shown to others or sent, or a kind refusal. The original is never used in its place. */
export async function copyToShare(uri: string, most = 2048): Promise<{ uri: string; ratio: number }> {
  const drawn = await redraw(uri, most, 0.86).catch(() => null);
  if (drawn) { if ((await takeOut(drawn.uri).catch(() => 'cannot')) !== 'cannot') return drawn; throw new PhotoSaysWhere(); }
  const plain = await readyToSend(uri);
  if (!plain) throw new PhotoSaysWhere();
  const to = `${FileSystem.cacheDirectory}share-${uuid()}.jpg`;
  await FileSystem.makeDirectoryAsync(FileSystem.cacheDirectory!, { intermediates: true }).catch(() => {});
  await writePhoto(to, plain);
  return { uri: to, ratio: 1.5 };
}
