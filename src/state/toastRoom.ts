import { useFocusEffect } from 'expo-router';
import { useCallback, useSyncExternalStore } from 'react';

/** How far under the phone's clock a message comes in: under whatever buttons the showing page has at its top, never over them. */
const USUAL = 70;
let asks: { top: number }[] = [];
const listeners = new Set<() => void>(), tell = () => listeners.forEach((l) => l());
/** A page with more than one row of buttons at its top says where they end, for as long as it is in front. */
export function useToastUnder(top: number) {
  useFocusEffect(useCallback(() => {
    if (top <= USUAL) return;
    const ask = { top }; asks = [...asks, ask]; tell();
    return () => { asks = asks.filter((a) => a !== ask); tell(); };
  }, [top]));
}
export const useToastTop = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => asks[asks.length - 1]?.top ?? USUAL);
