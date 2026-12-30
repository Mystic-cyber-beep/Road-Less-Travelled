import { useEffect, useState } from 'react';
import { Pin, pinAsPlace } from '../core/pins';
import { kvGet, kvSet } from '../data/db';
import { shapeOf } from './feedShape';
import { leadPhoto } from './placeGallery';

/**
 * The shape (width over height) of each pin's photo, so the wall can show it whole. Measured when a photo is first shown,
 * then kept on this phone: the wall only settles once.
 */
const KEY = 'pins:shapes';
let known: Map<string, number> | null = null, saving: ReturnType<typeof setTimeout> | null = null;
const fit = (r: number) => Math.max(0.56, Math.min(1.9, r)); // a panorama or a strip is trimmed, or it would be a sliver

export function usePinShapes(): boolean {
  const [ready, setReady] = useState(!!known);
  useEffect(() => {
    if (known) return;
    let live = true;
    kvGet<Record<string, number>>(KEY, {}).catch(() => ({})).then((x) => { known ??= new Map(Object.entries(x)); if (live) setReady(true); });
    return () => { live = false; };
  }, []);
  return ready;
}
export function pinShape(pin: Pin, photo: boolean): number {
  const seen = known?.get(pin.id);
  if (seen) return seen;
  const g = pin.photo ? null : leadPhoto(pinAsPlace(pin));
  return fit(g ? shapeOf(g) : photo ? 4 / 3 : 1);
}
/** Told a photo's true size; true when that is news. */
export function learnPinShape(pin: Pin, w: number, h: number): boolean {
  if (!(w > 0 && h > 0)) return false;
  const r = fit(w / h);
  if (Math.abs(pinShape(pin, true) - r) < 0.02) return false;
  known ??= new Map(); known.delete(pin.id); known.set(pin.id, Math.round(r * 1000) / 1000);
  if (saving) clearTimeout(saving);
  saving = setTimeout(() => { kvSet(KEY, Object.fromEntries([...known!].slice(-1500))).catch(() => {}); }, 800);
  (saving as any)?.unref?.();
  return true;
}
