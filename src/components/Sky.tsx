import { LinearGradient } from 'expo-linear-gradient';
import React, { ReactNode } from 'react';
import { LayoutChangeEvent, View } from 'react-native';
import { Look, NIGHT, lateSky, lookOf } from '../core/posterMap';
import { useMapStyle } from '../services/mapStyle';
import { usePoster } from '../services/posterMap';
import { useApp } from '../state/store';
import { CREDIT, useMapsDark } from '../theme';
import { useStatusBar } from './brand';
import { T } from './ui';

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
  const ink = useMapStyle().ink;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', ...(left ? { left: 8 } : { right: 6 }), bottom, borderRadius: 4, paddingHorizontal: 4, backgroundColor: ink.night ? '#0B1F1CD9' : '#FFF8E8D9' }}>
      <T cap={1.2} style={CREDIT.map} color={ink.night ? '#F5F0E6' : '#17302F'}>© OpenStreetMap, OpenMapTiles, OpenFreeMap</T>
    </View>
  );
}
