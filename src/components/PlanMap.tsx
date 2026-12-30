import { Image } from 'expo-image';
import React, { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';
import { LonLat } from '../core/geo';
import { OutingStop } from '../core/outings';
import { SPOT_LOOKS, WAY, frameOf, useFrameMap, useSpotLook } from '../services/placeMaps';
import { useTheme } from '../theme';
import { T } from './ui';

/** The day on a real map: where you start, each stop by its number, and the order between them. The dashes are straight: your maps app chooses the roads. */
const NONE: LonLat[] = [];
export function PlanMap({ from, to, stops, through = NONE, width, height }: { from: LonLat; to?: LonLat; stops: OutingStop[]; /** a drive: the towns it goes through, in order */ through?: LonLat[]; width: number; height: number }) {
  const t = useTheme(), look = useSpotLook(), way = WAY[look];
  const plan = useMemo(() => {
    const legs: LonLat[][] = [], drives: LonLat[][] = [], heads: LonLat[] = [];
    let prev = from;
    for (const s of stops) {
      const r = s.place.route, path: LonLat[] = r ? (s.reversed ? [r.to, ...[...r.via].reverse(), s.place.lonlat] : [s.place.lonlat, ...r.via, r.to]) : [s.place.lonlat];
      legs.push([prev, path[0]]);
      if (path.length > 1) drives.push(path);
      heads.push(path[0]);
      prev = path[path.length - 1];
    }
    legs.push([prev, ...through, to ?? from]);
    return { legs, drives, heads, f: frameOf([...legs, ...drives].flat(), width, height, 40) };
  }, [from, to, stops, through, width, height]);
  const map = useFrameMap(plan.f, width, height), { at } = plan.f;
  const pts = (l: LonLat[]) => l.map((p) => at(p).map((n) => n.toFixed(1)).join(',')).join(' ');
  const ends: [LonLat, string][] = to ? [[from, 'Start'], [to, 'Finish']] : [[from, 'Start']];
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={!stops.length ? 'Map of the drive, from its start to its finish' : `Map of the plan: from the start, through ${stops.length} stop${stops.length === 1 ? '' : 's'}, ${to ? 'to the finish' : 'and back'}`}
      style={{ width, height, borderRadius: 22, overflow: 'hidden', backgroundColor: SPOT_LOOKS[look].land }}>
      {map ? <Image source={{ uri: map }} style={{ position: 'absolute', width, height }} contentFit="cover" transition={250} /> : null}
      <Svg width={width} height={height} style={{ position: 'absolute' }}>
        {plan.legs.map((l, i) => <Polyline key={`l${i}`} points={pts(l)} fill="none" stroke={way.line} strokeWidth={4} strokeDasharray="1,9" strokeLinecap="round" />)}
        {plan.drives.map((l, i) => <Polyline key={`d${i}`} points={pts(l)} fill="none" stroke={way.line} strokeWidth={5} strokeLinejoin="round" strokeLinecap="round" />)}
      </Svg>
      {ends.map(([p, word]) => {
        const [x, y] = at(p), left = x > width / 2;
        return (
          <View key={word} style={{ position: 'absolute', top: y - 14, ...(left ? { right: width - x - 9 } : { left: x - 9 }), height: 28, flexDirection: left ? 'row-reverse' : 'row', alignItems: 'center', gap: 5 }}>
            <View style={{ width: 18, height: 18, borderRadius: word === 'Finish' ? 4 : 9, backgroundColor: t.text, borderWidth: 3, borderColor: t.bg }} />
            <T cap={1.2} color={t.text} style={{ fontSize: 13, lineHeight: 18, fontWeight: '800', backgroundColor: t.bg + 'E6', borderRadius: 7, overflow: 'hidden', paddingHorizontal: 6 }}>{word}</T>
          </View>
        );
      })}
      {plan.heads.map((p, i) => {
        const [x, y] = at(p);
        return <View key={i} style={{ position: 'absolute', left: x - 17, top: y - 17 }}><Num n={i + 1} /></View>;
      })}
      {map ? <T cap={1.2} color={t.text} style={{ position: 'absolute', right: 8, bottom: 6, fontSize: 10.5, lineHeight: 14, backgroundColor: t.bg + 'CC', borderRadius: 5, overflow: 'hidden', paddingHorizontal: 5 }}>© OpenStreetMap</T> : null}
    </View>
  );
}

/** The same number on the map and beside the stop. */
export function Num({ n }: { n: number }) {
  const t = useTheme();
  return (
    <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: t.cta, borderWidth: 3, borderColor: t.bg, alignItems: 'center', justifyContent: 'center' }}>
      <T cap={1.1} color={t.ctaText} style={{ fontSize: 15, lineHeight: 19, fontWeight: '800' }}>{String(n)}</T>
    </View>
  );
}
