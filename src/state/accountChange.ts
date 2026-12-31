import { useSyncExternalStore } from 'react';

/**
 * Somebody else has signed in on this phone (never the first sign-in, nor the same person again). Whatever keeps something of
 * the account's in memory forgets it here, and reads what is stored now.
 */
let times = 0;
const forget = new Set<() => unknown>(), screens = new Set<() => void>();
export const onAccountChange = (f: () => unknown) => { forget.add(f); };
export const accountTimes = () => times;
export async function accountChanged() {
  times++;
  // all begin at once: one that has to wait for the storage doesn't leave the next still holding theirs
  await Promise.all([...forget].map(async (f) => { try { await f(); } catch (e) { console.warn('[account]', String(e)); } }));
  screens.forEach((f) => f());
}
export const useAccountTimes = () => useSyncExternalStore((f) => { screens.add(f); return () => { screens.delete(f); }; }, accountTimes, accountTimes);
