import { Image } from 'expo-image';
import React, { memo, useEffect, useState } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { Day } from '../core/journeyDays';
import { LAMP } from '../core/lamp';
import { glowOf, lookOf, roadColor } from '../core/posterMap';
import { walkerOf } from '../core/vehicleMarkers';
import { LitDay, litDay } from '../services/dayLit';
import { useLook } from '../services/mapLook';
import { useFrameMap } from '../services/placeMaps';
import { useApp } from '../state/store';
import { CREDIT } from '../theme';
import { Lamp } from './Lamp';
import { LittleScene } from './LittleScene';
import { T } from './ui';

/**
 * Where a day went, at night, with its street lights on: drives as one bright line, walks as a dotted one. Only what was
 * recorded is drawn. A gap stays a gap, and nothing marks where it started, because a start can be missed.
 */
export const DayLit = memo(function DayLit({ day, width, height, big }: { day: Day; width: number; height: number; big?: boolean }) {
  const mine = useApp((s) => s.me.color), me = walkerOf(useLook()), look = lookOf('dark'), road = roadColor(look, mine), glow = glowOf(look);
  // worked out a little at a time, away from the drawing: until it is ready, the night ground alone
  const [lit, setLit] = useState<LitDay | null | 'waiting'>('waiting');
  useEffect(() => {
    let live = true;
    litDay(day, width, height, !!big).then((x) => { if (live) setLit(x); }, () => { if (live) setLit(null); });
    return () => { live = false; };
  }, [day, width, height, big]);
  const art = lit === 'waiting' ? null : lit, map = useFrameMap(art?.frame ?? null, width, height, 'dark');
  // read, and there is no line to show (still recording, or none was kept): the road that is waiting, never a made-up one
  if (!lit) return <LittleScene width={width} height={height} marker={me === 'dot' ? 'walk' : me} color={road} horizon={0.42} feet={0.9} lit={false} size={height * 0.5} />;
  const round = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return (
    <View style={{ width, height, backgroundColor: look.land }}>
      {map ? <Image source={{ uri: map }} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} contentFit="cover" transition={250} /> : null}
      {art ? <View style={{ position: 'absolute', left: 0, top: 0 }}><Svg width={width} height={height}>
        {[22, 14, 9].map((n, i) => <Path key={n} d={art.drives + art.walks} stroke={glow.tint ?? road} strokeOpacity={[0.12, 0.18, 0.3][i]} strokeWidth={n} {...round} />)}
        {art.drives ? <Path d={art.drives} stroke={road} strokeWidth={big ? 4 : 3.2} {...round} /> : null}
        {art.walks ? <Path d={art.walks} stroke={LAMP.core} strokeWidth={big ? 4 : 3.2} strokeDasharray="0.1 7" {...round} /> : null}
        {art.lamps.map((l, i) => <Lamp key={i} x={l.x} y={l.y} lean={l.lean} h={big ? 30 : 24} on={1} />)}
      </Svg></View> : null}
      {map ? <T cap={1.2} color={look.text} style={{ position: 'absolute', right: 12, bottom: 8, ...CREDIT.map }}>© OpenStreetMap</T> : null}
    </View>
  );
});
