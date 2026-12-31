import type { LonLat } from './geo';
import type { Place } from './places';

/** Something somebody asked to see on the map: it gets a pin with its name. `place`: what opens when the pin is pressed. */
export interface Spot { id: string; name: string; lonlat: LonLat; place?: Place }
/** What the map was asked to show, and when. With `place` its card is open under the map; with `title` (a board, an area) that is said at the top. */
export interface MapFocus { lonlat: LonLat; zoom?: number; at: number; spots: Spot[]; place: Place | null; title?: string }

export interface Edges { top: number; bottom: number; left: number; right: number }
/** The part of the screen nothing covers. A pin and its name stand above their spot, so there is room for them at the top; and there is always some map left. */
export function mapSpace(o: { width: number; height: number; top: number; bottom: number }): Edges {
  const side = Math.min(50, o.width * 0.12), least = Math.min(120, o.height * 0.3), over = Math.max(0, o.top + o.bottom + least - o.height);
  // more is covered than there is: what is at the top gives way first, down to a third of it
  const up = Math.min(over, o.top * 0.67);
  return { top: Math.round(o.top - up), bottom: Math.round(Math.max(0, o.bottom - (over - up))), left: side, right: side };
}
/** What to fit in that space: all of them, and never closer than `zoom`, which is how close one alone is shown. */
export function spotBounds(points: LonLat[], zoom: number, room: { w: number; h: number }): [number, number, number, number] {
  let [w, s, e, n] = [180, 90, -180, -90];
  for (const [x, y] of points) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
  const lat = (s + n) / 2, lon = (w + e) / 2, deg = 360 / (512 * 2 ** zoom), dx = (Math.max(1, room.w) * deg) / 2, dy = (Math.max(1, room.h) * deg * Math.cos((lat * Math.PI) / 180)) / 2;
  return [Math.min(w, lon - dx), Math.max(-85, Math.min(s, lat - dy)), Math.max(e, lon + dx), Math.min(85, Math.max(n, lat + dy))];
}
/** Whether the map is still where somebody asked it to be: until they touch it or ask for something else (`letGo`), nothing moves it by itself. */
export const stillShown = (spot: { at: number } | null, letGo: number): boolean => !!spot && letGo < spot.at;
