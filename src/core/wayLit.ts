import { LonLat, haversine } from './geo';

/**
 * The street lamps on the way from here to a place: each stands for one stretch of the way as the crow flies, nearest first.
 * A lamp is lit when they have been along a road in its own stretch, so a gap in the middle stays dark and nothing is made up.
 */
export interface Stretch { w: number; s: number; e: number; n: number }
const NEAR = 1500, WIDE = 12_000;
export function stretches(here: LonLat, to: LonLat, lamps: number): Stretch[] {
  const d = haversine(here, to), half = Math.min(WIDE, Math.max(NEAR, d / lamps / 2));
  return Array.from({ length: lamps }, (_, i) => {
    const f = (i + 0.5) / lamps, lon = here[0] + (to[0] - here[0]) * f, lat = here[1] + (to[1] - here[1]) * f;
    const dLat = half / 111_320, dLon = dLat / Math.max(0.05, Math.cos((lat * Math.PI) / 180));
    return { w: lon - dLon, s: lat - dLat, e: lon + dLon, n: lat + dLat };
  });
}
