type Box = [number, number, number, number];
export interface Gathered { bounds: Box; zoom: number; at: number }
/** Gathering every place in a wide view is slow, and while the map follows a trip it settles after every position. */
export const WIDE_ZOOM = 11.5, EVERY_MS = 15_000;

/**
 * Whether the places in view should be gathered again now the map has come to rest. Always, unless it is only following a
 * trip, zoomed well out, over much the same ground as a few seconds ago. `following`: it moved by itself, not by hand.
 */
export function gatherNow(last: Gathered | null, view: Gathered, following: boolean): boolean {
  if (!last || !following || view.zoom >= WIDE_ZOOM || view.at - last.at >= EVERY_MS || view.at < last.at) return true;
  if (Math.abs(view.zoom - last.zoom) > 0.2) return true;
  // moved by more than a tenth of the view: somewhere else, however it got there
  const [w, s, e, n] = last.bounds, off = (a: number, b: number, size: number) => Math.abs(a - b) > size / 10;
  return off(view.bounds[0], w, e - w) || off(view.bounds[1], s, n - s) || off(view.bounds[2], e, e - w) || off(view.bounds[3], n, n - s);
}
