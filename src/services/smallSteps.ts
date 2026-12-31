import { Circle, circleSteps } from '../core/circle';
import { FirstKind, Moment, PastTrip, Said, FIRSTS, momentNow } from '../core/firsts';
import { LonLat, bearing, bearingDiff, decodePolyline, haversine, lerp, projectToSegment } from '../core/geo';
import type { RoadNetwork } from '../core/roads';
import { Area, WalkSpot, softArea } from '../core/smallWalks';
import { WalkFix, walkPoints } from '../core/walk';
import { OWN, getDb, kvGet, kvSet } from '../data/db';
import { bumpData, store } from '../state/store';
import { inSteps } from './pauses';

/**
 * Small steps: tiny walks close up, first times, and "your circle". All of it is worked out on this phone
 * from the person's own journeys. Nothing here is uploaded, put in a backup or shown to family; what has been
 * said is kept in one small note on the phone (`smallSteps`), which goes when the person's data does.
 */
const KEY = 'smallSteps';
interface Note { off?: boolean; said?: Said[]; /** the streets each walk took; null: the phone had no road map there */ streets?: Record<string, string[] | null> }
const read = () => kvGet<Note>(KEY, {});
let saving: Promise<unknown> = Promise.resolve();
/** One change at a time, each from what the one before it left. */
const change = (f: (n: Note) => Note) => (saving = saving.catch(() => {}).then(async () => kvSet(KEY, f(await read()))));

const lines = (route: string | null): LonLat[][] => { try { return route ? (JSON.parse(route) as string[]).map((e) => decodePolyline(e)) : []; } catch { return []; } };

interface Row { id: string; started_at: number; ended_at: number | null; distance_m: number; steps: number | null; activity: string; route: string | null; purpose: string | null }
/** Finished journeys, oldest first. Work is left out: it isn't anyone's adventure. */
async function finished(): Promise<PastTrip[]> {
  const rows = await (await getDb()).getAllAsync<Row>("SELECT id, started_at, ended_at, distance_m, steps, activity, route, purpose FROM journeys WHERE user_id = ? AND status IN ('complete', 'pending') ORDER BY started_at", store.get().me.id);
  return rows.filter((r) => r.purpose !== 'work').map((r) => ({ id: r.id, walk: r.activity === 'walk', start: r.started_at, end: r.ended_at ?? r.started_at, meters: r.distance_m, steps: r.steps, line: lines(r.route).flat() }));
}

// ───────────────────────────────────────────── first times

export const firstsOn = async () => !(await read()).off;
export const setFirsts = (on: boolean) => change((n) => ({ ...n, off: !on })).then(bumpData);

/** The one quiet moment to show, if there is one. */
export async function firstMoment(now = Date.now()): Promise<{ moment: Moment; trip: PastTrip } | null> {
  if (store.get().recording) return null;
  const note = await read();
  if (note.off) return null;
  // nothing finished lately is the usual case, and costs one small question
  const any = await (await getDb()).getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM journeys WHERE user_id = ? AND ended_at >= ? AND status IN ('complete', 'pending')", store.get().me.id, now - FIRSTS.recent);
  if (!any?.n) return null;
  const trips = await finished(), last = [...trips].reverse().find((t) => t.walk && now - t.end <= FIRSTS.recent);
  if (last) last.street = await newStreet(last, trips).catch(() => null);
  const moment = momentNow(trips, note.said ?? [], now);
  return moment ? { moment, trip: trips.find((t) => t.id === moment.id)! } : null;
}
const say = (m: Moment, closed: boolean, now: number) => change((n) => {
  const old = n.said?.find((s) => s.id === m.id);
  return { ...n, said: [...(n.said ?? []).filter((s) => s.id !== m.id), { kind: m.kind, id: m.id, shownAt: old?.shownAt ?? now, ...(closed || old?.closed ? { closed: true } : {}) }].slice(-60) };
});
export const momentShown = (m: Moment, now = Date.now()) => say(m, false, now);
export const closeMoment = (m: Moment, now = Date.now()) => say(m, true, now);

/** Named streets a walk went along (not just across): 50 m or more beside one, going its way. */
export function streetsAlong(line: LonLat[], net: RoadNetwork): string[] {
  const m = new Map<string, number>();
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], d = haversine(a, b), n = Math.max(1, Math.ceil(d / 10)), way = bearing(a, b);
    for (let k = 0; k < n; k++) {
      const p = lerp(a, b, (k + 0.5) / n), names = new Map<string, number>();
      for (const j of net.near(p, 20)) {
        const q = net.pieces[j];
        if (!q.name) continue;
        const off = bearingDiff(q.bearing, way), dist = projectToSegment(p, q.a, q.b).dist;
        if (dist <= 18 && Math.min(off, 180 - off) <= 30) names.set(q.name, Math.min(dist, names.get(q.name) ?? Infinity));
      }
      const best = [...names].sort((x, y) => x[1] - y[1])[0];
      if (best) m.set(best[0], (m.get(best[0]) ?? 0) + d / n);
    }
  }
  return [...m].filter(([, d]) => d >= 50).sort((x, y) => y[1] - x[1]).map(([s]) => s);
}

/** A street this walk was the first to take. Uses only road maps already on the phone: nothing is asked for. */
async function newStreet(trip: PastTrip, trips: PastTrip[]): Promise<string | null> {
  const walks = trips.filter((t) => t.walk && t.line.length > 1 && t.start <= trip.start && !softArea(t.line)), known = { ...((await read()).streets ?? {}) };
  const near = walks.filter((t) => t.line.some((p, i) => i % 5 === 0 && haversine(p, trip.line[0]) < 5000));
  if (!near.some((t) => t.id === trip.id)) return null;
  const { cachedTileKeys, loadNetwork, tilesAlongTrack } = require('./roadData') as typeof import('./roadData');
  let changed = false;
  for (const t of near) {
    if (known[t.id]) continue;
    const keys = tilesAlongTrack(t.line, 30), have = await cachedTileKeys(keys);
    const was = known[t.id];
    known[t.id] = keys.every((k) => have.has(k)) ? streetsAlong(t.line, await loadNetwork(keys)) : null;
    changed ||= was !== known[t.id];
  }
  if (changed) { const ids = new Set(trips.map((t) => t.id)); await change((n) => ({ ...n, streets: Object.fromEntries(Object.entries(known).filter(([id]) => ids.has(id))) })); }
  const before = near.filter((t) => t.id !== trip.id);
  if (before.some((t) => !known[t.id])) return null; // an earlier walk may have been along it: say nothing
  return known[trip.id]?.find((s) => !before.some((t) => known[t.id]!.includes(s))) ?? null;
}

// ───────────────────────────────────────────── one walk, close up

export interface CloseUp { id: string; start: number; end: number; steps: number | null; meters: number; pts: WalkSpot[]; area: Area | null }
export async function closeUp(id: string): Promise<CloseUp | null> {
  const db = await getDb(), j = await db.getFirstAsync<Row>("SELECT id, started_at, ended_at, distance_m, steps, activity, route, purpose FROM journeys WHERE id = ? AND activity = 'walk' AND user_id IN (?, 'local')", id, store.get().me.id);
  if (!j) return null;
  const end = j.ended_at ?? j.started_at;
  const fixes = await db.getAllAsync<WalkFix>(`SELECT t, lat, lon, acc FROM points WHERE journey_id = ? AND t <= ? AND ${OWN} ORDER BY t`, id, end);
  const good = walkPoints(fixes);
  // after moving to a new phone only the drawn route is left, without its times
  const pts: WalkSpot[] = good.length > 1 ? good.map((p) => ({ p: [p.lon, p.lat], t: p.t })) : lines(j.route).flat().map((p) => ({ p, t: null }));
  return { id, start: j.started_at, end, steps: j.steps, meters: j.distance_m, pts, area: softArea(pts.map((x) => x.p)) };
}
/** Ten minutes or less, or never further than a garden: worth seeing close up. */
export const isSmall = (w: CloseUp) => !!w.pts.length && (!!w.area || w.end - w.start <= 10.5 * 60_000);

// ───────────────────────────────────────────── your circle

export interface Circles { walk: Circle; all: Circle | null; drives: boolean }
export async function circles(): Promise<Circles> {
  const trips = await finished(), drives = trips.some((t) => !t.walk && t.line.length > 1);
  return { walk: (await inSteps('measuring a trip', circleSteps(trips, 'walk')))!, all: drives ? await inSteps('measuring a trip', circleSteps(trips, 'all')) : null, drives };
}
export type { FirstKind };
