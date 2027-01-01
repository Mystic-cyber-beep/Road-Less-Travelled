/**
 * When to give the map the next bit of the trail. The map cuts every line it is given into tiles on the side, and throws the answer
 * away if a newer line has come in meanwhile (MapLibre, geojson_tile.cpp). A phone slower at that than our steps would show nothing new
 * until we stopped. So the next waits until the last can have been drawn, told by the map's own frames. A phone that keeps up gets one every step, as ever.
 */
export interface Pace { /** the map finished a frame; `whole`: with nothing left to load */ frame: (now: number, whole: boolean) => void; /** may another be given? */ ready: (now: number) => boolean; given: (now: number) => void; /** the map is taking its time */ slow: () => boolean }
/** Two frames this soon after it was given: it keeps up. Three, or a second one with nothing left to load: it has drawn it. */
export const QUICK = 80;
/** If the map says nothing at all, it is given the next after this long anyway. */
export const AT_LAST = 3000;
export function trailPace(): Pace {
  let at = -Infinity, n = 0, drawn = true, slow = false;
  return {
    frame: (now, whole) => { n++; if (!drawn && (n >= 3 || (n === 2 && (whole || now - at <= QUICK)))) { drawn = true; slow = now - at > QUICK * 2; } },
    ready: (now) => drawn || now - at >= AT_LAST,
    given: (now) => { at = now; n = 0; drawn = false; },
    slow: () => slow,
  };
}
/** Where the trail ends on the map: where it should be by now, or where it was given last while that is still being drawn. `free`: paused, over, or gone back: never held. */
export function heldTip<K>(pace: Pace, last: { of: K; tip: number } | null, of: K, tip: number, free: boolean, now: number): { of: K; tip: number } {
  if (last && last.of === of && last.tip === tip) return last;
  if (!free && last && last.of === of && tip > last.tip && !pace.ready(now)) return last;
  pace.given(now);
  return { of, tip };
}
