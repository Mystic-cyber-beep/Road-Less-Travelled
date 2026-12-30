import { StaticMapImageManager } from '@maplibre/maplibre-react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { useEffect, useState } from 'react';
import { LonLat } from '../core/geo';
import { useApp } from '../state/store';
import { useTheme } from '../theme';

/**
 * A picture of the map at a place, for pins with no photo. The map library already in the app draws it off the screen,
 * once; it is then kept as an ordinary picture in the phone's cache (the phone may clear it: it is just drawn again).
 * One at a time, so a long wall of pins never has more than one map being drawn.
 */
const DIR = `${FileSystem.cacheDirectory}place-maps/`;
const SIZE = { width: 400, height: 520 };
const WAIT = 20_000; // the library says nothing at all when it can't load a map, so stop waiting by ourselves

/** The flat colours of these maps: the same three looks, and the same choice between them, as the poster maps. */
export const SPOT_LOOKS = {
  gulf: { land: '#F3E2BD', wood: '#ABCFA8', sea: '#0B7F8C', minor: '#FFFAEE', major: '#E0AC58' },
  red: { land: '#BF4128', wood: '#A93720', sea: '#0F3B47', minor: '#D9704E', major: '#F7B795' },
  dark: { land: '#14332B', wood: '#0F2A24', sea: '#0E4F6E', minor: '#2F5B4E', major: '#6A9C89' },
} as const;
export type SpotLook = keyof typeof SPOT_LOOKS;
export const spotLook = (colours: string, isDark: boolean): SpotLook => (colours === 'earth' ? 'red' : isDark ? 'dark' : 'gulf');

/** A poster of a place: land, trees, water and roads in a few flat colours, and no words (its name is under it). */
export function spotStyle(look: SpotLook): string {
  const c = SPOT_LOOKS[look];
  const z = (...a: number[]) => ['interpolate', ['exponential', 1.5], ['zoom'], ...a];
  const cls = (...kinds: string[]) => ['match', ['get', 'class'], kinds, true, false];
  const of = (id: string, type: string, layer: string, paint: object, more: object = {}) => ({ id, type, source: 'openmaptiles', 'source-layer': layer, paint, ...more });
  const road = (id: string, color: string, width: unknown, ...kinds: string[]) => of(id, 'line', 'transportation', { 'line-color': color, 'line-width': width },
    { filter: ['all', ['==', ['geometry-type'], 'LineString'], cls(...kinds)], layout: { 'line-cap': 'round', 'line-join': 'round' } });
  return JSON.stringify({
    version: 8, name: 'A place', sources: { openmaptiles: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': c.land } },
      of('trees', 'fill', 'landcover', { 'fill-color': c.wood, 'fill-antialias': false }, { filter: cls('wood', 'grass', 'wetland') }),
      of('park', 'fill', 'park', { 'fill-color': c.wood, 'fill-antialias': false }),
      of('stream', 'line', 'waterway', { 'line-color': c.sea, 'line-width': z(8, 0.6, 13, 1.8, 16, 5) }),
      of('sea', 'fill', 'water', { 'fill-color': c.sea, 'fill-antialias': false }, { filter: ['!=', ['get', 'brunnel'], 'tunnel'] }),
      road('path', c.minor, z(12, 0.6, 15, 1.4), 'path', 'track', 'service'),
      road('small', c.minor, z(11, 0.6, 14, 2.6), 'minor', 'tertiary'),
      road('big', c.major, z(8, 1, 12, 2.6, 14, 5), 'secondary', 'primary', 'trunk', 'motorway'),
    ],
  });
}

const done = new Map<string, string>(), busy = new Map<string, Promise<string | null>>();
let line: Promise<unknown> = Promise.resolve();
let failedAt = 0; // no reception: don't make every pin in a long wall wait its turn to find that out

export const placeMapKey = (p: LonLat, look: SpotLook) => `${p[0].toFixed(3)}_${p[1].toFixed(3)}_${look}`;

export function placeMap(p: LonLat, look: SpotLook): Promise<string | null> {
  const key = placeMapKey(p, look), got = done.get(key);
  if (got) return Promise.resolve(got);
  const going = busy.get(key);
  if (going) return going;
  const job = (async () => {
    const file = `${DIR}${key}.png`;
    if ((await FileSystem.getInfoAsync(file).catch(() => ({ exists: false }))).exists) { done.set(key, file); return file; }
    const turn = line.then(() => draw(p, look, file), () => draw(p, look, file));
    line = turn.catch(() => null);
    const uri = await turn.catch(() => null);
    if (uri) done.set(key, uri);
    return uri;
  })().finally(() => busy.delete(key));
  busy.set(key, job);
  return job;
}

async function draw(p: LonLat, look: SpotLook, file: string): Promise<string | null> {
  if (Date.now() - failedAt < 60_000) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const uri = await Promise.race([
    StaticMapImageManager.createImage({ center: p, zoom: 12.6, mapStyle: spotStyle(look), ...SIZE, output: 'file', logo: false }),
    new Promise<null>((r) => { timer = setTimeout(() => r(null), WAIT); }),
  ]).catch(() => null);
  clearTimeout(timer);
  if (!uri) { failedAt = Date.now(); return null; }
  if (uri.startsWith('data:')) return uri;
  try {
    await FileSystem.makeDirectoryAsync(DIR, { intermediates: true }).catch(() => {});
    await FileSystem.moveAsync({ from: uri.startsWith('file:') ? uri : `file://${uri}`, to: file });
    return file;
  } catch { return uri; }
}

/** The map picture of a place, once it is drawn (null until then, and when there is no reception). */
export function usePlaceMap(p: LonLat | null): string | null {
  const look = spotLook(useApp((s) => s.palette), useTheme().dark);
  const key = p ? placeMapKey(p, look) : '';
  const [got, setGot] = useState<{ key: string; uri: string } | null>(null);
  useEffect(() => {
    if (!p) return;
    let live = true;
    placeMap(p, look).then((uri) => { if (live && uri) setGot({ key, uri }); });
    return () => { live = false; };
  }, [key]);
  return done.get(key) ?? (got?.key === key ? got.uri : null);
}
