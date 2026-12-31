import { Purpose, PurposePrefs, applyPurposePrefs } from '../core/purpose';
import { getDbBeside, kvSet } from '../data/db';
import { bumpData, store } from '../state/store';

/** One trip, if it belongs to whoever uses the app now: a link can name somebody else's on this phone. */
export const myJourney = async (id: string) =>
  (await getDbBeside()).getFirstAsync<any>("SELECT * FROM journeys WHERE id = ? AND user_id IN (?, 'local')", id, store.get().me.id);

/**
 * Journey purpose and journal notes. Saved on this phone; they go to the cloud backup once the
 * backup has the columns for them (see supabase/migrations), and are never shown to family.
 */
export async function setPurpose(journeyId: string, purpose: Purpose | null) {
  const db = await getDbBeside();
  const was = await db.getFirstAsync<{ purpose: string | null }>('SELECT purpose FROM journeys WHERE id = ?', journeyId);
  // a trip somebody first called something else: its work report says so
  if (was && was.purpose !== purpose) await require('./workReport').purposeChanged(journeyId, was.purpose, purpose).catch(() => {});
  await db.runAsync('UPDATE journeys SET purpose = ?, synced = 0 WHERE id = ?', purpose, journeyId);
  // the roads of this trip may have become (or stopped being) work-only: check them again at the next backup
  await db.runAsync(
    'UPDATE explored SET synced = 0 WHERE piece_id IN (SELECT piece_id FROM journey_pieces WHERE journey_id = ?) AND user_id = (SELECT user_id FROM journeys WHERE id = ?)',
    journeyId, journeyId);
  bumpData();
}

export async function setJourneyNote(journeyId: string, note: string) {
  const db = await getDbBeside();
  await db.runAsync('UPDATE journeys SET note = ?, synced = 0 WHERE id = ?', note.trim() || null, journeyId);
  bumpData();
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
