import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { useStatusBar } from './brand';
import { BigTitle, OffHeader, OnHeader } from './ui';

/**
 * The top of every page you go into: a way back and the page's name in the app's big lettering, on the page's own paper
 * like the main pages. The navigator draws it (app/_layout.tsx), so a page only has to have a title.
 */
export function PageBar({ title, onBack, backLabel = 'Back', right, bg, ink }: { title: string; onBack?: () => void; /** what a screen reader says for it */ backLabel?: string; right?: React.ReactNode; /** a page with its own colours, such as photos on black */ bg?: string; ink?: string }) {
  const t = useTheme(), insets = useSafeAreaInsets(), { width } = useWindowDimensions();
  const [taken, setTaken] = React.useState(0);
  useStatusBar(bg || t.dark ? 'light' : 'dark');
  const Band = bg ? OnHeader : OffHeader;
  return (
    <Band>
      <View style={{ backgroundColor: bg ?? t.bg, paddingTop: insets.top + 8, paddingBottom: 12, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {onBack ? (
          <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel={backLabel} style={({ pressed }) => ({ width: 48, height: 48, borderRadius: 16, backgroundColor: bg ? t.card : t.cardAlt, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1 })}>
            <Ionicons name="chevron-back" size={24} color={t.text} />
          </Pressable>
        ) : null}
        <View style={{ flex: 1, minHeight: 48, justifyContent: 'center' }}>
          {title ? <BigTitle width={width - 32 - (onBack ? 60 : 0) - (right ? taken + 12 : 0)} max={34} lines={2} color={ink ?? t.text}>{title}</BigTitle> : null}
        </View>
        {right ? <View onLayout={(e) => setTaken(Math.ceil(e.nativeEvent.layout.width))} style={{ minWidth: 48, minHeight: 48, borderRadius: 16, backgroundColor: bg ? t.card : t.cardAlt, alignItems: 'center', justifyContent: 'center' }}>{right}</View> : null}
      </View>
    </Band>
  );
}
