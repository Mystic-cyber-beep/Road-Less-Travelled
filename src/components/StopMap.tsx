import { Image } from 'expo-image';
import React, { useMemo } from 'react';
import { View } from 'react-native';
import type { LonLat } from '../core/geo';
import { useFrameMap } from '../services/placeMaps';
import { useTheme } from '../theme';
import { PictureCredit } from './PictureCredit';

/** Close enough to tell one house from the next along the road. */
const CLOSE = 15.5;
/** A small still map of one place with a dot on the very spot, for somebody to look at before they choose. A picture, not a map to move: a list can have many. */
export function StopMap({ at, width, height, label }: { at: LonLat; width: number; height: number; label: string }) {
  const t = useTheme(), frame = useMemo(() => ({ center: at, zoom: CLOSE }), [at[0], at[1]]), uri = useFrameMap(frame, Math.round(width), height);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ width, height, borderRadius: 16, overflow: 'hidden', backgroundColor: t.cardAlt, alignItems: 'center', justifyContent: 'center' }}>
      {uri ? <Image source={{ uri }} style={{ position: 'absolute', width, height }} contentFit="cover" /> : null}
      <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: '#D43516', borderWidth: 4, borderColor: '#FFFFFF' }} />
      {uri ? <PictureCredit night={t.dark} bottom={4} /> : null}
    </View>
  );
}
