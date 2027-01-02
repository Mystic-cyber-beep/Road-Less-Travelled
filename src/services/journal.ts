import { KEEP_ONLINE } from '../config/release';
import { Purpose, PurposePrefs, applyPurposePrefs } from '../core/purpose';
import { getDb, getDbBeside, inTransaction, kvGet, kvSet } from '../data/db';
import { bumpData, store } from '../state/store';
import { answered, setReturned } from './unsureDrives';

/** One trip, if it belongs to whoever uses the app now: a link can name somebody else's on this phone. */
export const myJourney = async (id: string) =>
  (await getDbBeside()).getFirstAsync<any>("SELECT * FROM journeys WHERE id = ? AND user_id IN (?, 'local')", id, store.get().me.id);

/**
 * Journey purpose and journal notes. Saved on this phone; they go to the cloud backup once the
 * backup has the columns for them (see supabase/migrations), and are never shown to family.
 */
let choosing: Promise<unknown> = Promise.resolve();
/** One at a time, so the last one chosen is the one kept. */
export function setPurpose(journeyId: string, purpose: Purpose | null): Promise<void> {
  const run = choosing.then(() => writePurpose(journeyId, purpose));
  choosing = run.catch(() => {});
  return run;
}
async function writePurpose(journeyId: string, purpose: Purpose | null) {
  const db = await getDb();
  const was = await db.getFirstAsync<{ purpose: string | null }>('SELECT purpose FROM journeys WHERE id = ?', journeyId);
  // a trip somebody first called something else: its work report says so
  if (was && was.purpose !== purpose) await require('./workReport').purposeChanged(journeyId, was.purpose, purpose).catch(() => {});
  await inTransaction(async () => {
    await answered(db, journeyId); // whatever they say, also that it has no tag: from now on this phone knows
    await db.runAsync('UPDATE journeys SET purpose = ?, synced = 0 WHERE id = ?', purpose, journeyId);
    // the roads of this trip may have become (or stopped being) work-only: check them again at the next backup
    await db.runAsync(
      'UPDATE explored SET synced = 0 WHERE piece_id IN (SELECT piece_id FROM journey_pieces WHERE journey_id = ?) AND user_id = (SELECT user_id FROM journeys WHERE id = ?)',
      journeyId, journeyId);
    if (KEEP_ONLINE && purpose) { const j = await db.getFirstAsync<{ user_id: string }>('SELECT user_id FROM journeys WHERE id = ?', journeyId); if (j) await setReturned(db, j.user_id, [journeyId], false); } // now it is said
  });
  bumpData();
}

export async function setJourneyNote(journeyId: string, note: string) {
  const db = await getDbBeside();
  await db.runAsync('UPDATE journeys SET note = ?, synced = 0 WHERE id = ?', note.trim() || null, journeyId);
  bumpData();
}

/**
 * The switch for work came after the Work tag. Somebody who has marked even one trip Work has already said they use it, so
 * it starts on for them, once: turned off by hand, it stays off.
 */
export async function settleWork(p: PurposePrefs): Promise<PurposePrefs> {
  if (p.work !== undefined) return p;
  // asked each time the app opens until they say, so it has its own short list: only Work trips are in it, and opening never reads them all
  const db = await getDb();
  await db.execAsync("CREATE INDEX IF NOT EXISTS journeys_work ON journeys(started_at) WHERE purpose = 'work'");
  // their own trips only, on a phone somebody else uses too (the + keeps it on that short list)
  const me = (await kvGet<{ id?: string } | null>('me', null))?.id ?? 'local';
  const one = await db.getFirstAsync("SELECT 1 FROM journeys WHERE purpose = 'work' AND started_at > 0 AND +user_id IN (?, 'local') LIMIT 1", me);
  if (!one) return p;
  const next = { ...p, work: true };
  await kvSet('purpose:prefs', next);
  return next;
}

export async function savePurposePrefs(p: PurposePrefs) {
  const next = { ...store.get().purposePrefs, ...p };
  applyPurposePrefs(next);
  store.set({ purposePrefs: next });
  await kvSet('purpose:prefs', next);
  // work privacy changed: every road is checked again at the next backup
  if (p.workPrivate !== undefined) {
    await (await getDbBeside()).runAsync(
      `UPDATE explored SET synced = 0 WHERE synced = 2 OR piece_id IN
         (SELECT jp.piece_id FROM journey_pieces jp JOIN journeys j ON j.id = jp.journey_id WHERE j.purpose = 'work')`);
  }
  bumpData();
}

/** (road piece, purpose) for each drive of yours that covered it. */
export async function piecePurposeRows(userId: string) {
  const db = await getDbBeside();
  return db.getAllAsync<{ piece_id: string; purpose: string | null }>(
    "SELECT jp.piece_id, j.purpose FROM journey_pieces jp JOIN journeys j ON j.id = jp.journey_id WHERE j.user_id = ? AND j.activity = 'drive'",
    userId);
}

export interface PurposeTotals { adventure: number; everyday: number; work: number; untagged: number }

/** Distance and new road by purpose (tagged, or guessed for untagged journeys). */
export async function purposeTotals(userId: string, since = 0) {
  const db = await getDbBeside();
  const rows = await db.getAllAsync<{ purpose: string | null; distance_m: number; new_m: number; started_at: number }>(
    "SELECT purpose, distance_m, new_m, started_at FROM journeys WHERE user_id = ? AND status = 'complete' AND activity = 'drive' AND started_at >= ?", userId, since);
  return rows;
}
