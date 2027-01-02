import React from 'react';
import { View } from 'react-native';
import { PICTURE_CREDIT } from '../core/spotMap';
import { CREDIT, useTheme } from '../theme';
import { T } from './ui';

/** In two short lines: in one it lies right across a phone. */
const TWO_LINES = PICTURE_CREDIT.replace('contributors, ', 'contributors,\n');
/**
 * Who a map comes from, small and in its corner, on a plate of its own so it can be read whatever is under it. The map library would write
 * it into the picture too, in the middle of a tall one (services/mapPicture.ts has it leave that out), so every picture of a map must have this, once.
 */
export function PictureCredit({ night, bottom = 6, right = 6, left, words = TWO_LINES }: { night: boolean; bottom?: number; right?: number; /** in the left corner instead of the right */ left?: number; words?: string }) {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', ...(left != null ? { left, marginRight: 6 } : { right, marginLeft: 6 }), bottom, borderRadius: 4, paddingHorizontal: 4, backgroundColor: night ? '#0B1F1CD9' : '#FFF8E8D9' }}>
      <T cap={1.2} style={{ ...CREDIT.map, textAlign: left != null ? 'left' : 'right' }} color={night ? '#F5F0E6' : '#17302F'}>{words}</T>
    </View>
  );
}

/** The same for a list of pictures too small to be written on: once, at its foot. */
export const MapsLine = () => { const t = useTheme(); return <T cap={1.4} center color={t.muted} style={{ ...CREDIT.photo, paddingVertical: 14, paddingHorizontal: 16 }}>{`Maps ${PICTURE_CREDIT}`}</T>; };
