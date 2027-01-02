import { newMetres, newRoadWords } from '../core/newRoad';
import { fmtKm } from '../theme';
import { LonLat, encodePolyline, haversine } from '../core/geo';
import { measureTrip } from '../core/recordedLines';
import { DEFAULT_MATCH, GpsPoint, matchSteps } from '../core/matcher';
import { OWN, getDb, inTransaction } from '../data/db';
import { asOwner } from '../data/otherAccounts';
import { waitToDelete } from '../data/waitingDeletes';
import { bumpData, store, toast } from '../state/store';
import { PRIORITY, REST_MS, ensureTiles, loadNetwork, roadsBusySince, roadsRest, tilesAlongTrack } from './roadData';
import { writeList } from '../core/bigJson';
import { minutes, walkMeters } from '../core/parked';
import { during } from './diagnostics';
import { nearbyPlace } from './geocode';
import { breather, inSteps, untilLeft, yieldToUI } from './pauses';
import { checkAchievements } from './stats';
import { requestBackup } from './sync';
import { KEEP_ONLINE } from '../config/release';
import { deletedAsHeld } from './unsureDrives';

/**
 * Turns a recorded journey into explored road pieces. Works fully offline when the road
 * tiles for the area are cached; otherwise the journey waits as 'pending' and is retried
 * automatically once there's reception.
 */
let running: Promise<void> | null = null;

interface PointRow { seg: number; t: number; lat: number; lon: number; acc: number | null; speed: number | null; heading: number | null }

/** 'gone': it was deleted meanwhile, and nothing was written for it. */
type Outcome = 'complete' | 'pending' | 'empty' | 'waiting' | 'gone';
/** Being worked through now. `waits`: it is an earlier trip, which stops for a trip being recorded. */
const working = new Map<string, { waits: boolean; /** deleted: stop at the next pause */ gone?: boolean; done: Promise<Outcome> }>();

/** `waits`: stop, with nothing half done, if another trip is being recorded; the answer is then 'waiting'. Asked for twice at once, it is done once. */
export function processJourney(journeyId: string, opts: { quiet?: boolean; waits?: boolean; /** its light-up page is open, and says all this itself */ told?: boolean } = {}): Promise<Outcome> {
  const now = working.get(journeyId);
  if (now) { if (!opts.waits) now.waits = false; return now.done; }
  const mine: { waits: boolean; gone?: boolean; done: Promise<Outcome> } = { waits: !!opts.waits, done: null as unknown as Promise<Outcome> };
  const held = () => { const rec = store.get().recording; return !!mine.gone || (mine.waits && !!rec && rec.journeyId !== journeyId); };
  working.set(journeyId, mine);
  const began = Date.now();
  mine.done = work(journeyId, opts, held).finally(() => { working.delete(journeyId); });
  // not part of the answer: nobody waits for this
  mine.done.then((r) => { if (r === 'complete') fruitless = 0; else if (r === 'pending' && roadsBusySince(began)) afterRest(); }, () => {});
  return mine.done;
}

/** Nobody signed in: everything here. */
const isMine = (user: string) => { const me = store.get().me.id; return me === 'local' || user === me || user === 'local'; };

/** Between tries by itself while the road servers go on being busy, on top of the rest they ask for. */
const AGAIN_MS = [0, 60_000, 5 * 60_000, 15 * 60_000];
let fruitless = 0, resting = false;
/**
 * The road servers were busy: the trips that wait are tried again by themselves once their rest is over. Closed before that,
 * the next opening tries them, finds the rest kept on the phone, and comes here again. Behind another app no timer runs: then on return.
 */
function afterRest() {
  if (resting) return;
  resting = true;
  (async () => {
    let ms = ((await roadsRest()) || REST_MS) + AGAIN_MS[Math.min(fruitless, AGAIN_MS.length - 1)];
    for (; ms > 0; ms = await roadsRest()) await new Promise<void>((go) => { (setTimeout(go, Math.min(ms + 500, 3600_000)) as any)?.unref?.(); }); // somebody else may have found it busy meanwhile
    // whatever is being worked through now has its turn first, the trip just saved above all
    while (running || working.size) await Promise.allSettled([running, ...[...working.values()].map((w) => w.done)]);
    fruitless++;
  })().catch(() => {}).then(() => { resting = false; return processPending(); }).catch(() => {});
}

async function work(journeyId: string, opts: { quiet?: boolean; told?: boolean }, held: () => boolean): Promise<Outcome> {
  const db = await getDb();
  const j = await db.getFirstAsync<{ user_id: string; started_at: number; ended_at: number | null; activity: string | null }>('SELECT user_id, started_at, ended_at, activity FROM journeys WHERE id = ?', journeyId);
  if (!j) return 'gone';
  if (!isMine(j.user_id)) return 'pending'; // somebody else's who uses this phone: worked through when they are back, with their own roads and places
  await require('./driveTimes').saveDriveTime(journeyId).catch(() => {});
  const over = (): Outcome => { store.set({ processing: null }); bumpData(); return 'gone'; };
  if (j.activity === 'walk') return processWalk(journeyId, j, opts);
  const rows = await db.getAllAsync<PointRow>(`SELECT seg, t, lat, lon, acc, speed, heading FROM points WHERE journey_id = ? AND t <= COALESCE((SELECT ended_at FROM journeys WHERE id = journey_id), t) AND ${OWN} ORDER BY t`, journeyId);
  const setMsg = (message: string) => store.set({ processing: { journeyId, message } });

  const segs = new Map<number, GpsPoint[]>();
  for (const r of rows) {
    let l = segs.get(r.seg);
    if (!l) segs.set(r.seg, (l = []));
    l.push({ lon: r.lon, lat: r.lat, t: r.t, acc: r.acc, speed: r.speed, heading: r.heading });
  }
  const { lines, distance, clean } = (await inSteps('measuring a trip', measureTrip(rows, false, 4)))!;
  const routes = lines.map((l) => encodePolyline(l));

  if (distance < 50) {
    const kept = await db.runAsync("UPDATE journeys SET status = 'complete', distance_m = ?, route = ?, title = COALESCE(title, 'Short trip'), updated_at = ?, synced = 0 WHERE id = ?", distance, JSON.stringify(routes), Date.now(), journeyId);
    if (!kept.changes) return over();
    store.set({ processing: null });
    bumpData();
    return 'empty';
  }

  // how far and where are known already: shown now, not as 0 km until the roads have been downloaded
  await db.runAsync('UPDATE journeys SET distance_m = ?, route = ?, updated_at = ? WHERE id = ?', distance, JSON.stringify(routes), Date.now(), journeyId);
  bumpData();
  if (!(await isThere(journeyId))) return over();
  setMsg('Loading road map…');
  // the same cleaned fixes: an old first fix must not name the journey or fetch roads elsewhere
  const all = clean.filter((p) => p.acc == null || p.acc <= DEFAULT_MATCH.maxAccuracy).map((p) => [p.lon, p.lat] as LonLat);
  const keys = tilesAlongTrack(all).sort(); // in map order: asked for in the order driven, they would show where it began
  const asked = Date.now();
  const failed = await ensureTiles(keys, (d, n) => setMsg(`Downloading roads ${d}/${n}…`), 2, false, PRIORITY.normal);
  if (!(await isThere(journeyId))) return over();
  if (failed.length) {
    const busy = roadsBusySince(asked);
    await db.runAsync(
      "UPDATE journeys SET status = 'pending', distance_m = ?, route = ?, error = ?, updated_at = ? WHERE id = ?",
      distance, JSON.stringify(routes), busy ? 'The road map is busy: tried again by itself' : 'Waiting for reception to download road data', Date.now(), journeyId,
    );
    store.set({ processing: null });
    if (!opts.quiet && !opts.told) toast(busy ? 'Saved. The road map is busy just now, so its roads light up a little later.' : 'Saved. No reception just now, so its roads light up once you have some.', busy ? 'time' : 'cloud-offline');
    bumpData();
    return 'pending';
  }

  const stop = async (): Promise<Outcome> => { if (!(await isThere(journeyId))) return over(); store.set({ processing: null }); return 'waiting'; };
  if (held()) return stop();
  setMsg('Matching your drive to roads…');
  await yieldToUI();
  const net = await loadNetwork(keys);
  const explored = new Map<string, number>();
  for (const pts of segs.values()) {
    // 400 at a time, overlapping by one; within each, the UI is let in by the clock (positions far apart take far longer)
    for (let i = 0; i < pts.length; i += 400) {
      const chunk = pts.slice(Math.max(0, i - 1), i + 400);
      const res = await inSteps('matching a trip', matchSteps(net, chunk), held);
      if (!res || held()) return stop();
      for (const [id, len] of res.explored) explored.set(id, Math.max(len, explored.get(id) ?? 0));
    }
  }

  setMsg('Colouring explored roads…');
  const rest = breather(), found: unknown[][] = [];
  for (const id of explored.keys()) {
    const p = net.pieces[net.byId.get(id)!];
    found.push([id, p.wayId, p.seq, p.a[0], p.a[1], p.b[0], p.b[1], p.len, p.name ?? null, p.highway, p.unsealed ? 1 : 0]);
    await rest();
  }
  const roads = await writeList(found, rest), ids = await writeList([...explored.keys()], rest);
  if (held()) return stop();
  const lit = await colour(journeyId, j.user_id, j.started_at, j.ended_at ?? Date.now(), roads, ids);
  if (!lit) return over();
  const { newM, repeatM } = lit;

  // Name the journey after where it went (best effort, needs reception)
  setMsg('Naming your journey…');
  const places = await describePlaces(journeyId, all, j.user_id, j.started_at);
  const title = makeTitle(j.started_at, places);
  const kept = await db.runAsync(
    "UPDATE journeys SET status = 'complete', distance_m = ?, new_m = ?, repeat_m = ?, route = ?, places = ?, title = COALESCE(title, ?), error = NULL, updated_at = ?, synced = 0 WHERE id = ?",
    distance, newM, repeatM, JSON.stringify(routes), JSON.stringify(places), title, Date.now(), journeyId,
  );
  if (!kept.changes) return over();
  store.set({ processing: null });
  bumpData();
  if (!opts.quiet && !opts.told) toast(newM > 0 ? `${newRoadWords(newMetres({ new_m: newM, distance_m: distance }))} of new road` : 'Saved. All roads you know, this time.', 'sparkles');
  await require('./challenges').afterTrip(journeyId, all.length ? [all[all.length - 1]] : [], !opts.quiet).catch(() => {});
  await checkAchievements(!opts.quiet);
  requestBackup();
  require('./widgets').updateWidgetsSoon(2000, true);
  return 'complete';
}

/**
 * Lights the roads of one trip, all of them or none. They are handed over in one go, so that however long the trip was the
 * database is taken for five questions, not several for every 50 m: a position arriving meanwhile is stored straight after.
 * Null, with nothing written, when the trip was deleted meanwhile: its roads would stay lit for good, with no trip to take them back.
 */
async function colour(journeyId: string, user: string, from: number, to: number, roads: string, ids: string): Promise<{ newM: number; repeatM: number } | null> {
  const db = await getDb(), col = (i: number) => `json_extract(r.value, '$[${i}]')`;
  let sums: { new_m: number; repeat_m: number } | null = null;
  await inTransaction(async () => {
    if (!(await isThere(journeyId))) return;
    await asOwner(db, user, store.get().me.id, async () => {
    // lit first by this very trip: it is being worked through again, and they are still new
    sums = await db.getFirstAsync<{ new_m: number; repeat_m: number }>(
      `SELECT TOTAL(CASE WHEN e.piece_id IS NULL OR e.first_journey IS ? THEN ${col(7)} END) AS new_m, TOTAL(CASE WHEN e.piece_id IS NOT NULL AND e.first_journey IS NOT ? THEN ${col(7)} END) AS repeat_m
       FROM json_each(?) r LEFT JOIN explored e ON e.user_id = ? AND e.piece_id = ${col(0)}`, journeyId, journeyId, roads, user);
    await db.runAsync(
      `UPDATE explored SET times = times + 1, last_at = MAX(last_at, ?), synced = 0 WHERE user_id = ? AND piece_id IN (SELECT value FROM json_each(?))
       AND first_journey IS NOT ? AND NOT EXISTS (SELECT 1 FROM journey_pieces jp WHERE jp.journey_id = ? AND jp.piece_id = explored.piece_id)`, to, user, ids, journeyId, journeyId);
    await db.runAsync(
      `INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, name, highway, unsealed, first_at, last_at, times, first_journey, synced, guess)
       SELECT ?, ${Array.from({ length: 11 }, (_, i) => col(i)).join(', ')}, ?, ?, 1, ?, 0, -1 FROM json_each(?) r
       WHERE NOT EXISTS (SELECT 1 FROM explored e WHERE e.user_id = ? AND e.piece_id = ${col(0)})`, user, from, to, journeyId, roads, user);
    await db.runAsync('INSERT OR IGNORE INTO journey_pieces (journey_id, piece_id) SELECT ?, value FROM json_each(?)', journeyId, ids);
    });
  });
  const s = sums as { new_m: number; repeat_m: number } | null;
  return s && { newM: s.new_m, repeatM: s.repeat_m };
}
/** Whether the trip is still here: it can be deleted while it is worked through. */
const isThere = async (journeyId: string) => !!(await (await getDb()).getFirstAsync('SELECT 1 AS yes FROM journeys WHERE id = ?', journeyId));

/** The towns a trip passed, in order; noted as been to, too, for a drive. Once the trip is deleted no more are asked for and none is noted. */
async function describePlaces(journeyId: string, track: LonLat[], userId: string, at: number, record = true): Promise<string[]> {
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
  const names: string[] = [], been = new Map<string, string | null>();
  // asked in map order for the same reason, then named in the order they were passed
  const found = new Map<LonLat, Awaited<ReturnType<typeof nearbyPlace>>>();
  for (const p of [...limited].sort((a, b) => a[0] - b[0] || a[1] - b[1])) { if (!(await isThere(journeyId))) return []; found.set(p, await nearbyPlace(p)); }
  for (const p of limited) {
    const r = found.get(p);
    if (!r?.place) continue;
    if (!names.includes(r.place)) names.push(r.place);
    been.set(`${r.place}|${r.state ?? ''}`, r.state);
  }
  if (record && been.size) await (await getDb()).runAsync(
    `INSERT OR IGNORE INTO place_visits (user_id, place, state, first_at) SELECT ?, json_extract(p.value, '$[0]'), json_extract(p.value, '$[1]'), ? FROM json_each(?) p WHERE EXISTS (SELECT 1 FROM journeys WHERE id = ?)`,
    userId, at, JSON.stringify([...been]), journeyId);
  return names;
}

/**
 * A walk keeps its own route, distance and steps. It never colours roads or adds to your
 * driving totals, so walking a street doesn't make it "explored" for a drive.
 */
async function processWalk(journeyId: string, j: { user_id: string; started_at: number }, opts: { quiet?: boolean; told?: boolean }): Promise<Outcome> {
  const db = await getDb();
  const rows = await db.getAllAsync<PointRow>(`SELECT seg, t, lat, lon, acc, speed, heading FROM points WHERE journey_id = ? AND t <= COALESCE((SELECT ended_at FROM journeys WHERE id = journey_id), t) AND ${OWN} ORDER BY t`, journeyId);
  const { lines: line, distance: placed, clean } = (await inSteps('measuring a trip', measureTrip(rows, true, 3)))!;
  // inside a big building the places jump about: the steps say how far it was, and the line goes from minute to minute
  const steps = (await db.getFirstAsync<{ steps: number | null }>('SELECT steps FROM journeys WHERE id = ?', journeyId))?.steps ?? null;
  const { meters: distance, bySteps } = walkMeters(placed, steps, rows), lines = bySteps ? [minutes(rows.filter((r) => (r.acc ?? 10) <= 60)).map((p) => [p.lon, p.lat] as LonLat)].filter((l) => l.length > 1) : line;
  const routes = lines.map((l) => encodePolyline(l)), good = clean.map((r) => [r.lon, r.lat] as LonLat);
  const places = distance >= 50 ? await describePlaces(journeyId, good, j.user_id, j.started_at, false).catch(() => [] as string[]) : [];
  const h = new Date(j.started_at).getHours();
  const part = h < 5 ? 'Night' : h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : h < 21 ? 'Evening' : 'Night';
  const title = places.length ? `${part} walk in ${places[0]}` : `${part} walk`;
  const kept = await db.runAsync(
    "UPDATE journeys SET status = 'complete', distance_m = ?, new_m = 0, repeat_m = 0, route = ?, places = ?, title = COALESCE(title, ?), error = NULL, updated_at = ?, synced = 0 WHERE id = ?",
    distance, JSON.stringify(routes), JSON.stringify(places), title, Date.now(), journeyId,
  );
  store.set({ processing: null });
  bumpData();
  if (!kept.changes) return 'gone';
  if (!opts.quiet && !opts.told) toast(distance >= 50 ? `Walk saved: ${fmtKm(distance, 1)}` : 'Walk saved', 'walk');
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

let later: (() => void) | null = null;
/**
 * Earlier trips, once this one is over. In front, the trip just saved has a minute to be worked through itself; left before
 * that, or already behind another app, they start at once (no timer would), without the trip just saved, which has its own turn.
 */
function laterInstead() {
  if (later) return;
  let last: string | undefined;
  const look = () => {
    const rec = store.get().recording;
    if (rec) { last = rec.journeyId; return; }
    if (!later) return;
    later(); later = null;
    const from = Date.now();
    untilLeft(60_000).then(() => processPending(Date.now() - from < 60_000 ? last : undefined)).catch(() => {});
  };
  later = store.subscribe(look);
  look();
}

/** Retry journeys that were saved without reception. A trip being recorded comes first, wherever the app is: they wait until it is over. */
export function processPending(except?: string): Promise<void> {
  if (running) return running;
  if (store.get().recording) { laterInstead(); return Promise.resolve(); }
  running = (async () => {
    let wait = false;
    try {
      const db = await getDb();
      const list = await db.getAllAsync<{ id: string; user_id: string }>("SELECT id, user_id FROM journeys WHERE status IN ('pending', 'processing') ORDER BY started_at");
      for (const j of list) {
        if (j.id === except || !isMine(j.user_id)) continue;
        if (store.get().recording) { wait = true; break; }
        try {
          if (await during('working through a trip', () => processJourney(j.id, { quiet: true, waits: true })) === 'waiting') { wait = true; break; }
        } catch (e) {
          await db.runAsync("UPDATE journeys SET status = 'pending', error = ? WHERE id = ?", String((e as Error)?.message ?? e), j.id);
        }
      }
    } finally {
      store.set({ processing: null });
      running = null;
    }
    if (wait) laterInstead();
  })();
  return running;
}

/**
 * Delete a journey. Road pieces that only this journey explored are removed from your
 * exploration too, so stats stay truthful.
 */
export async function deleteJourney(journeyId: string): Promise<void> {
  const db = await getDb();
  if (!(await isThere(journeyId))) return;
  await require('./tripPhotos').forgetTripPhotos(journeyId);
  await require('./tripStories').deleteTrip(`journey:${journeyId}`); // stops and photos added to its replay
  await require('./workReport').forgetWorkTrip(journeyId).catch(() => {}); // its note and choices
  await db.runAsync('DELETE FROM kv WHERE k IN (?, ?)', `startGap:${journeyId}`, `startSteps:${journeyId}`).catch(() => {});
  const left = { photos: null as string | null };
  await inTransaction(async () => {
    const j = await db.getFirstAsync<{ photos: string | null; user_id: string }>('SELECT photos, user_id FROM journeys WHERE id = ?', journeyId);
    if (!j) return;
    const user = j.user_id; // read here: signing in meanwhile makes it the account's
    left.photos = j.photos;
    if (KEEP_ONLINE) await deletedAsHeld(db, user, journeyId);
    await asOwner(db, user, store.get().me.id, async () => {
    const orphans = await db.getAllAsync<{ piece_id: string }>(
      `SELECT jp.piece_id FROM journey_pieces jp WHERE jp.journey_id = ?
       AND NOT EXISTS (SELECT 1 FROM journey_pieces o WHERE o.piece_id = jp.piece_id AND o.journey_id <> jp.journey_id
         AND o.journey_id IN (SELECT id FROM journeys WHERE user_id = ?))`,
      journeyId, user,
    );
    for (const o of orphans) {
      await db.runAsync('DELETE FROM explored WHERE user_id = ? AND piece_id = ?', user, o.piece_id);
      await waitToDelete(db, 'piece', o.piece_id, user);
    }
    // pieces that remain: decrement visit counts
    await db.runAsync(
      `UPDATE explored SET times = MAX(1, times - 1), synced = 0 WHERE user_id = ? AND piece_id IN (SELECT piece_id FROM journey_pieces WHERE journey_id = ?)`,
      user, journeyId,
    );
    await db.runAsync('DELETE FROM journey_pieces WHERE journey_id = ?', journeyId);
    await db.runAsync('DELETE FROM place_stops WHERE journey_id = ?', journeyId);
    await db.runAsync('DELETE FROM points WHERE journey_id = ?', journeyId);
    await db.runAsync('DELETE FROM journeys WHERE id = ?', journeyId);
    await waitToDelete(db, 'journey', journeyId, user);
    });
  });
  const w = working.get(journeyId); if (w) w.gone = true; // being worked through: it stops at its next pause
  // anything added to it between the first lines here and its going
  await require('./tripPhotos').forgetPhotos(left.photos);
  await require('./tripStories').deleteTrip(`journey:${journeyId}`);
  bumpData();
  requestBackup();
}
