import { useState } from 'react';
import { mapSource } from '../core/mapTiles';
import { useApp } from '../state/store';
import { usePoster } from './posterMap';
import { UNEXPLORED_GREEN, useMapsDark } from '../theme';

/**
 * Whether a map is drawn for day or for night, decided here for every map in the app. It is its own
 * setting (Profile → App): someone can keep a dark app and a bright map, or the other way round.
 */
export type MapPref = 'auto' | 'day' | 'night';
export const MAP_PREFS: MapPref[] = ['auto', 'day', 'night'];
/** A saved choice this version doesn't know (or none at all) follows the app, as maps always did. */
export const asMapPref = (v: unknown): MapPref => (MAP_PREFS.includes(v as MapPref) ? (v as MapPref) : 'auto');
export const mapIsNight = (pref: MapPref, appDark: boolean) => (pref === 'auto' ? appDark : pref === 'night');

let night: string | null = null, day: string | null = null, spare: string | null = null;
const written = (style: { sources: object }) => JSON.stringify({ ...style, sources: { ...style.sources, openmaptiles: mapSource() } });
/** The day map without bus stops and small shops: made ahead of time beside the night one, and kept as the same text. */
export const dayStyle = (): string => (day ??= written(require('../data/dayMap.json')));
/**
 * The night map (tools/night-map/build.js): the day map in night colours, ready made in the app. Text, and
 * the same text every time, so the phone never builds it again. Its tiles and lettering are the day map's
 * own, so an area saved for offline covers both.
 */
export const nightStyle = (): string => (night ??= written(require('../data/nightMap.json')));

/** A plainer day map, also made ahead of time: fetched as it comes it would have road numbers on it. */
export const spareStyle = (): string => (spare ??= written(require('../data/spareMap.json')));

/** What to hand the map. If the day map can't be opened, a plainer one. */
export const styleFor = (isNight: boolean, failed = false): string =>
  (isNight ? nightStyle() : failed ? spareStyle() : dayStyle());

/** The map's first name layer, in every style above: roads drawn under it leave the street names readable. */
export const UNDER_NAMES = 'waterway_line_label';
/** The first name of a place, in every style above (core/posterMap.ts FIRST_PLACE): over the road names, under these. */
export const UNDER_PLACES = 'label_other';

export interface MapInk { night: boolean; casing: string; land: string; halo: string; edge: string; label: string; quiet: string; road: any; toExplore: string }
/** The app's own lines and words on the map suit the map under them, not the app's appearance. */
const own = { road: ['get', 'color'] as any, toExplore: UNEXPLORED_GREEN };
export const mapInk = (isNight: boolean): MapInk => (isNight
  ? { night: true, casing: '#0B0F0D', land: '#2F3B46', halo: '#1A232B', edge: '#000000', label: '#F4EEDF', quiet: '#C9D2DA', ...own }
  : { night: false, casing: '#FFFFFF', land: '#F3EFE7', halo: '#FBF7EE', edge: '#3B3326', label: '#3B3326', quiet: '#5C6760', ...own });

/** Whether the map showing is a dark one: a poster map says for itself. */
export function useMapNight(): boolean {
  const poster = usePoster(), plain = usePlainNight();
  return poster ? poster.look.night : plain;
}
function usePlainNight(): boolean {
  const pref = useApp((s) => s.mapPref);
  return mapIsNight(pref, useMapsDark());
}

/** The one place every map gets its look: the poster map when there is one, else the everyday map by day or night. `lit`: at dusk with their roads lit; 'sun': the main map, which is that after sunset only. */
export function useMapStyle(lit: boolean | 'sun' = false) {
  const isNight = usePlainNight(), poster = usePoster(lit);
  const [failed, setFailed] = useState(false);
  if (poster) return { mapStyle: poster.mapStyle, onDidFailLoadingMap: undefined, ink: poster.ink, poster };
  return { poster, mapStyle: styleFor(isNight, failed), onDidFailLoadingMap: () => { if (!isNight) setFailed(true); }, ink: mapInk(isNight) };
}
