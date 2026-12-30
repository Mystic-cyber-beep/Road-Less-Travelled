import { File, FileMode } from 'expo-file-system';
import * as FileSystem from 'expo-file-system/legacy';
import { saysNothing, startsPlain, withoutDetails } from '../core/photoMeta';
import { kvGet, kvSet, uuid } from '../data/db';

/**
 * Where a photo was taken never leaves this phone with it. Two parts:
 *   · a photo the app keeps has its details taken out as it comes in. If that can't be done the photo is still kept,
 *     exactly as it was, and held: noted here as one that stays on this phone.
 *   · whatever the note says, every way out reads the file itself first (`readyToSend`) and refuses one it isn't sure of.
 */
const HELD = 'photos:held', DONE = 'photos:tidied:v1', AGAIN = 'photos:again';
const DIR = () => `${FileSystem.documentDirectory}photos/`;
export const fileName = (uri: string) => uri.split('/').pop()!;
export const HELD_WORDS = 'We couldn’t take the place it was taken out of this photo, so it stays on this phone: not shared, and not backed up.';
export class PhotoSaysWhere extends Error { constructor() { super('That photo still says where it was taken, and we couldn’t take that out. Please choose another one.'); } }

async function read(uri: string, part?: 'ends'): Promise<Uint8Array> {
  const f = new File(uri).open(FileMode.ReadOnly);
  try {
    const n = f.size ?? 0, get = async (from: number, many: number) => { f.offset = from; const b = await f.readBytes(many); if (b.length !== many) throw new Error('cut short'); return b; };
    if (part !== 'ends' || n < 200_000) return await get(0, n);
    const a = await get(0, 131_072), z = await get(n - 2, 2), out = new Uint8Array(a.length + 2);
    out.set(a); out.set(z, a.length);
    return out;
  } finally { f.close(); }
}
async function write(uri: string, b: Uint8Array) {
  await FileSystem.writeAsStringAsync(uri, '');
  const f = new File(uri).open(FileMode.WriteOnly);
  try { await f.writeBytes(b); } finally { f.close(); }
}

/** A photo's bytes for sending anywhere, or null: then it must not be sent. The one way out of the phone for a photo's file. */
export async function readyToSend(uri: string): Promise<Uint8Array | null> {
  try { return withoutDetails(await read(uri)); } catch { return null; }
}
/** Is this file, just as it is, fine to hand to somebody? */
export async function fineToSend(uri: string): Promise<boolean> {
  try { return saysNothing(await read(uri)); } catch { return false; }
}

// ───────────────────────── the note of what is held
const list = (k: string) => kvGet<string[]>(k, []);
let line: Promise<unknown> = Promise.resolve();
const note = (k: string, fn: (l: Set<string>) => void) => (line = line.catch(() => {}).then(async () => { const s = new Set(await list(k)); fn(s); await kvSet(k, [...s]); }));
export const heldPhotos = async () => new Set(await list(HELD));
export const isHeld = async (uri: string) => (await heldPhotos()).has(fileName(uri));

/** The last look before something goes to others: a kind refusal, not a photo that says where. Pictures that came with the app are fine. */
export async function mustBeFine(uri: unknown): Promise<void> {
  if (typeof uri === 'string' && uri.startsWith('file:') && (await FileSystem.getInfoAsync(uri)).exists && !(await fineToSend(uri))) throw new PhotoSaysWhere();
}
/** For a photo of the app's own, once `tidyPhotos` has been: is it one that may go in a file for somebody? */
export async function mayLeave(uri: string): Promise<boolean> {
  const f = fileName(uri);
  return !(await isHeld(uri)) && ((await list(DONE)).includes(f) || fineToSend(uri));
}

// ───────────────────────── coming in
/** One file at a time, so nothing ever tidies up after another that is still going. */
let turn: Promise<unknown> = Promise.resolve();
const alone = <T>(fn: () => Promise<T>): Promise<T> => { const p = turn.catch(() => {}).then(fn); turn = p.catch(() => {}); return p; };
/** Take what it says about itself out of the file at `uri`, where it is. The new file is whole and checked before the old one goes. */
const takeOut = (uri: string) => alone(async (): Promise<'nothing' | 'taken' | 'cannot'> => {
  if (startsPlain(await read(uri, 'ends'))) return 'nothing'; // nearly every photo: only its beginning and end are read
  const b = await read(uri), c = withoutDetails(b);
  if (!c) return 'cannot';
  if (saysNothing(b)) return 'nothing';
  const next = `${uri}.tidy`;
  await write(next, c);
  if (!(await fineToSend(next))) { await FileSystem.deleteAsync(next, { idempotent: true }).catch(() => {}); return 'cannot'; }
  await FileSystem.moveAsync({ from: next, to: uri }); // takes the old one's place; stopped halfway, `finishTidying` puts it back
  return 'taken';
});
/** Drawn again by the phone, which leaves everything but the picture behind. */
async function redraw(uri: string, most: number, compress: number): Promise<{ uri: string; ratio: number }> {
  const { ImageManipulator, SaveFormat } = require('expo-image-manipulator') as typeof import('expo-image-manipulator');
  const ctx = ImageManipulator.manipulate(uri);
  let img = await ctx.renderAsync();
  if (Math.max(img.width, img.height) > most) { ctx.resize(img.width >= img.height ? { width: most } : { height: most }); img = await ctx.renderAsync(); }
  const out = await img.saveAsync({ compress, format: SaveFormat.JPEG });
  return { uri: out.uri, ratio: img.height ? img.width / img.height : 1.5 };
}
/** Keep somebody's photo at `to`, saying nothing about where it was if that can be done. Never loses it: at worst it is kept as it was, and held. */
export async function keepAt(uri: string, to: string, most: number): Promise<{ held: boolean }> {
  const small = await redraw(uri, most, 0.8).catch(() => null);
  if (small) await FileSystem.moveAsync({ from: small.uri, to }).catch(() => FileSystem.copyAsync({ from: small.uri, to }));
  else await FileSystem.copyAsync({ from: uri, to });
  const held = (await takeOut(to).catch(() => 'cannot' as const)) === 'cannot';
  await note(held ? HELD : DONE, (l) => l.add(fileName(to)));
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
  await write(to, plain);
  return { uri: to, ratio: 1.5 };
}

// ───────────────────────── the photos already here
const PICTURE = /\.(jpe?g|png|heic|webp)$/i;
let tidying: Promise<void> | null = null;
/** Every photo already kept is looked at once: details taken out, or held. A few at a time, so the phone stays quick. */
export const tidyPhotos = () => (tidying ??= tidy().finally(() => { tidying = null; }));
async function tidy() {
  const all = await FileSystem.readDirectoryAsync(DIR()).catch(() => [] as string[]);
  for (const t of all.filter((f) => f.endsWith('.tidy'))) await alone(() => finishTidying(DIR() + t));
  const done = new Set(await list(DONE)), todo = all.filter((f) => PICTURE.test(f) && !done.has(f));
  for (let i = 0; i < todo.length; i += 10) {
    const some = todo.slice(i, i + 10), held: string[] = [], again: string[] = [], seen: string[] = [];
    for (const f of some) {
      try {
        const r = await takeOut(DIR() + f);
        seen.push(f);
        if (r === 'cannot') held.push(f);
        if (r !== 'nothing') again.push(f); // its copy in the backup may say where it was too
      } catch { /* unreadable just now: looked at again next time, and never sent meanwhile */ }
      await new Promise((ok) => setTimeout(ok, 0));
    }
    if (held.length) await note(HELD, (l) => held.forEach((f) => l.add(f)));
    if (again.length) await note(AGAIN, (l) => again.forEach((f) => l.add(f)));
    await note(DONE, (l) => seen.forEach((f) => l.add(f)));
  }
}
async function finishTidying(next: string) {
  const uri = next.replace(/\.tidy$/, ''), there = (await FileSystem.getInfoAsync(uri)).exists;
  if (!there && (await fineToSend(next))) await FileSystem.moveAsync({ from: next, to: uri });
  else if (there) await FileSystem.deleteAsync(next, { idempotent: true }).catch(() => {});
}
/** Photos whose copy in the backup was sent before their details were taken out. */
export const toSendAgain = async () => new Set(await list(AGAIN));
export const sentAgain = (f: string) => note(AGAIN, (l) => l.delete(f));
export const holdPhoto = (f: string) => note(HELD, (l) => l.add(f));
