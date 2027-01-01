import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { Place, PlaceKind } from '../../core/places';
import { Spotlight, whereLine } from '../../core/spotlight';
import { photoFailed } from '../../services/spotlight';
import { trace } from '../../services/trace';
import { CREDIT, cardShadow, useSky, useTheme } from '../../theme';
import { Lamp } from '../Lamp';
import { RecordingNote } from '../RecordingNote';
import { INK, PAPER_WHITE } from '../PostcardArt';
import { PAGE_TOP, PageSky } from '../PosterPage';
import { useTabClearance } from '../tabBar';
import { Button, T } from '../ui';

/** The yellow of a lit street lamp, for the drawing. */
const YELLOW = '#FFC24A', WATER = '#0B7F8C', SOFT = '#5F4A40';
const GAP = 12, SIDE = 16;
const placeIn = (s: Spotlight): Place => ({ id: s.place.id, name: s.place.name, kind: s.place.kind as PlaceKind, lonlat: s.place.lonlat, source: 'osm', info: {} });
/** Commons keeps a bigger copy at the same address: across a whole phone the everyday one looks soft. */
const bigger = (uri: string) => uri.replace(/(\/thumb\/.+\/)960px-/, '$11920px-');

/**
 * Home, as Kara asked for it (docs/KARA_PAGE_NOTES.md): the photo of the week as one big postcard with nothing on it, where it is
 * and who took it, and one button to the map. Nothing else goes here unless she asks. (RecordingNote: she asked to be told when
 * trips can't be recorded. It is there only then.) The photo has all the room the rest leaves;
 * where big letters leave it too little, the page scrolls.
 */
export function Home({ photo, looking, onOpenMap, onPlace }: { /** null: none yet, or none that would load */ photo: Spotlight | null; /** still finding this week's */ looking: boolean; onOpenMap: () => void; onPlace: (p: Place) => void }) {
  const scene = useSky(), insets = useSafeAreaInsets(), clear = useTabClearance(), { width, height } = useWindowDimensions();
  const aside = width > height;
  useEffect(() => { trace('home-shown'); }, []);
  return (
    <View testID="home" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 50, elevation: 50, backgroundColor: scene.sea }}>
      <PageSky words={Math.round(height * 0.3)} fade={Math.round(height * 0.62)} ground={scene.sea} />
      <ScrollView alwaysBounceVertical={false} showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + PAGE_TOP, paddingBottom: clear, paddingLeft: SIDE + insets.left, paddingRight: SIDE + insets.right, gap: GAP + 4, flexDirection: aside ? 'row' : 'column' }}>
        <RecordingNote />
        <Postcard photo={photo} looking={looking} onPlace={onPlace} least={aside ? 90 : Math.min(width * 0.72, height * 0.27)} />
        <View style={aside ? { flex: 0.5, justifyContent: 'center' } : null}><Button testID="home-map" title="Open my map" icon="map" kind="cta" size="lg" onPress={onOpenMap} /></View>
      </ScrollView>
    </View>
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
        <T cap={1.4} color={SOFT} style={CREDIT.photo}>{by}</T>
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
