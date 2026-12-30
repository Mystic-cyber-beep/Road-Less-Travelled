import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { View } from 'react-native';
import { Pin } from '../core/pins';
import { cardShadow, useTheme } from '../theme';
import { PinPicture } from './PinPicture';
import { PAPER_WHITE } from './PostcardArt';

const LEAN = [-1.5, 6, -7];
/** A board, as the little stack of prints it is: the cover on top and the next two showing behind it. */
export function PrintStack({ pins, cover, width, height, flat }: { pins: Pin[]; cover: Pin | null; width: number; height: number; /** in a list: no lean and no shadow */ flat?: boolean }) {
  const t = useTheme();
  const list = (cover ? [cover, ...pins.filter((p) => p.id !== cover.id)] : pins).slice(0, 3);
  const small = width < 120, edge = small ? 3 : 5, w = Math.round(width * (small ? 0.78 : 0.8)), h = Math.round(height * (small ? 0.84 : 0.84));
  const spot = [[(width - w) / 2, (height - h) / 2], [width - w - width * 0.03, height * 0.04], [width * 0.03, height * 0.05]];
  const print = (pin: Pin | null, i: number) => (
    <View key={pin?.id ?? 'none'} style={{ position: 'absolute', left: spot[i][0], top: spot[i][1], width: w, height: h, padding: edge, borderRadius: 3, backgroundColor: PAPER_WHITE, transform: [{ rotate: `${flat ? LEAN[i] * 0.7 : LEAN[i]}deg` }], ...cardShadow(t), ...(small ? { elevation: 2, shadowRadius: 4 } : {}) }}>
      {pin ? <PinPicture pin={pin} width={w - edge * 2} height={h - edge * 2} rounded={1} />
        : <View style={{ flex: 1, backgroundColor: t.cardAlt, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="bookmark-outline" size={Math.min(34, h * 0.4)} color={t.muted} /></View>}
    </View>
  );
  return (
    <View style={{ width, height }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {list.length ? list.map((p, i) => print(p, i)).reverse() : print(null, 0)}
    </View>
  );
}
