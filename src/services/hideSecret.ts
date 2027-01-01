import { isHideNumber } from '../core/hidden';
import { getDb } from '../data/db';

/**
 * The random number that decides which way the circles round private spots are moved (core/hidden.ts): 128 bits from the phone's secure
 * source, made the first time something is about to be hidden, one for each account, and kept for good. A second one would give the same home
 * a second circle, and two circles tell far more than one. Whoever had it could undo the circles, so it is in nothing that is sent, no
 * post, no log and no report: only in the storage, and in the person's own "Export all my data".
 */
export const HIDE_KEY = 'hide:number';
const read = async () => {
  const r = await (await getDb()).getFirstAsync<{ v: string }>('SELECT v FROM kv WHERE k = ?', HIDE_KEY);
  if (!r) return null;
  const n = JSON.parse(r.v);
  if (!isHideNumber(n)) throw new Error('unreadable'); // never made anew in its place
  return n;
};
/** Fails when it can't be read or made: then nothing with a map on it is shared. */
export async function hideSecret(): Promise<string> {
  const had = await read();
  if (had) return had;
  const bytes = (require('expo-crypto') as typeof import('expo-crypto')).getRandomBytes(16);
  await keep(Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(''));
  const now = await read(); // whichever was written first, if two asked at once
  if (!now) throw new Error('not kept');
  return now;
}
async function keep(n: string) {
  if (!isHideNumber(n)) throw new Error('not random');
  await (await getDb()).runAsync('INSERT OR IGNORE INTO kv (k, v) VALUES (?, ?)', HIDE_KEY, JSON.stringify(n));
}
/** For "Export all my data": null when nothing has been hidden yet. */
export const hideSecretForExport = () => read().catch(() => null);
/** From such a file, when this phone has none yet. The one it has stays: its circles have been drawn already. */
export const restoreHideSecret = async (n: unknown): Promise<void> => { if (isHideNumber(n)) await keep(n); };
