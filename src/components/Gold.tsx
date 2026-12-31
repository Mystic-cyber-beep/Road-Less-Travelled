import React from 'react';
import { Pressable } from 'react-native';
import { BIG_FONT } from '../theme';
import { NIGHT } from './UnlitScene';
import { T } from './ui';

/** The one big button on the street-light pages. */
export const Gold = ({ title, under, onPress, busy, red }: { title: string; under?: string; onPress: () => void; busy?: boolean; red?: boolean }) => (
  <Pressable onPress={onPress} disabled={busy} accessibilityRole="button" accessibilityLabel={title} accessibilityHint={under} accessibilityState={{ busy: !!busy, disabled: !!busy }}
    style={({ pressed }) => ({ minHeight: 68, borderRadius: 20, padding: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: red ? '#D43516' : NIGHT.gold, opacity: pressed ? 0.88 : 1 })}>
    <T cap={1.35} center color={red ? '#FFFFFF' : NIGHT.goldInk} style={{ fontFamily: BIG_FONT, fontSize: 24, lineHeight: 30 }}>{title}</T>
    {under ? <T cap={1.35} center color={NIGHT.goldInk} style={{ fontSize: 14, lineHeight: 19, fontWeight: '700' }}>{under}</T> : null}
  </Pressable>
);
