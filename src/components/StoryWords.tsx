import React from 'react';
import { View } from 'react-native';
import { fmtKm, fmtShort } from '../theme';
import { Row, T } from './ui';

/**
 * What this part of the story is called and how far it has gone, on the plain strip under the map: never over the map's own names
 * or its lamps. Always the same height, so the map keeps still as the words change. On a small or sideways screen it is one line.
 */
export const wordsHeight = (one: boolean, fontScale: number) => { const a = Math.ceil(30 * Math.min(fontScale, CAP)), b = Math.ceil(22 * Math.min(fontScale, CAP)); return one ? a : a + b; };
const CAP = 1.4;

export function StoryWords({ title, under, walked, whole, unsure, one, fontScale, color }: { title: string; /** said under it when there is nothing to count */ under: string; walked: number | null; /** this part is finished */ whole: boolean; /** metres, when the phone wasn't sure */ unsure: number | null; one: boolean; fontScale: number; color: string }) {
  const far = walked != null && walked >= 1 ? `${walked < 1000 ? fmtShort(walked) : fmtKm(walked)}${whole ? '' : ' so far'}` : '';
  const doubt = unsure ? (one ? `Give or take ${fmtShort(unsure)}` : `Somewhere in the shaded part, give or take ${fmtShort(unsure)}`) : '';
  const more = doubt || far || (one || under === title ? '' : under), h = wordsHeight(one, fontScale);
  const first = <T cap={CAP} color={color} numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: 'Barlow_700Bold', fontSize: 24, lineHeight: 30, letterSpacing: -0.3, flexShrink: 1 }}>{title}</T>;
  const second = more ? <T cap={one ? CAP : 1.2} color={color} numberOfLines={1} adjustsFontSizeToFit style={{ fontWeight: '700', fontSize: 16, lineHeight: 22, fontVariant: ['tabular-nums'], ...(one ? { flexShrink: 0, maxWidth: '55%' } : {}) }}>{more}</T> : null;
  return one ? <Row gap={12} style={{ height: h, justifyContent: 'space-between', alignItems: 'center' }}>{first}{second}</Row> : <View style={{ height: h }}>{first}{second}</View>;
}
