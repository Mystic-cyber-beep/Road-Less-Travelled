import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { ReactNode, useMemo } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LonLat, simplify } from '../core/geo';
import { walkerOf } from '../core/vehicleMarkers';
import { useLook } from '../services/mapLook';
import { frameOf, useFrameMap } from '../services/placeMaps';
import { useStatusBar } from './brand';
import { useApp } from '../state/store';
import { useTheme } from '../theme';
import { LittleScene } from './LittleScene';
import { BIG, usePage } from './PosterPage';
import { useTabClearance } from './tabBar';
import { T } from './ui';

/**
 * Two page tops for Kara to choose from (services/tryouts.ts), in the family of the map's own opening view:
 * the painted sky with big plain words on it, and what is yours standing in front of it.
 */
function SkyWords({ title, line, right }: { title: string; line: string; right?: ReactNode }) {
  const c = usePage(), top = useSafeAreaInsets().top, { width } = useWindowDimensions(), small = width < 350;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 20, right: 16, top: top + 18, flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
      <View style={{ flex: 1 }}>
        <T cap={1.15} color={c.scene.skyText} header style={{ ...BIG, fontSize: small ? 40 : 52, lineHeight: small ? 41 : 52, letterSpacing: -1.6 }}>{title}</T>
        <T cap={1.35} color={c.scene.skyText} style={{ fontSize: 17, lineHeight: 23, fontWeight: '700', marginTop: 4 }}>{line}</T>
      </View>
      {right}
    </View>
  );
}

/** How much of the print the sky lies over. */
const UNDER = 84;

/** Journeys: every road and walk so far, bright on one print, under the sky. With nothing yet, the road that is waiting. */
export function RoadsTop({ lines, title, line, right, onPress, children }: { lines: LonLat[][]; title: string; line: string; right?: ReactNode; onPress?: () => void; children?: ReactNode }) {
  const c = usePage(), t = useTheme(), color = useApp((s) => s.me.color), me = walkerOf(useLook()), insets = useSafeAreaInsets(), clear = useTabClearance(), { width, height } = useWindowDimensions();
  useStatusBar(c.scene.id === 'gulf' ? 'dark' : 'light');
  const sky = insets.top + 176, h = Math.round(lines.length ? Math.min(560, Math.max(430, height * 0.6)) : height), w = Math.min(width, 640), land = h - sky + 40;
  const f = useMemo(() => {
    if (!lines.length) return null;
    // the sky comes down over the top of the print, so the roads are framed in what is left below it
    const pts = lines.flatMap((l) => simplify(l, 200)), lat = pts.map((p) => p[1]), lon = pts.map((p) => p[0]), n = Math.max(...lat), k = Math.cos((n * Math.PI) / 180);
    const tall = Math.max(n - Math.min(...lat), ((Math.max(...lon) - Math.min(...lon)) * k * (land - 88 - UNDER)) / (w - 88), 0.004);
    return frameOf([...pts, [lon[0], n + (tall * UNDER) / (land - 88 - UNDER)]], w, land, 44);
  }, [lines, w, land]);
  const map = useFrameMap(f ?? { center: [0, 0], zoom: 1 }, w, land);
  const d = useMemo(() => (f ? lines.map((l) => simplify(l, 40).map((p, i) => { const [x, y] = f.at(p); return `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`; }).join('')).join('') : ''), [f, lines]);
  if (!f) return (
    <View>
      <LittleScene width={width} height={h} marker={me === 'dot' ? 'walk' : me} color={color} horizon={0.4} feet={0.74} lit={false} size={Math.min(width * 0.7, h * 0.34)} />
      <SkyWords title={title} line={line} right={right} />
      {children ? <View style={{ position: 'absolute', left: 16, right: 16, bottom: clear }}>{children}</View> : null}
    </View>
  );
  const end = c.scene.sky[2];
  return (
    <View style={{ backgroundColor: t.bg }}>
      <Pressable onPress={onPress} disabled={!onPress} accessibilityRole="button" accessibilityLabel={`Your roads so far. ${title} ${line}`} style={{ height: h, overflow: 'hidden', backgroundColor: c.scene.land }}>
        <View style={{ position: 'absolute', left: (width - w) / 2, bottom: 0, width: w, height: land }}>
          {map ? <Image source={{ uri: map }} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} contentFit="cover" transition={250} /> : null}
          <View style={{ position: 'absolute', left: 0, top: 0 }}><Svg width={w} height={land}>
            <Path d={d} stroke={color} strokeOpacity={0.28} strokeWidth={16} fill="none" strokeLinecap="round" strokeLinejoin="round" />
            <Path d={d} stroke={c.scene.edge} strokeWidth={8} fill="none" strokeLinecap="round" strokeLinejoin="round" />
            <Path d={d} stroke={color} strokeWidth={5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </Svg></View>
          <T cap={1.2} color={c.scene.text} style={{ position: 'absolute', right: 8, bottom: 6, fontSize: 10.5, lineHeight: 14 }}>© OpenStreetMap</T>
        </View>
        <LinearGradient pointerEvents="none" colors={[c.scene.sky[0], c.scene.sky[1], end, `${end}00`]} locations={[0, 0.5, 0.78, 1]} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: sky + 70 }} />
      </Pressable>
      <SkyWords title={title} line={line} right={right} />
      {children ? <View style={{ paddingHorizontal: 16, paddingTop: 14 }}>{children}</View> : null}
    </View>
  );
}

/** Profile: you, out on the road you have lit, with your name on the sky. */
export function YouTop({ name, line, onPress }: { name: string; line: string; onPress: () => void }) {
  const c = usePage(), color = useApp((s) => s.me.color), look = walkerOf(useLook()), { width, height } = useWindowDimensions(), h = Math.round(Math.max(300, height * 0.42));
  useStatusBar(c.scene.id === 'gulf' ? 'dark' : 'light');
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="You on your road. Change how you look">
      <LittleScene width={width} height={h} marker={look === 'dot' ? 'walk' : look} color={color} horizon={0.5} feet={0.93} size={Math.min(width * 0.66, h * 0.6)} />
      <SkyWords title={name} line={line} />
    </Pressable>
  );
}
