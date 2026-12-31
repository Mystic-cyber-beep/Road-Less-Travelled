import { driveTimeSteps } from '../core/driveTime';
import { inSteps } from './pauses';
import { OWN, getDb, kvGet, kvSet } from '../data/db';

/**
 * Driving time (moving, parked, estimated across GPS gaps) for a journey, computed from the fixes it
 * already has and saved in its own columns. Only adds numbers: the journey's points, route, distance
 * and times are never changed. A journey without fixes (e.g. restored from a backup) counts its whole
 * start-to-end time as estimated. Time while the recording was paused is never driving or stopped time.
 */
export async function saveDriveTime(journeyId: string): Promise<void> {
  const db = await getDb();
  const j = await db.getFirstAsync<{ started_at: number; ended_at: number | null; distance_m: number }>('SELECT started_at, ended_at, distance_m FROM journeys WHERE id = ?', journeyId);
  if (!j) return;
  const all = await db.getAllAsync<{ t: number; lat: number; lon: number; seg: number }>(`SELECT t, lat, lon, seg FROM points WHERE journey_id = ? AND t <= COALESCE((SELECT ended_at FROM journeys WHERE id = journey_id), t) AND ${OWN} ORDER BY t`, journeyId);
  // an old first fix, measured before the trip began, isn't time spent on it
  const own = all.filter((p) => p.t >= j.started_at), pts = own.length >= 2 ? own : all;
  if (pts.length < 2) {
    const span = j.ended_at && j.ended_at > j.started_at ? j.ended_at - j.started_at : 0;
    await db.runAsync('UPDATE journeys SET moving_ms = ?, stopped_ms = 0, est_ms = ?, est_m = ? WHERE id = ?', span, span, j.distance_m, journeyId);
    return;
  }
  const r = (await inSteps('measuring a trip', driveTimeSteps(pts)))!;
  await db.runAsync('UPDATE journeys SET moving_ms = ?, stopped_ms = ?, est_ms = ?, est_m = ? WHERE id = ?', Math.round(r.movingMs), Math.round(r.stoppedMs), Math.round(r.estMs), r.estM, journeyId);
}

/** Journeys finished before driving time existed (or whose numbers are missing): filled in, a few at a time. */
export async function backfillDriveTimes(batch = 25): Promise<number> {
  const db = await getDb();
  let done = 0;
  for (;;) {
    const rows = await db.getAllAsync<{ id: string }>("SELECT id FROM journeys WHERE moving_ms IS NULL AND status = 'complete' LIMIT ?", batch);
    if (!rows.length) return done;
    for (const r of rows) { await saveDriveTime(r.id); done++; }
    await new Promise((res) => setTimeout(res, 0)); // let the screen draw between batches
  }
}

/**
 * Once: trips that were paused, stored when paused time still counted as driving or stopped, are
 * worked out again from their own fixes. Only the time columns change. Trips without fixes on this
 * phone (restored ones) keep the numbers they have. If interrupted, it simply runs again next time.
 */
export async function recountPausedTimes(): Promise<number> {
  if (await kvGet<boolean>('repair:pausedTimes:v1', false)) return 0;
  const db = await getDb();
  const rows = await db.getAllAsync<{ id: string }>("SELECT id FROM journeys WHERE moving_ms IS NOT NULL AND status = 'complete' AND EXISTS (SELECT 1 FROM points WHERE journey_id = journeys.id AND seg > 0)");
  for (let i = 0; i < rows.length; i++) {
    await saveDriveTime(rows[i].id);
    if (i % 25 === 24) await new Promise((res) => setTimeout(res, 0)); // let the screen draw
  }
  await kvSet('repair:pausedTimes:v1', true);
  return rows.length;
}
