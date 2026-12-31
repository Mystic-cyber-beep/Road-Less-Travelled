import { CUT, CommunityState, StoredPost } from '../core/communityPosts';
import type { Steps } from '../core/bySteps';
import { LonLat, lengthSteps, projectToSegment } from '../core/geo';
import { keptLine } from '../core/journeyDays';
import { newRoad, TripRow } from '../core/tripCard';
import { getDb } from '../data/db';
import { store } from '../state/store';
import { hideSecret } from './hideSecret';
import { inSteps } from './pauses';
import { cardRoad, tripCard } from './tripCard';

/**
 * Posts made before the way roads are cut was changed (core/hidden.ts) keep a road that gave away too much. Each is cut again from its own
 * trip. When the trip is gone, or can't be told for certain, the post stays and its road goes.
 */
const NEAR_M = 60;
const hasRoad = (p: StoredPost) => !!(p.card?.way?.length || p.card?.fresh?.length || p.route);

/** Older posts don't say which trip they are of: the one of theirs, finished before it was posted, that goes along all of the road and has the same figure. Two that do: it can't be told. */
async function tripOf(p: StoredPost): Promise<string | null> {
  const db = await getDb(), me = store.get().me.id;
  if (p.trip) return (await db.getFirstAsync<{ id: string }>('SELECT id FROM journeys WHERE id = ? AND user_id = ?', p.trip, me))?.id ?? null;
  const road = p.card?.way?.length ? p.card.way.flat() : p.route?.line ?? [], some = road.filter((_, i) => i % Math.ceil(road.length / 40) === 0);
  if (!some.length) return null;
  const rows = await db.getAllAsync<TripRow & { id: string; route: string | null }>("SELECT id, status, activity, purpose, distance_m, new_m, ended_at, route FROM journeys WHERE user_id = ? AND ended_at IS NOT NULL AND ended_at <= ? AND route IS NOT NULL", me, p.createdAt);
  const fits = (await inSteps('measuring a trip', (function* (): Steps<string[]> {
    const out: string[] = [];
    for (const r of rows) {
      yield;
      if (p.card?.figure && newRoad(r) !== p.card.figure) continue;
      const lines = keptLine(r);
      let all = true;
      for (const q of some) { yield; if (!lines.some((l) => l.some((b, i) => i > 0 && projectToSegment(q, l[i - 1], b).dist < NEAR_M))) { all = false; break; } }
      if (all) out.push(r.id);
    }
    return out;
  })()))!;
  return fits.length === 1 ? fits[0] : null;
}

async function again(p: StoredPost): Promise<StoredPost> {
  const id = await tripOf(p).catch(() => null), c = id ? await tripCard(id).catch(() => null) : null, line: LonLat[] | null = c ? cardRoad(c) : null;
  const { route, ...rest } = p, long = route && line ? (await inSteps('measuring a trip', lengthSteps(line)))! : 0;
  return { ...rest, ...(id && c ? { trip: id } : {}), cut: CUT,
    ...(p.card ? { card: { ...p.card, way: c && p.card.way?.length ? c.kept.way : [], fresh: c && p.card.fresh?.length ? c.kept.fresh : [] } } : {}),
    ...(route && line ? { route: { ...route, line, km: Math.round(long / 1000) } } : {}) };
}
/** The same state when there was nothing to do; `keep` is false when it is only for showing now, as this phone's number couldn't be read. The made-up posts the app comes with are public roads, and stay. */
export async function cutAgain(s: CommunityState): Promise<{ s: CommunityState; keep: boolean }> {
  if (!s.posts.some((p) => !p.test && p.cut !== CUT && hasRoad(p))) return { s, keep: false };
  const keep = await hideSecret().then(() => true, () => false);
  const posts: StoredPost[] = [];
  for (const p of s.posts) posts.push(p.test || p.cut === CUT || !hasRoad(p) ? p : await again(p));
  return { s: { ...s, posts }, keep };
}
