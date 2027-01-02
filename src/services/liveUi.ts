import { usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { useLive, useLiveUpdates, useOpenAppPosition } from './live';

/** A clock that ticks slowly, for "2 min ago" and "45 min left". */
export function useNow(every = 15_000): number {
  const [now, set] = useState(Date.now());
  useEffect(() => { const id = setInterval(() => set(Date.now()), every); return () => clearInterval(id); }, [every]);
  return now;
}
/** Once, at the top of the app and under no page: an invitation that opens the app goes straight to its page, with no tabs behind it. Quicker while something live is on screen. */
export function LiveKeeper() {
  const path = usePathname();
  const any = useLive().sessions.length > 0;
  useLiveUpdates(path.startsWith('/live') || (path === '/' && any));
  useOpenAppPosition();
  return null;
}
/** Is the strip above the tab bar showing? Screens leave room for it. */
export function useLiveStrip(): boolean { const s = useLive(); return s.sessions.length > 0 || s.stopping || s.endedNear; }
