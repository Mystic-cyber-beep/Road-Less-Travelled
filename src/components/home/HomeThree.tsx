import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useMemo } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Ellipse, Path } from 'react-native-svg';
import { directionsTo } from '../../services/placeActions';
import { trace } from '../../services/trace';
import { useWayLit } from '../../services/wayLit';
import { HomeLook } from '../../services/homeLook';
import { BIG_FONT, cardShadow, useTheme } from '../../theme';
import { spotlightPlace } from '../AdventureHome';
import { Lamp } from '../Lamp';
import { INK, PAPER_WHITE } from '../PostcardArt';
import { usePage } from '../PosterPage';
import { usePanelBottom } from '../tabBar';
import { T } from '../ui';
import { Credit, Foot, HomeProps, Name, ThePhoto, Where } from './parts';

/**
 * Home, three ways, for Kara to choose from (services/homeLook.ts). In all of them the photo of the week leads and nothing is
 * drawn on it, one big button opens the map, Start stands beside it, and everything else is one press away.
 */
export function HomeThree({ look, ...p }: HomeProps & { look: HomeLook }) {
  useEffect(() => { trace('home-shown'); }, []);
  return look === 'postcard' ? <Postcard {...p} /> : look === 'road' ? <Road {...p} /> : <Photo {...p} />;
}
const FILL = { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 50, elevation: 50 } as const;

/** A. The photo is the page: the full width, down to its own name. */
function Photo({ photo, here, fresh, warn, onOpenMap, onStart, onPlace }: HomeProps) {
  const t = useTheme(), insets = useSafeAreaInsets(), bottom = usePanelBottom(), { width } = useWindowDimensions(), place = spotlightPlace(photo), small = width < 350;
  return (
    <View style={{ ...FILL, backgroundColor: t.bg, paddingTop: insets.top }}>
      <ThePhoto photo={photo} onPress={() => onPlace(place)} style={{ flex: 1, minHeight: 120, backgroundColor: t.cardAlt }} />
      <View style={{ paddingHorizontal: small ? 14 : 18, paddingTop: 6, paddingBottom: bottom + 14 }}>
        <Credit photo={photo} color={t.muted} right />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 4, marginBottom: 16 }}>
          <View style={{ flex: 1 }}>
            <T cap={1.4} color={t.accentText} style={{ fontWeight: '800', fontSize: 15, lineHeight: 20 }}>Photo of the week</T>
            <Name s={photo.place.name} color={t.text} size={small ? 28 : 36} />
            <Where s={photo} here={here} stacked />
          </View>
          <There onPress={() => directionsTo(place)} back={t.cardAlt} ink={t.text} accent={t.accentText} />
        </View>
        <Foot fresh={fresh} warn={warn} onOpenMap={onOpenMap} onStart={onStart} sideColor={t.cardAlt} />
      </View>
    </View>
  );
}
/** "Take me there": quieter than the main button, and still a full press. */
function There({ onPress, back, ink, accent }: { onPress: () => void; back: string; ink: string; accent: string }) {
  return (
    <Pressable testID="photo-go" onPress={onPress} accessibilityRole="button" accessibilityLabel="Take me there" style={({ pressed }) => [{ width: 92, minHeight: 76, borderRadius: 18, backgroundColor: back, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, paddingVertical: 8, gap: 2 }, pressed && { opacity: 0.8 }]}>
      <Ionicons name="navigate" size={22} color={accent} /><T cap={1.2} center color={ink} style={{ fontWeight: '800', fontSize: 14, lineHeight: 17 }}>Take me there</T>
    </Pressable>
  );
}

/** B. One big postcard, on the ocean and its sky. */
function Postcard({ photo, here, fresh, warn, onOpenMap, onStart, onPlace }: HomeProps) {
  const c = usePage(), t = useTheme(), insets = useSafeAreaInsets(), bottom = usePanelBottom(), { width, height } = useWindowDimensions(), look = c.scene, place = spotlightPlace(photo), small = width < 350, sea = look.sea, line = height * 0.56;
  return (
    <View style={{ ...FILL, backgroundColor: sea }}>
      <LinearGradient pointerEvents="none" colors={[look.sky[0], look.sky[1], look.sky[2]]} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: line }} />
      <Svg pointerEvents="none" width={width} height={height - line} style={{ position: 'absolute', left: 0, top: line }}>
        {[0.42, 0.62, 0.86].map((y, i) => <Path key={i} d={wave(width, (height - line) * y, 34 + i * 12)} stroke="#FFFFFF" strokeOpacity={0.13} strokeWidth={3 + i} fill="none" strokeLinecap="round" />)}
      </Svg>
      <View style={{ flex: 1, paddingTop: insets.top + (small ? 8 : 16), paddingHorizontal: small ? 14 : 18, paddingBottom: bottom + 14, gap: small ? 16 : 24 }}>
        <T header cap={1.2} center color={look.skyText} style={{ fontFamily: BIG_FONT, fontSize: small ? 24 : 30, lineHeight: small ? 28 : 35, letterSpacing: -0.6 }}>Photo of the week</T>
        <View style={[{ flex: 1, backgroundColor: PAPER_WHITE, borderRadius: 6, padding: 10, transform: [{ rotate: '-1.6deg' }], marginHorizontal: 4 }, cardShadow(t)]}>
          <ThePhoto photo={photo} onPress={() => onPlace(place)} style={{ flex: 1, minHeight: 90 }} />
          <View style={{ paddingHorizontal: 5, paddingTop: 10, paddingBottom: 2, gap: 2 }}>
            <Name s={photo.place.name} color={INK} size={small ? 25 : 31} />
            <Where s={photo} here={here} color={INK} />
            <View style={{ marginTop: 4 }}><Credit photo={photo} color="#5F4A40" /></View>
          </View>
        </View>
        <Foot fresh={fresh} warn={warn} onOpenMap={onOpenMap} onStart={onStart} />
      </View>
    </View>
  );
}
function wave(w: number, y: number, long: number) { let d = `M ${-long} ${y}`; for (let x = -long; x < w + long; x += long) d += ` q ${long / 4} ${-long / 7} ${long / 2} 0 t ${long / 2} 0`; return d; }

/** C. The road out of the photo comes down to you, its street lamps lit as far as you've been. */
const DUSK = { top: '#0F5A6B', low: '#072833', road: '#0B3A47', kerb: '#5E98A3', gold: '#FFC24A', lit: '#8A6428', ink: '#F4FBF8', soft: '#B9DADB' }, LAMPS = 7;
function Road({ photo, here, fresh, warn, onOpenMap, onStart, onPlace }: HomeProps) {
  const insets = useSafeAreaInsets(), bottom = usePanelBottom(), { width, height, fontScale } = useWindowDimensions(), place = spotlightPlace(photo), small = width < 350;
  const lit = useWayLit(here, photo.place.lonlat, LAMPS), some = lit?.some(Boolean), H = Math.round(Math.min(300, Math.max(small ? 176 : 210, height * 0.33)) * Math.min(1.3, Math.max(1, fontScale)));
  return (
    <View style={{ ...FILL, backgroundColor: DUSK.low, paddingTop: insets.top }}>
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: insets.top, backgroundColor: DUSK.top }} />
      <ThePhoto photo={photo} onPress={() => onPlace(place)} style={{ flex: 1, minHeight: 120, backgroundColor: DUSK.road }} />
      <LinearGradient colors={[DUSK.top, DUSK.low]} style={{ paddingBottom: bottom + 14 }}>
        <View style={{ height: H }}>
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }}><LitRoad width={width} height={H} lit={lit ?? []} /></View>
          <View style={{ paddingLeft: small ? 14 : 18, paddingTop: 8, width: width * 0.6, gap: 3 }}>
            <Credit photo={photo} color={DUSK.soft} />
            <Name s={photo.place.name} color={DUSK.ink} size={small ? 25 : 33} style={{ marginTop: 6 }} />
            <Where s={photo} here={here} color={DUSK.ink} stacked />
            {lit ? <T cap={1.2} color={DUSK.gold} style={{ fontWeight: '800', fontSize: 14, lineHeight: 19 }}>{some ? (lit.every(Boolean) ? 'Lit all the way' : 'Lit as far as you’ve been') : 'Not lit yet'}</T> : null}
          </View>
        </View>
        <View style={{ paddingHorizontal: small ? 14 : 18 }}><Foot fresh={fresh} warn={warn} onOpenMap={onOpenMap} onStart={onStart} /></View>
      </LinearGradient>
    </View>
  );
}
/** From the button at the bottom up into the photo, narrowing as it goes, with its lamps down one side, clear of the words. */
function LitRoad({ width, height, lit }: { width: number; height: number; lit: boolean[] }) {
  const r = useMemo(() => {
    const at = (u: number) => { const q = u * u * (3 - 2 * u); return { x: width * (0.5 + 0.26 * q) + Math.sin(u * Math.PI * 2) * width * 0.055 * (1 - u * 0.5), y: height * (1 - u), w: width * (0.25 * (1 - u) ** 1.35 + 0.036) }; };
    const side = (a: number, b: number, k: number) => Array.from({ length: 15 }, (_, i) => { const q = at(a + ((b - a) * i) / 14); return `${(q.x + (q.w * k) / 2).toFixed(1)} ${q.y.toFixed(1)}`; });
    const strip = (a: number, b: number, k: number) => `M ${side(a, b, -k).join(' L ')} L ${side(a, b, k).reverse().join(' L ')} Z`;
    const far = (i: number) => 1 - (1 - i / LAMPS) ** 1.5; // each stretch looks shorter than the one before it
    // white dashes down the middle, narrowing with the road
    const dashes = Array.from({ length: LAMPS * 2 }, (_, i) => { const u = 1 - (1 - (i + 0.25) / (LAMPS * 2)) ** 1.5, v = 1 - (1 - (i + 0.75) / (LAMPS * 2)) ** 1.5; return { i: Math.floor(i / 2), d: strip(u, v, 0.075) }; });
    return {
      all: strip(0, 1, 1), face: strip(0, 1, 0.9), dashes,
      stretch: Array.from({ length: LAMPS }, (_, i) => ({ kerb: strip(far(i), far(i + 1), 1), face: strip(far(i), far(i + 1), 0.88) })),
      lamp: Array.from({ length: LAMPS }, (_, i) => { const u = (far(i) + far(i + 1)) / 2, q = at(u), h = Math.max(18, q.w * 0.75 + 14); return { x: q.x + q.w / 2 + 3 + q.w * 0.07, y: Math.max(q.y, h + 5), h, mid: q }; }),
    };
  }, [width, height]);
  return (
    <Svg width={width} height={height} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Path d={r.all} fill={DUSK.kerb} fillOpacity={0.55} /><Path d={r.face} fill={DUSK.road} />
      {r.stretch.map((d, i) => (lit[i] ? <Path key={i} d={d.kerb} fill={DUSK.gold} /> : null))}
      {r.stretch.map((d, i) => (lit[i] ? <Path key={i} d={d.face} fill={DUSK.lit} stroke={DUSK.lit} strokeWidth={0.6} /> : null))}
      {r.lamp.map((l, i) => (lit[i] ? <Ellipse key={i} cx={l.mid.x} cy={l.mid.y} rx={l.mid.w * 0.4} ry={l.mid.w * 0.17} fill={DUSK.gold} fillOpacity={0.5} /> : null))}
      {r.dashes.map((d, i) => <Path key={i} d={d.d} fill={lit[d.i] ? '#FFF3D0' : DUSK.kerb} fillOpacity={lit[d.i] ? 0.95 : 0.5} />)}
      {r.lamp.map((_, k) => LAMPS - 1 - k).map((i) => <Lamp key={i} x={r.lamp[i].x} y={r.lamp[i].y} h={r.lamp[i].h} lean={-1} on={lit[i] ? 1 : 0} day={false} />)}
    </Svg>
  );
}
