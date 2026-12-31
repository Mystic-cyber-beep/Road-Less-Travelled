import * as FileSystem from 'expo-file-system/legacy';
import { getDb, inTransaction } from '../data/db';
import { store } from '../state/store';
import { getCloudConfig } from './cloud';
import { loadPins } from './pins';

/** For the walkthrough only (app/test-server.tsx; tools/live-test/flows/30-deleted.yaml, judged by left.js). */
const NO_SAMPLES = () => `${FileSystem.documentDirectory}no-samples.json`;
/** A pretend phone fills itself with sample trips whenever it finds none: after "Delete everything" they would look like trips that came back. */
export const samplesOff = () => FileSystem.writeAsStringAsync(NO_SAMPLES(), '1');
export const noSamples = async () => (await FileSystem.getInfoAsync(NO_SAMPLES())).exists;

/** Something half-way through saving that never ends: only closing the app gets rid of it. Answers once it has the storage. */
export function holdStorage(): Promise<void> {
  return new Promise((begun, no) => {
    inTransaction(async () => { await (await getDb()).runAsync("INSERT OR REPLACE INTO kv (k, v) VALUES ('try:held', '1')"); begun(); await new Promise(() => {}); }).catch(no);
  });
}

/** What is theirs, as the app shows it, and how much there is in the storage altogether. */
export async function whatIsLeft() {
  const db = await getDb(), me = store.get().me.id, n = async (sql: string, ...a: string[]) => (await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${sql}`, ...a))!.n;
  const all: Record<string, number> = {};
  for (const t of ['journeys', 'points', 'explored', 'discoveries', 'pins', 'pin_boards']) all[t] = await n(t);
  all.photos = (await FileSystem.readDirectoryAsync(`${FileSystem.documentDirectory}photos/`).catch(() => [])).length;
  const trips = (await db.getAllAsync<{ id: string }>('SELECT id FROM journeys WHERE user_id = ? ORDER BY id', me)).map((j) => j.id.slice(0, 8));
  return `Left ${JSON.stringify({ signedIn: store.get().cloud.signedIn, server: (await getCloudConfig())?.url ?? null, waiting: (await FileSystem.getInfoAsync(`${FileSystem.documentDirectory}deleting.json`)).exists,
    trips, points: await n('points WHERE journey_id IN (SELECT id FROM journeys WHERE user_id = ?)', me), open: await n("journeys WHERE status IN ('recording', 'paused')"), pins: (await loadPins(true)).pins.map((p) => p.place.name).sort(), all })}`;
}
