import { Image } from 'expo-image';
import React, { useMemo } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';
import { LonLat } from '../core/geo';
import { GOLD } from '../core/litMap';
import { PICTURE_CREDIT } from '../core/spotMap';
import { dirtLine } from '../data/dirtRoads';
import type { Spot } from '../services/discoverMap';
import type { Found } from '../services/findSomewhere';
import { useMapStyle } from '../services/mapStyle';
import { DuskLine, frameOf, useDuskMap, wayBounds } from '../services/placeMaps';
import { CREDIT, WANDER, radius, useTheme } from '../theme';
import { PlacePin } from './discover/parts';
import { T } from './ui';

/** Pictures of the map after sunset for what was found. A road they have been along is gold; one they haven't is pink, as in Wander. */
const wayOf = (line: LonLat[], been: boolean): DuskLine => (been ? { line, color: GOLD.road, glow: GOLD.glow, edge: GOLD.edge } : { line, color: WANDER.night, glow: WANDER.night, edge: '#1C0A14' });
const lineOf = (s: Spot) => s.line ?? dirtLine(s.id);
/** The same from page to page: which map it is drawn on is part of the picture's name. */
function useDusk() { const { mapStyle, poster, ink } = useMapStyle(true); return { mapStyle, name: poster?.look.id ?? (ink.night ? 'night' : 'day'), land: ink.land }; }
const Fill = ({ uri }: { uri: string | null }) => (uri ? <Image source={{ uri }} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} contentFit="cover" transition={150} accessible={false} /> : null);

export function Num({ n }: { n: number }) {
  const t = useTheme();
  return <View style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: t.primary, borderWidth: 3, borderColor: '#FFFFFF' }}><T cap={1} color={t.primaryText} style={{ fontSize: 15, lineHeight: 19, fontWeight: '800' }}>{String(n)}</T></View>;
}

/** One of them with no photo: the whole road, or the spot with a pin on it. */
export function FoundPicture({ s, been }: { s: Spot; been: boolean }) {
  const t = useTheme(), { mapStyle, name, land } = useDusk(), line = lineOf(s);
  const map = useDuskMap(s.id, name, mapStyle, line ? { bounds: wayBounds([line]) } : { center: s.lonlat, zoom: 12.6 }, line ? [wayOf(line, been)] : [], 600, 400);
  return <View style={{ flex: 1, backgroundColor: land }}><Fill uri={map} />{line ? null : <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 40 /* its point is on the spot */, alignItems: 'center', justifyContent: 'center' }}><PlacePin size={40} color={t.cta} /></View>}</View>;
}

/** All of them on one map, by number, and which way each is from the start. A picture, so it is never a second moving map. */
export function FoundTogether({ list, start, finish, width, onPick }: { list: Found[]; start: LonLat; finish: LonLat | null; width: number; onPick: (i: number) => void }) {
  const t = useTheme(), { mapStyle, name, land } = useDusk(), height = Math.round(width * 0.8);
  const { f, roads, pins, legs } = useMemo(() => {
    const lines = list.map((x) => lineOf(x.spot)), f = frameOf([start, ...(finish ? [finish] : []), ...list.flatMap((x, i) => lines[i] ?? [x.spot.lonlat])], width, height, 30);
    const first = list.map((x, i): LonLat => { const s = x.outing.stops[0], l = lines[i]; return s.place.route ? (s.reversed ? (l?.at(-1) ?? s.place.route.to) : (l?.[0] ?? s.place.lonlat)) : s.place.lonlat; });
    // a number stands just off the near end of its road, not on it; those that would stand on one another step apart
    const inside = ([x, y]: [number, number]): [number, number] => [Math.max(18, Math.min(width - 18, x)), Math.max(18, Math.min(height - 18, y))], put: [number, number][] = [f.at(start)];
    for (const [i, p] of first.entries()) {
      let [x, y] = f.at(p); const l = lines[i];
      if (l) { const [mx, my] = f.at(l[l.length >> 1]), d = Math.hypot(x - mx, y - my) || 1; x += (20 * (x - mx)) / d; y += (20 * (y - my)) / d; }
      let at = inside([x, y]);
      for (let k = 0; k < 48 && put.some((q) => Math.hypot(q[0] - at[0], q[1] - at[1]) < 33); k++) { const a = (k * Math.PI) / 6, far = 18 * (1 + Math.floor(k / 12)); at = inside([x + far * Math.cos(a), y + far * Math.sin(a)]); }
      put.push(at);
    }
    put.shift();
    return { f, roads: list.map((x, i) => ({ line: lines[i], been: x.been })).filter((x): x is { line: LonLat[]; been: boolean } => !!x.line), pins: put, legs: first.map((p) => [start, p]) };
  }, [list, start, finish, width, height]);
  const map = useDuskMap(`together${f.center.map((x) => x.toFixed(4))}${f.zoom}`, name, mapStyle, { center: f.center, zoom: f.zoom }, [], width, height);
  const pts = (l: LonLat[]) => l.map((p) => f.at(p).map((n) => n.toFixed(1)).join(',')).join(' ');
  const end = (p: LonLat, word: string) => { const [x, y] = f.at(p), left = x > width / 2; return (
    <View key={word} pointerEvents="none" style={{ position: 'absolute', top: y - 12, ...(left ? { right: width - x - 9, flexDirection: 'row-reverse' } : { left: x - 9, flexDirection: 'row' }), alignItems: 'center', gap: 5 }}>
      <View style={{ width: 18, height: 18, borderRadius: word === 'Finish' ? 4 : 9, backgroundColor: '#FFFFFF', borderWidth: 4, borderColor: t.primary }} />
      <T cap={1.2} color="#FFFFFF" style={{ fontSize: 13, lineHeight: 18, fontWeight: '800', backgroundColor: '#0B1A24CC', borderRadius: 7, overflow: 'hidden', paddingHorizontal: 6 }}>{word}</T>
    </View>); };
  return (
    <View testID="find-together" style={{ marginBottom: 26, gap: 4 }}>
      <View style={{ width, height, borderRadius: radius.photo, overflow: 'hidden', backgroundColor: land }}>
        <Fill uri={map} />
        <Svg width={width} height={height} style={{ position: 'absolute' }} pointerEvents="none">
          {legs.map((l, i) => <Polyline key={`l${i}`} points={pts(l)} fill="none" stroke="#FFFFFF" strokeOpacity={0.7} strokeWidth={2.5} strokeDasharray="1,7" strokeLinecap="round" />)}
          {roads.map(({ line, been }, i) => <Polyline key={`g${i}`} points={pts(line)} fill="none" stroke={been ? GOLD.glow : WANDER.night} strokeOpacity={0.3} strokeWidth={12} strokeLinecap="round" strokeLinejoin="round" />)}
          {roads.map(({ line, been }, i) => <Polyline key={`r${i}`} points={pts(line)} fill="none" stroke={been ? GOLD.road : WANDER.night} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />)}
        </Svg>
        {finish ? end(finish, 'Finish') : null}{end(start, 'Start')}
        {pins.map(([x, y], i) => <Pressable key={list[i].spot.id} onPress={() => onPick(i)} hitSlop={6} accessibilityRole="button" accessibilityLabel={`${i + 1}, ${list[i].spot.name}`} style={{ position: 'absolute', left: x - 16, top: y - 16 }}><Num n={i + 1} /></Pressable>)}
      </View>
      <T cap={1.3} color={t.muted} style={CREDIT.map}>{PICTURE_CREDIT}</T>
    </View>
  );
}
