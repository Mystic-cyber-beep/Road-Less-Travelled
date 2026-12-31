import { Image } from 'expo-image';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg from 'react-native-svg';
import { LonLat } from '../../core/geo';
import { STAMP } from '../../core/postcard';
import type { Discover, Pick } from '../../services/discoverPicks';
import { directionsTo } from '../../services/placeActions';
import { boardsWith, openPinPicker, usePins } from '../../services/pins';
import { publicSpot, useStamp } from '../../services/stamp';
import { useApp } from '../../state/store';
import { HAND_FONT, cardShadow, useTheme } from '../../theme';
import { INK, PAPER_WHITE, StampArt, stampLook } from '../PostcardArt';
import { Go, Sky, usePage } from '../PosterPage';
import { MapCredit } from '../Sky';
import { usePanelBottom } from '../tabBar';
import { useReduceMotion } from '../TripMap';
import { SquareButton, T } from '../ui';
import { WayMap, keepSign, Words, minWords, openPlace, srcOf } from './parts';

/**
 * "A handful of postcards", the front of Discover. One postcard in front, one button, and the poster map behind, which
 * goes to a place only once the flicking has stopped. The first screen is laid out from the outside in: the words, the
 * strip of map and the button take what they need and the photo gets all that is left, so nothing lies over anything
 * else. After dark it is for tomorrow, and the button keeps the place instead of sending anyone out.
 */
export function CardRack({ here, deck, night, more, onFailed }: { here: LonLat; deck: Pick[]; night: Discover['night']; more: () => void; onFailed: (id: string) => void }) {
  const c = usePage(), still = useReduceMotion(), { width, height, fontScale } = useWindowDimensions(), insets = useSafeAreaInsets(), bottom = usePanelBottom();
  const [i, setI] = useState(0), x = useRef(new Animated.Value(0)).current;
  const p = deck[Math.min(i, deck.length - 1)], pins = usePins(), saved = boardsWith({ kind: 'place', place: p.place }, pins).length > 0;
  // the map waits for the flicking to stop, then goes there once
  const [on, setOn] = useState<Pick>(p);
  useEffect(() => { const id = setTimeout(() => setOn(p), 320); return () => clearTimeout(id); }, [p.place.id]);
  const screen = height - bottom - 12, roomy = height / fontScale > 690, strip = roomy ? 74 : 0, wide = Math.min(width - 44, 420), step = wide + 6;
  // the map is bigger than the page and centred on the pin, so the pin stands exactly in its strip however far the map leans
  const pinX = width * 0.76, pinY = screen - 64 - 14;
  const moved = useMemo(() => Animated.event([{ nativeEvent: { contentOffset: { x } } }], { useNativeDriver: true, listener: (e: any) => setI(Math.max(0, Math.round(e.nativeEvent.contentOffset.x / step))) }), [step]);
  return (
    <View style={{ backgroundColor: c.look.land }}>
        <View style={{ height: screen + 34, overflow: 'hidden' }}>
          {strip ? <View style={{ position: 'absolute', left: 0, top: 0 }}><WayMap still closeUp={10.4} here={here} to={on.place.lonlat} width={pinX * 2} height={pinY * 2} top={0} bottom={0} /></View> : null}
          <Sky width={width} height={insets.top + 250} />
          <View style={{ height: screen, paddingTop: insets.top + 8 }}>
            <View style={{ paddingLeft: 22, paddingRight: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Words size={roomy ? 40 : 30} cap={1.1} color={c.look.skyText}>{night ? (night.tomorrow ? 'For tomorrow' : 'When it’s light') : minWords(p)}</Words>
                {roomy ? <T cap={1.2} color={c.look.skyText} style={{ fontWeight: '700', fontSize: 15, lineHeight: 20, marginTop: 1 }}>{night ? `${minWords(p)}. The sun’s up at ${night.up}.` : p.today ?? (p.place.kind === 'scenic' ? 'To where the drive starts.' : 'Not on your map yet.')}</T> : null}
              </View>
              <SquareButton icon="ellipsis-horizontal" label="More: your lists, and save a place" testID="discover-more" onPress={more} />
            </View>
            <Animated.FlatList data={deck} horizontal showsHorizontalScrollIndicator={false} snapToInterval={step} decelerationRate="fast" disableIntervalMomentum keyExtractor={(d) => d.place.id} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: (width - step) / 2, paddingTop: 12, paddingBottom: 14 }}
              onScroll={moved} scrollEventThrottle={16} initialNumToRender={3} windowSize={5}
              renderItem={({ item, index }) => {
                const near = [index - 1, index, index + 1].map((n) => n * step);
                return (
                  <Animated.View style={{ width: step, paddingHorizontal: 3, opacity: x.interpolate({ inputRange: near, outputRange: [0.6, 1, 0.6], extrapolate: 'clamp' }), transform: still ? [] : [{ scale: x.interpolate({ inputRange: near, outputRange: [0.93, 1, 0.93], extrapolate: 'clamp' }) }] }}>
                    <Card p={item} roomy={roomy} onFailed={() => onFailed(item.place.id)} />
                  </Animated.View>
                );
              }} />
            <View style={{ height: strip }}>{strip ? <View pointerEvents="none" style={{ position: 'absolute', left: 6, bottom: 6, width: Math.min(262, pinX - 40), height: 18 }}><MapCredit bottom={0} /></View> : null}</View>
            <View style={{ paddingHorizontal: 16 }}>{night
              ? <Go title={saved ? 'Saved for later' : 'Keep it for later'} icon={saved ? 'pin' : 'pin-outline'} onPress={() => openPinPicker({ kind: 'place', place: p.place })} hint={`Saves ${p.place.name} to a board`} />
              : <Go title="Take me there" icon={p.foot ? 'walk' : 'navigate'} onPress={() => directionsTo(p.place, false, !!p.foot)} hint={`Opens directions to ${p.place.name}`} />}</View>
          </View>
        </View>
    </View>
  );
}

/** A postcard as tall as the room it is given: its words are always whole, and the photo has the rest. */
function Card({ p, roomy, onFailed }: { p: Pick; roomy: boolean; onFailed: () => void }) {
  const t = useTheme(), look = stampLook(useApp((s) => s.palette)), spot = publicSpot(p.place), stamp = useStamp(roomy ? spot : null), name = p.place.name ?? '', w = STAMP.w + 60, h = STAMP.h + 64, sw = 40;
  return (
    <Pressable onPress={() => openPlace(p)} accessibilityRole="button" accessibilityLabel={`${name}. ${p.when}. ${p.why} ${p.photo.credit}. Open it`}
      style={({ pressed }) => [{ flex: 1, backgroundColor: PAPER_WHITE, borderRadius: 5, padding: 8, paddingBottom: 7, transform: [{ rotate: '-0.5deg' }], opacity: pressed ? 0.94 : 1 }, cardShadow(t)]}>
      <Image source={srcOf(p.photo)} style={{ flex: 1, minHeight: 80, borderRadius: 2, backgroundColor: '#123B45' }} contentFit="cover" transition={150} onError={onFailed} accessible={false} />
      <View style={{ flexDirection: 'row', gap: 10, paddingTop: 9, paddingHorizontal: 5 }}>
        <View style={{ flex: 1 }}><Words size={roomy ? 23 : 19} cap={1.25} color={INK}>{name}</Words></View>
        {roomy ? <Svg width={sw} height={Math.round((sw * h) / w)} viewBox={`-26 -26 ${w} ${h}`} style={{ transform: [{ rotate: '4deg' }] }}><StampArt look={look} edge="#F0E1C8" stamp={stamp && spot ? { ...stamp, spot: spot.show === 'nothing' ? [] : spot.at, line: spot.show === 'line' } : null} /></Svg> : null}
      </View>
      <T cap={1.25} color={INK} style={{ fontFamily: HAND_FONT, fontSize: 23, lineHeight: 25, marginTop: 2, paddingHorizontal: 5 }}>{p.why}</T>
      <T cap={1.2} numberOfLines={2} color="#5F4A40" style={{ fontSize: 11, lineHeight: 14, paddingTop: 3, paddingHorizontal: 5 }}>{keepSign(`${p.photo.short}${stamp ? ' · © OpenStreetMap' : ''}`)}</T>
    </Pressable>
  );
}
