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

let saveTimer: ReturnType<typeof setTimeout> | null = null;
/** Remember the viewport (debounced) so the map reopens where it was left. */
export function rememberView() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => kvSet('mapView', { center: mapState.center, zoom: mapState.zoom }).catch(() => {}), 2000);
}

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
