import * as FileSystem from 'expo-file-system/legacy';
import { useEffect, useSyncExternalStore } from 'react';
import { Image } from 'react-native';
import { Carry, Piece, Who, paint, readPerson, unpack } from '../core/figure';
import { Marker, MarkerId } from '../core/vehicleMarkers';
import { BIG } from '../data/bigArt';
import { ART } from '../data/markerArt';

/**
 * The pictures of every marker, in one place. Vehicles and the older walkers ship ready made. The two people you
 * can choose ship as one set each, and the phone colours skin and hair here, once, into its own cache. Until
 * that is done (or if it can't be: a full phone), the older walker carrying the same thing stands in.
 */
const PACKS: Record<Who, Record<Carry, number>> = {
  a: { walk: require('../../assets/figures/apack.zip'), walkhat: require('../../assets/figures/ahat.zip'), walkumbrella: require('../../assets/figures/aumbrella.zip'), walkdog: require('../../assets/figures/adog.zip') },
  b: { walk: require('../../assets/figures/bpack.zip'), walkhat: require('../../assets/figures/bhat.zip'), walkumbrella: require('../../assets/figures/bumbrella.zip'), walkdog: require('../../assets/figures/bdog.zip') },
};
/** Change this with the pictures, so nobody keeps the old ones. */
const DRAWING = 1;
const MAP = 24, ALL = 27; // the map's pictures come first, then three big ones
export type Picture = number | { uri: string; scale: number };
type Seen = Exclude<Marker, 'dot'>;
type Old = Exclude<MarkerId, 'dot'>;
/** What is asked for: the 24 for the map, or the three big ones for pages. Each is made only when it is needed. */
type Kind = 'map' | 'big';
const made = new Map<string, Picture[]>(), making = new Map<string, Promise<void>>(), failed = new Set<string>();
let version = 0;
const subs = new Set<() => void>();
const folder = () => `${FileSystem.cacheDirectory}figures-${DRAWING}/`;

const bytes = (b64: string) => { const s = atob(b64), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; };
const base64 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 4096) s += String.fromCharCode(...b.subarray(i, i + 4096)); return btoa(s); };

/** What came with the app: a file, or (Android) the name of something inside it; in development, an address. */
async function read(pack: number): Promise<Uint8Array> {
  let uri = Image.resolveAssetSource(pack)?.uri ?? '';
  // only while developing, from the developer's own computer: an app people install never asks anyone for these
  if (__DEV__ && uri.startsWith('http')) uri = (await FileSystem.downloadAsync(uri, `${folder()}pack-${pack}.zip`)).uri;
  return bytes(await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 }));
}
/** A set is kept for a minute after it was last used, so trying on another skin or hair is quick. */
const open = new Map<Carry | string, { set: Promise<Piece[]>; timer: ReturnType<typeof setTimeout> }>();
function piecesOf(who: Who, carry: Carry): Promise<Piece[]> {
  const k = who + carry, had = open.get(k);
  if (had) clearTimeout(had.timer);
  const set = had?.set ?? read(PACKS[who][carry]).then((b) => { const x = unpack(b); if (x.length !== ALL) throw new Error('figure_file'); return x; });
  open.set(k, { set, timer: setTimeout(() => open.delete(k), 60_000) });
  return set;
}
/** Colours this person's pictures if that hasn't been done. Never throws. */
export function makePerson(m: Marker, kind: Kind = 'map'): Promise<void> {
  const p = readPerson(m), key = `${m}-${kind}`;
  if (!p || made.has(key)) return Promise.resolve();
  let job = making.get(key);
  if (!job) {
    job = (async () => {
      const dir = `${folder()}${key}/`, [from, to] = kind === 'map' ? [0, MAP] : [MAP, ALL];
      const have = await FileSystem.readDirectoryAsync(dir).catch(() => [] as string[]);
      if (!have.includes('done')) {
        await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
        const set = (await piecesOf(p.who, p.carry)).slice(from, to);
        for (const [i, x] of set.entries()) await FileSystem.writeAsStringAsync(`${dir}${i}.png`, base64(paint(x, p.skin, p.hair)), { encoding: FileSystem.EncodingType.Base64 });
        await FileSystem.writeAsStringAsync(`${dir}done`, '1');
      }
      made.set(key, Array.from({ length: to - from }, (_, i) => ({ uri: `${dir}${i}.png`, scale: kind === 'map' ? 3 : 1 })));
      failed.delete(key);
    })().catch(() => { failed.add(key); }).finally(() => { making.delete(key); version++; subs.forEach((f) => f()); });
    making.set(key, job);
  }
  return job;
}

/** The marker that can be drawn on a map right now: itself, or the older walker while a person's pictures are being made. */
export const ready = (m: Marker): Marker => { const p = readPerson(m); return p && !made.has(`${m}-map`) ? p.carry : m; };
/** Every direction and step of a marker, in spriteOf's order. */
export function artOf(m: Seen | 'train' | 'ferry'): Picture[] {
  const p = readPerson(m);
  return p ? made.get(`${m}-map`) ?? ART[p.carry] : ART[m === '4wd' ? 'fourwd' : m];
}
/** The big ones, seen from lower down: a person standing, left foot, right foot; a vehicle has one. Null for the moment it takes to make a person. */
export function bigOf(m: Seen): Picture[] | null {
  const p = readPerson(m);
  return p ? made.get(`${m}-big`) ?? (failed.has(`${m}-big`) ? BIG[p.carry] : null) : BIG[m as Old];
}
/** Makes these people if need be, and draws the page again when they are ready. */
function use(kind: Kind, ids: (Marker | 'train' | 'ferry' | null | undefined)[]): number {
  const key = [...new Set(ids.filter((m) => readPerson(m)))].sort().join(' ');
  useEffect(() => { (key ? key.split(' ') : []).forEach((m) => { makePerson(m as Marker, kind); }); }, [key, kind]);
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => version, () => version);
}
export const useFigures = (...ids: (Marker | 'train' | 'ferry' | null | undefined)[]) => use('map', ids);
export const useBigFigure = (m: Marker) => use('big', [m]);
