import { onAccountChange } from '../state/accountChange';
import { useEffect, useState } from 'react';
import * as S from '../core/socialShare';
import { kvGet, kvSet } from '../data/db';
import { communityState, currentActor } from './communityTest';

/**
 * Who said yes to their postcard being shared on Road Less Travelled's own social pages. TEST MODE: kept on this phone with the made-up
 * community. Nothing is sent, and nothing is ever posted by the app. The server's side is prepared, not applied
 * (supabase/migrations/20261231_social_share.sql). The terms and the privacy page need this in them before launch.
 */
const KEY = 'social:test:v1';
let state: S.SocialState | null = null;
const listeners = new Set<() => void>();
async function load(): Promise<S.SocialState> {
  if (!state) { const had = await kvGet<S.SocialState | null>(KEY, null); state ??= { ...S.NO_SOCIAL, ...had }; }
  return state;
}
onAccountChange(async () => { state = null; await load(); listeners.forEach((f) => f()); });
async function commit(changed: S.SocialState) { const next = S.tidy(changed, await communityState()); state = next; await kvSet(KEY, next); listeners.forEach((f) => f()); }

export async function sayYes(postId: string, o: { name: S.ShownName; adult: boolean }): Promise<void> { const c = await communityState(); await commit(S.sayYes(await load(), c, currentActor(), postId, o)); }
export async function takeBack(postId: string): Promise<void> { await commit(S.takeBack(await load(), currentActor(), postId)); }
export async function mark(key: string, what: 'up' | 'down'): Promise<void> { const c = await communityState(); await commit(S.mark(await load(), c, currentActor(), key, what)); }
export function useSocial(): S.SocialState {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((x) => x + 1); listeners.add(f); load().then(f).catch(() => {}); return () => { listeners.delete(f); }; }, []);
  return state ?? S.NO_SOCIAL;
}
/** For tests: forget what's loaded. */
export const _resetSocial = () => { state = null; };
