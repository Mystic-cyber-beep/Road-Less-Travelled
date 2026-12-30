import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system/legacy';
import { getDbBeside, uuid } from '../data/db';
import { bumpData, store } from '../state/store';
import { requestBackup, type Photo } from './sync';

export const CATEGORIES = [
  { id: 'beach', label: 'Beach', icon: 'umbrella', color: '#00A6FB' },
  { id: 'waterfall', label: 'Waterfall', icon: 'water', color: '#3A86FF' },
  { id: 'lookout', label: 'Lookout', icon: 'eye', color: '#8338EC' },
  { id: 'picnic', label: 'Picnic spot', icon: 'restaurant', color: '#FF9F1C' },
  { id: 'walk', label: 'Nature walk', icon: 'walk', color: '#0EAD69' },
  { id: 'revisit', label: 'Place to revisit', icon: 'refresh-circle', color: '#FF006E' },
  { id: 'gem', label: 'Hidden gem', icon: 'diamond', color: '#C77DFF' },
  { id: 'food', label: 'Food & coffee', icon: 'cafe', color: '#8D6E63' },
  { id: 'camp', label: 'Camping', icon: 'bonfire', color: '#FB5607' },
  { id: 'history', label: 'Heritage', icon: 'library', color: '#6B705C' },
  { id: 'wildlife', label: 'Wildlife', icon: 'paw', color: '#2A9D8F' },
  { id: 'other', label: 'Other', icon: 'star', color: '#E9C46A' },
] as const;

export type CategoryId = (typeof CATEGORIES)[number]['id'];
export const categoryOf = (id: string) => CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[CATEGORIES.length - 1];

export interface Discovery {
  id: string;
  user_id: string;
  title: string;
  note: string | null;
  category: string;
  lat: number;
  lon: number;
  visited_at: number;
  photos: Photo[];
  shared: boolean;
  /** on your wishlist (want to go), not yet visited */
  wish?: boolean;
  created_at: number;
  updated_at: number;
  mine: boolean;
  ownerName?: string;
  ownerColor?: string;
}

const PHOTO_DIR = () => `${FileSystem.documentDirectory}photos/`;

export async function listDiscoveries(): Promise<Discovery[]> {
  const db = await getDbBeside();
  const me = store.get().me.id;
  const rows = await db.getAllAsync<any>('SELECT * FROM discoveries WHERE user_id = ? ORDER BY visited_at DESC', me);
  return rows.map((r) => ({ ...r, photos: JSON.parse(r.photos || '[]'), shared: !!r.shared, wish: !!r.wish, mine: true }));
}

export async function getDiscovery(id: string): Promise<Discovery | null> {
  const db = await getDbBeside();
  const r = await db.getFirstAsync<any>('SELECT * FROM discoveries WHERE id = ?', id);
  return r ? { ...r, photos: JSON.parse(r.photos || '[]'), shared: !!r.shared, wish: !!r.wish, mine: r.user_id === store.get().me.id } : null;
}

/** Longest edge kept for photos: sharp on any phone screen, about 0.4–0.8 MB instead of 3–6 MB. */
export const PHOTO_MAX_EDGE = 2048;

/** A copy of the photo no larger than PHOTO_MAX_EDGE, or null if it can't be resized (keep the original then). */
async function shrinkPhoto(uri: string): Promise<string | null> {
  try {
    const ctx = ImageManipulator.manipulate(uri);
    let img = await ctx.renderAsync();
    const long = Math.max(img.width, img.height);
    if (long > PHOTO_MAX_EDGE) {
      ctx.resize(img.width >= img.height ? { width: PHOTO_MAX_EDGE } : { height: PHOTO_MAX_EDGE });
      img = await ctx.renderAsync();
    }
    const out = await img.saveAsync({ compress: 0.8, format: SaveFormat.JPEG });
    return out.uri;
  } catch {
    return null;
  }
}

/** Copy a picked photo into app storage (resized for backup) so it survives the picker's cache being cleared. */
export async function keepPhoto(uri: string): Promise<Photo> {
  await FileSystem.makeDirectoryAsync(PHOTO_DIR(), { intermediates: true }).catch(() => {});
  const dest = `${PHOTO_DIR()}${uuid()}.jpg`;
  const small = await shrinkPhoto(uri);
  if (small) {
    await FileSystem.moveAsync({ from: small, to: dest }).catch(() => FileSystem.copyAsync({ from: small, to: dest }));
  } else {
    await FileSystem.copyAsync({ from: uri, to: dest });
  }
  return { local: dest };
}

export async function saveDiscovery(d: Omit<Discovery, 'id' | 'user_id' | 'created_at' | 'updated_at' | 'mine'> & { id?: string }): Promise<string> {
  const db = await getDbBeside();
  const id = d.id ?? uuid();
  const now = Date.now();
  const me = store.get().me.id;
  const existing = await db.getFirstAsync<{ photos: string }>('SELECT photos FROM discoveries WHERE id = ?', id);
  if (existing) {
    // photos removed during editing: delete the files and the cloud copies
    const before: Photo[] = JSON.parse(existing.photos || '[]');
    for (const ph of before) {
      if (d.photos.some((p) => (p.local && p.local === ph.local) || (p.remote && p.remote === ph.remote))) continue;
      if (ph.local) await FileSystem.deleteAsync(ph.local, { idempotent: true }).catch(() => {});
      if (ph.remote) await db.runAsync("INSERT OR IGNORE INTO pending_deletes (kind, id) VALUES ('photo', ?)", ph.remote);
    }
    await db.runAsync(
      'UPDATE discoveries SET title = ?, note = ?, category = ?, lat = ?, lon = ?, visited_at = ?, photos = ?, shared = ?, wish = ?, updated_at = ?, synced = 0 WHERE id = ?',
      d.title, d.note, d.category, d.lat, d.lon, d.visited_at, JSON.stringify(d.photos), d.shared ? 1 : 0, d.wish ? 1 : 0, now, id,
    );
  } else {
    await db.runAsync(
      'INSERT INTO discoveries (id, user_id, title, note, category, lat, lon, visited_at, photos, shared, wish, created_at, updated_at, synced) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)',
      id, me, d.title, d.note, d.category, d.lat, d.lon, d.visited_at, JSON.stringify(d.photos), d.shared ? 1 : 0, d.wish ? 1 : 0, now, now,
    );
  }
  bumpData();
  requestBackup();
  if (!d.wish) await require('./challenges').checkChallenges(true).catch(() => {});
  require('./widgets').updateWidgetsSoon();
  return id;
}

export async function deleteDiscovery(id: string) {
  const db = await getDbBeside();
  const r = await db.getFirstAsync<{ photos: string }>('SELECT photos FROM discoveries WHERE id = ?', id);
  if (!r) return;
  for (const ph of JSON.parse(r.photos || '[]') as Photo[]) {
    if (ph.local) await FileSystem.deleteAsync(ph.local, { idempotent: true }).catch(() => {});
    if (ph.remote) await db.runAsync("INSERT OR IGNORE INTO pending_deletes (kind, id) VALUES ('photo', ?)", ph.remote);
  }
  await db.runAsync('DELETE FROM discoveries WHERE id = ?', id);
  await db.runAsync("INSERT OR IGNORE INTO pending_deletes (kind, id) VALUES ('discovery', ?)", id);
  bumpData();
  requestBackup();
}
