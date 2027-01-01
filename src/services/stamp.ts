import { useEffect, useState } from 'react';
import { LonLat, simplify } from '../core/geo';
import { isPublic } from '../core/pins';
import { Place } from '../core/places';
import { MapSize, STAMP, StampMap, StampView, drawTile, joinMaps, stampTiles, stampView, wideBox } from '../core/postcard';
import { kvGet, kvSet } from '../data/db';

/**
 * The little map on a postcard's stamp: a real map of that place, drawn in the app's own colours, and
 * what it is allowed to show. A `Spot` can only be made by the two functions here, so a card can't be
 * handed somebody's home by mistake.
 */
declare const made: unique symbol;
export type Spot = { readonly at: LonLat[]; /** what is marked: a pin (and a dotted way between several), a drive's line, or nothing, when it is only roughly where */ readonly show: 'pin' | 'line' | 'nothing'; readonly [made]: true };
const spot = (at: LonLat[], show: Spot['show']) => ({ at, show }) as unknown as Spot;

/** Places anybody could look up. Somebody's own saved or suggested spot isn't one: its map would say where they go. */
export { isPublic };

/** A pin on a public place, or a dotted way through several. Null if any of them isn't public: the card then has a drawn stamp. */
export const publicSpot = (...places: Pick<Place, 'id' | 'wikidata' | 'lonlat'>[]): Spot | null =>
  (places.length && places.every(isPublic) ? spot(places.map((p) => p.lonlat), 'pin') : null);
/** Only the part of the world it was in, for a private place or somebody's own track: to the nearest 50 km or so, with nothing marked. */
export const wideSpot = (points: LonLat[]): Spot | null => (points.length ? spot(wideBox(points), 'nothing') : null);

/**
 * A drive's line. Only for a public route, or a track whose private ends have ALREADY been cut off for sharing
 * (this can't tell). The line has no pin and is drawn to about 100 metres.
 */
export const sharedLine = (points: LonLat[]): Spot | null => {
  if (points.length < 2) return null;
  let line = simplify(points, 100);
  if (line.length > 160) { const n = line.length; line = Array.from({ length: 160 }, (_, i) => line[Math.round((i * (n - 1)) / 159)]); }
  return spot(line, 'line');
};

const TILES = 'https://tiles.openfreemap.org/planet'; // the same free map the app's own map uses
let address: Promise<string> | null = null;
const inTime = async (url: string) => {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 12_000);
  try { const r = await fetch(url, { signal: ctl.signal }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r; } finally { clearTimeout(timer); }
};
/** Where the free map's squares are today, with {z}/{x}/{y} to fill in. Asked once; asked again only if it couldn't be read. */
export const squaresAt = (): Promise<string> => (address ??= inTime(TILES).then((r) => r.json()).then((j) => { const u = j?.tiles?.[0]; if (!/^https:\/\/tiles\.openfreemap\.org\//.test(u ?? '')) throw new Error('no map'); return u as string; }).catch((e) => { address = null; throw e; }));
export interface Stamp { view: StampView; map: StampMap }
const kept = new Map<string, Stamp>(), asking = new Map<string, Promise<Stamp | null>>();
const keyOf = (v: StampView, s: MapSize) => `stamp:v1:${v.z}:${v.x.toFixed(3)}:${v.y.toFixed(3)}:${v.w.toFixed(3)}${s === STAMP ? '' : `:${s.w}x${s.h}`}`;

/** The map round a place, kept on the phone afterwards. Null with no reception: the stamp is drawn instead. */
export function stampMap(points: LonLat[], size: MapSize = STAMP): Promise<Stamp | null> {
  return mapOf(stampView(points, size), size);
}
/** The same for a window somebody else has worked out (core/tripCard.ts). */
export function mapOf(view: StampView, size: MapSize): Promise<Stamp | null> {
  const key = keyOf(view, size), had = kept.get(key);
  if (had) return Promise.resolve(had);
  let p = asking.get(key);
  if (!p) { p = read(view, key, size).finally(() => asking.delete(key)); asking.set(key, p); }
  return p;
}
async function read(view: StampView, key: string, size: MapSize): Promise<Stamp | null> {
  const keep = (map: StampMap) => { const s = { view, map }; if (kept.size > 60) kept.delete(kept.keys().next().value!); kept.set(key, s); return s; };
  const had = await kvGet<StampMap | null>(key, null).catch(() => null);
  if (had) return keep(had);
  try {
    const at = await squaresAt();
    const map = joinMaps(await Promise.all(stampTiles(view).map(async ([x, y]) => {
      const n = 2 ** view.z, r = await inTime(at.replace('{z}', String(view.z)).replace('{x}', String(((x % n) + n) % n)).replace('{y}', String(y)));
      return drawTile(new Uint8Array(await r.arrayBuffer()), [x, y], view, size);
    })));
    kvSet(key, map).catch(() => {});
    return keep(map);
  } catch { address = null; return null; }
}
/** The map for a card on the screen, when it comes: at once if it was seen before. Null for `size` waits: a card's back isn't fetched until it is turned. */
export function useStamp(s: Spot | null | undefined, size: MapSize = STAMP): Stamp | null {
  const key = s ? keyOf(stampView(s.at, size), size) : null;
  const [got, setGot] = useState<{ key: string; stamp: Stamp | null } | null>(null);
  useEffect(() => {
    if (!s || !key || kept.has(key)) return;
    let on = true;
    stampMap(s.at, size).then((stamp) => { if (on) setGot({ key, stamp }); });
    return () => { on = false; };
  }, [key]);
  return key ? kept.get(key) ?? (got?.key === key ? got.stamp : null) : null;
}
