import { useEffect, useState } from 'react';
import { LonLat } from '../core/geo';
import { stretches } from '../core/wayLit';
import { getDb } from '../data/db';
import { store, useApp } from '../state/store';

/** Which of the lamps from here to a place are lit: worked out on this phone, from this person's own roads. */
export async function wayLit(here: LonLat, to: LonLat, lamps: number): Promise<boolean[]> {
  const db = await getDb(), me = store.get().me.id, out: boolean[] = [];
  for (const b of stretches(here, to, lamps)) out.push(!!(await db.getFirstAsync('SELECT 1 AS x FROM explored WHERE lat1 BETWEEN ? AND ? AND lon1 BETWEEN ? AND ? AND user_id = ? LIMIT 1', b.s, b.n, b.w, b.e, me)));
  return out;
}
/** null until it is known. */
export function useWayLit(here: LonLat | null, to: LonLat | null, lamps: number): boolean[] | null {
  const version = useApp((s) => s.dataVersion), key = here && to ? [...here, ...to].map((n) => n.toFixed(2)).join() : '', [lit, setLit] = useState<boolean[] | null>(null);
  useEffect(() => {
    let live = true;
    if (here && to) wayLit(here, to, lamps).then((x) => { if (live) setLit(x); }, () => {}); else setLit(null);
    return () => { live = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, lamps, version]);
  return lit;
}
