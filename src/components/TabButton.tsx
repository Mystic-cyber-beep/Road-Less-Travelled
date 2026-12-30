import React from 'react';
import { Pressable, PressableStateCallbackType, StyleSheet, View, useWindowDimensions } from 'react-native';
import { tabSizes } from './tabBar';

/**
 * One tab. The whole cell can be pressed; the chosen one has a rounded shape behind its picture, with the word under it,
 * so no word is ever cut by the shape or by the bar's round ends.
 */
export function TabButton({ children, style, fill, ref: _ref, ...p }: { children?: React.ReactNode; style?: any; fill: string; ref?: any; [k: string]: any }) {
  const on = !!(p['aria-selected'] ?? p.accessibilityState?.selected), { chosen } = tabSizes(useWindowDimensions().width);
  const { backgroundColor: _square, borderRadius: _r, ...rest } = StyleSheet.flatten(style) ?? {};
  return (
    <Pressable {...p} android_ripple={undefined}
      style={({ pressed }: PressableStateCallbackType) => [rest, { flex: 1, padding: 0, alignItems: 'center', justifyContent: 'flex-start', opacity: pressed && !on ? 0.6 : 1 }]}>
      <View pointerEvents="none" testID={on ? 'tab-highlight' : undefined}
        style={{ position: 'absolute', top: chosen.top, alignSelf: 'center', width: chosen.width, height: chosen.height, borderRadius: chosen.height / 2, backgroundColor: on ? fill : 'transparent' }} />
      {children}
    </Pressable>
  );
}
