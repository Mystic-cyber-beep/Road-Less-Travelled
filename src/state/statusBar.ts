import { useSyncExternalStore } from 'react';

/**
 * Which colour the phone's own clock, signal and battery should be, decided in one place. Each screen asks
 * while it is showing (components/brand.tsx) and the app's root layout applies the answer. The latest to ask
 * wins; with nobody asking it follows the theme. Two places setting it separately left dark icons on the
 * green Home header each time the app was opened: the root drew again after Home had asked.
 *
 * The same ask can say what suits the phone's own buttons at the bottom. Nearly every screen ends in a strip
 * of the theme's own background there (the tab bar, brand.tsx FooterShield, and the root layout), so nobody needs to; only a
 * screen that is dark, or a map, right down to the edge does.
 */
export type BarStyle = 'light' | 'dark';
let asks: { style: BarStyle; footer?: BarStyle }[] = [];
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());

/** Returns the way to take the request back, whatever order screens come and go in. */
export function askStatusBar(style: BarStyle, footer?: BarStyle): () => void {
  const ask = { style, footer };
  asks = [...asks, ask];
  tell();
  return () => { asks = asks.filter((a) => a !== ask); tell(); };
}

export const wantedStatusBar = (): BarStyle | null => asks[asks.length - 1]?.style ?? null;

export const useWantedStatusBar = () =>
  useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, wantedStatusBar);

/** Light or dark buttons at the bottom of the screen; the theme decides unless the showing screen asked. */
export const wantedFooter = (): BarStyle | null => asks[asks.length - 1]?.footer ?? null;
export const useWantedFooter = () =>
  useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, wantedFooter);
