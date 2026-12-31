import { LonLat, decodePolyline, haversine } from '../core/geo';
import { writeList } from '../core/bigJson';
import { DEFAULT_MATCH, GpsPoint, matchSteps } from '../core/matcher';
import type { RoadNetwork } from '../core/roads';
import { OWN, getDb, inTransaction, kvGet, kvSet } from '../data/db';
import { waitingFor } from '../data/waitingDeletes';
import { bumpData, store } from '../state/store';
import { breather, inSteps } from './pauses';
import { PRIORITY, ensureTiles, loadNetwork, missingTiles, tilesAlongTrack } from './roadData';

/**
 * "Work my roads out again": lights the roads that this account's finished drives list and that aren't lit, as after a fault or an
 * older version that lost some. First from the backup, which has their real dates and counts; then trip by trip, oldest first, from
 * the trip's own list and the road map. It only ever adds: nothing is dimmed or removed, a trip keeps its distance, name and "new road",
 * and a road deleted here stays deleted. Each trip is one step in the database, so it can be stopped, or closed, and carried on. Never
 * while something is being recorded.
 */
const KEY = 'roads:left';
/** trips for which nothing more can be done, and how many roads were still unlit then */
type Left = Record<string, number>;
interface Trip { id: string; n: number }

const DELETED = `EXISTS (SELECT 1 FROM pending_deletes d WHERE d.kind = 'piece' AND d.id = jp.piece_id AND instr(d.owners, '|' || j.user_id || '|') > 0)`;
const unlit = (one = '') => `FROM journeys j JOIN journey_pieces jp ON jp.journey_id = j.id LEFT JOIN explored e ON e.user_id = j.user_id AND e.piece_id = jp.piece_id
  WHERE j.user_id = ? AND j.status = 'complete' AND COALESCE(j.activity, 'drive') <> 'walk' ${one} AND e.piece_id IS NULL AND NOT ${DELETED}`;

async function tripsMissing(me: string): Promise<Trip[]> {
  const left = await kvGet<Left>(KEY, {});
  const all = await (await getDb()).getAllAsync<Trip>(`SELECT j.id AS id, COUNT(*) AS n ${unlit()} GROUP BY j.id ORDER BY j.started_at`, me);
  return all.filter((t) => t.n > (left[t.id] ?? 0));
}
/** How many finished drives have roads that aren't lit and could be: with none, nothing about this is shown. */
export const drivesMissingRoads = async (): Promise<number> => (await tripsMissing(store.get().me.id)).length;

export interface Again {
  /** roads lit again, from the backup too */ roads: number;
  /** trips that wait for reception */ waiting: number;
  /** trips with roads that can't be found any more */ lost: number;
  stopped: null | 'asked' | 'recording' | 'account';
}
let running: Promise<Again> | null = null, asked = false;
/** After the trip it is at. */
export const stopRoadsAgain = () => { asked = true; };

export function workRoadsAgain(say: (words: string) => void = () => {}): Promise<Again> {
  asked = false;
  running ??= work(say).finally(() => { running = null; });
  return running;
}

async function work(say: (words: string) => void): Promise<Again> {
  const db = await getDb(), me = store.get().me.id;
  const lit = async () => (await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM explored WHERE user_id = ?', me))!.n;
  const stop = (): Again['stopped'] => (store.get().recording ? 'recording' : store.get().me.id !== me ? 'account' : asked ? 'asked' : null);
  const out: Again = { roads: 0, waiting: 0, lost: 0, stopped: stop() };
  if (out.stopped) return out;
  const before = await lit();
  say('Looking in your backup…');
  const { relightFromBackup } = require('./sync') as typeof import('./sync');
  // not reached, or not all of it: from the phone alone, and the next backup asks for everything first. It knows the real dates and counts, which mustn't be written over
  if (!(await relightFromBackup(() => !!stop()).catch(() => false))) await db.runAsync('DELETE FROM kv WHERE k = ?', `restored:${me}`);

  out.stopped = stop();
  let offline = false;
  const trips = await tripsMissing(me);
  for (const [i, t] of trips.entries()) {
    if ((out.stopped = stop())) break;
    say(`Looking at drive ${i + 1} of ${trips.length}…`);
    const r = await one(t.id, me, () => !!stop(), offline);
    if (r === 'waiting') { offline = true; out.waiting++; }
    else if (r === 'stopped') { out.stopped = stop(); break; }
    else if (r > 0) out.lost++;
  }
  out.roads = Math.max(0, (await lit()) - before);
  if (out.roads) {
    bumpData();
    require('./sync').requestBackup();
    require('./widgets').updateWidgetsSoon(2000, true);
  }
  return out;
}

/** One trip. How many of its roads stay unlit for good; or it waits for reception; or it was stopped, with nothing written. */
async function one(id: string, me: string, held: () => boolean, offline: boolean): Promise<number | 'waiting' | 'stopped'> {
  const db = await getDb();
  const missing = async () => (await db.getAllAsync<{ id: string }>(`SELECT jp.piece_id AS id ${unlit('AND j.id = ?')}`, me, id)).map((r) => r.id);
  const listed = await missing();
  if (!listed.length) return 0; // lit with an earlier trip
  const j = await db.getFirstAsync<{ route: string | null }>('SELECT route FROM journeys WHERE id = ?', id);
  const points = await db.getAllAsync<GpsPoint & { seg: number }>(`SELECT seg, t, lat, lon, acc, speed, heading FROM points WHERE journey_id = ? AND t <= COALESCE((SELECT ended_at FROM journeys WHERE id = journey_id), t) AND ${OWN} ORDER BY t`, id);
  const keys = tilesAlongTrack([...points.filter((p) => p.acc == null || p.acc <= DEFAULT_MATCH.maxAccuracy).map((p) => [p.lon, p.lat] as LonLat), ...line(j?.route ?? null)]).sort(); // in map order: in the order driven, they would show where it began
  if (offline ? (await missingTiles(keys)).length : (await ensureTiles(keys, undefined, 2, false, PRIORITY.normal)).length) return 'waiting';
  if (held()) return 'stopped';

  const net = await loadNetwork(keys), ids = new Set(listed.filter((x) => net.byId.has(x))), more = new Set<string>();
  // the map has changed there since, and doesn't know some by their old names: found again from where the trip went
  if (ids.size < listed.length && points.length) {
    for (const seg of new Set(points.map((p) => p.seg))) {
      const pts = points.filter((p) => p.seg === seg);
      for (let i = 0; i < pts.length; i += 400) {
        const r = await inSteps('matching a trip', matchSteps(net, pts.slice(Math.max(0, i - 1), i + 400)), held);
        if (!r || held()) return 'stopped';
        for (const x of r.explored.keys()) { ids.add(x); more.add(x); }
      }
    }
  }
  return (await light(id, me, await rowsOf(net, ids), await writeList([...more], breather()), held)) ? ((n) => remember(id, n))((await missing()).length) : 'stopped';
}

/** The trip's line, with something at least every 200 m: a long straight must not skip a square. */
function line(route: string | null): LonLat[] {
  const out: LonLat[] = [];
  let lines: string[] = [];
  try { lines = JSON.parse(route ?? '[]'); } catch {}
  for (const l of lines) {
    let from: LonLat | null = null;
    for (const p of decodePolyline(l)) {
      const n = from ? Math.ceil(haversine(from, p) / 200) : 1;
      for (let k = 1; k <= n; k++) out.push(from ? [from[0] + ((p[0] - from[0]) * k) / n, from[1] + ((p[1] - from[1]) * k) / n] : p);
      from = p;
    }
  }
  return out;
}

async function rowsOf(net: RoadNetwork, ids: Set<string>): Promise<string> {
  const rest = breather(), out: unknown[][] = [];
  for (const id of ids) {
    const p = net.pieces[net.byId.get(id)!];
    out.push([id, p.wayId, p.seq, p.a[0], p.a[1], p.b[0], p.b[1], p.len, p.name ?? null, p.highway, p.unsealed ? 1 : 0]);
    await rest();
  }
  return writeList(out, rest);
}

/**
 * Only what isn't lit, and isn't waiting to be deleted. Its dates and how often are those of the trips here that list it: too few if
 * older ones were deleted, and nobody can know. So they are marked (`guess`): sent, but never over what the backup knows itself. False: stopped, or the trip is gone, and nothing is written.
 */
async function light(id: string, me: string, roads: string, more: string, held: () => boolean): Promise<boolean> {
  const db = await getDb(), col = (i: number) => `json_extract(r.value, '$[${i}]')`;
  let done = false;
  await inTransaction(async () => {
    if (held() || !(await db.getFirstAsync('SELECT 1 AS yes FROM journeys WHERE id = ? AND user_id = ?', id, me))) return;
    const gone = JSON.stringify(await waitingFor(db, 'piece', me));
    // found under a new name: the trip lists it now, so that deleting the trip takes it back
    const named = await db.runAsync('INSERT OR IGNORE INTO journey_pieces (journey_id, piece_id) SELECT ?, value FROM json_each(?) WHERE value NOT IN (SELECT value FROM json_each(?))', id, more, gone);
    if (named.changes) await db.runAsync('UPDATE journeys SET synced = 0 WHERE id = ?', id);
    const of = (what: string) => `(SELECT ${what} FROM journey_pieces jp JOIN journeys j ON j.id = jp.journey_id WHERE jp.piece_id = ${col(0)} AND j.user_id = ?)`;
    await db.runAsync(
      `INSERT OR IGNORE INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, name, highway, unsealed, first_at, last_at, times, guess, first_journey, synced)
       SELECT ?, ${Array.from({ length: 11 }, (_, i) => col(i)).join(', ')}, ${of('MIN(j.started_at)')}, ${of('MAX(COALESCE(j.ended_at, j.started_at))')}, ${of('COUNT(*)')}, ${of('COUNT(*)')},
         (SELECT j.id FROM journey_pieces jp JOIN journeys j ON j.id = jp.journey_id WHERE jp.piece_id = ${col(0)} AND j.user_id = ? ORDER BY j.started_at LIMIT 1), 0
       FROM json_each(?) r WHERE ${col(0)} NOT IN (SELECT value FROM json_each(?)) AND EXISTS (SELECT 1 FROM journey_pieces jp WHERE jp.journey_id = ? AND jp.piece_id = ${col(0)})`,
      me, me, me, me, me, me, roads, gone, id);
    done = true;
  });
  return done;
}

async function remember(id: string, n: number): Promise<number> {
  if (n) await kvSet(KEY, { ...(await kvGet<Left>(KEY, {})), [id]: n });
  return n;
}
