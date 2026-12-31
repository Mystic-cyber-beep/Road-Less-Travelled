import { AppState } from 'react-native';
import { LonLat, decodePolyline, haversine, simplify } from '../core/geo';
import { movingUntil } from '../core/moving';
import { softArea } from '../core/smallWalks';
import { Scene, around, flat } from '../core/unlit';
import { getDb } from '../data/db';
import { store } from '../state/store';
import { cachedTileKeys, loadNetwork, tilesAround, yieldToUI } from './roadData';
import { exploredIdSet } from './stats';

/**
 * A trip's own light-up, once it is over: the way they went, drawn from what is on this phone and shown only to them. It says
 * where they went, which is known as soon as it is saved; it says nothing about which roads were new.
 */
export interface TripLight { id: string; name: string; scene: Scene; meters: number; ms: number; steps: number | null }

/** What the map was showing when Finish was pressed, so the first showing needs nothing read again while the trip is being worked through. */
let just: { id: string; line: LonLat[]; walk: boolean } | null = null;

/** Where the recording has a hole it stays a hole: no line is drawn across it. */
function parts(line: LonLat[], walk: boolean): LonLat[][] {
  const out: LonLat[][] = [[]];
  line.forEach((p, i) => { if (i && haversine(line[i - 1], p) > (walk ? 150 : 600)) out.push([]); out[out.length - 1].push(p); });
  return out.filter((l) => l.length > 1);
}
const long = (l: LonLat[]) => l.reduce((m, p, i) => (i ? m + haversine(l[i - 1], p) : 0), 0);
/** Long enough to be a road on a picture. A few steps round a garden have a page of their own, which draws no exact path. */
export const canLight = (line: LonLat[], walk: boolean) => line.length > 3 && long(line) >= (walk ? 120 : 300) && !(walk && softArea(line));

/** Finish was pressed: should its light-up open? Only for somebody looking at the app, and never while the car is moving. */
export function lightNow(id: string, line: LonLat[], walk: boolean): boolean {
  const l = store.get().live;
  if (AppState.currentState !== 'active' || (!walk && Date.now() < movingUntil(l.fastAt, l.lastFixAt)) || !canLight(line, walk)) return false;
  just = { id, line, walk };
  return true;
}

export async function tripLight(id: string): Promise<TripLight | null> {
  const db = await getDb(), j = await db.getFirstAsync<{ title: string | null; activity: string | null; route: string | null; distance_m: number; started_at: number; ended_at: number | null; steps: number | null }>(
    'SELECT title, activity, route, distance_m, started_at, ended_at, steps FROM journeys WHERE id = ? AND user_id = ?', id, store.get().me.id);
  if (!j?.ended_at) return null;
  const walk = j.activity === 'walk';
  let lines: LonLat[][] = [];
  try { lines = j.route ? (JSON.parse(j.route) as string[]).map((e) => decodePolyline(e)).filter((l) => l.length > 1) : []; } catch {}
  if (!lines.length && just?.id === id) lines = parts(just.line, walk);
  if (!lines.length || !canLight(lines.flat(), walk)) return null;
  let tol = walk ? 3 : 6, thin = lines.map((l) => simplify(l, tol));
  while (thin.reduce((n, l) => n + l.length, 0) > 80 && tol < 5000) { tol *= 1.6; thin = lines.map((l) => simplify(l, tol)); }
  const here = thin[0][0], runs = thin.map((l) => l.map((p) => flat(here, p))), scene: Scene = { mode: walk ? 'walk' : 'drive', here, road: [], dim: [], lit: [], runs };
  const meters = j.distance_m > 0 ? j.distance_m : lines.reduce((m, l) => m + long(l), 0);
  return { id, name: j.title?.trim() || (walk ? 'Your walk' : 'Your drive'), scene, meters, ms: j.ended_at - j.started_at, steps: j.steps };
}
/** The streets round about, faintly, if it was a small enough trip and this phone has them. Afterwards: the picture doesn't wait. */
export async function streetsRound(x: TripLight): Promise<Scene | null> {
  const pts = x.scene.runs!.flat(), xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  if (Math.max(w, h) > 6000) return null;
  const mid: LonLat = [x.scene.here[0] + ((Math.max(...xs) + Math.min(...xs)) / 2) / (111_320 * Math.cos((x.scene.here[1] * Math.PI) / 180)), x.scene.here[1] + (Math.max(...ys) + Math.min(...ys)) / 2 / 110_900];
  const keys = tilesAround(mid, Math.max(w, h) / 2 + 300), have = [...(await cachedTileKeys(keys))];
  if (!have.length || have.length > 6) return null;
  const net = await loadNetwork(have); await yieldToUI();
  return { ...x.scene, ...around(net, x.scene, await exploredIdSet([store.get().me.id])) };
}
