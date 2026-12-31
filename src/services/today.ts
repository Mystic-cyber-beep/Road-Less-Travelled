import { LonLat, decodePolyline } from '../core/geo';
import { Media } from '../core/tripStory';
import { LifeRow, LifeStop, joinPieces, stoppedAt } from '../core/today';
import { getDb } from '../data/db';
import { store } from '../state/store';
import { isPhotosCard, loadOuting } from './tripStories';

/** Reading for the Today page. Nothing here writes, asks for GPS or uses the internet. */
export async function loadLifeRows(): Promise<LifeRow[]> {
  return (await getDb()).getAllAsync<LifeRow>('SELECT id, started_at, ended_at, status, distance_m, new_m, purpose, places, activity, steps, moving_ms, title, role, photos FROM journeys WHERE user_id = ? ORDER BY started_at DESC', store.get().me.id);
}

export interface LifeRoute { id: string; at: number; walk: boolean; work: boolean; lines: LonLat[][] }
const drawn = new Map<string, LonLat[][]>(); // decoded once per saved route
/** Every finished journey's own line, for the map so far. */
export async function loadLifeRoutes(): Promise<LifeRoute[]> {
  const rows = await (await getDb()).getAllAsync<{ id: string; started_at: number; activity: string | null; purpose: string | null; route: string | null }>(
    "SELECT id, started_at, activity, purpose, route FROM journeys WHERE user_id = ? AND ended_at IS NOT NULL AND status NOT IN ('recording', 'paused') AND route IS NOT NULL ORDER BY started_at", store.get().me.id);
  const keep = new Set<string>(), out: LifeRoute[] = [];
  for (const [i, r] of rows.entries()) {
    const key = `${r.id}:${r.route!.length}`;
    keep.add(key);
    let lines = drawn.get(key);
    if (!lines) {
      try { lines = (JSON.parse(r.route!) as string[]).map((e) => decodePolyline(e)).filter((l) => l.length > 1); } catch { lines = []; }
      drawn.set(key, lines);
      if (i % 200 === 199) await new Promise((ok) => setTimeout(ok, 0)); // a long history: let the screen breathe
    }
    if (lines.length) out.push({ id: r.id, at: r.started_at, walk: r.activity === 'walk', work: r.purpose === 'work', lines });
  }
  for (const k of drawn.keys()) if (!keep.has(k)) drawn.delete(k);
  return out;
}

/** Roads first travelled in this stretch, or null when there are too many to pick out one by one. */
export async function loadNewRoads(start: number, end: number, work: boolean, most = 20_000): Promise<LonLat[][] | null> {
  const rows = await (await getDb()).getAllAsync<{ lon1: number; lat1: number; lon2: number; lat2: number }>(
    `SELECT e.lon1, e.lat1, e.lon2, e.lat2 FROM explored e LEFT JOIN journeys j ON j.id = e.first_journey
     WHERE e.user_id = ? AND e.first_at >= ? AND e.first_at < ? AND (? OR COALESCE(j.purpose, '') != 'work') LIMIT ?`, store.get().me.id, start, end, work ? 1 : 0, most + 1);
  return rows.length > most ? null : joinPieces(rows.map((r) => [[r.lon1, r.lat1], [r.lon2, r.lat2]]));
}

export interface LifeDay {
  tracks: { walk: boolean; journeyId: string; pts: { t: number; p: LonLat }[]; lines: LonLat[][] }[];
  stops: LifeStop[];
  photos: (Omit<Media, 'uri'> & { uri: string | null; at: LonLat | null })[];
}
/** One day exactly as its replay will show it: same lines, stops and photos, Work left out unless asked. */
export async function loadLifeDay(start: number, end: number, work: boolean): Promise<LifeDay> {
  const { timelineSteps } = require('../core/tripStory') as typeof import('../core/tripStory'), { inSteps } = require('./pauses') as typeof import('./pauses');
  const story = await loadOuting({ day: start }, work);
  if (!story) return { tracks: [], stops: [], photos: [] };
  const tl = (await inSteps('measuring a trip', timelineSteps(story.legs, story.stops, { legs: true })))!;
  const tracks: LifeDay['tracks'] = story.legs.map((leg) => {
    const moves = tl.items.filter((i): i is Extract<typeof i, { kind: 'move' }> => i.kind === 'move' && i.leg.id === leg.id);
    return { walk: leg.mode === 'walk', journeyId: leg.journeyId!, lines: moves.map((m) => m.pts.map((x) => x.p)), pts: moves.flatMap((m) => m.pts.flatMap((x) => (x.t == null ? [] : [{ t: x.t, p: x.p }]))) };
  });
  const ids = story.legs.map((l) => l.journeyId!);
  const places = ids.length ? await (await getDb()).getAllAsync<{ name: string | null; at: number; lat: number | null; lon: number | null; journey_id: string }>(
    `SELECT name, at, lat, lon, journey_id FROM place_stops WHERE user_id = ? AND journey_id IN (${ids.map(() => '?').join(',')}) ORDER BY at`, store.get().me.id, ...ids) : [];
  const real = story.stops.filter((s) => !s.hidden && !isPhotosCard(s) && (!s.parked || s.kept));
  return {
    tracks,
    stops: stoppedAt(real.map((s) => ({ at: s.start ?? start, end: s.end, name: s.name, lonlat: s.lonlat, journeyId: s.journeyId ?? null })),
      places.map((p) => ({ name: p.name, at: p.at, lonlat: p.lat != null && p.lon != null ? [p.lon, p.lat] as LonLat : null, journeyId: p.journey_id }))),
    photos: story.stops.filter((s) => !s.hidden).flatMap((s) => s.media.filter((m) => m.kind === 'photo').map((m) => ({ ...m, uri: typeof m.uri === 'string' ? m.uri : null, at: isPhotosCard(s) ? null : s.lonlat }))),
  };
}

/** How many photos these journeys carry, a photo kept in both places counted once. */
export async function countPhotos(js: LifeRow[]): Promise<number> {
  const { journeyStory } = require('./tripStories') as typeof import('./tripStories');
  const base = (u: string) => u.split('/').pop()!, all = new Set<string>(), ids = new Map(js.map((j) => [journeyStory(j.id), j.id]));
  for (const j of js) {
    try { for (const p of JSON.parse(j.photos || '[]') as { local?: string; remote?: string }[]) { const u = p.local ?? p.remote; if (u) all.add(`${j.id}:${base(u)}`); } } catch { /* an unreadable list has nothing to count */ }
  }
  // the table is made the first time a story is used
  const rows = await (await getDb()).getAllAsync<{ board_id: string; file: string }>("SELECT board_id, file FROM trip_media WHERE kind != 'video'").catch(() => []);
  for (const r of rows) { const id = ids.get(r.board_id); if (id) all.add(`${id}:${base(r.file)}`); }
  return all.size;
}
