import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useState } from 'react';
import { Animated, Linking, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { Place, PlaceKind } from '../../core/places';
import { NIGHT, contrast } from '../../core/posterMap';
import { Spotlight, whereLine } from '../../core/spotlight';
import { photoFailed } from '../../services/spotlight';
import { trace } from '../../services/trace';
import { CREDIT, useSky } from '../../theme';
import { Lamp } from '../Lamp';
import { BrandLockup, useStatusBar } from '../brand';
import { RecordingNote } from '../RecordingNote';
import { useTabClearance } from '../tabBar';
import { Button, T } from '../ui';

/** The yellow of a lit street lamp, for the drawing. */
const YELLOW = '#FFC24A', WATER = '#0B7F8C', DEEP = '#0B2E36';
/** Our own photos that carry the phone's clock, and in which colour (tools/photos/clock-on.py), by the photo's own page. */
const CLOCK = require('../../data/clockOn.json') as Record<string, 'light' | 'dark' | undefined>;
const placeIn = (s: Spotlight): Place => ({ id: s.place.id, name: s.place.name, kind: s.place.kind as PlaceKind, lonlat: s.place.lonlat, source: 'osm', info: {} });
/** Commons keeps a bigger copy at the same address: across a whole phone the everyday one looks soft. */
const bigger = (uri: string) => uri.replace(/(\/thumb\/.+\/)960px-/, '$11920px-');

/**
 * Home, as Kara asked for it (docs/KARA_PAGE_NOTES.md): the photo of the week across the top with nothing on it and no frame round it,
 * under it where it is and who took it, and one button to the map, with the app's own name and "Life, mapped." over it, which she asked for on 2 January. Nothing else goes here unless she asks. (RecordingNote: she asked to
 * be told when trips can't be recorded. It is there only then.) Where big letters need more room, the page scrolls.
 */
export function Home({ photo, looking, onOpenMap, onPlace, words: said }: { /** how much of the button's words is there, as the page comes and goes */ words?: Animated.AnimatedInterpolation<number>; /** null: none yet, or none that would load */ photo: Spotlight | null; /** still finding this week's */ looking: boolean; onOpenMap: () => void; onPlace: (p: Place) => void }) {
  const scene = useSky(), insets = useSafeAreaInsets(), clear = useTabClearance(), { width, height, fontScale } = useWindowDimensions(), aside = width > height;
  const shore = scene.sky[1], ink = contrast(DEEP, shore) >= 4.5 ? DEEP : '#FFFFFF', [words, setWords] = useState(0), [all, setAll] = useState(0);
  // the clock lies on the photo where it can be read there; else on a strip of sky above it. With no photo: on the drawing, which is dark
  const clock = photo ? (photo.link ? CLOCK[photo.link] : undefined) : looking ? undefined : 'light', strip = clock ? 0 : insets.top;
  useStatusBar(clock ?? (scene.id === 'gulf' ? 'dark' : 'light'));
  useEffect(() => { trace('home-shown'); }, []);
  // the app's own name, as wide as the words of the page leave room for: never cut
  const room = (aside ? width * 0.48 - 24 : width - 20) - 20 - insets.right, brand = Math.min(room / 7.4, 37 * Math.min(1.2, Math.max(1, fontScale)), aside ? Math.max(26, height * 0.077) : 99), over = aside ? 10 : 18; // on its side there is little height
  // a little over half the page, or less where the words and the button need the room: the button is never behind the bar
  const under = TOP + (words || 104 * Math.min(1.3, fontScale)) + 22 + 62 * Math.min(1.4, Math.max(1, fontScale)) + over + brand + clear, high = Math.round(Math.max(height * 0.27, Math.min(width * 1.3, height * 0.56, height - strip - under)));
  const foot = strip + high + TOP + words, pale = Math.max(foot, high + (all - high) * 0.3), at = (y: number) => Math.min(1, Math.max(0, y / Math.max(1, all)));
  return (
    <View testID="home" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 50, elevation: 50, backgroundColor: scene.sea }}>
      <ScrollView alwaysBounceVertical={false} bounces={false} overScrollMode="never" showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1 }}>
        <View onLayout={(e) => setAll(Math.round(e.nativeEvent.layout.height))} style={{ flexGrow: 1, paddingTop: strip, flexDirection: aside ? 'row' : 'column' }}>
          {/* pale where the water meets the photo, and the sea below: still pale behind the last of the words, however long they are */}
          <LinearGradient colors={all && !aside ? [shore, shore, mix(shore, scene.sea, 0.4), scene.sea] : [shore, mix(shore, scene.sea, 0.3)]} locations={all && !aside ? [0, at(strip + high), at(pale), 1] : [0, 1]} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
          {strip ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: strip, backgroundColor: scene.sky[0] }} /> : null}
          <View style={aside ? { width: '52%', minHeight: height - strip } : { height: high }}>
            {photo ? <Photo photo={photo} onPlace={onPlace} /> : looking ? <View style={{ flex: 1, backgroundColor: WATER }} /> : <NightRoad least={90} />}
            {aside ? null : <Wave width={width} ground={shore} />}
          </View>
          <View style={{ flex: aside ? 1 : undefined, flexGrow: 1, paddingLeft: aside ? 24 : 20, paddingRight: 20 + insets.right, paddingTop: aside ? insets.top + 16 - strip : TOP, paddingBottom: clear, justifyContent: 'space-between', gap: over + (aside ? 0 : 4) }}>
            <View onLayout={(e) => setWords(Math.round(e.nativeEvent.layout.height))} style={{ gap: 12 }}>
              <RecordingNote />
              {photo ? <Words photo={photo} ink={ink} onPlace={onPlace} /> : looking ? null : <T header variant="display" color={ink}>Where to first?</T>}
            </View>
            <View style={{ gap: over }}>
              <View testID="home-brand"><BrandLockup line tagline color={ink} size={brand} /></View>
              <Button testID="home-map" title="Open my map" icon="map" kind="cta" size="lg" words={said} onPress={onOpenMap} />
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
const mix = (a: string, b: string, k: number) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
/** The photo ends where the water runs up the sand, with a line of foam. Kara picked it from three (2 January). */
const SHORE = 46, /** from it to the words */ TOP = 6;
function Wave({ width, ground }: { width: number; ground: string }) {
  return (
    // a dot wider than the page on each side: a phone that rounds its width down left a thin dark line at the right edge
    <Svg width={Math.ceil(width) + 2} height={SHORE} viewBox="0 0 390 46" preserveAspectRatio="none" pointerEvents="none" style={{ position: 'absolute', left: -1, bottom: -1 }}>
      <Path d="M0 24 C 70 0 130 8 195 22 S 330 46 390 18 V46 H0 Z" fill="#FFFFFF" /><Path d="M0 30 C 70 6 130 14 195 28 S 330 50 390 24 V47 H0 Z" fill={ground} />
    </Svg>
  );
}

/** The photo whole and alone, from edge to edge: nothing is ever written on it. */
function Photo({ photo, onPlace }: { photo: Spotlight; onPlace: (p: Place) => void }) {
  const small = photo.uri ?? '', [big, setBig] = useState(true), uri = big ? bigger(small) : small;
  useEffect(() => { setBig(true); }, [small]);
  return (
    <Pressable testID="home-photo" onPress={() => onPlace(placeIn(photo))} accessibilityRole="button" accessibilityLabel={`Photo of the week: ${whereLine(photo.place)}. Opens the place`} style={{ flex: 1, backgroundColor: WATER }}>
      <Image source={photo.asset ?? { uri }} placeholder={photo.asset ? undefined : { uri: small }} placeholderContentFit="cover" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} contentFit="cover" cachePolicy="disk" transition={200}
        onError={() => { if (big && uri !== small) setBig(false); else photoFailed(photo.postId); }} />
    </Pressable>
  );
}
/** Under it: what it is, where it is and who took it. */
function Words({ photo, ink, onPlace }: { photo: Spotlight; ink: string; onPlace: (p: Place) => void }) {
  const region = whereLine(photo.place).slice(photo.place.name.length).replace(/^,\s*/, ''), member = photo.kind === 'member', own = member && photo.author === photo.sharedBy;
  const by = own ? `Photo by ${photo.author}` : `Photo by ${photo.author}, ${photo.licence}${member && photo.sharedBy ? `. Shared by ${photo.sharedBy}` : ''}`;
  return (
    <View>
      <Pressable onPress={() => onPlace(placeIn(photo))} accessible={false}>
        <T cap={1.4} color={ink} style={{ fontSize: 15, lineHeight: 20, fontWeight: '800' }}>Photo of the week</T>
        <T header variant="display" cap={1.3} color={ink}>{photo.place.name}</T>
        {region ? <T cap={1.4} color={ink} style={{ fontSize: 17, lineHeight: 23, fontWeight: '700' }}>{region}</T> : null}
      </Pressable>
      <Pressable disabled={!photo.link} onPress={() => photo.link && Linking.openURL(photo.link).catch(() => {})} hitSlop={{ bottom: 12 }} accessibilityRole={photo.link ? 'link' : undefined} accessibilityLabel={`${by}${photo.link ? '. Opens the photo’s own page' : ''}`} style={{ paddingTop: 4 }}>
        <T cap={1.4} color={ink} style={CREDIT.photo}>{by}</T>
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
    <View onLayout={(e) => { const l = e.nativeEvent.layout; setS({ w: Math.round(l.width), h: Math.round(l.height) }); }} style={{ flex: 1, minHeight: least, borderRadius: 2, overflow: 'hidden', backgroundColor: NIGHT.sea }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <LinearGradient colors={['#123559', '#4C5D84', '#C98A72']} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: '38%' }} />
      {w ? (
        <Svg width={w} height={h} style={{ position: 'absolute' }}>
          <Path d={`M 0 ${h * 0.38} H ${w} V ${h * 0.5} C ${w * 0.7} ${h * 0.44} ${w * 0.45} ${h * 0.6} 0 ${h * 0.56} Z`} fill={NIGHT.sea} />
          <Path d={`M ${w} ${h * 0.34} C ${w * 0.86} ${h * 0.3} ${w * 0.74} ${h * 0.37} ${w * 0.52} ${h * 0.385} L ${w} ${h * 0.5} Z`} fill={NIGHT.wood} />
          <Path d={`M 0 ${h * 0.56} C ${w * 0.45} ${h * 0.6} ${w * 0.4} ${h * 0.4} ${w * 0.62} ${h * 0.38} L ${w} ${h * 0.4} V ${h} H 0 Z`} fill={NIGHT.land} />
          <Path d={strip(0, 1, 1)} fill={NIGHT.minor} /><Path d={strip(0, 1, 0.88)} fill={NIGHT.rail} />
          <Path d={strip(0, 0.42, 1)} fill={YELLOW} /><Path d={strip(0, 0.42, 0.86)} fill="#7A5A26" />
          {[0.8, 0.66, 0.48, 0.3, 0.12].map((u, i) => { const q = at(u), tall = Math.max(16, q.half * 1.6 + 14), side = i % 2 ? -1 : 1; return <Lamp key={u} x={q.x + side * (q.half * 1.15 + tall * 0.1)} y={q.y} h={tall} as={tall < 64 ? 'mid' : 'big'} lean={side < 0 ? 1 : -1} on={u < 0.5 ? 1 : 0} day={false} />; })}
        </Svg>
      ) : null}
    </View>
  );
}
