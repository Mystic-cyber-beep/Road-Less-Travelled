import React from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';
import { radius, useTheme } from '../theme';
import { Waiting } from './motion';

/**
 * The shapes of what is on its way, in the colour of a card, so the page is already itself. `label` is what a screen reader says.
 * rows: a small picture with words beside it. print: a big picture with its words under it. lines: words only.
 */
export function Shapes({ kind, n = 3, label, tint, style }: { kind: 'rows' | 'print' | 'lines'; n?: number; label: string; tint?: string; style?: StyleProp<ViewStyle> }) {
  const t = useTheme(), color = tint ?? t.cardAlt;
  const bar = (width: `${number}%`, height = 16) => <View style={{ width, height, borderRadius: height / 2, backgroundColor: color }} />;
  return (
    <Waiting label={label} style={style}>
      <View style={{ gap: kind === 'lines' ? 14 : 20 }}>
        {Array.from({ length: n }, (_, i) => kind === 'lines' ? <View key={i}>{bar(i % 3 === 2 ? '58%' : i % 3 ? '92%' : '78%')}</View>
          : kind === 'rows' ? <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}><View style={{ width: 92, height: 92, borderRadius: radius.photo, backgroundColor: color }} /><View style={{ flex: 1, gap: 12 }}>{bar(i % 2 ? '62%' : '80%', 20)}{bar('46%')}</View></View>
          : <View key={i} style={{ gap: 14 }}><View style={{ width: '100%', aspectRatio: 1.5, borderRadius: radius.photo, backgroundColor: color }} />{bar('66%', 22)}{bar('42%')}</View>)}
      </View>
    </Waiting>
  );
}
