import { useSyncExternalStore } from 'react';

/**
 * Which colour the phone's own clock, signal and battery should be, decided in one place. Each screen asks
 * while it is showing (components/brand.tsx) and the app's root layout applies the answer. The latest to ask
 * wins; with nobody asking it follows the theme. Two places setting it separately left dark icons on the
 * green Home header each time the app was opened: the root drew again after Home had asked.
 */
export type BarStyle = 'light' | 'dark';
let asks: { style: BarStyle }[] = [];
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());

/** Returns the way to take the request back, whatever order screens come and go in. */
export function askStatusBar(style: BarStyle): () => void {
  const ask = { style };
  asks = [...asks, ask];
  tell();
  return () => { asks = asks.filter((a) => a !== ask); tell(); };
}

export const wantedStatusBar = (): BarStyle | null => asks[asks.length - 1]?.style ?? null;

export const useWantedStatusBar = () =>
  useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, wantedStatusBar);
