import { useEffect, useState } from 'react';
import { KEEP_ONLINE } from '../config/release';
import { kvGet, kvSet } from '../data/db';
import { onAccountChange } from '../state/accountChange';

/**
 * Your own photo as a pin's cover: private to this phone (copied into the app's photo folder,
 * resized, no location data kept by the picker), for places without a licensed photo yet or
 * when you'd simply rather see your own. Never shared, never used as the place's public photo.
 */
export interface PinCover { local: string; at: number }
const KEY = 'pins:covers';
const soon = () => { if (KEEP_ONLINE) (require('./keepOnline') as typeof import('./keepOnline')).keptSoon(); };
const listeners = new Set<() => void>();
export const pinCovers = () => kvGet<Record<string, PinCover>>(KEY, {});
/** Tell open screens the covers changed (after a restore). */
export function notifyPinCovers() { listeners.forEach((f) => f()); }
onAccountChange(notifyPinCovers);

export async function setPinCover(pinId: string, local: string) {
  const all = await pinCovers();
  all[pinId] = { local, at: Date.now() };
  await kvSet(KEY, all); soon();
  listeners.forEach((f) => f());
}
export async function removePinCover(pinId: string) {
  const all = await pinCovers();
  delete all[pinId];
  await kvSet(KEY, all); soon();
  listeners.forEach((f) => f());
}

/** Pick a photo from the phone for this pin's cover; false if cancelled or not allowed. */
export async function choosePinCover(pinId: string): Promise<boolean> {
  const ImagePicker = require('expo-image-picker') as typeof import('expo-image-picker');
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) return false;
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9, exif: false });
  if (r.canceled || !r.assets?.[0]) return false;
  const { keepPhoto } = require('./discoveries') as typeof import('./discoveries');
  const kept = await keepPhoto(r.assets[0].uri);
  if (!kept.local) return false;
  await setPinCover(pinId, kept.local);
  return true;
}

export function usePinCovers(): Record<string, PinCover> {
  const [m, setM] = useState<Record<string, PinCover>>({});
  useEffect(() => { const f = () => { pinCovers().then(setM).catch(() => {}); }; f(); listeners.add(f); return () => { listeners.delete(f); }; }, []);
  return m;
}
