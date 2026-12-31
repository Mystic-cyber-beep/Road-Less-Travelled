import { Image } from 'expo-image';
import React, { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { TripDay } from '../core/bigTrip';
import type { LonLat } from '../core/geo';
import { lampSpots } from '../core/lamp';
import { SPOT_LOOKS, WAY, frameOf, useFrameMap } from '../services/placeMaps';
import type { Leg, Way } from '../services/trips';
import { Lamp } from './Lamp';
import { useReduceMotion } from './TripMap';
import { T } from './ui';

const LIGHT_MS = 3200, GOLD = WAY.dark.line;
/** The whole trip on one night map: the road glows from the first day to the last, and its street lights come on along it. Dots are where the road isn't known. */
export function TripWayMap({ days, legs, way, width, height, quiet }: { days: Pick<TripDay, 'pins'>[]; legs: Leg[]; way: Way; width: number; height: number; /** small, or already seen: lit at once */ quiet?: boolean }) {
  const calm = useReduceMotion() || quiet, all = useMemo(() => (way.looking ? legs.flat() : way.lines.flatMap((l, i) => l ?? legs[i])), [way.looking, way.looking ? null : way.lines, legs]);
  const f = useMemo(() => frameOf(all.length ? all : [[0, 0]], width, height, quiet ? 26 : 44), [all, width, height, quiet]), map = useFrameMap(all.length ? f : null, width, height, 'dark');
  const [on, setOn] = useState(0);
  useEffect(() => {
    if (!map) return;
    if (calm) { setOn(1); return; }
    const began = Date.now(), tick = setInterval(() => { const k = Math.min(1, (Date.now() - began) / LIGHT_MS); setOn(k); if (k >= 1) clearInterval(tick); }, 60);
    return () => clearInterval(tick);
  }, [map, calm]);
  const art = useMemo(() => {
    const px = way.lines.map((l, i) => (l ?? legs[i]).map((p) => f.at(p)) as [number, number][]), whole = px.flat(), at = [0];
    for (let i = 1; i < whole.length; i++) at.push(at[i - 1] + Math.hypot(whole[i][0] - whole[i - 1][0], whole[i][1] - whole[i - 1][1]));
    return { px, whole, at, long: at[at.length - 1] || 1, lamps: whole.length > 1 ? lampSpots(whole, { most: quiet ? 5 : 12, apart: quiet ? 44 : 40, off: 8, lines: px }) : [] };
  }, [way.lines, legs, f, quiet]);
  // what is lit so far; a leg nobody knows the road of is dots, and is stepped over
  const { lit, dots } = useMemo(() => {
    const upto = on * art.long; let lit = '', dots = '', n = 0;
    art.px.forEach((l, i) => { let d = ''; for (const [x, y] of l) { if (way.lines[i] ? art.at[n] <= upto : true) d += `${d ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`; n++; } if (way.lines[i]) lit += d; else dots += d; });
    return { lit, dots };
  }, [on, art, way.lines]);
  const w = quiet ? 0.8 : 1, marks = days.map((d, i) => ({ i, p: d.pins[d.pins.length - 1] })).filter((x) => x.p);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel="Map of the whole way" style={{ width, height, backgroundColor: SPOT_LOOKS.dark.land, overflow: 'hidden' }}>
      {map ? <>
        <Image source={{ uri: map }} style={{ position: 'absolute', width, height }} contentFit="cover" />
        <Svg width={width} height={height} style={{ position: 'absolute' }}>
          {dots ? <Path d={dots} stroke={GOLD} strokeOpacity={0.75} strokeWidth={3} strokeDasharray="1 9" strokeLinecap="round" fill="none" /> : null}
          {([[GOLD, 16, 0.14], [GOLD, 9, 0.26], [GOLD, 4, 1], ['#FFF3CF', 1.6, 1]] as const).map(([c, n, o]) => <Path key={n} d={lit} stroke={c} strokeWidth={n * w} strokeOpacity={o} fill="none" strokeLinecap="round" strokeLinejoin="round" />)}
          {art.lamps.map((l, i) => <Lamp key={i} x={l.x} y={l.y} h={quiet ? 24 : 30} lean={l.lean} on={Math.max(0, Math.min(1, (on - l.at) * 12))} />)}
        </Svg>
        {quiet ? null : marks.map(({ i, p }) => { const [x, y] = f.at(p.place.lonlat as LonLat); return <View key={i} style={{ position: 'absolute', left: x - 15, top: y - 15 }}><DayDot n={i + 1} /></View>; })}
      </> : null}
    </View>
  );
}
export function DayDot({ n }: { n: number }) {
  return <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: '#FFFDF8', borderWidth: 3, borderColor: '#0A7480', alignItems: 'center', justifyContent: 'center' }}><T cap={1.1} color="#0C2B31" style={{ fontSize: 14, lineHeight: 18, fontWeight: '800' }}>{String(n)}</T></View>;
}
