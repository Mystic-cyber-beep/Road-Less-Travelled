import { useSyncExternalStore } from 'react';
import { POSTER_MAPS } from '../config/release';
import { LOOKS, Look, LookId, lookOf, posterStyle, roadExpression } from '../core/posterMap';
import { kvGet, kvSet } from '../data/db';
import { ROAD_COLORS } from '../theme';

/**
 * Which poster map is showing. Only in a build with the switch on (config/release.ts); everywhere else
 * this always answers "none" and every map stays as it was. The choice is kept on this phone only.
 */
export type PosterChoice = LookId | 'plain';
const KEY = 'map:poster';
/** Nothing chosen yet, or something this version doesn't know: Red Earth. */
export const asChoice = (v: unknown): PosterChoice => (v === 'plain' || LOOKS.some((l) => l.id === v) ? (v as PosterChoice) : LOOKS[0].id);
let cur: PosterChoice = asChoice(null), loaded = false;
const subs = new Set<() => void>(), tell = () => subs.forEach((f) => f());
export async function loadPoster() {
  if (loaded || !POSTER_MAPS) return;
  loaded = true;
  try { cur = asChoice(await kvGet<unknown>(KEY, null)); tell(); } catch { loaded = false; }
}
export async function setPoster(v: PosterChoice) { loaded = true; cur = v; tell(); await kvSet(KEY, v); }
const sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export function usePosterChoice(): PosterChoice { loadPoster(); return useSyncExternalStore(sub, () => cur, () => cur); }

export interface Poster {
  look: Look; mapStyle: string;
  /** the app's own lines and words on this map (the same names the everyday map's colours use) */
  ink: { night: boolean; casing: string; land: string; halo: string; edge: string; label: string; quiet: string; road: any; toExplore: string };
}
const made = new Map<LookId, Poster>();
export function posterFor(id: LookId): Poster {
  let p = made.get(id);
  if (!p) {
    const l = lookOf(id);
    p = { look: l, mapStyle: posterStyle(id), ink: { night: l.night, casing: l.edge, land: l.land, halo: l.halo, edge: l.night ? '#000000' : '#3B3326', label: l.text, quiet: l.text, road: roadExpression(l, ROAD_COLORS), toExplore: l.toExplore } };
    made.set(id, p);
  }
  return p;
}
/** The poster map to draw, or null for the everyday one. */
export function usePoster(): Poster | null {
  const c = usePosterChoice();
  return !POSTER_MAPS || c === 'plain' ? null : posterFor(c);
}
