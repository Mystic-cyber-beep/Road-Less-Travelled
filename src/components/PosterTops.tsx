import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { ReactNode, useMemo } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LonLat, simplify } from '../core/geo';
import { glowOf, roadColor } from '../core/posterMap';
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
 * The tops of Journeys and Profile, in the family of Home's own view of the map: the painted sky with big plain words on it, and what is yours standing in front of it.
 */
function SkyWords({ title, line, right }: { title: string; line: string; right?: ReactNode }) {
  const c = usePage(), top = useSafeAreaInsets().top, { width } = useWindowDimensions(), small = width < 350;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 20, right: 16, top: top + 18, flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
      <View style={{ flex: 1 }}>
        {title ? <T cap={1.15} color={c.scene.skyText} header style={{ ...BIG, fontSize: small ? 40 : 52, lineHeight: small ? 41 : 52, letterSpacing: -1.6 }}>{title}</T> : null}
        <T cap={1.35} color={c.scene.skyText} style={{ fontSize: 17, lineHeight: 23, fontWeight: '700', marginTop: 4 }}>{line}</T>
      </View>
      {right}
    </View>
  );
}

/** This far down, a page has left its sky behind, and the phone's clock sits on the page's own paper. */
export const SKY_GONE = 200;
/** The clock and battery: read against the sky, then against the page. */
function useClock(past?: boolean) {
  const c = usePage(), t = useTheme();
  useStatusBar((past ? t.dark : c.scene.id !== 'gulf') ? 'light' : 'dark');
}

/** The colour of their roads here: the one they chose, or the look's own. */
const useRoad = () => { const c = usePage(), mine = useApp((s) => s.me.color); return roadColor(c.scene, mine); };

/** How much of the print the sky lies over. */
const UNDER = 84;

/** Journeys: every road and walk so far, bright on one print, under the sky. With nothing yet, the road that is waiting. */
export function RoadsTop({ past, lines, title, line, right, onPress, children }: { past?: boolean; /** null: the same picture, with no roads on it yet */ lines: LonLat[][] | null; title: string; line: string; right?: ReactNode; onPress?: () => void; children?: ReactNode }) {
  const c = usePage(), t = useTheme(), road = useRoad(), me = walkerOf(useLook()), insets = useSafeAreaInsets(), clear = useTabClearance(), { width, height } = useWindowDimensions();
  useClock(past);
  const sky = insets.top + 176, h = Math.round(!lines || lines.length ? Math.min(560, Math.max(430, height * 0.6)) : height), w = Math.min(width, 640), land = h - sky + 40;
  const f = useMemo(() => {
    if (!lines?.length) return null;
    // the sky comes down over the top of the print, so the roads are framed in what is left below it
    const pts = lines.flatMap((l) => simplify(l, 200)), lat = pts.map((p) => p[1]), lon = pts.map((p) => p[0]), n = Math.max(...lat), k = Math.cos((n * Math.PI) / 180);
    const tall = Math.max(n - Math.min(...lat), ((Math.max(...lon) - Math.min(...lon)) * k * (land - 88 - UNDER)) / (w - 88), 0.004);
    return frameOf([...pts, [lon[0], n + (tall * UNDER) / (land - 88 - UNDER)]], w, land, 44);
  }, [lines, w, land]);
  const map = useFrameMap(f, w, land);
  const d = useMemo(() => (f && lines ? lines.map((l) => simplify(l, 40).map((p, i) => { const [x, y] = f.at(p); return `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`; }).join('')).join('') : ''), [f, lines]);
  const glow = glowOf(c.scene);
  if (lines && !f) return (
    <View>
      <LittleScene width={width} height={h} marker={me === 'dot' ? 'walk' : me} color={road} horizon={0.4} feet={children ? Math.min(0.74, (h - clear - 66) / h) : 0.74} lit={false} size={Math.min(width * 0.7, h * 0.34)} />
      <SkyWords title={title} line={line} right={right} />
      {children ? <View style={{ position: 'absolute', left: 16, right: 16, bottom: clear }}>{children}</View> : null}
    </View>
  );
  const end = c.scene.sky[2];
  return (
    <View style={{ backgroundColor: t.bg }}>
      <Pressable onPress={onPress} disabled={!onPress} accessibilityRole="button" accessibilityLabel={`Your roads so far. ${title} ${line}`.trim()} style={{ height: h, overflow: 'hidden', backgroundColor: c.scene.land }}>
        <View style={{ position: 'absolute', left: (width - w) / 2, bottom: 0, width: w, height: land }}>
          {map ? <Image source={{ uri: map }} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} contentFit="cover" transition={250} /> : null}
          <View style={{ position: 'absolute', left: 0, top: 0 }}><Svg width={w} height={land}>
            {/* the same warm light the roads have on Home */}
            {[24, 17, 11].map((n, i) => <Path key={n} d={d} stroke={glow.tint ?? road} strokeOpacity={[0.14, 0.2, 0.34][i]} strokeWidth={n} fill="none" strokeLinecap="round" strokeLinejoin="round" />)}
            <Path d={d} stroke={glow.light} strokeWidth={7} fill="none" strokeLinecap="round" strokeLinejoin="round" />
            <Path d={d} stroke={road} strokeWidth={4} fill="none" strokeLinecap="round" strokeLinejoin="round" />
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
export function YouTop({ past, name, line, onPress }: { past?: boolean; name: string; line: string; onPress: () => void }) {
  const c = usePage(), road = useRoad(), look = walkerOf(useLook()), { width, height } = useWindowDimensions(), h = Math.round(Math.max(300, height * 0.42));
  useClock(past);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="You on your road. Change how you look">
      <LittleScene width={width} height={h} marker={look === 'dot' ? 'walk' : look} color={road} horizon={0.5} feet={0.93} size={Math.min(width * 0.66, h * 0.6)} />
      <SkyWords title={name} line={line} />
    </Pressable>
  );
}
