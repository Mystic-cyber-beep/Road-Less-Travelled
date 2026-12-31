import { Image } from 'expo-image';
import React, { memo, useMemo } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { LonLat, simplify } from '../core/geo';
import { lampSpots } from '../core/lamp';
import { glowOf, lookOf, roadColor } from '../core/posterMap';
import { frameOf, useFrameMap } from '../services/placeMaps';
import { useApp } from '../state/store';
import { Lamp } from './Lamp';

/** Everywhere they have been, at night, with its street lights on. A still picture: pressing it opens the real map. `pad`: how much round the roads is kept clear. */
export const MyLitMap = memo(function MyLitMap({ lines, width, height, pad = { top: 60, bottom: 40 }, onPress }: { lines: LonLat[][] | null; width: number; height: number; pad?: { top: number; bottom: number }; onPress: () => void }) {
  const mine = useApp((s) => s.me.color), look = lookOf('dark'), road = roadColor(look, mine), glow = glowOf(look);
  const land = height + Math.abs(pad.top - pad.bottom), up = Math.max(0, pad.bottom - pad.top); // drawn a little taller, so its middle is the middle of what stays clear
  const f = useMemo(() => (lines?.length ? frameOf(lines.flatMap((l) => simplify(l, 200)), width, land, Math.max(pad.top, pad.bottom, 40)) : null), [lines, width, land, pad.top, pad.bottom]);
  const map = useFrameMap(f, width, land, 'dark');
  const art = useMemo(() => {
    if (!f || !lines) return null;
    const px = lines.map((l) => simplify(l, 40).map(f.at)), long = px.map((l) => l.reduce((a, p, i) => (i ? a + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0));
    const lamps: { x: number; y: number; lean: 1 | -1 }[] = [];
    for (const i of px.map((_, k) => k).sort((a, b) => long[b] - long[a]).slice(0, 12)) for (const s of lampSpots(px[i], { most: 7, apart: 46, off: 9, lines: px })) if (lamps.length < 22 && !lamps.some((o) => Math.hypot(o.x - s.x, o.y - s.y) < 34)) lamps.push(s);
    return { d: px.map((l) => l.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('')).join(''), lamps: lamps.sort((a, b) => a.y - b.y) };
  }, [f, lines]);
  return (
    <Pressable testID="profile-map" onPress={onPress} accessibilityRole="button" accessibilityLabel="Everywhere you’ve been, lit up. Opens your map" style={({ pressed }) => [{ width, height, overflow: 'hidden', backgroundColor: look.land }, pressed && { opacity: 0.92 }]}>
      <View style={{ position: 'absolute', left: 0, top: up ? 0 : height - land, width, height: land }}>
        {map ? <Image source={{ uri: map }} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} contentFit="cover" transition={250} /> : null}
        {art ? <View style={{ position: 'absolute', left: 0, top: 0 }}><Svg width={width} height={land}>
          {[22, 14, 9].map((n, i) => <Path key={n} d={art.d} stroke={glow.tint ?? road} strokeOpacity={[0.12, 0.18, 0.3][i]} strokeWidth={n} fill="none" strokeLinecap="round" strokeLinejoin="round" />)}
          <Path d={art.d} stroke={road} strokeWidth={3.2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          {art.lamps.map((l, i) => <Lamp key={i} x={l.x} y={l.y} lean={l.lean} h={26} on={1} />)}
        </Svg></View> : null}
      </View>
    </Pressable>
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
