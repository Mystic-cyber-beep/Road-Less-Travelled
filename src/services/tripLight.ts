import { AppState } from 'react-native';
import { LonLat, decodePolyline, haversine, simplify } from '../core/geo';
import { movingUntil } from '../core/moving';
import { softArea } from '../core/smallWalks';
import { Scene, around, flat } from '../core/unlit';
import { TripRow, figureOf, mayShow, worthACard } from '../core/tripCard';
import { fmtKm } from '../core/units';
import { getDb, kvGet, kvSet } from '../data/db';
import { store } from '../state/store';
import { cachedTileKeys, loadNetwork, tilesAround, yieldToUI } from './roadData';
import { exploredIdSet } from './stats';

/**
 * A trip's own light-up, once it is over: the way they went, drawn from what is on this phone and shown only to them. It says
 * where they went, which is known as soon as it is saved; it says nothing about which roads were new.
 */
export interface TripLight { id: string; end: number; name: string; scene: Scene; /** the one line under it */ says: string; /** it could be a postcard */ card: boolean; /** its roads haven't been worked out yet, and why */ wait: 'saving' | 'reception' | null }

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

type Row = TripRow & { title: string | null; route: string | null; started_at: number; role: string | null; photos: string | null; error: string | null };
export async function tripLight(id: string): Promise<TripLight | null> {
  const db = await getDb(), me = store.get().me.id;
  const j = await db.getFirstAsync<Row>('SELECT status, activity, purpose, distance_m, new_m, ended_at, title, route, started_at, role, photos, error FROM journeys WHERE id = ? AND user_id = ?', id, me);
  if (!j?.ended_at) return null;
  const walk = j.activity === 'walk', lines = linesOf(id, j.route, walk);
  if (!lines.length || !canLight(lines.flat(), walk)) return null;
  let tol = walk ? 3 : 6, thin = lines.map((l) => simplify(l, tol));
  while (thin.reduce((n, l) => n + l.length, 0) > 80 && tol < 5000) { tol *= 1.6; thin = lines.map((l) => simplify(l, tol)); }
  const here = thin[0][0], runs = thin.map((l) => l.map((p) => flat(here, p))), scene: Scene = { mode: walk ? 'walk' : 'drive', here, road: [], dim: [], lit: [], runs };
  const ready = j.status === 'complete';
  const first = ready && !walk ? await db.getFirstAsync<{ n: number; at: number | null }>("SELECT COUNT(*) AS n, MIN(started_at) AS at FROM journeys WHERE user_id = ? AND status = 'complete' AND COALESCE(activity, 'drive') != 'walk' AND started_at < ?", me, j.started_at) : null;
  // the number the trip's page and its postcard have, from the same place (core/tripCard.ts)
  const says = figureOf(j, j.role === 'passenger', { drives: first?.n ?? 0, days: first?.at ? (j.started_at - first.at) / 86_400_000 : 0 });
  let photos = 0;
  try { photos = (JSON.parse(j.photos || '[]') as { local?: string }[]).filter((p) => p.local).length; } catch { /* none */ }
  return {
    id, end: j.ended_at, name: j.title?.trim() || (walk ? 'Your walk' : 'Your drive'), scene, card: worthACard(j, photos), wait: ready ? null : j.error ? 'reception' : 'saving',
    says: says ? `${says.figure} ${says.tail.replace('I’d', 'you’d')}.` : ready ? `${fmtKm(j.distance_m)}. Good to be out there.` : '',
  };
}
function linesOf(id: string, route: string | null, walk: boolean): LonLat[][] {
  let lines: LonLat[][] = [];
  try { lines = route ? (JSON.parse(route) as string[]).map((e) => decodePolyline(e)).filter((l) => l.length > 1) : []; } catch { /* as if there were none */ }
  return !lines.length && just?.id === id ? parts(just.line, walk) : lines;
}

// ───────────────────────────────────────────── once each

/** As components/PostcardOffer.tsx keeps it: the end of the last trip asked about. */
const POSTCARD_ASKED = 'postcard:asked';
const KEY = 'tripLight', FOR = 48 * 3600_000;
let saving: Promise<unknown> = Promise.resolve();
/**
 * The last trip, if its light-up hasn't been watched: one that saved itself, or whose roads came after the page was closed. Only
 * the last one, only for two days, and never a work trip: that isn't anyone's adventure.
 */
export async function lightDue(now = Date.now()): Promise<string | null> {
  if (store.get().recording) return null;
  const j = await (await getDb()).getFirstAsync<TripRow & { id: string; route: string | null }>("SELECT id, status, activity, purpose, distance_m, new_m, ended_at, route FROM journeys WHERE user_id = ? AND ended_at IS NOT NULL ORDER BY ended_at DESC LIMIT 1", store.get().me.id);
  if (!j || j.status !== 'complete' || now - j.ended_at! > FOR || j.ended_at! > now + 60_000 || !mayShow(j)) return null;
  if ((await kvGet<{ seen?: string[] }>(KEY, {})).seen?.includes(j.id)) return null;
  const walk = j.activity === 'walk', lines = linesOf(j.id, j.route, walk);
  return lines.length && canLight(lines.flat(), walk) ? j.id : null;
}
/** It has begun to play. Its page leads to the postcard, so that isn't asked about again on Home. */
export const lightSeen = (t: TripLight) => (saving = saving.catch(() => {}).then(async () => {
  const seen = (await kvGet<{ seen?: string[] }>(KEY, {})).seen ?? [];
  await kvSet(KEY, { seen: [...seen.filter((x) => x !== t.id), t.id].slice(-10) });
  await kvSet(POSTCARD_ASKED, Math.max(t.end, await kvGet<number>(POSTCARD_ASKED, 0)));
}));
/** Is there really something to put on its postcard, once its ends and their home are left out? Asked when the light-up is over: it reads other trips too. */
export async function hasPostcard(t: TripLight): Promise<boolean> {
  if (!t.card) return false;
  const c = await (require('./tripCard') as typeof import('./tripCard')).tripCard(t.id);
  return !!c && (c.way.length > 0 || c.photos.length > 0);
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
