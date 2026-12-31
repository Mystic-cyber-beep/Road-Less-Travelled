import { useEffect, useState } from 'react';
import { ALL, FeedScope } from '../core/postRegions';
import { kvGet, kvSet } from '../data/db';
import { onAccountChange } from '../state/accountChange';
import { onForget } from '../state/forget';

/** The community feed's place filter (All world, Nearby, or a country → region → destination), kept between visits. */
const KEY = 'community:feed:scope';
let scope: FeedScope | null = null;
const listeners = new Set<() => void>();

function valid(x: any): x is FeedScope {
  if (!x || typeof x !== 'object') return false;
  if (x.kind === 'all') return true;
  if (x.kind === 'nearby') return typeof x.km === 'number' && x.km > 0 && x.km <= 500;
  if (x.kind === 'place') return typeof x.name === 'string' && Array.isArray(x.lonlat) && x.lonlat.length === 2 && x.lonlat.every((n: any) => typeof n === 'number') && typeof x.radiusKm === 'number' && ['country', 'admin', 'place'].includes(x.level);
  return x.kind === 'region' && typeof x.country === 'string' && /^[A-Z]{2}$/.test(x.country);
}

const tell = () => listeners.forEach((f) => f());
/** The one stored now: somebody else's, or theirs again. */
export const feedScopeAgain = async () => { const x = await kvGet<FeedScope | null>(KEY, null).catch(() => null); scope = valid(x) ? x : ALL; tell(); };
onAccountChange(feedScopeAgain);
onForget(() => { scope = null; tell(); }); // a place somebody chose. Only here in memory: what is stored is put away with its owner (data/whose.ts)

export async function setFeedScope(next: FeedScope): Promise<void> {
  scope = next;
  tell();
  await kvSet(KEY, next).catch(() => {});
}

export function useFeedScope(): FeedScope {
  const [, setV] = useState(0);
  useEffect(() => {
    const f = () => setV((v) => v + 1);
    listeners.add(f);
    if (!scope) kvGet<FeedScope | null>(KEY, null).then((x) => { if (!scope) { scope = valid(x) ? x : ALL; listeners.forEach((g) => g()); } }).catch(() => {});
    return () => { listeners.delete(f); };
  }, []);
  return scope ?? ALL;
}
