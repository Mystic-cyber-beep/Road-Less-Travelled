import React, { ReactNode } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Path, Text as SvgText } from 'react-native-svg';
import { BIG_FONT, deviceLocale } from '../theme';

/** Card, ink and the postmark's red: a postcard is the same in every theme, like a real one. */
export const CARD = { paper: '#FFFDF8', ink: '#2A1410', mark: '#A8321A' } as const;

/** The paper around a postcard: a white border, a soft shadow and a slight lean, as if it had been put down by hand. */
export function PaperCard({ width, lean = 0, pad = 8, children }: { width: number; lean?: number; pad?: number; children: ReactNode }) {
  return (
    <View style={{ width, padding: pad, backgroundColor: CARD.paper, borderRadius: 4, transform: [{ rotate: `${lean}deg` }], shadowColor: '#000', shadowOpacity: 0.22, shadowRadius: 9, shadowOffset: { width: 0, height: 4 }, elevation: 5 }}>
      {children}
    </View>
  );
}

/** The two lines of a postmark: the day and the year, or that you've been, when the day isn't known. */
export const postmarkWords = (at: number | null) => (at == null ? ['Been', 'here'] : [new Date(at).toLocaleDateString(deviceLocale(), { day: 'numeric', month: 'short' }), String(new Date(at).getFullYear())]);

/**
 * A postmark: you have been here, and on which day, if the phone knows the day. Never given to somewhere still to go.
 * It is on its own round of paper, so it can be read on any photo. Whatever it is on says the same words aloud.
 */
export function Postmark({ at, size = 62 }: { at: number | null; size?: number }) {
  const [a, b] = postmarkWords(at), s = Math.min(24, 74 / (0.58 * Math.max(a.length, 1)));
  return (
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ transform: [{ rotate: '-11deg' }] }}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Circle cx={50} cy={50} r={50} fill={CARD.paper} />
        <Circle cx={50} cy={50} r={44} stroke={CARD.mark} strokeWidth={4} fill="none" />
        <Path d="M27 24 q6 -6 11.5 0 t11.5 0 t11.5 0 t11.5 0 M27 80 q6 -6 11.5 0 t11.5 0 t11.5 0 t11.5 0" stroke={CARD.mark} strokeWidth={3.5} fill="none" strokeLinecap="round" />
        <SvgText x={50} y={49} textAnchor="middle" fontFamily={BIG_FONT} fontSize={s} fill={CARD.mark}>{a}</SvgText>
        <SvgText x={50} y={69} textAnchor="middle" fontFamily={BIG_FONT} fontSize={at == null ? s : 20} fill={CARD.mark}>{b}</SvgText>
      </Svg>
    </View>
  );
}
