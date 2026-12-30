import React from 'react';
import { Pressable, PressableStateCallbackType, StyleSheet, View } from 'react-native';
import { TAB_BAR } from './tabBar';

/** One tab. The whole cell can be pressed; the chosen one has a thick line across its top. */
export function TabButton({ children, style, fill, ref: _ref, ...p }: { children?: React.ReactNode; style?: any; fill: string; ref?: any; [k: string]: any }) {
  const on = !!(p['aria-selected'] ?? p.accessibilityState?.selected);
  const { backgroundColor: _square, borderRadius: _r, ...rest } = StyleSheet.flatten(style) ?? {};
  return (
    <Pressable {...p} android_ripple={undefined}
      style={({ pressed }: PressableStateCallbackType) => [rest, { flex: 1, padding: 0, alignItems: 'center', justifyContent: 'center', opacity: pressed && !on ? 0.6 : 1 }]}>
      {on ? <View pointerEvents="none" testID="tab-highlight" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: TAB_BAR.mark, backgroundColor: fill }} /> : null}
      {children}
    </Pressable>
  );
}
