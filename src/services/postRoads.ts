import type { Steps } from '../core/bySteps';
import { CUT, CommunityState, StoredPost } from '../core/communityPosts';
import { LonLat, lengthSteps, projectToSegment } from '../core/geo';
import { keptLine } from '../core/journeyDays';
import { TripRow, newRoad } from '../core/tripCard';
import { getDb } from '../data/db';
import { store } from '../state/store';
import { hideSecret } from './hideSecret';
import { breather, inSteps, yieldToUI } from './pauses';
import { cardRoad, tripCard } from './tripCard';

/**
 * Posts made before the way roads are cut was changed (core/hidden.ts) keep a road that gave away too much. Each is cut again from its own
 * trip. When the trip is gone, or can't be told for certain, the post stays and its road goes.
 */
const NEAR_M = 60;
const hasRoad = (p: StoredPost) => !!(p.card?.way?.length || p.card?.fresh?.length || p.route);
/** The made-up posts the app comes with are public roads, and stay. */
export const oldRoads = (s: CommunityState) => new Map(s.posts.filter((p) => !p.test && p.cut !== CUT && hasRoad(p)).map((p) => [p.id, p]));
/** A post as it is, with the road (and what is known of it) of another copy of it. */
export function withRoadOf(p: StoredPost, from: StoredPost): StoredPost {
  const { route, trip, cut, ...rest } = p;
  return { ...rest, ...(from.route ? { route: from.route } : {}), ...(from.trip ? { trip: from.trip } : {}), ...(from.cut ? { cut: from.cut } : {}), ...(p.card ? { card: { ...p.card, way: from.card?.way ?? [], fresh: from.card?.fresh ?? [] } } : {}) };
}
const bare = (p: StoredPost, more: Partial<StoredPost> = {}): StoredPost => { const { route, ...rest } = p; return { ...rest, ...more, ...(p.card ? { card: { ...p.card, way: [], fresh: [] } } : {}) }; };
export const withoutRoad = (p: StoredPost) => bare(p);

interface Known { id: string; ended: number; figure: string | null; box: [number, number, number, number] }
/** Every finished trip, and the ground it covers: read once for all the posts, a hundred at a time. */
async function allTrips(): Promise<Known[]> {
  const db = await getDb(), out: Known[] = [];
  for (let from = ''; ;) {
    const rows: (TripRow & { id: string; route: string | null })[] = await db.getAllAsync("SELECT id, status, activity, purpose, distance_m, new_m, ended_at, route FROM journeys WHERE user_id = ? AND ended_at IS NOT NULL AND route IS NOT NULL AND id > ? ORDER BY id LIMIT 100", store.get().me.id, from);
    if (!rows.length) return out;
    from = rows[rows.length - 1].id;
    await inSteps('measuring a trip', (function* (): Steps<void> {
      for (const r of rows) { yield; const b: Known['box'] = [Infinity, Infinity, -Infinity, -Infinity]; for (const l of keptLine(r)) for (const [x, y] of l) { if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; } out.push({ id: r.id, ended: r.ended_at!, figure: newRoad(r), box: b }); }
    })());
  }
}
/** Older posts don't say which trip they are of: the one of theirs, finished before it was posted, that goes along all of the road and has the same figure. Two that do: it can't be told. */
async function tripOf(p: StoredPost, all: () => Promise<Known[]>): Promise<string | null> {
  const db = await getDb(), me = store.get().me.id;
  if (p.trip) return (await db.getFirstAsync<{ id: string }>('SELECT id FROM journeys WHERE id = ? AND user_id = ?', p.trip, me))?.id ?? null;
  const road = p.card?.way?.length ? p.card.way.flat() : p.route?.line ?? [], some = road.filter((_, i) => i % Math.ceil(road.length / 40) === 0);
  if (!some.length) return null;
  const y = NEAR_M / 111_000, x = y / Math.max(0.05, Math.cos((some[0][1] * Math.PI) / 180)) * 1.1, fits: string[] = [], pause = breather();
  for (const k of await all()) {
    await pause();
    if (k.ended > p.createdAt || (p.card?.figure && k.figure !== p.card.figure) || !some.every((q) => q[0] > k.box[0] - x && q[0] < k.box[2] + x && q[1] > k.box[1] - y && q[1] < k.box[3] + y)) continue;
    const r = await db.getFirstAsync<{ route: string | null }>('SELECT route FROM journeys WHERE id = ?', k.id), lines = keptLine({ route: r?.route ?? null });
    if (await inSteps('measuring a trip', (function* (): Steps<boolean> { for (const q of some) { yield; if (!lines.some((l) => l.some((b, i) => i > 0 && projectToSegment(q, l[i - 1], b).dist < NEAR_M))) return false; } return true; })())) { fits.push(k.id); if (fits.length > 1) return null; }
  }
  return fits[0] ?? null;
}

async function again(p: StoredPost, all: () => Promise<Known[]>): Promise<StoredPost> {
  const id = await tripOf(p, all), c = id ? (await yieldToUI(), await tripCard(id)) : null, line: LonLat[] | null = c ? cardRoad(c) : null;
  const { route } = p, long = route && line ? (await inSteps('measuring a trip', lengthSteps(line)))! : 0, out = bare(p, { ...(c ? { trip: c.id } : {}), cut: CUT });
  return { ...out, ...(p.card ? { card: { ...p.card, way: c && p.card.way?.length ? c.kept.way : [], fresh: c && p.card.fresh?.length ? c.kept.fresh : [] } } : {}),
    ...(route && line ? { route: { ...route, line, km: Math.round(long / 1000) } } : {}) };
}
/** Each in turn, given to `ready` as soon as it is done (false: stop). With this phone's number unreadable, or a trip that can't be read just now, nothing is: they stay without a road, and are tried again next time. */
export async function cutAgain(posts: StoredPost[], ready: (p: StoredPost) => Promise<boolean>): Promise<void> {
  if (!(await hideSecret().then(() => true, () => false))) return;
  let once: Promise<Known[]> | null = null; const all = () => (once ??= allTrips());
  for (const p of posts) { await yieldToUI(); const done = await again(p, all).catch(() => null); if (done && !(await ready(done))) return; }
}
