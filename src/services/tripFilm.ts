import * as FileSystem from 'expo-file-system/legacy';
import { Image } from 'react-native';
import { filmModule } from '../../modules/rlt-film';
import { SHOW } from '../config/release';
import { bounded } from '../core/bounded';
import { SHOW } from '../config/release';
import { FILM, Film, MAP_CREDIT, Scene } from '../core/tripFilm';
import { walkerOf } from '../core/vehicleMarkers';
import { artOf, makePerson } from './figures';
import { loadLook, look } from './mapLook';
import { styleFor } from './mapStyle';

/**
 * Saving a story as a video: the map pictures are drawn by the phone's own map, then the phone draws and
 * encodes the film (modules/rlt-film, Android only so far). Nothing is uploaded and no other service is used;
 * the map itself comes from where the app's maps always do.
 */
export const canMakeFilm = () => SHOW.films && !!filmModule;
/** `map`: the pictures of the map couldn't be drawn (no reception, usually). `stopped`: the person did. */
export type FilmResult = { ok: true; uri: string } | { ok: false; why: 'map' | 'stopped' | 'failed' };

/** What the native side can open: a file on the phone, or the name of a picture that came with the app. */
const source = (x: string | number): string => (typeof x === 'number' ? Image.resolveAssetSource(x)?.uri ?? '' : x);
/** On foot it is you, as you look on the map; everything else is its own miniature. */
const you = () => { const m = walkerOf(look()); return m === 'dot' ? 'walk' : m; };
const pictures = (s: Scene) => (s.kind === 'move' && s.sprite ? artOf(s.sprite === 'walk' ? you() : s.sprite).map((x) => (typeof x === 'number' ? source(x) : x.uri)) : undefined);

let stopped = false;
export function stopFilm() { stopped = true; filmModule?.cancel(); }

export async function makeFilm(film: Film, going: (k: number) => void): Promise<FilmResult> {
  if (!filmModule) return { ok: false, why: 'failed' };
  stopped = false;
  const made: string[] = [];
  let watch: ReturnType<typeof setInterval> | undefined;
  try {
    const { StaticMapImageManager } = require('@maplibre/maplibre-react-native') as typeof import('@maplibre/maplibre-react-native');
    for (const [i, m] of film.maps.entries()) {
      if (stopped) return { ok: false, why: 'stopped' };
      // it never answers when it can't finish, so it isn't waited for for ever
      const r = await bounded(() => StaticMapImageManager.createImage({ mapStyle: styleFor(false), center: m.center, zoom: m.zoom, width: FILM.dp, height: FILM.tall, output: 'file', logo: false }), 40_000);
      if (r.state !== 'done' || !r.value) return { ok: false, why: 'map' };
      made.push(r.value); going((0.35 * (i + 1)) / film.maps.length);
    }
    if (stopped) return { ok: false, why: 'stopped' };
    watch = setInterval(() => going(0.35 + 0.65 * filmModule!.progress()), 400);
    await loadLook(); await makePerson(you());
    const uri = await filmModule.make(JSON.stringify({ w: FILM.w, h: FILM.h, fps: FILM.fps, dp: FILM.dp, note: film.note, mapCredit: MAP_CREDIT, maps: made.map((x) => ({ uri: x })), scenes: film.scenes.map((s) => (s.kind === 'photo' ? { ...s, uri: source(s.uri) } : { ...s, art: pictures(s) })) }));
    return { ok: true, uri };
  } catch {
    return { ok: false, why: stopped ? 'stopped' : 'failed' };
  } finally {
    clearInterval(watch);
    for (const f of made) FileSystem.deleteAsync(f.startsWith('/') ? `file://${f}` : f, { idempotent: true }).catch(() => {});
  }
}
/** Into the phone's gallery. False: this phone needs the share sheet instead. */
export const keepFilm = async (uri: string, name: string): Promise<boolean> => { try { return (await filmModule?.keep(uri, `${name.replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 60) || 'Road Less Travelled'}.mp4`)) ?? false; } catch { return false; } };
export async function sendFilm(uri: string): Promise<void> { await (require('expo-sharing') as typeof import('expo-sharing')).shareAsync(uri, { mimeType: 'video/mp4', dialogTitle: 'Share this video' }); }
/** The working copy, once it has been kept, sent or left. */
export const dropFilms = () => FileSystem.deleteAsync(`${FileSystem.cacheDirectory}films`, { idempotent: true }).catch(() => {});
