import { useSyncExternalStore } from 'react';
import { LonLat } from '../core/geo';
import { kvSet } from '../data/db';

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

/** Does something once nothing has been said for `ms`. One timer however often it is told: the map says it has moved for every picture it draws. */
export function afterQuiet(ms: number, f: () => void): () => void {
  let last = 0, t: ReturnType<typeof setTimeout> | null = null;
  const look = () => { const left = last + ms - Date.now(); if (left > 0 && left <= ms) t = setTimeout(look, left); else { t = null; f(); } };
  return () => { last = Date.now(); t ??= setTimeout(look, ms); };
}
/** Remember the viewport (debounced) so the map reopens where it was left. */
export const rememberView = afterQuiet(2000, () => { kvSet('mapView', { center: mapState.center, zoom: mapState.zoom }).catch(() => {}); });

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
