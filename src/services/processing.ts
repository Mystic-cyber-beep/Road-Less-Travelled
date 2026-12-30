import { AppState } from 'react-native';
import { fmtKm } from '../theme';
import { LonLat, encodePolyline, haversine } from '../core/geo';
import { recordedLines } from '../core/recordedLines';
import { DEFAULT_MATCH, GpsPoint, drivenDistance, drivenPoints, matchTrack } from '../core/matcher';
import { OWN, getDb, inTransaction } from '../data/db';
import { bumpData, store, toast } from '../state/store';
import { PRIORITY, ensureTiles, loadNetwork, tilesAlongTrack } from './roadData';
import { during } from './diagnostics';
import { nearbyPlace } from './geocode';
import { checkAchievements } from './stats';
import { requestBackup } from './sync';
import { walkDistance, walkPoints } from '../core/walk';

/**
 * Turns a recorded journey into explored road pieces. Works fully offline when the road
 * tiles for the area are cached; otherwise the journey waits as 'pending' and is retried
 * automatically once there's reception.
 */
let running: Promise<void> | null = null;

const yieldUI = () => new Promise((r) => setTimeout(r, 0));

interface PointRow { seg: number; t: number; lat: number; lon: number; acc: number | null; speed: number | null; heading: number | null }

export async function processJourney(journeyId: string, opts: { quiet?: boolean } = {}): Promise<'complete' | 'pending' | 'empty'> {
  const db = await getDb();
  const j = await db.getFirstAsync<{ user_id: string; started_at: number; ended_at: number | null; activity: string | null }>('SELECT user_id, started_at, ended_at, activity FROM journeys WHERE id = ?', journeyId);
  if (!j) return 'empty';
  await require('./driveTimes').saveDriveTime(journeyId).catch(() => {});
  if (j.activity === 'walk') return processWalk(journeyId, j, opts);
  const rows = await db.getAllAsync<PointRow>(`SELECT seg, t, lat, lon, acc, speed, heading FROM points WHERE journey_id = ? AND t <= COALESCE((SELECT ended_at FROM journeys WHERE id = journey_id), t) AND ${OWN} ORDER BY t`, journeyId);
  const setMsg = (message: string) => store.set({ processing: { journeyId, message } });

  const segs = new Map<number, GpsPoint[]>();
  for (const r of rows) {
    let l = segs.get(r.seg);
    if (!l) segs.set(r.seg, (l = []));
    l.push({ lon: r.lon, lat: r.lat, t: r.t, acc: r.acc, speed: r.speed, heading: r.heading });
  }
  let distance = 0;
  const routes = recordedLines(rows, false, 4).map((l) => encodePolyline(l));
  for (const pts of segs.values()) {
    distance += drivenDistance(pts);
  }

  if (distance < 50) {
    await db.runAsync("UPDATE journeys SET status = 'complete', distance_m = ?, route = ?, title = COALESCE(title, 'Short trip'), updated_at = ?, synced = 0 WHERE id = ?", distance, JSON.stringify(routes), Date.now(), journeyId);
    store.set({ processing: null });
    bumpData();
    return 'empty';
  }

  // how far and where are known already: shown now, not as 0 km until the roads have been downloaded
  await db.runAsync('UPDATE journeys SET distance_m = ?, route = ?, updated_at = ? WHERE id = ?', distance, JSON.stringify(routes), Date.now(), journeyId);
  bumpData();
  setMsg('Loading road map…');
  // the same cleaned fixes: an old first fix must not name the journey or fetch roads elsewhere
  const all = [...segs.values()].flatMap((pts) => drivenPoints(pts)).filter((p) => p.acc == null || p.acc <= DEFAULT_MATCH.maxAccuracy).map((p) => [p.lon, p.lat] as LonLat);
  const keys = tilesAlongTrack(all).sort(); // in map order: asked for in the order driven, they would show where it began
  const failed = await ensureTiles(keys, (d, n) => setMsg(`Downloading roads ${d}/${n}…`), 2, false, PRIORITY.normal);
  if (failed.length) {
    await db.runAsync(
      "UPDATE journeys SET status = 'pending', distance_m = ?, route = ?, error = ?, updated_at = ? WHERE id = ?",
      distance, JSON.stringify(routes), 'Waiting for reception to download road data', Date.now(), journeyId,
    );
    store.set({ processing: null });
    if (!opts.quiet) toast('Journey saved. Roads will be coloured once you have reception.', 'cloud-offline');
    bumpData();
    return 'pending';
  }

  setMsg('Matching your drive to roads…');
  await yieldUI();
  const net = await loadNetwork(keys);
  const explored = new Map<string, number>();
  for (const pts of segs.values()) {
    // chunk long segments so the UI stays responsive; chunks overlap by one fix
    for (let i = 0; i < pts.length; i += 400) {
      const chunk = pts.slice(Math.max(0, i - 1), i + 400);
      const res = matchTrack(net, chunk);
      for (const [id, len] of res.explored) explored.set(id, Math.max(len, explored.get(id) ?? 0));
      await yieldUI();
    }
  }

  setMsg('Colouring explored roads…');
  const now = Date.now();
  const at = j.ended_at ?? now;
  let newM = 0, repeatM = 0;
  await inTransaction(async () => {
    for (const id of explored.keys()) {
      const p = net.pieces[net.byId.get(id)!];
      const existing = await db.getFirstAsync<{ first_journey: string | null }>('SELECT first_journey FROM explored WHERE user_id = ? AND piece_id = ?', j.user_id, id);
      const already = await db.getFirstAsync<{ x: number }>('SELECT 1 AS x FROM journey_pieces WHERE journey_id = ? AND piece_id = ?', journeyId, id);
      if (!existing) {
        await db.runAsync(
          `INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, name, highway, unsealed, first_at, last_at, times, first_journey, synced)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 0)`,
          j.user_id, id, p.wayId, p.seq, p.a[0], p.a[1], p.b[0], p.b[1], p.len, p.name ?? null, p.highway, p.unsealed ? 1 : 0, j.started_at, at, journeyId,
        );
        newM += p.len;
      } else if (existing.first_journey === journeyId) {
        newM += p.len; // re-processing the same journey
      } else {
        if (!already) await db.runAsync('UPDATE explored SET times = times + 1, last_at = MAX(last_at, ?), synced = 0 WHERE user_id = ? AND piece_id = ?', at, j.user_id, id);
        repeatM += p.len;
      }
      await db.runAsync('INSERT OR IGNORE INTO journey_pieces (journey_id, piece_id) VALUES (?, ?)', journeyId, id);
    }
  });

  // Name the journey after where it went (best effort, needs reception)
  setMsg('Naming your journey…');
  const places = await describePlaces(all, j.user_id, j.started_at);
  const title = makeTitle(j.started_at, places);
  await db.runAsync(
    "UPDATE journeys SET status = 'complete', distance_m = ?, new_m = ?, repeat_m = ?, route = ?, places = ?, title = COALESCE(title, ?), error = NULL, updated_at = ?, synced = 0 WHERE id = ?",
    distance, newM, repeatM, JSON.stringify(routes), JSON.stringify(places), title, Date.now(), journeyId,
  );
  store.set({ processing: null });
  bumpData();
  if (!opts.quiet) toast(newM > 0 ? `${fmtKm(newM, 1)} of new road explored!` : 'Journey saved — all familiar roads this time.', 'sparkles');
  await require('./challenges').afterTrip(journeyId, all.length ? [all[all.length - 1]] : [], !opts.quiet).catch(() => {});
  await checkAchievements(!opts.quiet);
  requestBackup();
  require('./widgets').updateWidgetsSoon(2000, true);
  return 'complete';
}

async function describePlaces(track: LonLat[], userId: string, at: number, record = true): Promise<string[]> {
  if (!track.length) return [];
  // sample: start, end and every ~8 km
  const samples: LonLat[] = [track[0]];
  let acc = 0;
  for (let i = 1; i < track.length; i++) {
    acc += haversine(track[i - 1], track[i]);
    if (acc > 8000) {
      samples.push(track[i]);
      acc = 0;
    }
  }
  samples.push(track[track.length - 1]);
  const limited = samples.length > 12 ? samples.filter((_, i) => i % Math.ceil(samples.length / 12) === 0 || i === samples.length - 1) : samples;
  const names: string[] = [];
  const db = await getDb();
  // asked in map order for the same reason, then named in the order they were passed
  const found = new Map<LonLat, Awaited<ReturnType<typeof nearbyPlace>>>();
  for (const p of [...limited].sort((a, b) => a[0] - b[0] || a[1] - b[1])) found.set(p, await nearbyPlace(p));
  for (const p of limited) {
    const r = found.get(p);
    if (!r?.place) continue;
    if (!names.includes(r.place)) names.push(r.place);
    if (record) await db.runAsync('INSERT OR IGNORE INTO place_visits (user_id, place, state, first_at) VALUES (?, ?, ?, ?)', userId, `${r.place}|${r.state ?? ''}`, r.state, at);
  }
  return names;
}

/**
 * A walk keeps its own route, distance and steps. It never colours roads or adds to your
 * driving totals, so walking a street doesn't make it "explored" for a drive.
 */
async function processWalk(journeyId: string, j: { user_id: string; started_at: number }, opts: { quiet?: boolean }): Promise<'complete' | 'empty'> {
  const db = await getDb();
  const rows = await db.getAllAsync<PointRow>(`SELECT seg, t, lat, lon, acc, speed, heading FROM points WHERE journey_id = ? AND t <= COALESCE((SELECT ended_at FROM journeys WHERE id = journey_id), t) AND ${OWN} ORDER BY t`, journeyId);
  const segs = new Map<number, PointRow[]>();
  for (const r of rows) {
    let l = segs.get(r.seg);
    if (!l) segs.set(r.seg, (l = []));
    l.push(r);
  }
  let distance = 0;
  const routes = recordedLines(rows, true, 3).map((l) => encodePolyline(l));
  for (const pts of segs.values()) {
    distance += walkDistance(pts);
  }
  const good = [...segs.values()].flatMap((pts) => walkPoints(pts)).map((r) => [r.lon, r.lat] as LonLat);
  const places = distance >= 50 ? await describePlaces(good, j.user_id, j.started_at, false).catch(() => [] as string[]) : [];
  const h = new Date(j.started_at).getHours();
  const part = h < 5 ? 'Night' : h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : h < 21 ? 'Evening' : 'Night';
  const title = places.length ? `${part} walk in ${places[0]}` : `${part} walk`;
  await db.runAsync(
    "UPDATE journeys SET status = 'complete', distance_m = ?, new_m = 0, repeat_m = 0, route = ?, places = ?, title = COALESCE(title, ?), error = NULL, updated_at = ?, synced = 0 WHERE id = ?",
    distance, JSON.stringify(routes), JSON.stringify(places), title, Date.now(), journeyId,
  );
  store.set({ processing: null });
  bumpData();
  if (!opts.quiet) toast(distance >= 50 ? `Walk saved: ${fmtKm(distance, 1)}` : 'Walk saved', 'walk');
  await require('./challenges').afterTrip(journeyId, good, !opts.quiet).catch(() => {});
  await checkAchievements(!opts.quiet);
  requestBackup();
  return distance >= 50 ? 'complete' : 'empty';
}

function makeTitle(startedAt: number, places: string[]): string {
  const h = new Date(startedAt).getHours();
  const part = h < 5 ? 'Night' : h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : h < 21 ? 'Evening' : 'Night';
  if (places.length >= 2 && places[0] !== places[places.length - 1]) return `${places[0]} to ${places[places.length - 1]}`;
  if (places.length) return `${part} drive around ${places[0]}`;
  return `${part} drive`;
}

/** Somebody is recording with the app open: Finish and Save come before working through earlier trips. */
const tripOnScreen = () => !!store.get().recording && AppState.currentState === 'active';
let later: (() => void) | null = null;
/** Once this trip is over (and has had time to be worked through itself). */
function laterInstead() {
  later ??= store.subscribe(() => {
    if (store.get().recording || !later) return;
    later(); later = null;
    (setTimeout(() => { processPending().catch(() => {}); }, 60_000) as any).unref?.();
  });
}

/** Retry journeys that were saved without reception. */
export function processPending(): Promise<void> {
  if (running) return running;
  if (tripOnScreen()) { laterInstead(); return Promise.resolve(); }
  running = (async () => {
    try {
      const db = await getDb();
      const list = await db.getAllAsync<{ id: string }>("SELECT id FROM journeys WHERE status IN ('pending', 'processing') ORDER BY started_at");
      const rec = store.get().recording;
      for (const j of list) {
        if (rec?.journeyId === j.id) continue;
        if (tripOnScreen()) { laterInstead(); break; }
        try {
          await during('working through a trip', () => processJourney(j.id, { quiet: true }));
        } catch (e) {
          await db.runAsync("UPDATE journeys SET status = 'pending', error = ? WHERE id = ?", String((e as Error)?.message ?? e), j.id);
        }
      }
    } finally {
      store.set({ processing: null });
      running = null;
    }
  })();
  return running;
}

/**
 * Delete a journey. Road pieces that only this journey explored are removed from your
 * exploration too, so stats stay truthful.
 */
export async function deleteJourney(journeyId: string): Promise<void> {
  const db = await getDb();
  const j = await db.getFirstAsync<{ user_id: string }>('SELECT user_id FROM journeys WHERE id = ?', journeyId);
  if (!j) return;
  await require('./tripPhotos').forgetTripPhotos(journeyId);
  await require('./tripStories').deleteTrip(`journey:${journeyId}`); // stops and photos added to its replay
  await require('./workReport').forgetWorkTrip(journeyId).catch(() => {}); // its note and choices
  await db.runAsync('DELETE FROM kv WHERE k IN (?, ?)', `startGap:${journeyId}`, `startSteps:${journeyId}`).catch(() => {});
  await inTransaction(async () => {
    const orphans = await db.getAllAsync<{ piece_id: string }>(
      `SELECT jp.piece_id FROM journey_pieces jp WHERE jp.journey_id = ?
       AND NOT EXISTS (SELECT 1 FROM journey_pieces o WHERE o.piece_id = jp.piece_id AND o.journey_id <> jp.journey_id
         AND o.journey_id IN (SELECT id FROM journeys WHERE user_id = ?))`,
      journeyId, j.user_id,
    );
    for (const o of orphans) {
      await db.runAsync('DELETE FROM explored WHERE user_id = ? AND piece_id = ?', j.user_id, o.piece_id);
      await db.runAsync("INSERT OR IGNORE INTO pending_deletes (kind, id) VALUES ('piece', ?)", o.piece_id);
    }
    // pieces that remain: decrement visit counts
    await db.runAsync(
      `UPDATE explored SET times = MAX(1, times - 1), synced = 0 WHERE user_id = ? AND piece_id IN (SELECT piece_id FROM journey_pieces WHERE journey_id = ?)`,
      j.user_id, journeyId,
    );
    await db.runAsync('DELETE FROM journey_pieces WHERE journey_id = ?', journeyId);
    await db.runAsync('DELETE FROM place_stops WHERE journey_id = ?', journeyId);
    await db.runAsync('DELETE FROM points WHERE journey_id = ?', journeyId);
    await db.runAsync('DELETE FROM journeys WHERE id = ?', journeyId);
    await db.runAsync("INSERT OR IGNORE INTO pending_deletes (kind, id) VALUES ('journey', ?)", journeyId);
  });
  bumpData();
  requestBackup();
}
