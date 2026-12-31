import * as FileSystem from 'expo-file-system/legacy';
import { Image } from 'react-native';
import { filmModule } from '../../modules/rlt-film';
import { SHOW } from '../config/release';
import { bounded } from '../core/bounded';
import { CAR_SIZE } from '../core/calm';
import { FILM, Film, MAP_CREDIT, Scene } from '../core/tripFilm';
import { LookId, lookOf, posterStyle } from '../core/posterMap';
import { walkerOf } from '../core/vehicleMarkers';
import { LAMP_PICS } from '../data/lampArt';
import { artOf, makePerson } from './figures';
import { loadLook, look } from './mapLook';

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
const pictures = (s: Scene) => (s.kind === 'map' && s.run?.sprite ? artOf(s.run.sprite === 'walk' ? you() : s.run.sprite).map((x) => (typeof x === 'number' ? source(x) : x.uri)) : undefined);
/** The poster map without its names: lying on the ground they would turn upside down. The names that matter are stood up by the film itself. */
export const groundStyle = (id: LookId): string => { const s = JSON.parse(posterStyle(id)); return JSON.stringify({ ...s, layers: s.layers.filter((l: { type: string }) => l.type !== 'symbol') }); };
/** Everything the phone needs to draw it: plain data. */
export function handOver(film: Film, maps: string[]): string {
  const l = lookOf(film.look), side = FILM.cell + 2 * FILM.bleed;
  return JSON.stringify({
    w: FILM.w, h: FILM.h, fps: FILM.fps, dp: FILM.dp, sky: FILM.sky, eye: FILM.eye, side, bleed: FILM.bleed, note: film.note, mapCredit: MAP_CREDIT, car: CAR_SIZE, maps,
    look: { land: l.land, sea: l.sea, sky: l.sky, sun: l.sun, skyText: l.skyText, text: l.text, halo: l.halo, edge: l.travelEdge, night: l.night },
    lamps: Object.fromEntries((['off', 'lit'] as const).flatMap((on) => (['l', 'r'] as const).map((side) => [`${on}-${side}`, source(LAMP_PICS[`rlt-lamp-${l.night ? 'night' : 'day'}-${on}-${side}`])]))),
    fonts: { big: source(require('../../assets/fonts/Overpass_900Black.ttf')), hand: source(require('../../assets/fonts/Caveat_700Bold.ttf')) },
    scenes: film.scenes.map((s) => ({ ...s, ...(s.kind === 'map' ? { art: pictures(s), pins: s.pins.map((p) => ({ ...p, uri: p.uri == null ? null : source(p.uri) })) } : { uri: s.uri == null ? null : source(s.uri) }) })),
  });
}

let stopped = false;
export function stopFilm() { stopped = true; filmModule?.cancel(); }

export async function makeFilm(film: Film, going: (k: number) => void): Promise<FilmResult> {
  if (!filmModule) return { ok: false, why: 'failed' };
  stopped = false;
  const made: string[] = [];
  let watch: ReturnType<typeof setInterval> | undefined;
  try {
    const { mapPicture } = require('./mapPicture') as typeof import('./mapPicture');
    const style = groundStyle(film.look), side = FILM.cell + 2 * FILM.bleed;
    for (const [i, m] of film.maps.entries()) {
      if (stopped) return { ok: false, why: 'stopped' };
      // it never answers when it can't finish, so it isn't waited for for ever
      const r = await bounded(() => mapPicture({ mapStyle: style, center: m.center, zoom: m.zoom, width: side, height: side, output: 'file', logo: false }), 40_000);
      if (r.state !== 'done' || !r.value) return { ok: false, why: 'map' };
      made.push(r.value); going((0.35 * (i + 1)) / film.maps.length);
    }
    if (stopped) return { ok: false, why: 'stopped' };
    watch = setInterval(() => going(0.35 + 0.65 * filmModule!.progress()), 400);
    await loadLook(); await makePerson(you());
    const uri = await filmModule.make(handOver(film, made));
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
