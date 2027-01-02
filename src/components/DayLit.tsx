import React, { memo, useEffect, useState } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { Day } from '../core/journeyDays';
import { DASH, GOLD, MIDDLE } from '../core/litMap';
import { PAINT, PRINT, STREET } from '../core/stillStreet';
import { lookOf, roadColor } from '../core/posterMap';
import { SPOT_LOOKS } from '../core/spotMap';
import { walkerOf } from '../core/vehicleMarkers';
import { LitDay, Over, litDay } from '../services/dayLit';
import { useLook } from '../services/mapLook';
import { useNamedMap } from '../services/placeMaps';
import { useApp } from '../state/store';
import { CREDIT } from '../theme';
import { Lamp } from './Lamp';
import { NightMap } from './NightMap';
import { LittleScene } from './LittleScene';
import { T } from './ui';

/**
 * Where a day went, at night, with its street lights on: the street in gold, with footprints where they walked and road paint in their
 * own colour where they drove (core/stillStreet.ts). Only what was recorded is drawn. A gap stays a gap, and nothing marks where it started, because a start can be missed.
 */
export const DayLit = memo(function DayLit({ day, width, height, big, over }: { day: Pick<Day, 'items'>; width: number; height: number; big?: boolean; /** what the page lays over it at the top and the bottom */ over?: Over }) {
  const mine = useApp((s) => s.me.color), me = walkerOf(useLook()), look = lookOf('dark'), road = roadColor(look, mine);
  // worked out a little at a time, away from the drawing: until it is ready, the night ground alone
  const [lit, setLit] = useState<LitDay | null | 'waiting'>('waiting');
  useEffect(() => {
    let live = true;
    litDay(day, width, height, !!big, over).then((x) => { if (live) setLit(x); }, () => { if (live) setLit(null); });
    return () => { live = false; };
  }, [day, width, height, big, over?.top, over?.bottom]);
  const art = lit === 'waiting' ? null : lit, map = useNamedMap(art?.frame ?? null, art?.room ?? null, width, height);
  // read, and there is no line to show (still recording, or none was kept): the road that is waiting, never a made-up one
  if (!lit) return <LittleScene width={width} height={height} marker={me === 'dot' ? 'walk' : me} color={road} horizon={0.42} feet={0.9} lit={false} size={height * 0.5} />;
  const round = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return (
    <View style={{ width, height, overflow: 'hidden', backgroundColor: SPOT_LOOKS.dark.land }}>
      <NightMap map={map} />
      {art ? <View style={{ position: 'absolute', left: 0, top: 0 }}><Svg width={width} height={height}>
        {[24, 16, 11].map((n, i) => <Path key={n} d={art.drives + art.walks} stroke={GOLD.glow} strokeOpacity={[0.12, 0.18, 0.3][i]} strokeWidth={n} {...round} />)}
        {art.close ? <>
          <Path d={art.walks} stroke={GOLD.road} strokeWidth={STREET.walk} {...round} />
          <Path d={art.drives} stroke={GOLD.road} strokeWidth={STREET.road} {...round} />
          <Path d={art.walks} stroke={GOLD.middle} strokeOpacity={0.85} strokeWidth={STREET.walk * MIDDLE} {...round} />
          <Path d={art.drives} stroke={GOLD.middle} strokeOpacity={0.85} strokeWidth={STREET.road * MIDDLE} {...round} />
          <Path d={art.drives} stroke={GOLD.edge} strokeWidth={STREET.paint * DASH.edge} strokeDasharray={PAINT} {...round} />
          <Path d={art.drives} stroke={mine} strokeWidth={STREET.paint} strokeDasharray={PAINT} {...round} />
          <Path d={art.prints} fill={PRINT} />
        </> : <>
          <Path d={art.drives + art.walks} stroke={GOLD.road} strokeWidth={big ? 4 : 3.4} {...round} />
          <Path d={art.drives + art.walks} stroke={GOLD.middle} strokeWidth={1.3} strokeOpacity={0.8} {...round} />
        </>}
        {art.lamps.map((l, i) => <Lamp key={i} x={l.x} y={l.y} lean={l.lean} h={big ? 30 : 24} on={1} />)}
      </Svg></View> : null}
      {map ? <T cap={1.2} color={look.text} style={{ position: 'absolute', right: 12, bottom: 8 + (over?.bottom ?? 0), ...CREDIT.map }}>© OpenStreetMap</T> : null}
    </View>
  );
});
