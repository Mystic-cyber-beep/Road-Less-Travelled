import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cardShadow, useTheme } from '../theme';
import { Press } from './motion';

/**
 * The one way back, the same on every page you go into: a 48 circle with an arrow, top left. On a map, a photo or a drawing (`over`) it is
 * white with a soft shadow; on a page's own paper it is a shade of the paper. `float`: it puts itself in the corner.
 * A cross is only for something that came up from the bottom, and stands on the right.
 */
export function BackButton({ over, float, onPress, label = 'Back', home = '/' }: { over?: boolean; float?: boolean; onPress?: () => void; /** what a screen reader says for it */ label?: string; /** where it goes when this page was opened by a link */ home?: string }) {
  const t = useTheme(), insets = useSafeAreaInsets();
  return (
    <Press onPress={onPress ?? (() => (router.canGoBack() ? router.back() : router.dismissTo(home as never)))} accessibilityRole="button" accessibilityLabel={label} hitSlop={6}
      style={[{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: over || float ? '#FFFFFF' : t.cardAlt }, over || float ? cardShadow(t) : null, float ? { position: 'absolute', left: insets.left + 16, top: insets.top + 8 } : null]}>
      <Ionicons name="arrow-back" size={24} color={over || float ? '#16262B' : t.text} />
    </Press>
  );
}
