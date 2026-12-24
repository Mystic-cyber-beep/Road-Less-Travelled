import { LonLat } from '../core/geo';
import { fitRadius } from '../core/miniMap';
import { store } from '../state/store';
import { getDb } from '../data/db';

/** Your explored roads around where you've been lately, for the Home map preview (read-only, quick). */
export interface HomeMapData {
  center: LonLat;
  radiusM: number;
  /** road segments in your colour (mine) and family members' colours */
  segs: { a: LonLat; b: LonLat; color: string; mine: boolean }[];
  here: LonLat | null;
}

export async function loadHomeMap(here: LonLat | null): Promise<HomeMapData | null> {
  const s = store.get();
  const db = await getDb();
  let center: LonLat | null = here;
  if (!center) {
    const p = await db.getFirstAsync<{ lon: number; lat: number }>(
      'SELECT p.lon, p.lat FROM points p JOIN journeys j ON j.id = p.journey_id WHERE j.user_id = ? ORDER BY p.t DESC LIMIT 1', s.me.id);
    if (p) center = [p.lon, p.lat];
  }
  if (!center) {
    const e = await db.getFirstAsync<{ lon1: number; lat1: number }>('SELECT lon1, lat1 FROM explored WHERE user_id = ? ORDER BY last_at DESC LIMIT 1', s.me.id);
    if (e) center = [e.lon1, e.lat1];
  }
  if (!center) return null;
  const dLat = 12_000 / 111_320;
  const dLon = dLat / Math.max(0.2, Math.cos((center[1] * Math.PI) / 180));
  const colors = new Map<string, string>([[s.me.id, s.me.color]]);
  for (const m of s.members) if (m.sharing) colors.set(m.userId, m.color);
  const ids = [...colors.keys()];
  const rows = await db.getAllAsync<{ user_id: string; lon1: number; lat1: number; lon2: number; lat2: number }>(
    `SELECT user_id, lon1, lat1, lon2, lat2 FROM explored
     WHERE lat1 BETWEEN ? AND ? AND lon1 BETWEEN ? AND ? AND user_id IN (${ids.map(() => '?').join(',')})
     LIMIT 8000`,
    center[1] - dLat, center[1] + dLat, center[0] - dLon, center[0] + dLon, ...ids,
  );
  const segs = rows.map((r) => ({ a: [r.lon1, r.lat1] as LonLat, b: [r.lon2, r.lat2] as LonLat, color: colors.get(r.user_id)!, mine: r.user_id === s.me.id }));
  const radiusM = Math.max(1200, fitRadius(center, segs.filter((x) => x.mine)) * 0.85);
  return { center, radiusM, segs, here };
}
