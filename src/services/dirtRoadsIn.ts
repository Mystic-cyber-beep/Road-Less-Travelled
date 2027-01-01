import { LonLat, haversine } from '../core/geo';
import { DIRT_ROADS, dirtLine } from '../data/dirtRoads';

/** A dirt road in an area. The shape is the one services/findRoads.ts gives (being built apart from this). */
export interface FoundRoad { id: string; name: string; lonlats: LonLat[]; km: number; dirtPct: number; /** one of ours, looked at road by road */ checked: boolean; /** how much of it they have never been on; null when that isn't known */ newPct: number | null }
export interface RoadAsk { center: LonLat; km: number; avoidDriven: boolean; signal?: AbortSignal }

/** The ones in the app, until the finder is here. */
async function ours({ center, km }: RoadAsk): Promise<FoundRoad[]> {
  return DIRT_ROADS.map((d): FoundRoad => ({ id: `scenic:${d.id}`, name: d.name, lonlats: dirtLine(`scenic:${d.id}`)!, km: d.km, dirtPct: d.dirt, checked: true, newPct: null }))
    .filter((r) => r.lonlats.some((p) => haversine(center, p) <= km * 1000));
}
/** The one line that joins them: `export { findDirtRoads } from './findRoads';` instead of this. */
export const findDirtRoads: (ask: RoadAsk) => Promise<FoundRoad[]> = ours;
