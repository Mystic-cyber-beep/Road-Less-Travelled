import type { StaticMapBoundsOptions, StaticMapCenterOptions } from '@maplibre/maplibre-react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { useEffect, useMemo, useState } from 'react';
import { AppState, useWindowDimensions } from 'react-native';
import { LonLat, bboxOf, simplifySteps } from '../core/geo';
import { printLook } from '../core/posterMap';
import { measureTrip } from '../core/recordedLines';
import { Placed, Room, SPOT_LOOKS, SpotLook, Strip, clearOf, spotStyle, stripsOf } from '../core/spotMap';
import { OWN, getDb } from '../data/db';
import { useApp } from '../state/store';
import { useTheme } from '../theme';
import { mapPicture } from './mapPicture';
import { inSteps } from './pauses';

/**
 * A picture of the map at a place, for pins with no photo, or of where a trip went. The map library already in the app draws it off the screen,
 * once; it is then kept as an ordinary picture in the phone's cache (the phone may clear it: it is just drawn again).
 * One at a time, so a long wall of pins never has more than one map being drawn.
 */
const DIR = `${FileSystem.cacheDirectory}place-maps/`;
const SIZE = { width: 400, height: 520 };
const WAIT = 20_000; // the library says nothing at all when it can't load a map, so stop waiting by ourselves

/** The line of a trip on each of them. */
export const WAY = { gulf: { line: '#D43516', edge: '#FFFFFF' }, red: { line: '#FFF3D9', edge: '#5A1508' }, redNight: { line: '#FFF3D9', edge: '#1C0804' }, dark: { line: '#FFC24A', edge: '#04120F' } } as const;
export { SPOT_LOOKS, spotStyle, type SpotLook };
export { printLook as spotLook };

const done = new Map<string, string>(), busy = new Map<string, Promise<string | null>>();
/** One is drawn at a time. What a page is about goes to the front, so opening it never waits for a long list behind it. */
const waiting: { key: string; run: () => Promise<void> }[] = [];
let drawing = false;
function takeTurn(key: string, job: () => Promise<string | null>, first?: boolean): Promise<string | null> {
  return new Promise((ok) => {
    waiting[first || soon.has(key) ? 'unshift' : 'push']({ key, run: async () => ok(await job().catch(() => null)) });
    if (soon.has(key)) inOrder();
    if (!drawing) next();
  });
}
/** The ones a page is coming to, in order: they go before anything else that waits. The one being drawn is finished first. */
let soon = new Map<string, number>();
export function drawNext(keys: string[]) { soon = new Map(keys.map((k, i) => [k, i])); inOrder(); }
const inOrder = () => { const at = (k: string) => soon.get(k) ?? soon.size; waiting.sort((a, b) => at(a.key) - at(b.key)); };
async function next(): Promise<void> {
  drawing = true;
  for (let job = waiting.shift(); job; job = waiting.shift()) { soon.delete(job.key); await job.run(); }
  drawing = false;
}
/** Goes up when the pictures change. 9: without the credits the map library wrote into them (2 January 2027). */
const drawnAs = (look: SpotLook) => `${look}9`;
/** The name of the same picture from before that. Empty: there can't be one. */
const before = (key: string) => (key.startsWith('dusk2_') ? key.replace('dusk2_', 'dusk_') : /_(gulf|red|redNight|dark)9(_\d+)?$/.test(key) ? key.replace(/9(_\d+)?$/, (_, i = '') => `${key.includes('_dark9') ? '8' : ''}${i}`) : '');
const fileOf = (key: string) => `${DIR}${key}.png`, there = async (key: string) => !!key && !!(await FileSystem.getInfoAsync(fileOf(key)).catch(() => null))?.exists;

/**
 * A kept picture from before is shown until its new one is there, so nothing goes blank, with or without reception. They are drawn again only when they
 * are looked at, one at a time, with a rest in between, and after every picture that somebody is waiting for. Then the old one goes.
 */
export const REST = 1500;
const old = new Map<string, string>(), renewals = new Map<string, () => Promise<boolean>>(), told = new Set<(key: string) => void>();
let renewing = false;
async function renew(key: string, again: () => Promise<boolean>) {
  renewals.set(key, again);
  if (renewing) return;
  renewing = true;
  try {
    while (renewals.size) {
      await new Promise((r) => setTimeout(r, REST));
      if (drawing) continue;
      const [k, job] = [...renewals].pop()!; // what was looked at last is likeliest still on the page
      const ok = await job().catch(() => false);
      renewals.delete(k);
      if (!ok) { renewals.clear(); break; } // no reception: they are asked for again the next time they are looked at
      told.forEach((f) => f(k));
    }
  } finally { renewing = false; }
}
const drop = async (key: string) => { old.delete(key); await FileSystem.deleteAsync(fileOf(before(key)), { idempotent: true }).catch(() => {}); };
/** Calls back when a picture on the page has been drawn again. */
function useRenewed(key: string, then: () => void) {
  useEffect(() => { if (!key) return; const f = (k: string) => { if (k === key) then(); }; told.add(f); return () => { told.delete(f); }; }, [key]);
}
let tidied = false;
/** The night pictures from before that, once, when the first new one is there. Nothing waits for it. */
async function dropOld() {
  if (tidied) return;
  tidied = true;
  try { for (const f of await FileSystem.readDirectoryAsync(DIR)) if (f.endsWith('_dark.png')) await FileSystem.deleteAsync(DIR + f, { idempotent: true }); } catch { /* the phone clears them itself in the end */ }
}
let failedAt = 0; // no reception: don't make every pin in a long wall wait its turn to find that out
/** Pictures on the page that couldn't be drawn. Tried again when the connection is back, and now and then, less and less often. */
const missing = new Set<() => void>();
let later: ReturnType<typeof setTimeout> | null = null, apart = 0, deaf: (() => void) | null = null;
const tryMissing = () => { failedAt = 0; const all = [...missing]; missing.clear(); rest(); all.forEach((f) => f()); };
const rest = () => { if (later) clearTimeout(later); later = null; deaf?.(); deaf = null; };
function whenItMay(then: () => void): () => void {
  missing.add(then);
  if (!later) {
    apart = Math.min(apart ? apart * 2 : 61_000, 10 * 60_000);
    // not from a pocket: then it waits for the app to be looked at
    const due = () => { if (AppState.currentState === 'active') tryMissing(); else later = setTimeout(due, 61_000); };
    later = setTimeout(due, apart);
    let none = false; deaf = (require('@react-native-community/netinfo') as typeof import('@react-native-community/netinfo')).default.addEventListener((s) => { if (s.isConnected === false) none = true; else if (none) { apart = 0; tryMissing(); } });
  }
  return () => { missing.delete(then); if (!missing.size) rest(); };
}
/** Asks for a picture, and again when it may come, for as long as somebody is looking: what it gives back stops that. */
export function untilDrawn<T>(make: () => Promise<T | null>, got: (x: T) => void): () => void {
  let live = true, stop: (() => void) | null = null;
  const ask = () => { stop = null; make().then((x) => { if (!live) return; if (x) got(x); else stop = whenItMay(ask); }, () => {}); };
  ask();
  return () => { live = false; stop?.(); };
}

type Picture = (Pick<StaticMapBoundsOptions, 'bounds'> | Pick<StaticMapCenterOptions, 'center' | 'zoom'>) & { mapStyle: string; width: number; height: number };
/** One picture, once: from memory, from the cache, or drawn when its turn comes. */
function picture(key: string, what: () => Picture | Promise<Picture>, first?: boolean, /** one strip of several: the old ones are changed for the new ones all together, by whoever asks */ whole?: boolean): Promise<string | null> {
  const got = done.get(key);
  if (got) return Promise.resolve(got);
  const going = busy.get(key);
  if (going) return going;
  const job = (async () => {
    const file = fileOf(key), was = before(key), make = async (now?: boolean) => { const uri = await takeTurn(key, () => draw(what, file), now); if (uri) done.set(key, uri); return uri; };
    if (await there(key)) { done.set(key, file); return file; }
    if (!whole && (await there(was))) {
      old.set(key, fileOf(was));
      renew(key, async () => { const ok = !!(await make()); if (ok) await drop(key); return ok; });
      return fileOf(was);
    }
    return make(first);
  })().finally(() => busy.delete(key));
  busy.set(key, job);
  return job;
}

async function draw(what: () => Picture | Promise<Picture>, file: string): Promise<string | null> {
  if (Date.now() - failedAt < 60_000) return null;
  const wanted = await what();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const uri = await Promise.race([
    mapPicture({ ...wanted, output: 'file' } as StaticMapCenterOptions),
    new Promise<null>((r) => { timer = setTimeout(() => r(null), WAIT); }),
  ]).catch(() => null);
  clearTimeout(timer);
  if (!uri) { failedAt = Date.now(); return null; }
  apart = 0;
  if (uri.startsWith('data:')) return uri;
  try {
    await FileSystem.makeDirectoryAsync(DIR, { intermediates: true }).catch(() => {});
    await FileSystem.moveAsync({ from: uri.startsWith('file:') ? uri : `file://${uri}`, to: file });
    dropOld();
    return file;
  } catch { return uri; }
}

export const placeMapKey = (p: LonLat, look: SpotLook) => `${p[0].toFixed(3)}_${p[1].toFixed(3)}_${drawnAs(look)}`;
export const placeMap = (p: LonLat, look: SpotLook) => picture(placeMapKey(p, look), () => ({ center: p, zoom: 12.6, mapStyle: spotStyle(look), ...SIZE }));

/** What to show of a line: all of it with some room around, and never closer than about a house block, so laps of a yard fill the picture and aren't a dot. */
export function wayBounds(segs: LonLat[][]): [number, number, number, number] {
  const b = bboxOf(segs.flat()), lat = (b.minLat + b.maxLat) / 2, lon = (b.minLon + b.maxLon) / 2, least = 60 / 111_320;
  const y = Math.max((b.maxLat - b.minLat) * 0.62, least), x = Math.max((b.maxLon - b.minLon) * 0.62, least / Math.cos((lat * Math.PI) / 180));
  return [lon - x, lat - y, lon + x, lat + y];
}

export const routeKey = (id: string, look: SpotLook) => `way2_${id}_${drawnAs(look)}`;
/** Where you went, drawn on the same map. `id` names it: give a new one when the line changes. */
export const routeMap = (id: string, lines: () => Promise<LonLat[][]>, look: SpotLook) => picture(routeKey(id, look), async () => {
  const segs = await lines(), bounds = wayBounds(segs), thin = Math.min(12, (bounds[3] - bounds[1]) * 111_320 / 150);
  const style = JSON.parse(spotStyle(look)), seen: LonLat[][] = [];
  for (const s of segs) seen.push((await inSteps('measuring a trip', simplifySteps(s, thin)))!);
  style.sources.way = { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: seen } } };
  // a lit road, as on Home
  if (look === 'dark' || look === 'redNight') for (const [n, width, o] of [[1, 34, 0.1], [2, 22, 0.16], [3, 14, 0.26]]) style.layers.push({ id: `way-glow${n}`, type: 'line', source: 'way', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': WAY.dark.line, 'line-width': width, 'line-opacity': o } });
  for (const [k, width] of [['edge', 10], ['line', 5.5]] as const) style.layers.push({ id: `way-${k}`, type: 'line', source: 'way', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': WAY[look][k], 'line-width': width } });
  return { bounds, mapStyle: JSON.stringify(style), width: 600, height: 420 };
});

/**
 * Where these trips went, from the fixes on this phone, so a gap in a recording stays a gap (the short line kept with an
 * older trip runs straight across it). A trip brought back from backup has no fixes: its kept line is all there is.
 */
export async function tripLines(trips: { id: string; activity: string; ended_at: number | null }[], kept: (id: string) => LonLat[][]): Promise<LonLat[][]> {
  const db = await getDb(), out: LonLat[][] = [];
  for (const j of trips) {
    const rows = await db.getAllAsync<any>(`SELECT seg, t, lat, lon, acc, speed, heading FROM points WHERE journey_id = ? AND t <= ? AND ${OWN} ORDER BY t`, j.id, j.ended_at ?? Number.MAX_SAFE_INTEGER);
    const lines = rows.length > 1 ? (await inSteps('measuring a trip', measureTrip(rows, j.activity === 'walk', 3)))!.lines : [];
    out.push(...(lines.length ? lines : kept(j.id)));
  }
  return out;
}

/** The look of a picture map: by night when the app is dark (Kara's choice). A postcard doesn't use this: it keeps the look of when the trip was. */
export const useSpotLook = (): SpotLook => { const palette = useApp((s) => s.palette), dark = useTheme().dark; return palette === 'earth' && dark ? 'redNight' : printLook(palette, dark); };
/** The picture under a key once it is there (null until then, and when there is no reception). */
function usePicture(key: string, make: () => Promise<string | null>): string | null {
  const [got, setGot] = useState<{ key: string; uri: string } | null>(null);
  useEffect(() => {
    if (!key) return;
    return untilDrawn(make, (uri) => setGot({ key, uri }));
  }, [key]);
  useRenewed(key, () => setGot({ key, uri: done.get(key)! }));
  return (key && (done.get(key) ?? old.get(key))) || (got?.key === key ? got.uri : null);
}
export function usePlaceMap(p: LonLat | null): string | null {
  const look = useSpotLook();
  return usePicture(p ? placeMapKey(p, look) : '', () => placeMap(p as LonLat, look));
}
export function useRouteMap(id: string | null, lines: () => Promise<LonLat[][]>, as?: SpotLook): string | null {
  const own = useSpotLook(), look = as ?? own;
  return usePicture(id ? routeKey(id, look) : '', () => routeMap(id as string, lines, look));
}

/** Where to put the middle of a map, and how close, so all these points are on it with `pad` around them; `at` says where a point lands, and `back` which place that is. */
export function frameOf(pts: LonLat[], width: number, height: number, pad: number): { center: LonLat; zoom: number; at: (p: LonLat) => [number, number]; back: (p: [number, number]) => LonLat } {
  const X = (lon: number) => (lon + 180) / 360, Y = (lat: number) => { const s = Math.sin((lat * Math.PI) / 180); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
  const b = bboxOf(pts), x0 = X(b.minLon), x1 = X(b.maxLon), y0 = Y(b.maxLat), y1 = Y(b.minLat);
  const fits = Math.log2(Math.min((width - pad * 2) / Math.max(x1 - x0, 1e-9), (height - pad * 2) / Math.max(y1 - y0, 1e-9)) / 512);
  const zoom = Math.floor(Math.max(1, Math.min(fits, 14)) * 100) / 100, size = 512 * 2 ** zoom, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const back = ([x, y]: [number, number]): LonLat => [(cx + (x - width / 2) / size) * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - 2 * (cy + (y - height / 2) / size)))) * 180) / Math.PI];
  return { center: back([width / 2, height / 2]), zoom, back, at: ([lon, lat]) => [width / 2 + (X(lon) - cx) * size, height / 2 + (Y(lat) - cy) * size] };
}
type Frame = { center: LonLat; zoom: number };
const frameKey = (f: Frame, width: number, height: number, look: SpotLook) => `plan_${f.center[0].toFixed(4)}_${f.center[1].toFixed(4)}_${f.zoom}_${width}x${height}_${drawnAs(look)}`;
export const frameMap = (f: Frame, width: number, height: number, look: SpotLook) => picture(frameKey(f, width, height, look), () => ({ center: f.center, zoom: f.zoom, mapStyle: spotStyle(look), width, height }), true);
/** The map under a plan: only the ground. What is drawn on it stays in the app, so it is there without reception too. `as`: this look, whatever the app's colours. */
export function useFrameMap(f: Frame | null, width: number, height: number, as?: SpotLook): string | null {
  const own = useSpotLook(), look = as ?? own;
  return usePicture(f ? frameKey(f, width, height, look) : '', () => frameMap(f as Frame, width, height, look));
}

/**
 * The night map of where somebody has been, with the names of places on it, for their own eyes only: nothing that can be shared is made from it.
 * `room`: where no name may stand (core/spotMap.ts); until it is known there is no picture. `only`: of this one the last few are kept, not every one there ever was.
 */
export type NamedMap = (Strip & { uri: string })[];
const lately = new Map<string, string[]>();
export async function namedMap(f: Placed, room: Room, width: number, height: number, big: number, only?: string): Promise<NamedMap | null> {
  const key = namedKey(f, room, width, height, big, only), { strips } = stripsOf(f, width, height), was = (i: number) => before(`${namedKey(f, { ...room, id: room.was ?? room.id }, width, height, big, only)}_${i}`);
  const all = async (name: (i: number) => string) => { for (const i of strips.keys()) if (!(await there(name(i)))) return false; return true; };
  if (strips.every((_, i) => done.has(`${key}_${i}`)) || (await all((i) => `${key}_${i}`)) || !(await all(was))) return drawNamed(f, room, width, height, big, only);
  renew(key, async () => {
    if (!(await drawNamed(f, room, width, height, big, only))) return false;
    old.delete(key);
    for (const i of strips.keys()) await FileSystem.deleteAsync(fileOf(was(i)), { idempotent: true }).catch(() => {});
    return true;
  });
  old.set(key, was(0).slice(0, -1));
  return strips.map((s, i) => ({ ...s, uri: fileOf(was(i)) }));
}
async function drawNamed(f: Placed, room: Room, width: number, height: number, big: number, only?: string): Promise<NamedMap | null> {
  const key = namedKey(f, room, width, height, big, only), { up, strips } = stripsOf(f, width, height), out: NamedMap = [];
  for (const [i, s] of strips.entries()) {
    const uri = await picture(`${key}_${i}`, () => ({ center: s.center, zoom: s.zoom, width: s.width, height: s.height, mapStyle: spotStyle('dark', { clear: clearOf(room.clear, f, s), big: big * up, ...(i ? { to: f.back([0, (height * i) / strips.length])[1] } : {}), ...(i < strips.length - 1 ? { from: f.back([0, (height * (i + 1)) / strips.length])[1] } : {}) }) }), true, true);
    if (!uri) return null; // all of it, or the plain ground
    out.push({ ...s, uri });
  }
  if (only) {
    const keep = [key, ...(lately.get(only) ?? []).filter((k) => k !== key)].slice(0, 3);
    lately.set(only, keep);
    try { for (const x of await FileSystem.readDirectoryAsync(DIR)) if (x.startsWith(`${only}_`) && !keep.some((k) => x.startsWith(k))) { done.delete(x.replace(/\.png$/, '')); await FileSystem.deleteAsync(DIR + x, { idempotent: true }); } } catch { /* next time */ }
  }
  return out;
}
const namedKey = (f: Placed, room: Room, width: number, height: number, big: number, only = 'named') => `${only}_${f.center[0].toFixed(4)}_${f.center[1].toFixed(4)}_${f.zoom}_${width}x${height}_${room.id}_${big}_${drawnAs('dark')}`;
export function useNamedMap(f: Placed | null, room: Room | null, width: number, height: number, only?: string): NamedMap | null {
  const big = Math.round(Math.min(1.3, Math.max(1, useWindowDimensions().fontScale)) * 10) / 10, key = f && room ? namedKey(f, room, width, height, big, only) : '';
  const [got, setGot] = useState<{ key: string; map: NamedMap } | null>(null);
  // drawn already: there at once, as any kept picture is
  const [again, setAgain] = useState(0); useRenewed(key, () => setAgain((n) => n + 1));
  const now = useMemo(() => { if (!f || !key) return null; const s = stripsOf(f, width, height).strips.map((x, i) => ({ ...x, uri: done.get(`${key}_${i}`) ?? '' })); return s.every((x) => x.uri) ? s : null; }, [key, again]);
  const kept = useMemo(() => { const was = f && key && !now ? old.get(key) : null; return was ? stripsOf(f!, width, height).strips.map((x, i) => ({ ...x, uri: fileOf(`${was}${i}`) })) : null; }, [key, now]);
  useEffect(() => {
    if (!key || now) return;
    return untilDrawn(() => namedMap(f!, room!, width, height, big, only), (map) => setGot({ key, map }));
  }, [key]);
  return now ?? kept ?? (got?.key === key ? got.map : null);
}

/** Any picture of a map in a look of its own (`name`), with lines on it: pink where nobody has driven yet, gold where they have. */
export interface DuskLine { line: LonLat[]; color: string; glow: string; edge: string }
export function useDuskMap(id: string, name: string, mapStyle: string, view: { bounds: [number, number, number, number] } | Frame, lines: DuskLine[], width: number, height: number): string | null {
  const key = `dusk2_${name}_${id.replace(/\W/g, '-')}_${width}x${height}${lines.map((l) => l.color.slice(1)).join('')}`;
  return usePicture(key, () => picture(key, () => {
    const style = JSON.parse(mapStyle);
    lines.forEach(({ line, color, glow, edge }, i) => {
      style.sources[`way${i}`] = { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: line } } };
      for (const [n, c, w, o] of [['a', glow, 30, 0.14], ['b', glow, 18, 0.24], ['c', edge, 9, 0.7], ['d', color, 5, 1]] as const) style.layers.push({ id: `way${i}${n}`, type: 'line', source: `way${i}`, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c, 'line-width': w, 'line-opacity': o } });
    });
    return { ...view, mapStyle: JSON.stringify(style), width, height };
  }, id.startsWith('together')));
}
