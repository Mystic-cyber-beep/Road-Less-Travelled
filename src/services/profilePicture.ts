import * as FileSystem from 'expo-file-system/legacy';
import { useEffect, useSyncExternalStore } from 'react';
import { Framing, Picture, Size, cropOf, readPicture } from '../core/profilePicture';
import { kvGet, kvSet, uuid } from '../data/db';
import { store, useApp } from '../state/store';

/**
 * Your own picture, on this phone only. The photo is a small new copy in the app's own folder, drawn again
 * from its pixels, so where and when it was taken isn't in it. Nothing here is sent anywhere: it is not in
 * the online backup. It goes only into an export file, if the person makes one with photos. "Delete all my data" removes it.
 */
const KEY = 'me:picture';
const SIDE = 512;
const DIR = () => `${FileSystem.documentDirectory}photos/`;
/** by person: someone else signing in on this phone never appears with your face, and yours is there when you come back */
type Kept = Record<string, Picture>;
let kept: Kept = {};
let loading: Promise<void> | null = null;
const subs = new Set<() => void>();
const show = (k: Kept) => { kept = k; subs.forEach((f) => f()); };
const drop = (uri: string) => FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});

export function loadPicture(): Promise<void> {
  loading ??= kvGet<Record<string, unknown> | null>(KEY, null).then((x) => {
    show(Object.fromEntries(Object.entries(x ?? {}).flatMap(([id, v]) => { const p = readPicture(v); return p ? [[id, p]] : []; })));
  }, () => { loading = null; });
  return loading;
}
const who = () => store.get().me.id;
/** Chosen before there was an account ('local'): from then on it belongs to the one signed in to. */
async function save(id: string, p: Picture) {
  const { local, ...rest } = kept;
  const next = { ...(local && rest[id] ? { local } : {}), ...rest, [id]: p };
  await kvSet(KEY, next);
  show(next);
}
export const pictureOf = (id: string): Picture | null => kept[id] ?? kept.local ?? null;
export const photoUri = (p: Picture | null): string | null => (p?.photo ? `${DIR()}${p.photo}` : null);

/** For an export: the choice, and the photo's file name. */
export async function myPicture(): Promise<Picture | null> { await loadPicture(); return pictureOf(who()); }
/** From an export, only if there's no picture here yet. Without its photo file: the emblem or emoji. */
export async function bringPicture(x: unknown): Promise<boolean> {
  await loadPicture();
  let p = readPicture(x);
  if (!p || pictureOf(who())) return false;
  const uri = photoUri(p);
  if (uri && !(await FileSystem.getInfoAsync(uri)).exists) p = readPicture({ ...p, photo: undefined, use: p.use === 'photo' && p.emblem ? 'emblem' : p.use })!;
  if (p.use === 'emoji' && !p.photo) return false;
  await save(who(), p);
  return true;
}

const read = () => kept;
export function usePicture(): Picture | null {
  const id = useApp((s) => s.me.id);
  useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, read, read);
  useEffect(() => { claim(id).catch(() => {}); }, [id]);
  return pictureOf(id);
}
export async function claim(id: string) {
  await loadPicture();
  if (id !== 'local' && kept.local && !kept[id]) await save(id, kept.local);
}

/** Show an emblem, initials or the emoji instead. A photo already chosen is kept, to go back to. */
export async function choosePicture(p: Partial<Pick<Picture, 'use' | 'emblem'>>) {
  await loadPicture();
  await save(who(), readPicture({ use: 'emoji', ...pictureOf(who()), ...p })!);
}

export interface Working extends Size { uri: string }
const cached = (uri: string) => !!FileSystem.cacheDirectory && uri.startsWith(FileSystem.cacheDirectory);
/** A picked photo's temporary copy is no longer needed. Never touches the photo in the phone's gallery. */
export const discardWorking = (w: Working | null) => (w && cached(w.uri) ? drop(w.uri) : Promise.resolve());

/** Turn a chosen photo the right way up and into a plain picture to crop, without its location or other details. */
export async function prepare(uri: string): Promise<Working> {
  const { ImageManipulator, SaveFormat } = require('expo-image-manipulator') as typeof import('expo-image-manipulator');
  const ctx = ImageManipulator.manipulate(uri);
  let img = await ctx.renderAsync();
  if (Math.max(img.width, img.height) > 2048) {
    ctx.resize(img.width >= img.height ? { width: 2048 } : { height: 2048 });
    img = await ctx.renderAsync();
  }
  const out = await img.saveAsync({ compress: 0.92, format: SaveFormat.JPEG });
  return { uri: out.uri, width: out.width, height: out.height };
}

/** The phone's own photo picker (it shows the app only the photo that is chosen). Null: changed their mind. */
export async function pickPicture(): Promise<Working | null> {
  const ImagePicker = require('expo-image-picker') as typeof import('expo-image-picker');
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, exif: false });
  const a = r.canceled ? null : r.assets?.[0];
  if (!a) return null;
  try { return await prepare(a.uri); } finally { if (cached(a.uri)) await drop(a.uri); } // the picker's own copy still says where it was taken
}

/** Keep the part inside the frame as the new picture. The old one is only removed once the new one is safely saved. */
export async function savePicture(w: Working, framing: Framing): Promise<void> {
  await loadPicture();
  const { ImageManipulator, SaveFormat } = require('expo-image-manipulator') as typeof import('expo-image-manipulator');
  const crop = cropOf(w, framing);
  const ctx = ImageManipulator.manipulate(w.uri).crop(crop);
  if (crop.width > SIDE) ctx.resize({ width: SIDE, height: SIDE });
  const out = await (await ctx.renderAsync()).saveAsync({ compress: 0.88, format: SaveFormat.JPEG });
  const mine = pictureOf(who()), old = photoUri(mine), photo = `me-${uuid()}.jpg`, dest = `${DIR()}${photo}`;
  try {
    await FileSystem.makeDirectoryAsync(DIR(), { intermediates: true }).catch(() => {});
    await FileSystem.copyAsync({ from: out.uri, to: dest });
    await save(who(), { ...mine, use: 'photo', photo });
  } catch (e) {
    await drop(dest);
    throw e;
  } finally {
    await drop(out.uri);
  }
  if (old) await drop(old);
  await discardWorking(w);
}

/** Take the photo off this phone; back to the emblem, or the emoji, there was before. */
export async function removePicture(): Promise<void> {
  await loadPicture();
  const mine = pictureOf(who());
  if (!mine) return;
  const { photo, ...rest } = mine, uri = photoUri(mine);
  await save(who(), { ...rest, use: rest.use !== 'photo' ? rest.use : rest.emblem ? 'emblem' : 'emoji' });
  if (uri) await drop(uri);
}

/** After "delete all my data" (the folder and the saved choice are already gone). */
export function forgetPicture() { loading = null; show({}); }
