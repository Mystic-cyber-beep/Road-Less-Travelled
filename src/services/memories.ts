import { useEffect, useState } from 'react';
import { getDb, kvGet } from '../data/db';
import { MemJourney, MemPlace, MonthMemory, monthMemories } from '../core/memories';
import { store, useApp } from '../state/store';
import { photoUrl } from './sync';

export async function loadMemories(): Promise<MonthMemory[]> {
  const me = store.get().me.id;
  const db = await getDb();
  const js = await db.getAllAsync<MemJourney>(
    "SELECT id, started_at, ended_at, distance_m, new_m, title, route, places, purpose, activity, photos, note FROM journeys WHERE user_id = ? AND status = 'complete'", me);
  const ps = await db.getAllAsync<MemPlace>('SELECT id, title, category, visited_at, photos FROM discoveries WHERE user_id = ? AND wish = 0', me);
  const unlocked = await kvGet<Record<string, number>>(`achievements:${me}`, {});
  return monthMemories(js, ps, unlocked);
}

export function useMemories(): MonthMemory[] | null {
  const version = useApp((s) => s.dataVersion);
  const [m, setM] = useState<MonthMemory[] | null>(null);
  useEffect(() => { loadMemories().then(setM).catch(() => setM([])); }, [version]);
  return m;
}

/** A photo's displayable address: local files as they are, backed-up ones through a private link. */
export function usePhotoUri(uri: string | undefined): string | undefined {
  const local = uri && (uri.startsWith('file:') || uri.startsWith('/') || uri.startsWith('content:'));
  const [u, setU] = useState<string | undefined>(local ? uri : undefined);
  useEffect(() => {
    if (!uri || local) { setU(uri); return; }
    let live = true;
    photoUrl(uri).then((x) => live && setU(x ?? undefined)).catch(() => {});
    return () => { live = false; };
  }, [uri, local]);
  return u;
}
