import { Purpose } from '../core/purpose';
import { getDb } from '../data/db';
import { bumpData } from '../state/store';

/** Journey purpose and journal notes. Both stay on this phone (not in the cloud backup yet). */
export async function setPurpose(journeyId: string, purpose: Purpose | null) {
  const db = await getDb();
  await db.runAsync('UPDATE journeys SET purpose = ? WHERE id = ?', purpose, journeyId);
  bumpData();
}

export async function setJourneyNote(journeyId: string, note: string) {
  const db = await getDb();
  await db.runAsync('UPDATE journeys SET note = ? WHERE id = ?', note.trim() || null, journeyId);
  bumpData();
}

export interface PurposeTotals { adventure: number; everyday: number; work: number; untagged: number }

/** Distance and new road by purpose (tagged, or guessed for untagged journeys). */
export async function purposeTotals(userId: string, since = 0) {
  const db = await getDb();
  const rows = await db.getAllAsync<{ purpose: string | null; distance_m: number; new_m: number; started_at: number }>(
    "SELECT purpose, distance_m, new_m, started_at FROM journeys WHERE user_id = ? AND status = 'complete' AND started_at >= ?", userId, since);
  return rows;
}
