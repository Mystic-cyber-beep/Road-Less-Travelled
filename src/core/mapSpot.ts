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
  let [s, n] = [90, -90];
  for (const [, y] of points) { s = Math.min(s, y); n = Math.max(n, y); }
  // the world is round: the widest empty stretch is left out, even when that means crossing the date line (its far side then counts on past 180)
  const xs = points.map((p) => p[0]).sort((a, b) => a - b), last = xs.length - 1;
  let w = xs[0], e = xs[last], gap = w + 360 - e;
  for (let i = 0; i < last; i++) if (xs[i + 1] - xs[i] > gap) { gap = xs[i + 1] - xs[i]; w = xs[i + 1]; e = xs[i] + 360; }
  const lat = (s + n) / 2, lon = (w + e) / 2, deg = 360 / (512 * 2 ** zoom), dx = (Math.max(1, room.w) * deg) / 2, dy = (Math.max(1, room.h) * deg * Math.cos((lat * Math.PI) / 180)) / 2;
  return [Math.min(w, lon - dx), Math.max(-85, Math.min(s, lat - dy)), Math.max(e, lon + dx), Math.min(85, Math.max(n, lat + dy))];
}
/**
 * Who has the map. A place somebody asked to see has it until something else is asked for. There is one rule, kept by `movers`: a
 * movement somebody asked for (`go`) takes the map from the place for good; one the app makes by itself (`itself`) is dropped meanwhile.
 */
export interface MapHold { /** null: nothing is shown any more */ show(f: MapFocus | null): void; letGo(): void; /** still held where it was put */ shown(): boolean; spot(): MapFocus | null }
export function mapHold(): MapHold {
  let spot: MapFocus | null = null, held = false;
  return { show: (f) => { spot = f; held = !!f; }, letGo: () => { held = false; }, shown: () => held, spot: () => spot };
}
export interface Moves { flyTo(p: LonLat, zoom: number): void; fitTo(points: LonLat[], padding?: Edges, flat?: boolean): void }
export function movers(map: () => Moves | null, hold: MapHold): { go: Moves; itself: Moves } {
  return {
    go: { flyTo: (p, z) => { hold.letGo(); map()?.flyTo(p, z); }, fitTo: (x, e, flat) => { hold.letGo(); map()?.fitTo(x, e, flat); } },
    itself: { flyTo: (p, z) => { if (!hold.shown()) map()?.flyTo(p, z); }, fitTo: (x, e, flat) => { if (!hold.shown()) map()?.fitTo(x, e, flat); } },
  };
}
/** Whether an open card is about something that is being shown (a board's own pin was pressed), not something else. */
export const ownCard = (f: MapFocus, place: Place): boolean => f.spots.some((s) => s.id === place.id || s.place?.id === place.id);
/** Nobody comes back after hours to a map still showing last night's board. */
export const longAway = (left: number, back: number): boolean => back - left >= 3 * 3_600_000;
