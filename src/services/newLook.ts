import { useEffect, useSyncExternalStore } from 'react';
import { kvGet, kvSet } from '../data/db';
import { store } from '../state/store';
import { NEW_PALETTE, PaletteId } from '../theme';
import { savePrefs } from './bootstrap';

/**
 * The new look, offered once to somebody whose colours are from before it. Nobody's colours change unless they tap. Afterwards the same
 * card is the way back, until they keep it, go back, or put it away; then it never returns. Kept on this phone only.
 */
const KEY = 'look:offer';
type Saved = 'done' | { was: PaletteId } | null;
let saved: Saved | undefined; // undefined: not read yet
const subs = new Set<() => void>();
const keep = async (v: Saved) => { saved = v; subs.forEach((f) => f()); await kvSet(KEY, v); };

/** The bold three are the new look, so there is nothing to offer them. */
const NEW: PaletteId[] = ['gulf', 'earth', 'afterdark'];
export type Offer = { step: 'try' } | { step: 'back'; was: PaletteId } | null;
export const offerFor = (v: Saved | undefined, palette: PaletteId): Offer =>
  (v === undefined || v === 'done' ? null : v ? (palette === NEW_PALETTE ? { step: 'back', was: v.was } : null) : NEW.includes(palette) ? null : { step: 'try' });

export async function loadOffer() { if (saved === undefined) { saved = await kvGet<Saved>(KEY, null); subs.forEach((f) => f()); } }
/** The way back is written down before the colours change, so it can't be lost. */
export async function tryNewLook() { await keep({ was: store.get().palette }); await savePrefs({ palette: NEW_PALETTE }); }
export async function backToOld() { const v = saved; if (v && v !== 'done') await savePrefs({ palette: v.was }); await keep('done'); }
export const putAway = () => keep('done');

export function useOffer(palette: PaletteId): Offer {
  useEffect(() => { loadOffer().catch(() => {}); }, []);
  return offerFor(useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => saved, () => saved), palette);
}
