import type { LonLat } from './geo';

/** What can be pressed instead of searching: the middle of the map, or, when the map is too far out for that to mean a place, where you are. */
export const spotRow = (map: { center: LonLat; zoom: number }, canFind: boolean): { row: 'map'; at: LonLat } | { row: 'here' } | null =>
  (map.zoom >= 8 ? { row: 'map', at: map.center } : canFind ? { row: 'here' } : null);
