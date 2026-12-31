import * as FileSystem from 'expo-file-system/legacy';
import { getDbBeside } from '../data/db';
import { bumpData } from '../state/store';
import { keepPhoto } from './discoveries';
import { Photo } from './sync';

/**
 * Photos on a journey. Always private: they're never shown to family or anyone else, and
 * they're backed up (to your own private folder) only once the cloud backup has a place for
 * them. Stored resized, like place photos.
 */
export interface TripPhoto extends Photo {
  /** when it was ADDED here, not when it was taken (the picture's own time isn't read) */
  at?: number;
}

export async function tripPhotos(journeyId: string): Promise<TripPhoto[]> {
  const db = await getDbBeside();
  const r = await db.getFirstAsync<{ photos: string | null }>('SELECT photos FROM journeys WHERE id = ?', journeyId);
  try { return JSON.parse(r?.photos || '[]'); } catch { return []; }
}

/** False when the trip isn't here any more. */
async function setTripPhotos(journeyId: string, photos: TripPhoto[]): Promise<boolean> {
  const db = await getDbBeside();
  const r = await db.runAsync('UPDATE journeys SET photos = ?, synced = 0 WHERE id = ?', JSON.stringify(photos), journeyId);
  bumpData();
  return r.changes > 0;
}

export async function addTripPhotos(journeyId: string, uris: string[]) {
  const kept: TripPhoto[] = [];
  for (const u of uris) kept.push({ ...(await keepPhoto(u)), at: Date.now() });
  if (!(await setTripPhotos(journeyId, [...(await tripPhotos(journeyId)), ...kept]))) await forgetPhotos(JSON.stringify(kept)); // deleted while they were being made smaller
}

export async function removeTripPhoto(journeyId: string, photo: TripPhoto) {
  const db = await getDbBeside();
  const left = (await tripPhotos(journeyId)).filter((p) => !(p.local === photo.local && p.remote === photo.remote));
  if (photo.local) await FileSystem.deleteAsync(photo.local, { idempotent: true }).catch(() => {});
  if (photo.remote) await db.runAsync("INSERT OR IGNORE INTO pending_deletes (kind, id) VALUES ('photo', ?)", photo.remote);
  await setTripPhotos(journeyId, left);
}

/** When a journey is deleted: its photo files go too (and their backup copies at the next sync). */
export const forgetTripPhotos = async (journeyId: string) => forgetPhotos(JSON.stringify(await tripPhotos(journeyId)));
/** The same, from the trip's own list of them. */
export async function forgetPhotos(list: string | null) {
  const db = await getDbBeside();
  let photos: TripPhoto[] = [];
  try { photos = JSON.parse(list || '[]'); } catch { return; }
  for (const p of photos) {
    if (p.local) await FileSystem.deleteAsync(p.local, { idempotent: true }).catch(() => {});
    if (p.remote) await db.runAsync("INSERT OR IGNORE INTO pending_deletes (kind, id) VALUES ('photo', ?)", p.remote);
  }
}
