import { useRef, useState } from 'react';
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

const PAGE = 16;
/** A long board is put up a screen or two at a time, as you get to it. `most` is how many are up so far. */
export function usePutUp(scroll: ReturnType<typeof makeWallScroll>, count: number) {
  const [most, setMost] = useState(PAGE);
  return { most, onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    scroll.onScroll(e);
    const { contentOffset: o, contentSize: c, layoutMeasurement: l } = e.nativeEvent;
    if (most < count && o.y + l.height * 2 > c.height) setMost((m) => m + PAGE);
  } };
}
