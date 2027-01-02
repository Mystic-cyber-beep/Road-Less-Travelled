import { Ionicons } from '@expo/vector-icons';
import { Camera, CameraRef, Layer, Map, Marker } from '@maplibre/maplibre-react-native';
import React, { forwardRef, memo, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { cornersAt, pathOf } from '../core/chase';
import type { LonLat } from '../core/geo';
import { Item, MODE_INFO, Mode, Speed, Timeline, splitAtDateLine, travelOf } from '../core/tripStory';
import { replayCar } from '../core/calm';
import { walkerOf } from '../core/vehicleMarkers';
import { WALK_COLOR } from '../core/walk';
import { useLook } from '../services/mapLook';
import { useMapStyle } from '../services/mapStyle';
import { useTheme } from '../theme';
import { MapFigure } from './MapFigure';
import { MapSource } from './MapSource';
import { T } from './ui';
import { MapCredit } from './Sky';

export { useReduceMotion } from '../services/reduceMotion';

export const TRAVEL_COLOR = { driving: '#D9622B', passenger: '#3F7FA6', walking: WALK_COLOR, cycling: '#7A5C99', flying: '#6E7391' } as const;

export const StopDot = memo(function StopDot({ n, on }: { n: number; on: boolean }) {
  const t = useTheme();
  return <View style={{ width: on ? 34 : 26, height: on ? 34 : 26, borderRadius: 17, borderWidth: 3, borderColor: '#fff', backgroundColor: on ? t.cta : t.primary, alignItems: 'center', justifyContent: 'center' }}><T cap={1} style={{ fontSize: 12, lineHeight: 15, fontWeight: '800' }} color={on ? t.ctaText : t.primaryText}>{n}</T></View>;
});

/** The miniature for how this leg was travelled; a plane is an icon on a disc. */
export function Mover({ mode, heading, walking = false, size = 58, lean = 0 }: { mode: Mode; heading: number | null; walking?: boolean; size?: number; /** how far the map leans back, in degrees */ lean?: number }) {
  const t = useTheme();
  const { sprite: kind, icon } = MODE_INFO[mode], me = walkerOf(useLook()), sprite = kind === 'walk' && me !== 'dot' ? me : kind; // on foot it is you, as you look on the map
  if (!sprite) return (
    <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: t.primary, borderWidth: 3, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={icon as any} size={24} color={t.primaryText} style={mode === 'flight' ? { transform: [{ rotate: `${heading ?? 0}deg` }] } : undefined} />
    </View>
  );
  return <MapFigure marker={sprite} heading={heading} walking={walking} size={size} lean={lean} />;
}
