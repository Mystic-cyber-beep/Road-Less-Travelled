import { useCallback, useRef, useSyncExternalStore } from 'react';
import { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

/** Where a page with a wall of pins on it is scrolled to. It is kept out of the page's own state: only the prints that come near, or go far, are drawn again. */
export interface WallScroll { screen: { y: number; h: number }; box: number; listen: (f: () => void) => () => void; /** something was laid out: look again, once, when they all have been */ tell: () => void }

export function makeWallScroll(): WallScroll & { onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => void; onLayout: (e: LayoutChangeEvent) => void; onBox: (e: LayoutChangeEvent) => void } {
  const heard = new Set<() => void>(), now = () => heard.forEach((f) => f());
  let soon: ReturnType<typeof setTimeout> | null = null;
  const tell = () => { soon ??= setTimeout(() => { soon = null; now(); }, 50); };
  const w = {
    screen: { y: 0, h: 0 }, box: 0, tell,
    listen: (f: () => void) => { heard.add(f); return () => { heard.delete(f); }; },
    onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => { const { contentOffset: o, layoutMeasurement: l } = e.nativeEvent; w.screen = { y: o.y, h: l.height || w.screen.h }; now(); },
    /** the scrolling page itself */
    onLayout: (e: LayoutChangeEvent) => { w.screen = { ...w.screen, h: e.nativeEvent.layout.height }; tell(); },
    /** the part of the page the wall is in */
    onBox: (e: LayoutChangeEvent) => { w.box = e.nativeEvent.layout.y; tell(); },
  };
  return w;
}
export function useWallScroll() {
  const ref = useRef<ReturnType<typeof makeWallScroll> | null>(null);
  return (ref.current ??= makeWallScroll());
}
/** Whether something on the page has its picture now. Only it is drawn again when that changes. */
export const useUp = (scroll: WallScroll, up: () => boolean): boolean => useSyncExternalStore(useCallback((f: () => void) => scroll.listen(f), [scroll]), up);
