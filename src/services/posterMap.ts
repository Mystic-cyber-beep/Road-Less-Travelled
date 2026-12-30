import { useSyncExternalStore } from 'react';
import { SHOW } from '../config/release';
import { LOOKS, Look, LookId, MapChoice, lookFor, lookOf, posterStyle, roadExpression } from '../core/posterMap';
import { kvGet, kvSet } from '../data/db';
import { useApp } from '../state/store';
import { ROAD_COLORS, useMapsDark } from '../theme';
import type { MapInk } from './mapStyle';

/**
 * Which poster map is showing (services/mapStyle.ts hands it to every map). Test builds only for now
 * (SHOW.posterMaps); elsewhere this always answers "none". The choice is kept on this phone only.
 */
const KEY = 'map:poster';
/** Null: nothing picked yet, or something this version doesn't know. */
export const asChoice = (v: unknown): MapChoice | null => (v === 'plain' || v === 'auto' || LOOKS.some((l) => l.id === v) ? (v as MapChoice) : null);
let cur: MapChoice | null = null, loaded = false;
const subs = new Set<() => void>(), tell = () => subs.forEach((f) => f());
export async function loadPoster() {
  if (loaded || !SHOW.posterMaps) return;
  loaded = true;
  try { cur = asChoice(await kvGet<unknown>(KEY, null)); tell(); } catch { loaded = false; }
}
export async function setPoster(v: MapChoice) { loaded = true; cur = v; tell(); await kvSet(KEY, v); }
const sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
const usePicked = () => { loadPoster(); return useSyncExternalStore(sub, () => cur, () => cur); };
/** What the picker shows as chosen. */
export function useMapChoice(): MapChoice {
  const picked = usePicked(), pref = useApp((s) => s.mapPref);
  return picked ?? (pref === 'auto' ? 'auto' : 'plain');
}

export interface Poster { look: Look; mapStyle: string; ink: MapInk }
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
  const picked = usePicked(), pref = useApp((s) => s.mapPref), colours = useApp((s) => s.palette), dark = useMapsDark();
  const id = SHOW.posterMaps ? lookFor(picked, pref, colours, dark) : null;
  return id && posterFor(id);
}
