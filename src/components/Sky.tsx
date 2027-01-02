import { LinearGradient } from 'expo-linear-gradient';
import React, { ReactNode } from 'react';
import { LayoutChangeEvent, View } from 'react-native';
import { Look, NIGHT, lateSky, lookOf } from '../core/posterMap';
import { useMapStyle } from '../services/mapStyle';
import { usePoster } from '../services/posterMap';
import { useApp } from '../state/store';
import { useMapsDark } from '../theme';
import { useStatusBar } from './brand';
import { PictureCredit } from './PictureCredit';

/** The poster look for a page's sky: the map's own, or the nearest one when the everyday map was chosen. */
export function useLook(): Look { const p = usePoster(), dark = useMapsDark(), green = useApp((s) => s.palette) === 'afterdark'; return lateSky(p?.look ?? (!dark ? lookOf('gulf') : green ? lookOf('dark') : NIGHT), dark); }

/** The sky over a map: big words stand on it, and it melts into the map below. It takes no touches itself. */
export function Sky({ look, height, children, onLayout }: { look: Look; /** how tall, when it is known; else as tall as its words */ height?: number; children: ReactNode; onLayout?: (e: LayoutChangeEvent) => void }) {
  useStatusBar(look.night ? 'light' : 'dark');
  const [a, b, c] = look.sky;
  return (
    <View pointerEvents="box-none" onLayout={onLayout} style={{ position: 'absolute', left: 0, right: 0, top: 0, height, paddingBottom: height ? 0 : 56 }}>
      <LinearGradient pointerEvents="none" colors={[a, b, c, `${c}00`]} locations={[0, 0.42, 0.72, 1]} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
      {children}
    </View>
  );
}

/** Who the map comes from: its licence asks for this on every map, where it can be read. */
export function MapCredit({ bottom, left }: { bottom: number; /** in the left corner instead of the right */ left?: boolean }) {
  return <PictureCredit night={useMapStyle().ink.night} bottom={bottom} left={left ? 8 : undefined} words="© OpenStreetMap, OpenMapTiles, OpenFreeMap" />;
}
