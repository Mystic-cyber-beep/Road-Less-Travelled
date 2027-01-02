import { useSegments } from 'expo-router';
import React, { ReactNode, createContext, useContext, useRef } from 'react';
import { Pressable, PressableStateCallbackType, StyleSheet, useWindowDimensions } from 'react-native';
import { feel, Slide, Swap } from './motion';
import { TAB_BAR, tabSizes } from './tabBar';

/**
 * One tab. The whole cell can be pressed; the chosen one has a rounded shape behind its picture (TabShape below, which slides from
 * one to the next), with the word under it, so no word is ever cut by the shape or by the bar's round ends.
 */
export function TabButton({ children, style, ref: _ref, onPress, ...p }: { children?: React.ReactNode; style?: any; onPress?: (e: any) => void; ref?: any; [k: string]: any }) {
  const on = !!(p['aria-selected'] ?? p.accessibilityState?.selected);
  const { backgroundColor: _square, borderRadius: _r, ...rest } = StyleSheet.flatten(style) ?? {};
  return (
    <Pressable {...p} onPress={(e) => { if (!on) feel.tick(); onPress?.(e); }} android_ripple={undefined}
      style={({ pressed }: PressableStateCallbackType) => [rest, { flex: 1, padding: 0, alignItems: 'center', justifyContent: 'flex-start', opacity: pressed && !on ? 0.6 : 1 }]}>
      <On.Provider value={on}>{children}</On.Provider>
    </Pressable>
  );
}

const On = createContext(false);
/** A tab's picture, and the one it has while it is the chosen one. (The bar draws both of its own over each other and swaps them in one go, before the shape has got there.) */
export const TabIcon = ({ chosen, other }: { chosen: ReactNode; other: ReactNode }) => <Swap on={useContext(On)} chosen={chosen} other={other} />;

/** The rounded shape behind the chosen tab, drawn with the bar. `tabs`: the ones on the bar, in order. On a page over the tabs it stays where it was. */
export function TabShape({ tabs, fill }: { tabs: readonly string[]; fill: string }) {
  const { chosen, pad } = tabSizes(useWindowDimensions().width), { width } = useWindowDimensions(), cell = (width - TAB_BAR.side * 2 - pad * 2) / tabs.length;
  const [group, page] = useSegments() as string[], now = group === '(tabs)' ? tabs.indexOf(page ?? 'index') : -1, last = useRef(Math.max(0, now));
  if (now >= 0) last.current = now;
  return <Slide testID="tab-highlight" to={pad + cell * last.current + (cell - chosen.width) / 2} style={{ position: 'absolute', left: 0, top: chosen.top, width: chosen.width, height: chosen.height, borderRadius: chosen.height / 2, backgroundColor: fill }} />;
}
