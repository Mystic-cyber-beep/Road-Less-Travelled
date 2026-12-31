import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { SHOW } from '../../config/release';
import { Place, PlaceKind } from '../../core/places';
import { Spotlight, whereLine } from '../../core/spotlight';
import { photoFailed } from '../../services/spotlight';
import { trace } from '../../services/trace';
import { BIG_FONT, cardShadow, useTheme } from '../../theme';
import { Lamp } from '../Lamp';
import { INK, PAPER_WHITE } from '../PostcardArt';
import { usePage } from '../PosterPage';
import { useTabClearance } from '../tabBar';
import { IconName, T } from '../ui';

/** The yellow of a lit street lamp, for the drawing. */
const YELLOW = '#FFC24A', WATER = '#0B7F8C', SOFT = '#5F4A40';
const GAP = 12, SIDE = 16;
const placeIn = (s: Spotlight): Place => ({ id: s.place.id, name: s.place.name, kind: s.place.kind as PlaceKind, lonlat: s.place.lonlat, source: 'osm', info: {} });
/** Commons keeps a bigger copy at the same address: across a whole phone the everyday one looks soft. */
const bigger = (uri: string) => uri.replace(/(\/thumb\/.+\/)960px-/, '$11920px-');

/**
 * Home, as agreed in docs/PAGE_PLAN.md: the photo of the week as one big postcard with nothing on it, where it is and who took
 * it, one main button to the map, and up to three quiet ones (a version without trips or live sharing leaves theirs out). Nothing else belongs here. The photo has all the room the rest
 * leaves; where big letters leave it too little, the page scrolls.
 */
export function Home({ photo, looking, onOpenMap, onPlace }: { /** null: none yet, or none that would load */ photo: Spotlight | null; /** still finding this week's */ looking: boolean; onOpenMap: () => void; onPlace: (p: Place) => void }) {
  const t = useTheme(), { scene } = usePage(), insets = useSafeAreaInsets(), clear = useTabClearance(), { width, height, fontScale } = useWindowDimensions();
  const aside = width > height, listed = (fontScale > 1.25 && !aside) || (!SHOW.trips && !SHOW.live); // big letters: they go one under another, each on one line. So does one by itself
  useEffect(() => { trace('home-shown'); }, []);
  const card = <Postcard photo={photo} looking={looking} onPlace={onPlace} least={aside ? 90 : Math.min(width * 0.72, height * 0.27)} />;
  const doors = (
    <View style={{ gap: GAP, ...(aside ? { flex: 1, justifyContent: 'center' } : null) }}>
      <Pressable testID="home-map" onPress={onOpenMap} accessibilityRole="button" accessibilityLabel="Open the map"
        style={({ pressed }) => [{ minHeight: 64, borderRadius: 18, backgroundColor: t.cta, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 8 }, pressed && { opacity: 0.88 }]}>
        <Ionicons name="map" size={25} color={t.ctaText} /><T cap={1.4} color={t.ctaText} style={{ fontFamily: BIG_FONT, fontSize: 21, lineHeight: 26, letterSpacing: -0.2, flexShrink: 1 }}>Open the map</T>
      </Pressable>
      <View style={{ flexDirection: listed ? 'column' : 'row', gap: listed ? 8 : 10 }}>
        <Quiet testID="home-how-long" icon="time-outline" title="How long have you got?" listed={listed} onPress={() => router.push('/how-long')} />
        {SHOW.trips ? <Quiet testID="home-plan" icon="calendar-outline" title="Plan a trip" listed={listed} onPress={() => router.push('/trip')} /> : null}
        {SHOW.live ? <Quiet testID="home-people" icon="people-outline" title="My people" listed={listed} onPress={() => router.push('/live')} /> : null}
      </View>
    </View>
  );
  return (
    <View testID="home" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 50, elevation: 50, backgroundColor: scene.sea }}>
      <LinearGradient pointerEvents="none" colors={[scene.sky[0], scene.sky[1], scene.sky[2]]} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: Math.round(height * 0.58) }} />
      <ScrollView alwaysBounceVertical={false} showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + GAP, paddingBottom: clear, paddingLeft: SIDE + insets.left, paddingRight: SIDE + insets.right, gap: GAP + 4, flexDirection: aside ? 'row' : 'column' }}>
        {card}
        {doors}
      </ScrollView>
    </View>
  );
}

/** One of the three quiet buttons, all the same size. */
function Quiet({ title, icon, onPress, listed, testID }: { title: string; icon: IconName; onPress: () => void; listed: boolean; testID: string }) {
  const t = useTheme();
  return (
    <Pressable testID={testID} onPress={onPress} accessibilityRole="button" accessibilityLabel={title}
      style={({ pressed }) => [{ backgroundColor: t.card, borderRadius: 18, alignItems: 'center' }, listed ? { flexDirection: 'row', gap: 12, minHeight: 52, paddingHorizontal: 16, paddingVertical: 6 } : { flex: 1, minHeight: 82, justifyContent: 'flex-start', gap: 4, paddingHorizontal: 6, paddingTop: 11, paddingBottom: 9 }, pressed && { opacity: 0.85 }]}>
      <Ionicons name={icon} size={23} color={t.text} />
      <T cap={listed ? 1.6 : 1.25} center={!listed} style={{ fontWeight: '700', fontSize: 14, lineHeight: 18, flexShrink: 1 }}>{title}</T>
    </Pressable>
  );
}

/** The photo whole and alone; on the paper under it, the place and who took it. */
function Postcard({ photo, looking, onPlace, least }: { photo: Spotlight | null; looking: boolean; onPlace: (p: Place) => void; least: number }) {
  const t = useTheme(), paper = [{ flex: 1, backgroundColor: PAPER_WHITE, borderRadius: 6, padding: 9 }, cardShadow(t)];
  const small = photo?.uri ?? '', [big, setBig] = useState(true), uri = big ? bigger(small) : small;
  useEffect(() => { setBig(true); }, [small]);
  // still looking for it: the bare card, so the drawing never flashes by on the way to the photo
  if (!photo) return looking ? <View style={paper}><View style={{ flex: 1, minHeight: least, borderRadius: 2, backgroundColor: WATER, marginBottom: 78 }} /></View> : (
    <View style={paper}>
      <NightRoad least={least} />
      <View style={{ paddingHorizontal: 5, paddingTop: 10, paddingBottom: 3 }}><T header variant="display" color={INK}>Where to first?</T></View>
    </View>
  );
  const region = whereLine(photo.place).slice(photo.place.name.length).replace(/^,\s*/, ''), member = photo.kind === 'member', own = member && photo.author === photo.sharedBy;
  const by = own ? `Photo of the week by ${photo.author}` : `Photo of the week: ${photo.author}, ${photo.licence}${member && photo.sharedBy ? `. Shared by ${photo.sharedBy}` : ''}`;
  return (
    <View style={paper}>
      <Pressable testID="home-photo" onPress={() => onPlace(placeIn(photo))} accessibilityRole="button" accessibilityLabel={`Photo of the week: ${whereLine(photo.place)}. Opens the place`} style={{ flex: 1 }}>
        <View style={{ flex: 1, minHeight: least, borderRadius: 2, overflow: 'hidden', backgroundColor: WATER }}>
          <Image source={photo.asset ?? { uri }} placeholder={photo.asset ? undefined : { uri: small }} placeholderContentFit="cover" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} contentFit="cover" cachePolicy="disk" transition={200}
            onError={() => { if (big && uri !== small) setBig(false); else photoFailed(photo.postId); }} />
        </View>
        <View style={{ paddingHorizontal: 5, paddingTop: 10 }}>
          <T header variant="display" cap={1.3} color={INK}>{photo.place.name}</T>
          {region ? <T cap={1.4} color={INK} style={{ fontWeight: '700' }}>{region}</T> : null}
        </View>
      </Pressable>
      <Pressable disabled={!photo.link} onPress={() => photo.link && Linking.openURL(photo.link).catch(() => {})} hitSlop={{ bottom: 12 }} accessibilityRole={photo.link ? 'link' : undefined} accessibilityLabel={`${by}${photo.link ? '. Opens the photo’s own page' : ''}`} style={{ paddingHorizontal: 5, paddingTop: 5, paddingBottom: 3 }}>
        <T cap={1.4} color={SOFT} style={{ fontSize: 12, lineHeight: 16 }}>{by}</T>
      </Pressable>
    </View>
  );
}

/** While there is no photo to show: a road by the sea at night, its first street lamps lit. */
function NightRoad({ least }: { least: number }) {
  const [s, setS] = useState({ w: 0, h: 0 }), { w, h } = s;
  // the road from the near edge to the horizon, narrowing
  const at = (u: number) => { const y = h - (h * 0.62) * (1 - (1 - u) ** 1.9); return { x: w * (0.34 + 0.3 * u) + Math.sin(u * 5) * Math.min(w, h) * 0.07 * (1 - u), y, half: Math.min(w, h) * (0.2 * (1 - u) ** 1.9 + 0.006) }; };
  const strip = (a: number, b: number, k: number) => { const L: string[] = [], R: string[] = []; for (let i = 0; i <= 24; i++) { const q = at(a + ((b - a) * i) / 24); L.push(`${(q.x - q.half * k).toFixed(1)} ${q.y.toFixed(1)}`); R.unshift(`${(q.x + q.half * k).toFixed(1)} ${q.y.toFixed(1)}`); } return `M ${L.join(' L ')} L ${R.join(' L ')} Z`; };
  return (
    <View onLayout={(e) => { const l = e.nativeEvent.layout; setS({ w: Math.round(l.width), h: Math.round(l.height) }); }} style={{ flex: 1, minHeight: least, borderRadius: 2, overflow: 'hidden', backgroundColor: '#0B3A47' }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <LinearGradient colors={['#06222E', '#0F5A6B', '#3F93A0']} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: '38%' }} />
      {w ? (
        <Svg width={w} height={h} style={{ position: 'absolute' }}>
          <Path d={`M 0 ${h * 0.38} H ${w} V ${h * 0.5} C ${w * 0.7} ${h * 0.44} ${w * 0.45} ${h * 0.6} 0 ${h * 0.56} Z`} fill={WATER} />
          <Path d={`M ${w} ${h * 0.34} C ${w * 0.86} ${h * 0.3} ${w * 0.74} ${h * 0.37} ${w * 0.52} ${h * 0.385} L ${w} ${h * 0.5} Z`} fill="#123F3A" />
          <Path d={`M 0 ${h * 0.56} C ${w * 0.45} ${h * 0.6} ${w * 0.4} ${h * 0.4} ${w * 0.62} ${h * 0.38} L ${w} ${h * 0.4} V ${h} H 0 Z`} fill="#14332B" />
          <Path d={strip(0, 1, 1)} fill="#4E7F6F" /><Path d={strip(0, 1, 0.88)} fill="#0A211B" />
          <Path d={strip(0, 0.42, 1)} fill={YELLOW} /><Path d={strip(0, 0.42, 0.86)} fill="#7A5A26" />
          {[0.72, 0.56, 0.4, 0.25, 0.1].map((u) => { const q = at(u), tall = Math.max(16, q.half * 1.5 + 12); return <Lamp key={u} x={q.x + q.half * 1.15 + 3} y={q.y} h={tall} lean={-1} on={u < 0.42 ? 1 : 0} day={false} />; })}
        </Svg>
      ) : null}
    </View>
  );
}
