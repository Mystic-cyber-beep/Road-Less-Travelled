import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { ActivityIndicator, Pressable, Text } from 'react-native';
import { usePoster } from './LittleScene';
import { IconName } from './ui';

/** The one big button of a poster screen. `soft`: the same size, for a second choice of equal worth. */
export function BigButton({ title, icon, onPress, soft, busy, disabled, light, testID }: { title: string; testID?: string; icon?: IconName; onPress: () => void; soft?: boolean; busy?: boolean; disabled?: boolean; /** over a photo */ light?: boolean }) {
  const c = usePoster();
  const bg = light ? '#FFF1DC' : soft ? c.soft : c.go, fg = light ? '#8E2A14' : soft ? c.ink : c.goInk;
  return (
    <Pressable testID={testID} onPress={onPress} disabled={disabled || busy} accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ busy, disabled: disabled || busy }}
      style={({ pressed }) => ({ minHeight: 60, paddingHorizontal: 20, paddingVertical: 8, borderRadius: 18, backgroundColor: bg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, opacity: disabled ? 0.5 : pressed ? 0.88 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] })}>
      {busy ? <ActivityIndicator color={fg} /> : icon ? <Ionicons name={icon} size={22} color={fg} /> : null}
      <Text maxFontSizeMultiplier={1.4} style={{ color: fg, fontFamily: 'Barlow_700Bold', fontSize: 19, lineHeight: 24, flexShrink: 1, textAlign: 'center' }}>{title}</Text>
    </Pressable>
  );
}
