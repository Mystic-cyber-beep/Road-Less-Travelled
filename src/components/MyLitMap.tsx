import { Image } from 'expo-image';
import React, { memo, useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { cornersSteps, litSteps } from '../core/litRoads';
import { glowOf, lookOf, roadColor } from '../core/posterMap';
import { useSteps } from '../services/longTrip';
import { frameOf, useFrameMap } from '../services/placeMaps';
import { useApp } from '../state/store';
import { Lamp } from './Lamp';

/**
 * Everywhere they have been, at night, with its street lights on. A still picture. `routes`: the line kept with each trip, null until they are read;
 * the same list means the same picture. The ground comes first, and the roads on it when they are ready (core/litRoads.ts). `pad`: how much round the roads is kept clear.
 */
export const MyLitMap = memo(function MyLitMap({ routes, who, width, height, pad = { top: 60, bottom: 40 } }: { routes: string[] | null; /** whose: nobody ever sees the map of who was here before */ who: string; width: number; height: number; pad?: { top: number; bottom: number } }) {
  const mine = useApp((s) => s.me.color), look = lookOf('dark'), road = roadColor(look, mine), glow = glowOf(look);
  const land = height + Math.abs(pad.top - pad.bottom), up = Math.max(0, pad.bottom - pad.top), clear = Math.max(pad.top, pad.bottom, 40); // drawn a little taller, so its middle is the middle of what stays clear
  const size = `${who} ${width} ${land} ${clear}`; // another size starts again: roads never lie on a map of another shape
  const ends = useSteps(() => routes && cornersSteps(routes), [routes, size], size).is, f = useMemo(() => ends && frameOf(ends, width, land, clear), [ends, width, land, clear]);
  const art = useSteps(() => routes && f && litSteps(routes, f), [routes, f], size).is;
  const map = useFrameMap(art?.f ?? f, width, land, 'dark');
  return (
    <View testID="profile-map" accessible accessibilityRole="image" accessibilityLabel={art ? 'Everywhere you’ve been, lit up' : 'Your map at night'} style={{ width, height, overflow: 'hidden', backgroundColor: look.land }}>
      <View style={{ position: 'absolute', left: 0, top: up ? 0 : height - land, width, height: land }}>
        {map ? <Image source={{ uri: map }} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} contentFit="cover" transition={250} /> : null}
        {art ? <View style={{ position: 'absolute', left: 0, top: 0 }}><Svg width={width} height={land}>
          {[22, 14, 9].map((n, i) => <Path key={n} d={art.d} stroke={glow.tint ?? road} strokeOpacity={[0.12, 0.18, 0.3][i]} strokeWidth={n} fill="none" strokeLinecap="round" strokeLinejoin="round" />)}
          <Path d={art.d} stroke={road} strokeWidth={3.2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          {art.lamps.map((l, i) => <Lamp key={i} x={l.x} y={l.y} lean={l.lean} h={26} on={1} />)}
        </Svg></View> : null}
      </View>
    </View>
  );
});

/** Nobody has been anywhere yet: a dark street with only its first light on. */
export const FirstStreet = memo(function FirstStreet({ width, height }: { width: number; height: number }) {
  const look = lookOf('dark'), x = (k: number) => k * width, y = (k: number) => k * height;
  const road = (w: number) => <Path d={`M${x(0.3)},${y(1.04)}C${x(0.42)},${y(0.78)} ${x(0.86)},${y(0.74)} ${x(0.64)},${y(0.5)}S${x(0.3)},${y(0.34)} ${x(0.5)},${y(0.12)}`} stroke={w > 30 ? look.edge : look.minor} strokeWidth={w} fill="none" strokeLinecap="round" />;
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ width, height, overflow: 'hidden', backgroundColor: look.land }}>
      <Svg width={width} height={height}>
        <Path d={`M0,0H${x(0.24)}C${x(0.1)},${y(0.3)} ${x(0.26)},${y(0.46)} ${x(0.08)},${y(0.64)}S${x(0.08)},${y(0.9)} 0,${y(1)}Z`} fill={look.sea} />
        {road(34)}{road(22)}
        <Lamp x={x(0.63)} y={y(0.24)} h={height * 0.11} lean={-1} on={0} /><Lamp x={x(0.3)} y={y(0.42)} h={height * 0.14} lean={1} on={0} />
        <Lamp x={x(0.84)} y={y(0.62)} h={height * 0.18} lean={-1} on={0} /><Lamp x={x(0.3)} y={y(0.8)} h={height * 0.27} lean={1} on={1} />
      </Svg>
    </View>
  );
});
