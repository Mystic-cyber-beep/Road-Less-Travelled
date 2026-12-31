import * as Location from 'expo-location';
import { LonLat, encodePolyline, haversine } from '../core/geo';
import { Pick } from '../core/unlit';
import { getDb, kvGet, kvSet } from '../data/db';
import { squareWays } from '../data/keenWeek';
import { bumpData, store } from '../state/store';
import { tilesAround } from './roadData';
import { look, unlitToday } from './unlit';

/**
 * Walkthrough builds only (tools/live-test/flows/26-unlit-road.yaml): made-up streets around a made-up spot, so there is
 * always a road to light up. `noonAt` puts it wherever it is the middle of the day, whenever the walkthrough runs.
 */
export const noonAt = (now: number): LonLat => {
  const h = (now / 3_600_000) % 24, lon = Math.max(-172, Math.min(172, (12 - h) * 15));
  return [Math.round(lon * 20) / 20 + 0.0202, -29.9798]; // on a street, in the middle of a road square
};
const note = () => kvGet<{ pick?: Pick }>('unlit', {});
/** Until the phone itself says it is standing there: Home asks for the last place known, which may be the one before. */
export async function standing(at: LonLat): Promise<void> {
  let said = 'the phone doesn’t say where it is';
  for (let i = 0; i < 20; i++) {
    const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High, mayShowUserSettingsDialog: false }).catch(() => null);
    if (p && haversine([p.coords.longitude, p.coords.latitude], at) < 200) { await kvSet('unlit', {}); return; } // nothing picked for the place before
    if (p) said = `the phone is somewhere else: ${Math.round(haversine([p.coords.longitude, p.coords.latitude], at) / 1000)} km away, as of ${Math.round((Date.now() - p.timestamp) / 1000)} s ago`;
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error(said);
}
export async function beginUnlit(here: LonLat): Promise<void> {
  const db = await getDb(), now = Date.now();
  for (const k of tilesAround(here, 5000)) { const [x, y] = k.split('_').map(Number); await db.runAsync('INSERT OR REPLACE INTO road_tiles (key, fetched_at, data) VALUES (?, ?, ?)', k, now, JSON.stringify(squareWays(x, y, 'Lantern Street'))); }
  await kvSet('unlit', {});
  bumpData();
}
/** The way to walk, a corner at a time: what the made-up walker is told. */
export async function unlitWay(): Promise<{ name: string; mode: string; metres: number; line: LonLat[] } | null> {
  const p = (await note()).pick;
  if (!p) return null;
  const line = p.line.filter((q, i, all) => !i || i === all.length - 1 || haversine(q, all[i - 1]) > 1);
  return { name: p.name, mode: p.mode, metres: p.meters, line: line.map(([a, b]) => [Math.round(a * 1e6) / 1e6, Math.round(b * 1e6) / 1e6]) };
}
/** What earlier parts recorded was yesterday, so the next trip begins an outing of its own (27-light-up.yaml). */
export async function allYesterday(): Promise<void> {
  const day = 86_400_000;
  await (await getDb()).runAsync('UPDATE journeys SET started_at = started_at - ?, ended_at = ended_at - ? WHERE ended_at > ?', day, day, Date.now() - day / 2);
  bumpData();
}
/** Another road, and a made-up walk down it that is a while being saved, then waits for its roads, and then is there. */
export async function lateRoads(here: LonLat, open: () => void, each = 20_000): Promise<void> {
  const db = await getDb(), wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  await kvSet('unlit', {});
  const u = await unlitToday(here);
  if (u.state !== 'dark') throw new Error(`no second road: ${u.state}`);
  await wait(3000); // opening the link makes the app look for trips still to do: this one isn't to be found by it
  const now = Date.now(), id = `practice-${now}`, set = (status: string, route: string | null) => db.runAsync('UPDATE journeys SET status = ?, route = ? WHERE id = ?', status, route, id).then(bumpData);
  await db.runAsync("INSERT INTO journeys (id, user_id, title, started_at, ended_at, status, role, activity, distance_m, updated_at, synced) VALUES (?, ?, 'Sample walk', ?, ?, 'processing', 'passenger', 'walk', ?, ?, 1)", id, store.get().me.id, now - 900_000, now, u.pick.meters, now);
  await look(here); bumpData(); open();
  await wait(each); await set('pending', JSON.stringify([encodePolyline(u.pick.line)]));
  await wait(each); await set('complete', JSON.stringify([encodePolyline(u.pick.line)]));
}
