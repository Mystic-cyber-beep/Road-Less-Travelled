import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { View } from 'react-native';
import { stopWarning } from '../core/stopWarnings';
import { useTheme } from '../theme';
import { T } from './ui';

/** What could hurt somebody or turn them back, said before they set off and not first when they're there. Nothing when there is nothing. */
export function BeforeYouGo({ items }: { items: { name?: string; texts: (string | null | undefined)[] }[] }) {
  const t = useTheme(), said = items.map((x) => ({ name: x.name, w: stopWarning(x.texts) })).filter((x) => x.w);
  if (!said.length) return null;
  return (
    <View style={{ backgroundColor: t.card, borderRadius: 16, borderWidth: 2, borderColor: t.accentText, padding: 14, gap: 8 }}>
      <T style={{ fontWeight: '800', fontSize: 16 }}>Know before you go</T>
      {said.map(({ name, w }) => (
        <View key={`${name}${w!.text}`} accessible accessibilityLabel={`${name ? `${name}: ` : ''}${w!.text}`} style={{ flexDirection: 'row', gap: 10 }}>
          <Ionicons name={w!.icon} size={21} color={t.accentText} style={{ marginTop: 1 }} />
          <View style={{ flex: 1 }}><T style={{ color: t.accentText, fontWeight: '800', fontSize: 16, lineHeight: 22 }}>{w!.text}</T>{name ? <T style={{ fontSize: 14.5, lineHeight: 20 }}>{name}</T> : null}</View>
        </View>
      ))}
    </View>
  );
}
