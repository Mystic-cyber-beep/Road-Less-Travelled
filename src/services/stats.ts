import { ACHIEVEMENTS, OUTBACK_LAT, StatsSnapshot } from '../core/achievements';
import { ExploredPiece, roadKey } from '../core/explore';
import { LonLat, pointInGeometry } from '../core/geo';
import { getDb, kvGet, kvSet } from '../data/db';
import { sumDriveTime } from '../core/driveTime';
import { daysOut } from '../core/lifeMapped';
import { countOnce } from '../core/overlap';
import { news, store } from '../state/store';
import { Area } from './geocode';
import { overpassRequest } from './roadData';
import { overpassLengthQuery } from '../core/roads';

export interface ExploredRow {
  user_id: string;
  piece_id: string;
  way_id: number;
  seq: number;
  lon1: number;
  lat1: number;
  lon2: number;
  lat2: number;
  len: number;
  name: string | null;
  highway: string | null;
  unsealed: number;
  first_at: number;
  last_at: number;
  times: number;
}

export const rowToPiece = (r: ExploredRow): ExploredPiece => ({
  id: r.piece_id, wayId: r.way_id, seq: r.seq, a: [r.lon1, r.lat1], b: [r.lon2, r.lat2], len: r.len, name: r.name, highway: r.highway, unsealed: !!r.unsealed,
});

/** One road of somebody's: a name within its square of a fifth of a degree, or the way itself where it has none. The same as core/explore.ts `roadKey`. */
interface RoadSum { user_id: string; name: string | null; x: number; y: number; way_id: number; len: number; us: number }
const down = (c: string) => `CAST(${c} * 5 AS INTEGER) - (${c} * 5 < CAST(${c} * 5 AS INTEGER))`; // Math.floor: SQLite only cuts off
const sumKey = (r: RoadSum) => roadKey({ name: r.name, wayId: r.way_id, a: [(r.x + 0.5) / 5, (r.y + 0.5) / 5] });
/**
 * Their roads, already added up by the database, which works beside the app on a phone. Every piece of every road ever driven used to be read
 * and made into an object in one go, after each trip: the app stood still meanwhile, and longer the more somebody had driven.
 * `once`: a piece that several of them have counts once.
 */
async function roadSums(userIds: string[], once = false): Promise<RoadSum[]> {
  if (!userIds.length) return [];
  const db = await getDb(), who = `user_id IN (${userIds.map(() => '?').join(',')})`;
  // with MAX(user_id) SQLite takes the other columns from that same row
  const from = once ? `(SELECT MAX(user_id) AS user_id, piece_id, way_id, lon1, lat1, len, name, highway, unsealed FROM explored WHERE ${who} GROUP BY piece_id)` : `explored WHERE ${who}`;
  return db.getAllAsync<RoadSum>(
    `SELECT ${once ? "'' AS user_id" : 'user_id'}, name, ${down('lon1')} AS x, ${down('lat1')} AS y, way_id, SUM(len) AS len, SUM(CASE WHEN unsealed <> 0 OR highway = 'track' THEN len ELSE 0 END) AS us
     FROM ${from} GROUP BY ${once ? '' : 'user_id, '}name, x, y, CASE WHEN COALESCE(name, '') = '' THEN way_id END`, ...userIds);
}
const totalOf = (rows: RoadSum[]) => ({ uniqueKm: rows.reduce((m, r) => m + r.len, 0) / 1000, uniqueRoads: new Set(rows.map(sumKey)).size, unsealedKm: rows.reduce((m, r) => m + r.us, 0) / 1000 });

export async function exploredIdSet(userIds: string[]): Promise<Set<string>> {
  if (!userIds.length) return new Set();
  const db = await getDb();
  const rows = await db.getAllAsync<{ piece_id: string }>(`SELECT DISTINCT piece_id FROM explored WHERE user_id IN (${userIds.map(() => '?').join(',')})`, ...userIds);
  return new Set(rows.map((r) => r.piece_id));
}

/** How many pieces of each road (its two ends, "12-34") have been explored. Read a little at a time: all of a big history in one go (100,000 pieces) held the screen up. */
export async function exploredCounts(userIds: string[], rest: () => Promise<void>, more: () => boolean = () => true): Promise<Map<string, number> | null> {
  const db = await getDb(), n = new Map<string, number>(), ids = [...new Set(userIds)], PAGE = 4000, several = ids.length > 1;
  const had = new Set<string>();
  for (const [i, user] of ids.entries()) for (let after = ''; ;) {
    const rows = await db.getAllAsync<{ piece_id: string }>('SELECT piece_id FROM explored WHERE user_id = ? AND piece_id > ? ORDER BY piece_id LIMIT ?', user, after, PAGE);
    for (const { piece_id: id } of rows) {
      if (i && had.has(id)) continue; // theirs from before they signed in, and again since
      if (several && i < ids.length - 1) had.add(id);
      const k = id.slice(0, id.lastIndexOf('-')); n.set(k, (n.get(k) ?? 0) + 1);
    }
    await rest(); if (!more()) return null;
    if (rows.length < PAGE) break;
    after = rows[rows.length - 1].piece_id;
  }
  return n;
}

export interface PersonStats {
  userId: string;
  uniqueKm: number;
  uniqueRoads: number;
  unsealedKm: number;
  drivenKm: number;
  /** different days with a drive, the time driving, and when the first trip was (null: none yet) */
  driveDays: number;
  driveMs: number;
  since: number | null;
  journeys: number;
  places: number;
}

/**
 * All of somebody's new road, in metres: the one figure Home, the widgets, Journeys and the Passport say. It is what is lit for them on
 * the map, not their trips' own figures added up: when a trip is deleted, a road that another trip has too stays lit and stays theirs.
 * The same rule as for one
 * trip (core/newRoad.ts): what colouring credited beyond the drive itself is taken off, so it never comes to more than their trips. (Those are added up as they are, not
 * counted once where two were recorded at the same time: each lit its own roads.) Family's trips never come to this phone: theirs is
 * left as it is.
 */
export async function newRoadM(userId: string, lit?: number): Promise<number> {
  const db = await getDb(), litM = lit ?? (await db.getFirstAsync<{ m: number }>('SELECT COALESCE(SUM(len), 0) AS m FROM explored WHERE user_id = ?', userId))!.m;
  const j = await db.getFirstAsync<{ far: number; over: number }>("SELECT TOTAL(distance_m) AS far, TOTAL(MAX(0, new_m - distance_m)) AS over FROM journeys WHERE user_id = ? AND status <> 'recording' AND activity = 'drive'", userId);
  return Math.round(j?.far ? Math.min(Math.max(0, litM - j.over), j.far) : litM);
}

export async function personStats(userId: string): Promise<PersonStats> {
  const db = await getDb();
  const t = totalOf(await roadSums([userId]));
  // a trip recorded twice counts once
  const js = await db.getAllAsync<{ started_at: number; ended_at: number | null; distance_m: number; moving_ms: number | null; est_ms: number | null }>("SELECT started_at, ended_at, distance_m, moving_ms, est_ms FROM journeys WHERE user_id = ? AND status <> 'recording' AND activity = 'drive'", userId);
  const pl = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM place_visits WHERE user_id = ?', userId);
  const went = js.filter((j) => j.distance_m > 0);
  const first = await db.getFirstAsync<{ t: number | null }>("SELECT MIN(started_at) AS t FROM journeys WHERE user_id = ? AND status <> 'recording' AND distance_m > 0", userId);
  const drivenKm = countOnce(js, (r) => r.distance_m).total / 1000, uniqueKm = (await newRoadM(userId, t.uniqueKm * 1000)) / 1000;
  return { driveDays: daysOut(went), driveMs: sumDriveTime(went).movingMs, since: first?.t ?? null, userId, uniqueKm, uniqueRoads: t.uniqueRoads, unsealedKm: t.unsealedKm, drivenKm, journeys: js.length, places: pl?.n ?? 0 };
}

/** Combined family exploration: a road counts once however many of you have driven it. */
export async function familyStats(userIds: string[]) {
  const rows = await roadSums(userIds);
  const who = new Map<string, Set<string>>(), lit = new Map<string, number>();
  for (const r of rows) {
    lit.set(r.user_id, (lit.get(r.user_id) ?? 0) + r.len / 1000);
    const k = sumKey(r), s = who.get(k);
    if (s) s.add(r.user_id); else who.set(k, new Set([r.user_id]));
  }
  const t = totalOf(await roadSums(userIds, true));
  const sharedRoads = [...who.values()].filter((s) => s.size >= 2).length;
  // what is taken off one person's own figure is taken off here too, and together is never less than any one of them
  let off = 0, most = 0;
  for (const [id, km] of lit) { const own = (await newRoadM(id, km * 1000)) / 1000; off += km - own; most = Math.max(most, own); }
  return { ...t, uniqueKm: Math.max(most, t.uniqueKm - off), sharedRoads };
}

export async function snapshot(): Promise<StatsSnapshot> {
  const me = store.get().me;
  const db = await getDb();
  const ps = await personStats(me.id);
  const longest = await db.getFirstAsync<{ d: number }>("SELECT COALESCE(MAX(distance_m),0) AS d FROM journeys WHERE user_id = ? AND activity = 'drive'", me.id);
  const starts = await db.getAllAsync<{ started_at: number }>("SELECT started_at FROM journeys WHERE user_id = ? AND status = 'complete' AND distance_m > 500 AND activity = 'drive'", me.id);
  const night = starts.filter((s) => { const h = new Date(s.started_at).getHours(); return h >= 20 || h < 4; }).length;
  const early = starts.filter((s) => { const h = new Date(s.started_at).getHours(); return h >= 4 && h < 7; }).length;
  const states = await db.getFirstAsync<{ n: number }>('SELECT COUNT(DISTINCT state) AS n FROM place_visits WHERE user_id = ? AND state IS NOT NULL', me.id);
  const disc = await db.getFirstAsync<{ n: number; c: number }>('SELECT COUNT(*) AS n, COUNT(DISTINCT category) AS c FROM discoveries WHERE user_id = ? AND wish = 0', me.id);
  // Outback: explored roads in SA (lon 129–141) north of Port Augusta's latitude, or in the NT
  const outback = await db.getFirstAsync<{ x: number }>(
    'SELECT 1 AS x FROM explored WHERE user_id = ? AND ((lat1 > ? AND lon1 BETWEEN 129 AND 141) OR (lat1 > -26 AND lon1 BETWEEN 129 AND 138)) LIMIT 1',
    me.id, OUTBACK_LAT,
  );
  const members = store.get().members;
  const fam = members.length >= 2 ? await familyStats(members.filter((m) => m.sharing || m.userId === me.id).map((m) => m.userId)) : { sharedRoads: 0 };
  return {
    uniqueKm: ps.uniqueKm, drivenKm: ps.drivenKm, uniqueRoads: ps.uniqueRoads, unsealedKm: ps.unsealedKm, journeys: ps.journeys,
    longestJourneyKm: (longest?.d ?? 0) / 1000, nightJourneys: night, earlyJourneys: early, places: ps.places, states: states?.n ?? 0,
    discoveries: disc?.n ?? 0, discoveryCategories: disc?.c ?? 0, outback: !!outback, familyMembers: members.length, sharedRoads: fam.sharedRoads,
  };
}

/** Evaluate achievements; newly unlocked ones are remembered with their date and announced. */
export async function checkAchievements(announce = true): Promise<Record<string, number>> {
  const s = await snapshot();
  const key = `achievements:${store.get().me.id}`;
  const got = await kvGet<Record<string, number>>(key, {});
  const fresh: string[] = [];
  for (const a of ACHIEVEMENTS) {
    if (!got[a.id] && a.progress(s) >= 1) {
      got[a.id] = Date.now();
      fresh.push(a.title);
    }
  }
  if (fresh.length) {
    await kvSet(key, got);
    if (announce) setTimeout(() => news(`Achievement unlocked: ${fresh.join(', ')}`, 'trophy'), 3800);
  }
  return got;
}

/** Exploration percentage inside an area boundary (suburb, town, council, region or state). */
export async function areaExploration(area: Area, userIds: string[]): Promise<{ exploredKm: number; totalKm: number | null; percent: number | null }> {
  const db = await getDb();
  const [w, s, e, n] = area.bbox;
  if (!userIds.length) return { exploredKm: 0, totalKm: await areaTotalKm(area).catch(() => null), percent: null };
  const rows = await db.getAllAsync<ExploredRow>(
    `SELECT * FROM explored WHERE user_id IN (${userIds.map(() => '?').join(',')}) AND lat1 BETWEEN ? AND ? AND lon1 BETWEEN ? AND ?`,
    ...userIds, s, n, w, e,
  );
  const seen = new Set<string>();
  let m = 0;
  for (const r of rows) {
    if (seen.has(r.piece_id)) continue;
    const mid: LonLat = [(r.lon1 + r.lon2) / 2, (r.lat1 + r.lat2) / 2];
    if (pointInGeometry(mid, area.geometry as any)) {
      seen.add(r.piece_id);
      m += r.len;
    }
  }
  const totalKm = await areaTotalKm(area).catch(() => null);
  return { exploredKm: m / 1000, totalKm, percent: totalKm ? Math.min(100, (100 * m) / 1000 / totalKm) : null };
}

/** Total eligible road length in an OSM area, from Overpass (cached for 60 days). */
export async function areaTotalKm(area: Area): Promise<number> {
  const key = `areaTotal:${area.relationId}`;
  const cached = await kvGet<{ km: number; at: number } | null>(key, null);
  if (cached && Date.now() - cached.at < 60 * 24 * 3600 * 1000) return cached.km;
  const json = await overpassRequest(overpassLengthQuery(area.relationId), 300_000);
  const tags = json?.elements?.[0]?.tags;
  const km = Number(tags?.length ?? 0) / 1000;
  if (!km) throw new Error('No road data for this area');
  await kvSet(key, { km, at: Date.now() });
  return km;
}
