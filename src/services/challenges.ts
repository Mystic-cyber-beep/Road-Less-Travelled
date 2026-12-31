import { useEffect, useState } from 'react';
import { Activity, ChallengeSpec, NO_ACTIVITY, STARTERS, challengeDone, familyProgress } from '../core/challenges';
import { LonLat, haversine } from '../core/geo';
import { PlaceKind, PLACE_KINDS } from '../core/places';
import { effectivePurpose } from '../core/purpose';
import { getDb, uuid } from '../data/db';
import { bumpData, store, toast, useApp } from '../state/store';
import { placesNear } from './places';

export type ChallengeKind = 'starter' | 'custom' | 'family';
export interface Challenge {
  id: string; kind: ChallengeKind; spec: ChallengeSpec; started_at: number; ends_at: number | null;
  completed_at: number | null; ended: number; starter?: string;
}

const DAY = 86_400_000;
const CATEGORY_KIND: Record<string, PlaceKind> = { lookout: 'lookout', waterfall: 'waterfall', beach: 'beach', picnic: 'picnic', walk: 'reserve', camp: 'camp' };

export async function listChallenges(): Promise<Challenge[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<any>('SELECT * FROM challenges WHERE user_id = ? ORDER BY started_at DESC', store.get().me.id);
  return rows.map((r) => {
    const spec = JSON.parse(r.spec);
    return { ...r, spec, starter: spec.starter };
  });
}

export async function startChallenge(kind: ChallengeKind, spec: ChallengeSpec & { starter?: string }, now = Date.now()): Promise<string> {
  const db = await getDb();
  const id = uuid();
  await db.runAsync('INSERT INTO challenges (id, user_id, kind, spec, started_at, ends_at) VALUES (?, ?, ?, ?, ?, ?)',
    id, store.get().me.id, kind, JSON.stringify(spec), now, spec.days ? now + spec.days * DAY : null);
  bumpData();
  require('./widgets').updateWidgetsSoon();
  return id;
}

export const startStarter = (key: string, now?: number) => startChallenge('starter', { ...STARTERS[key], starter: key }, now);

export async function endChallenge(id: string) {
  const db = await getDb();
  await db.runAsync('UPDATE challenges SET ended = 1 WHERE id = ?', id);
  bumpData();
  require('./widgets').updateWidgetsSoon();
}

/** Everything you did since `since`, from your own records on this phone. */
export async function activitySince(since: number, until = Date.now() + DAY): Promise<Activity> {
  const me = store.get().me.id;
  const db = await getDb();
  const a: Activity = { ...NO_ACTIVITY, visits: {} };
  a.newRoadKm = ((await db.getFirstAsync<{ m: number }>('SELECT COALESCE(SUM(len), 0) AS m FROM explored WHERE user_id = ? AND first_at >= ? AND first_at < ?', me, since, until))!.m) / 1000;
  a.newStreets = (await db.getFirstAsync<{ n: number }>(
    `SELECT COUNT(DISTINCT name) AS n FROM explored WHERE user_id = ? AND first_at >= ? AND first_at < ? AND name IS NOT NULL AND name <> ''
     AND name NOT IN (SELECT name FROM explored WHERE user_id = ? AND first_at < ? AND name IS NOT NULL)`, me, since, until, me, since))!.n;

  // public places: stops at the end of a trip (or along a walk) and places you saved
  const stops = await db.getAllAsync<{ place_id: string; kind: PlaceKind }>(
    'SELECT DISTINCT place_id, kind FROM place_stops WHERE user_id = ? AND at >= ? AND at < ?', me, since, until);
  for (const s of stops) a.visits[s.kind] = (a.visits[s.kind] ?? 0) + 1;
  const saved = await db.getAllAsync<{ category: string; photos: string; lat: number; lon: number }>(
    'SELECT category, photos, lat, lon FROM discoveries WHERE user_id = ? AND wish = 0 AND visited_at >= ? AND visited_at < ? AND visited_at <= ?', me, since, until, Date.now() + DAY);
  const stopRows = await db.getAllAsync<{ kind: PlaceKind; lat: number; lon: number }>(
    'SELECT kind, lat, lon FROM place_stops WHERE user_id = ? AND at >= ? AND at < ? AND lat IS NOT NULL', me, since, until);
  const stopsNear = (d: { lat: number; lon: number }, k: PlaceKind) => stopRows.some((s) => s.kind === k && haversine([s.lon, s.lat], [d.lon, d.lat]) < 250);
  a.placesSaved = saved.length;
  a.placesWithPhoto = saved.filter((d) => d.photos && d.photos !== '[]').length;
  for (const d of saved) {
    const k = CATEGORY_KIND[d.category];
    // a saved place counts as a visit unless the same trip already counted it as a stop
    if (k && !(a.visits[k] && stopsNear(d, k))) a.visits[k] = (a.visits[k] ?? 0) + 1;
  }

  const js = await db.getAllAsync<{ activity: string; distance_m: number; new_m: number; purpose: string | null; places: string | null }>(
    "SELECT activity, distance_m, new_m, purpose, places FROM journeys WHERE user_id = ? AND status = 'complete' AND started_at >= ? AND started_at < ?", me, since, until);
  const before = await db.getAllAsync<{ places: string | null }>(
    "SELECT places FROM journeys WHERE user_id = ? AND status = 'complete' AND started_at < ?", me, since);
  const known = new Set(before.flatMap((r) => { try { return JSON.parse(r.places || '[]') as string[]; } catch { return []; } }));
  const fresh = new Set<string>();
  for (const j of js) {
    if (j.activity === 'walk') { a.walks++; a.walkKm += j.distance_m / 1000; }
    else if (effectivePurpose(j).purpose === 'adventure') a.adventureTrips++;
    try { for (const p of JSON.parse(j.places || '[]') as string[]) if (!known.has(p)) fresh.add(p); } catch {}
  }
  a.newTowns = fresh.size;
  return a;
}

/** After each trip: remember public places it stopped at, then check challenges. */
export async function afterTrip(journeyId: string, pts: LonLat[], notify: boolean) {
  const me = store.get().me.id;
  const db = await getDb();
  const j = await db.getFirstAsync<{ activity: string; ended_at: number | null; started_at: number }>('SELECT activity, ended_at, started_at FROM journeys WHERE id = ?', journeyId);
  if (!j || !pts.length) return checkChallenges(notify);
  const walk = j.activity === 'walk';
  // a drive "stops" where it ends; a walk passes places on the way
  const probe = walk ? pts.filter((_, i) => i % 8 === 0).concat([pts[pts.length - 1]]) : [pts[pts.length - 1]];
  const centre = probe[Math.floor(probe.length / 2)];
  const reach = Math.max(...probe.map((p) => haversine(p, centre))) / 1000 + 0.4;
  const near = await placesNear(centre, Math.min(reach, 8), undefined, 6).catch(() => []);
  const within = walk ? 80 : 300;
  for (const p of near) {
    if (!probe.some((q) => haversine(q, p.lonlat) <= within)) continue;
    await db.runAsync('INSERT OR IGNORE INTO place_stops (user_id, place_id, kind, name, at, journey_id, lat, lon) SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM journeys WHERE id = ?)', // it may be deleted while they are looked up
      me, p.id, p.kind, p.name ?? PLACE_KINDS[p.kind].label, j.ended_at ?? j.started_at, journeyId, p.lonlat[1], p.lonlat[0], journeyId);
  }
  await checkChallenges(notify);
  await (require('./outings') as typeof import('./outings')).checkOutings(notify).catch(() => {});
}

/** Mark challenges complete when their steps are all done; announce each once. */
export async function checkChallenges(notify = true): Promise<string[]> {
  const db = await getDb();
  const done: string[] = [];
  for (const c of await listChallenges()) {
    if (c.completed_at || c.ended || c.kind === 'family') continue;
    const a = await activitySince(c.started_at, c.ends_at ?? undefined);
    if (challengeDone(c.spec, a)) {
      await db.runAsync('UPDATE challenges SET completed_at = ? WHERE id = ?', Date.now(), c.id);
      done.push(c.spec.title);
    }
  }
  if (done.length) {
    bumpData();
    if (notify) toast(`Adventure complete: ${done[0]}! Stamp added to your Passport.`, 'ribbon');
  }
  return done;
}

/**
 * A family challenge: everyone's new road since it started, from what family already share
 * with you (just each person's total is shown, never routes). Members who stopped sharing drop out.
 */
export async function familyStandings(since: number, until?: number): Promise<{ userId: string; name: string; color: string; km: number }[]> {
  const db = await getDb();
  const me = store.get().me;
  const members = await db.getAllAsync<{ user_id: string; name: string; color: string }>('SELECT user_id, name, color FROM members WHERE sharing = 1');
  const people = [{ user_id: me.id, name: me.name || 'You', color: me.color }, ...members.filter((m) => m.user_id !== me.id)];
  const out = [];
  for (const p of people) {
    const r = await db.getFirstAsync<{ m: number }>('SELECT COALESCE(SUM(len), 0) AS m FROM explored WHERE user_id = ? AND first_at >= ? AND first_at < ?',
      p.user_id, since, until ?? Date.now() + DAY);
    out.push({ userId: p.user_id, name: p.user_id === me.id ? 'You' : p.name, color: p.color, km: r!.m / 1000 });
  }
  return out.sort((a, b) => b.km - a.km);
}

export { familyProgress };

export function useChallenges() {
  const version = useApp((s) => s.dataVersion);
  const [list, setList] = useState<(Challenge & { activity: Activity })[] | null>(null);
  useEffect(() => {
    (async () => {
      const cs = await listChallenges();
      const out = [];
      for (const c of cs) out.push({ ...c, activity: await activitySince(c.started_at, c.ends_at ?? undefined) });
      setList(out);
    })().catch(() => setList([]));
  }, [version]);
  return list;
}
