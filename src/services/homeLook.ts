import { useEffect, useState } from 'react';
import { SHOW } from '../config/release';
import { kvGet, kvSet } from '../data/db';

/** Which Home to show, while Kara chooses. Test builds only (SHOW.testTools): every other build has the Home it has now. */
export type HomeLook = 'now' | 'photo' | 'postcard' | 'road';
export const HOME_LOOKS: readonly (readonly [HomeLook, string])[] = [['now', 'As now'], ['photo', 'A. The photo'], ['postcard', 'B. The postcard'], ['road', 'C. The road']];
const KEY = 'home:look', subs = new Set<(x: HomeLook) => void>();
let held: HomeLook | null = null;
const known = (x: unknown): HomeLook => HOME_LOOKS.find(([k]) => k === x)?.[0] ?? 'now';
export async function setHomeLook(x: HomeLook) { held = x; subs.forEach((f) => f(x)); await kvSet(KEY, x); }
export function useHomeLook(): HomeLook {
  const [look, setLook] = useState<HomeLook>(held ?? 'now');
  useEffect(() => {
    if (!SHOW.testTools) return;
    subs.add(setLook);
    if (held === null) kvGet<string>(KEY, 'now').then((x) => { held ??= known(x); setLook(held); }, () => {});
    return () => { subs.delete(setLook); };
  }, []);
  return SHOW.testTools ? look : 'now';
}
