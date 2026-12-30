import React from 'react';
import { Platform, Pressable, PressableStateCallbackType, StyleSheet, View } from 'react-native';
import { TAB_BAR } from './tabBar';

/**
 * One tab in the floating bar. The whole cell can be pressed; the chosen one has a rounded shape drawn
 * inside it at its own size. (The bar's built-in highlight is a square trimmed by a rounded cell, which cut
 * it flat along the top and bottom.)
 */
export function TabButton({ children, style, fill, ref: _ref, ...p }: { children?: React.ReactNode; style?: any; fill: string; ref?: any; [k: string]: any }) {
  const on = !!(p['aria-selected'] ?? p.accessibilityState?.selected);
  const { backgroundColor: _square, borderRadius: _r, ...rest } = StyleSheet.flatten(style) ?? {};
  return (
    <Pressable {...p} android_ripple={undefined}
      style={({ pressed }: PressableStateCallbackType) => [rest, { flex: 1, padding: 0, alignItems: 'center', justifyContent: 'center', opacity: pressed && !on ? 0.6 : 1 }]}>
      <View pointerEvents="none" testID={on ? 'tab-highlight' : undefined}
        style={{ position: 'absolute', top: TAB_BAR.inset, bottom: TAB_BAR.inset, left: 1, right: 1, borderRadius: TAB_BAR.radius - TAB_BAR.inset - 4, ...(Platform.OS === 'ios' ? { borderCurve: 'continuous' as const } : null), backgroundColor: on ? fill : 'transparent' }} />
      {children}
    </Pressable>
  );
}
