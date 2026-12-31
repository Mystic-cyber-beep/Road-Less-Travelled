import * as FileSystem from 'expo-file-system/legacy';
import { getDb, kvGet } from '../data/db';
import { fileName } from './photoSafety';

/**
 * How many photos and videos on this phone nothing ever sends: pin covers, trip stories' own, a profile photo. It gives back a
 * number and nothing else, so the backup can say so without knowing which they are. Never import anything here that talks to a server.
 */
export async function countOnlyHere(already: Set<string>): Promise<number> {
  const covers = await kvGet<Record<string, { local?: string }>>('pins:covers', {}), me = await kvGet<{ photo?: string } | null>('me:picture', null);
  const media = await (await getDb()).getAllAsync<{ file: string }>('SELECT file FROM trip_media').catch(() => []);
  const files = new Set([...Object.values(covers).map((c) => c?.local), me?.photo, ...media.map((m) => m.file)].flatMap((u) => (typeof u === 'string' && u ? [fileName(u)] : [])));
  let n = 0;
  for (const f of files) if (!already.has(f) && (await FileSystem.getInfoAsync(`${FileSystem.documentDirectory}photos/${f}`)).exists) n++;
  return n;
}
