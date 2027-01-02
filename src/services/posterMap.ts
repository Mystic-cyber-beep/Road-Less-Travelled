import { useSyncExternalStore } from 'react';
import { SHOW } from '../config/release';
import { LOOKS, Look, RED_NIGHT, LookId, MapChoice, lookAs, lookFor, posterStyle, roadExpression, namesBeside } from '../core/posterMap';
import { duskOf } from '../core/litMap';
import { kvGet, kvSet } from '../data/db';
import { useApp } from '../state/store';
import { ROAD_COLORS, useMapsDark } from '../theme';
import { MapLight, useMapLight, useSunDown } from './sunMap';
import type { MapInk } from './mapStyle';

/**
 * Which poster map is showing (services/mapStyle.ts hands it to every map). Where
 * SHOW.posterMaps is off this always answers "none". The choice is kept on this phone only.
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
/**
 * Whether the map opens on Wander, as it was left. Not the first time a version with the lit map opens: in Wander their own roads step
 * back, so somebody who had left it on would never see theirs lit. After that it is kept as ever.
 */
export async function opensWandering(): Promise<boolean> {
  const on = await kvGet<boolean>('explore:wander', false);
  if (!SHOW.posterMaps || (await kvGet<boolean>('map:lit', false))) return on;
  await kvSet('map:lit', true);
  if (on) await kvSet('explore:wander', false);
  return false;
}
const sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
const usePicked = () => { loadPoster(); return useSyncExternalStore(sub, () => cur, () => cur); };
/** What the picker shows as chosen. */
export function useMapChoice(): MapChoice {
  return usePicked() ?? 'auto';
}

export interface Poster { /** the map after sunset, with their roads lit gold */ lit?: boolean; look: Look; mapStyle: string; ink: MapInk }
const inkFor = (l: Look): MapInk => ({ night: l.night, casing: l.edge, land: l.land, halo: l.halo, edge: l.night ? '#000000' : '#3B3326', label: l.text, quiet: l.text, road: roadExpression(l, ROAD_COLORS), toExplore: l.toExplore });
const made = new Map<Look, Poster>();
/** `night`: Red Earth has a night of its own. */
export function posterFor(id: LookId | 'night', night = false): Poster {
  const l = lookAs(id, night);
  let p = made.get(l);
  if (!p) {
    p = { look: l, mapStyle: posterStyle(id, l === RED_NIGHT), ink: inkFor(l) };
    made.set(l, p);
  }
  return p;
}
const litOnes = new Map<Look, Poster>();
/** The same map at dusk, for the main map, where their own roads are lit (core/litMap.ts). */
export function litPoster(day: Poster): Poster {
  let p = litOnes.get(day.look);
  if (!p) { const l = duskOf(day.look); litOnes.set(day.look, (p = { lit: true, look: l, mapStyle: namesBeside(l), /* a road's colour is the paint down its golden middle: always just as it was picked */ ink: { ...inkFor(l), road: ['get', 'color'] } })); }
  return p;
}
/**
 * The poster map to draw, or null for the everyday one. `lit`: the last light after sunset, their roads lit, by day and by night (a few pictures of maps).
 * 'sun', the main map: by day the daytime map of their colours or of the one they picked, in the evening that one lit, whether or not the app is dark.
 * After dark has no day of its own: it is always the lit one, unless they ask for day.
 */
export function usePoster(lit: boolean | 'sun' = false): Poster | null {
  const picked = usePicked(), colours = useApp((s) => s.palette), dark = useMapsDark(), down = useSunDown(lit === 'sun'), light = useMapLight();
  return posterOf(picked, colours, dark, lit, down, light);
}
export function posterOf(picked: MapChoice | null, colours: string, dark: boolean, lit: boolean | 'sun', down: boolean, light: MapLight = 'auto'): Poster | null {
  const own = (picked ?? 'auto') === 'auto', id = SHOW.posterMaps ? lookFor(picked, colours, dark && !lit) : null;
  return id && lookOfSun(id, own, dark, lit, down, light);
}
function lookOfSun(id: LookId | 'night', own: boolean, dark: boolean, lit: boolean | 'sun', down: boolean, light: MapLight): Poster {
  if (lit === 'sun' && light === 'day') return posterFor(id === 'dark' ? 'gulf' : id);
  if (lit === 'sun' && id !== 'dark' && !down && light !== 'night') return posterFor(id);
  const p = posterFor(id, dark && own);
  return lit ? litPoster(p) : p;
}
/**
 * For a trip being watched again: as the main map, but by the sun where and when it was driven (core/tripSun.ts), and the other one it may turn to on the way.
 * Always one of our own maps. The everyday map, where that is picked, is for finding the way about: on it a trip was once a bare red line, with no lamps and nothing lit.
 */
export function useTripPoster(down: boolean): { now: Poster; other: Poster } {
  const picked = usePicked(), colours = useApp((s) => s.palette), dark = useMapsDark(), light = useMapLight(), of = (x: boolean) => tripPosterOf(picked, colours, dark, x, light);
  return { now: of(down), other: of(!down) };
}
export const tripPosterOf = (picked: MapChoice | null, colours: string, dark: boolean, down: boolean, light: MapLight = 'auto'): Poster =>
  lookOfSun(lookFor(picked === 'plain' ? 'auto' : picked, colours, false) ?? 'gulf', (picked ?? 'auto') === 'auto' || picked === 'plain', dark, 'sun', down, light);
