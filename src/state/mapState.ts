import { useSyncExternalStore } from 'react';
import { LonLat } from '../core/geo';
import { getDb, kvGet, kvSet } from '../data/db';

/** Last map viewport, remembered across tab switches and used for "download this area". */
export const mapState: { center: LonLat; zoom: number; bounds: [number, number, number, number] | null; userPos: LonLat | null; bearing: number; pitch: number } = {
  // First run only: a world view until the first location fix. Afterwards the last view is restored.
  center: [10, 25],
  zoom: 1.2,
  bounds: null,
  userPos: null,
  bearing: 0,
  pitch: 0,
};

/** The map is close enough in to mean somewhere, and they aren't in what it shows. */
export function lookingAway(me: LonLat | null, { bounds: b, zoom }: Pick<typeof mapState, 'bounds' | 'zoom'>): boolean {
  return !!me && !!b && zoom >= 8 && (me[0] < b[0] || me[0] > b[2] || me[1] < b[1] || me[1] > b[3]);
}

/** Nobody's map: as on a new phone. */
export const forgetView = () => { Object.assign(mapState, { center: [10, 25], zoom: 1.2, bounds: null, userPos: null, bearing: 0, pitch: 0 }); };

/** Does something once nothing has been said for `ms`. One timer however often it is told: the map says it has moved for every picture it draws. */
export function afterQuiet(ms: number, f: () => void): () => void {
  let last = 0, t: ReturnType<typeof setTimeout> | null = null;
  const look = () => { const left = last + ms - Date.now(); if (left > 0 && left <= ms) t = setTimeout(look, left); else { t = null; f(); } };
  return () => { last = Date.now(); t ??= setTimeout(look, ms); };
}
/** Remember the viewport (debounced) so the map reopens where it was left. */
export const rememberView = afterQuiet(2000, () => { kvSet('mapView', { center: mapState.center, zoom: mapState.zoom }).catch(() => {}); });

/** Where the map opens: where it was left, else near this account's latest explored road. */
export async function openingView(user: string) {
  const view = await kvGet<{ center: [number, number]; zoom: number } | null>('mapView', null);
  if (view && view.zoom >= 5) { Object.assign(mapState, view); return; }
  // No saved view, or one zoomed out to a continent (+: newest first, not every road sorted).
  const last = await (await getDb()).getFirstAsync<{ lon1: number; lat1: number }>("SELECT lon1, lat1 FROM explored WHERE +user_id IN (?, 'local') ORDER BY last_at DESC LIMIT 1", user).catch(() => null);
  if (last) Object.assign(mapState, { center: [last.lon1, last.lat1], zoom: 10.5 });
}
/** The map has come to rest: for what is worked out from what it shows. */
const rests = new Set<() => void>();
export const onSettled = (f: () => void) => { rests.add(f); return () => { rests.delete(f); }; };
export const settled = () => rests.forEach((f) => f());
/** It has begun to move again: what was being worked out for where it stood is out of date. */
const moves = new Set<() => void>();
export const onMoving = (f: () => void) => { moves.add(f); return () => { moves.delete(f); }; };
export const moving = () => moves.forEach((f) => f());

/** How the map is being looked at, in coarse steps, for the markers standing on it. */
let eye = { zoom: 15, bearing: 0 };
const watchers = new Set<() => void>();
export function setEye(zoom: number, bearing: number) {
  const n = { zoom: Math.round(zoom), bearing: Math.round(bearing / 5) * 5 };
  if (n.zoom === eye.zoom && n.bearing === eye.bearing) return;
  eye = n;
  watchers.forEach((f) => f());
}
const getEye = () => eye;
export const useEye = () => useSyncExternalStore((f) => { watchers.add(f); return () => { watchers.delete(f); }; }, getEye, getEye);
