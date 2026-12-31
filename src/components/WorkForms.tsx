import { Ionicons } from '@expo/vector-icons';
import React, { ReactNode } from 'react';
import { TextInputProps, View } from 'react-native';
import { nameWarning } from '../core/nameHints';
import { useTheme } from '../theme';
import { Input, T } from './ui';

/** The one main button of a page, always in reach under what scrolls. The page's own padding already clears the phone's edge. */
export function Foot({ children }: { children: ReactNode }) {
  const t = useTheme();
  return <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, gap: 8, backgroundColor: t.bg, borderTopWidth: 1, borderColor: t.border }}>{children}</View>;
}

/** Said beside a note that seems to name somebody. It never stops anything, and it is never printed. */
export function NameNudge({ text, where }: { text: string | null | undefined; where?: string }) {
  const t = useTheme(), w = nameWarning(text);
  return w ? (
    <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
      <Ionicons name="eye-off-outline" size={20} color={t.accentText} /><T style={{ flex: 1 }} color={t.accentText}>{where ? `${where}: ` : ''}{w}</T>
    </View>
  ) : null;
}

export function NoteInput({ label, value, onChangeText, ...rest }: { label: string; value: string; onChangeText: (v: string) => void } & Pick<TextInputProps, 'placeholder' | 'maxLength'>) {
  return (
    <View style={{ gap: 8 }}>
      <Input label={label} accessibilityLabel={label} value={value} onChangeText={onChangeText} multiline style={{ minHeight: 76, textAlignVertical: 'top' }} {...rest} />
      {nameWarning(value) ? <NameNudge text={value} /> : <T variant="small">It’s printed on the report. Leave out other people’s names, health and addresses.</T>}
    </View>
  );
}
