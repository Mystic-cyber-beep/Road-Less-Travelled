import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import React, { ReactNode, useCallback, useEffect, useState } from 'react';
import { TextInputProps, View } from 'react-native';
import { nameWarning } from '../core/nameHints';
import { useTheme } from '../theme';
import { Input, T } from './ui';

let next: string | null = null;
/** Said on the page they go back to. */
export const sayNext = (text: string) => { next = text; };
/** What was just done, or didn't work, for a few seconds. It has its own line above the main button, so it covers nothing. */
export function useSaid(): [string | null, (text: string) => void] {
  const [said, say] = useState<string | null>(null);
  useFocusEffect(useCallback(() => { if (next) { say(next); next = null; } }, []));
  useEffect(() => { if (!said) return; const t = setTimeout(() => say(null), 6000); return () => clearTimeout(t); }, [said]);
  return [said, say];
}

/** The one main button of a page, always in reach under what scrolls. The page's own padding already clears the phone's edge. */
export function Foot({ children, said }: { children: ReactNode; said?: string | null }) {
  const t = useTheme();
  return <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, gap: 8, backgroundColor: t.bg, borderTopWidth: 1, borderColor: t.border }}>{said ? <View accessibilityLiveRegion="polite"><T center cap={1.4} style={{ fontWeight: '700' }}>{said}</T></View> : null}{children}</View>;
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

/** `kept`: the copy they've chosen has no notes in it. */
export function NoteInput({ label, value, onChangeText, kept, on = 'report', ...rest }: { kept?: boolean; on?: 'report' | 'form'; label: string; value: string; onChangeText: (v: string) => void } & Pick<TextInputProps, 'placeholder' | 'maxLength'>) {
  return (
    <View style={{ gap: 8 }}>
      <Input label={label} accessibilityLabel={label} value={value} onChangeText={onChangeText} multiline style={{ minHeight: 76, textAlignVertical: 'top' }} {...rest} />
      {kept ? <T variant="small">It stays on this phone. The report you’ve chosen leaves notes out.</T> : nameWarning(value) ? <NameNudge text={value} /> : <T variant="small">It’s printed on the {on}. Leave out other people’s names, health and addresses.</T>}
    </View>
  );
}
