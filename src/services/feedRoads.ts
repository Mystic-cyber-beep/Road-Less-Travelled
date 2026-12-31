import type { FeedPost } from '../core/communityPosts';
import { LonLat } from '../core/geo';

/**
 * The real road (or path) a post is about: the route its author shared, or, for the test posts, the public one there
 * (src/data/feedRoads.json, made by tools/feed-roads.mjs from OpenStreetMap). Nothing is ever drawn from a guess: a
 * place with no known road has none.
 */
export interface FeedRoad {
  line: LonLat[]; km: number;
  /** 'drive' and 'walk' are the outing itself; 'in' is only the last stretch of road to the place */
  what: 'drive' | 'walk' | 'in';
  /** where on it the photo looks out */
  pin: LonLat;
}
const ROADS = require('../data/feedRoads.json') as Record<string, { km: number; line: LonLat[]; pin?: LonLat; walk?: boolean }>;

export function feedRoad(p: Pick<FeedPost, 'place' | 'route'>): FeedRoad | null {
  const known = ROADS[p.place.id], pin = known?.pin ?? p.place.lonlat;
  if (p.route && p.route.line.length > 1) return { line: p.route.line, km: p.route.km, what: 'drive', pin };
  return known ? { line: known.line, km: known.km, what: known.walk ? 'walk' : 'in', pin } : null;
}
/** A scenic drive's own line, where the real road is on the phone. */
export const driveLine = (id: string): LonLat[] | null => ROADS[id]?.line ?? null;
