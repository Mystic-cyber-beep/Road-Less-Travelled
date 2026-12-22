import { LonLat } from '../core/geo';
import { kvSet } from '../data/db';

/** Last map viewport, remembered across tab switches and used for "download this area". */
export const mapState: { center: LonLat; zoom: number; bounds: [number, number, number, number] | null; userPos: LonLat | null } = {
  // First run only: a world view until the first location fix. Afterwards the last view is restored.
  center: [10, 25],
  zoom: 1.2,
  bounds: null,
  userPos: null,
};

let saveTimer: ReturnType<typeof setTimeout> | null = null;
/** Remember the viewport (debounced) so the map reopens where it was left. */
export function rememberView() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => kvSet('mapView', { center: mapState.center, zoom: mapState.zoom }).catch(() => {}), 2000);
}
