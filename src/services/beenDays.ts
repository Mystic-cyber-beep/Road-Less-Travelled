import { useEffect, useState } from 'react';
import type { Pin } from '../core/pins';
import { getDb } from '../data/db';
import { store, useApp } from '../state/store';

/**
 * The day you were at a pin, for its postmark, and only when the phone really knows it: the date on the memory you
 * saved there, or else your own recorded trip that came within about 100 metres before you ticked it.
 * The day you pressed "I've been here" isn't used: you may have pressed it a year later. No day: the postmark has none.
 */
export async function beenDays(pins: Pin[]): Promise<Record<string, number>> {
  const out: Record<string, number> = {}, been = pins.filter((p) => p.visitedAt), me = store.get().me.id;
  if (!been.length) return out;
  const db = await getDb();
  for (const p of been) {
    const saved = p.discoveryId ? await db.getFirstAsync<{ visited_at: number }>('SELECT visited_at FROM discoveries WHERE id = ? AND wish = 0', p.discoveryId) : null;
    if (saved?.visited_at) { out[p.id] = saved.visited_at; continue; }
    const [lon, lat] = p.place.lonlat, dy = 0.0009, dx = dy / Math.max(0.2, Math.cos((lat * Math.PI) / 180)), ticked = p.visitedAt as number;
    const near = await db.getFirstAsync<{ at: number | null }>(
      'SELECT MAX(CASE WHEN last_at <= ? THEN last_at ELSE first_at END) AS at FROM explored WHERE user_id = ? AND lat1 BETWEEN ? AND ? AND lon1 BETWEEN ? AND ? AND first_at <= ?',
      ticked, me, lat - dy, lat + dy, lon - dx, lon + dx, ticked);
    if (near?.at) out[p.id] = near.at;
  }
  return out;
}

export function useBeenDays(pins: Pin[]): Record<string, number> {
  const version = useApp((s) => s.dataVersion);
  const [days, setDays] = useState<Record<string, number>>({});
  const key = pins.filter((p) => p.visitedAt).map((p) => p.id + p.visitedAt).join();
  useEffect(() => {
    let live = true;
    beenDays(pins).then((d) => { if (live) setDays(d); }, () => {});
    return () => { live = false; };
  }, [key, version]);
  return days;
}
