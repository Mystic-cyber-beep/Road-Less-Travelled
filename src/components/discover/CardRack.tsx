import { Image } from 'expo-image';
import React, { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg from 'react-native-svg';
import { LonLat } from '../../core/geo';
import { STAMP } from '../../core/postcard';
import type { Pick } from '../../services/discoverPicks';
import { directionsTo } from '../../services/placeActions';
import { publicSpot, useStamp } from '../../services/stamp';
import { useApp } from '../../state/store';
import { HAND_FONT, cardShadow, useTheme } from '../../theme';
import { INK, PAPER_WHITE, StampArt, stampLook } from '../PostcardArt';
import { Go, Quiet, Sky, usePage } from '../PosterPage';
import { MapCredit } from '../Sky';
import { usePanelBottom } from '../tabBar';
import { useReduceMotion } from '../TripMap';
import { SquareButton, T } from '../ui';
import { PlaceTiles, WayMap, WayTiles, Words, minWords, openPlace, srcOf } from './parts';

/**
 * "A handful of postcards", the front of Discover. One postcard in front, one button, and the poster map behind, which
 * goes to a place only once the flicking has stopped. The first screen is laid out from the outside in: the words, the
 * strip of map and the button take what they need and the photo gets all that is left, so nothing lies over anything
 * else. Underneath everything is one kind of thing: a picture with its words below, two to a row.
 */
export function CardRack({ here, top, rest, more, onAll, unlit, onFailed }: { here: LonLat | null; top: Pick | null; rest: Pick[]; more: () => void; onAll: () => void; unlit?: ReactNode; onFailed: (id: string) => void }) {
  const c = usePage(), t = useTheme(), still = useReduceMotion(), { width, height, fontScale } = useWindowDimensions(), insets = useSafeAreaInsets(), bottom = usePanelBottom();
  const [i, setI] = useState(0), x = useRef(new Animated.Value(0)).current;
  const lead = rest.filter((r) => r.top), deck = [...(top ? [top] : []), ...(lead.length > 2 ? lead : rest.slice(0, 5))].slice(0, 7), p = deck[Math.min(i, deck.length - 1)];
  const others = rest.filter((r) => !deck.includes(r)), even = (l: Pick[]) => l.slice(0, l.length > 1 ? Math.min(4, l.length - (l.length % 2)) : 1);
  const close = even(others.filter((r) => r.min <= 30)), far = even(others.filter((r) => r.min > 30));
  // the map waits for the flicking to stop, then goes there once
  const [on, setOn] = useState<Pick | undefined>(p);
  useEffect(() => { if (!on || !p) { setOn(p); return; } const id = setTimeout(() => setOn(p), 320); return () => clearTimeout(id); }, [p?.place.id]);
  const screen = height - bottom - 12, roomy = height / fontScale > 690, strip = roomy ? 74 : 0, wide = Math.min(width - 44, 420), step = wide + 6;
  // the map is bigger than the page and centred on the pin, so the pin stands exactly in its strip however far the map leans
  const pinX = width * 0.76, pinY = screen - 64 - 14;
  const moved = useMemo(() => Animated.event([{ nativeEvent: { contentOffset: { x } } }], { useNativeDriver: true, listener: (e: any) => setI(Math.max(0, Math.round(e.nativeEvent.contentOffset.x / step))) }), [step]);
  return (
    <View style={{ backgroundColor: c.look.land }}>
      {p ? (
        <View style={{ height: screen + 34, overflow: 'hidden' }}>
          {strip && on ? <View style={{ position: 'absolute', left: 0, top: 0 }}><WayMap still closeUp={10.4} here={here} to={on.place.lonlat} width={pinX * 2} height={pinY * 2} top={0} bottom={0} /></View> : null}
          <Sky width={width} height={insets.top + 250} />
          <View style={{ height: screen, paddingTop: insets.top + 8 }}>
            <View style={{ paddingLeft: 22, paddingRight: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Words size={roomy ? 40 : 30} cap={1.1} color={c.look.skyText}>{minWords(p)}</Words>
                {roomy ? <T cap={1.2} color={c.look.skyText} style={{ fontWeight: '700', fontSize: 15, lineHeight: 20, marginTop: 1 }}>{p.today ?? 'Not on your map yet.'}</T> : null}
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
            <View style={{ paddingHorizontal: 16 }}><Go title="Take me there" icon={p.foot ? 'walk' : 'navigate'} onPress={() => directionsTo(p.place, false, !!p.foot)} hint={`Opens directions to ${p.place.name}`} /></View>
          </View>
        </View>
      ) : (
        <View style={{ paddingTop: insets.top + 8, paddingLeft: 20, paddingRight: 12, paddingBottom: 16, flexDirection: 'row' }}><Words size={34} color={c.look.text} style={{ flex: 1 }}>Which way today?</Words><SquareButton icon="ellipsis-horizontal" label="More: your lists, and save a place" testID="discover-more" onPress={more} /></View>
      )}
      <View style={{ backgroundColor: c.panel, borderTopLeftRadius: 28, borderTopRightRadius: 28, marginTop: p ? -22 : 0, paddingHorizontal: 16, /* the first heading starts just under the tab bar, so it shows there is more */ paddingTop: p ? 88 : 24, gap: 34, paddingBottom: 24 }}>
        {close.length ? (
          <View style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <Words size={27}>Not far away</Words><View style={{ marginRight: -8 }}><Quiet title="See all" ink={t.accentText} label="See everything near you" onPress={onAll} /></View>
            </View>
            <PlaceTiles list={close} onFailed={onFailed} />
          </View>
        ) : null}
        {unlit}
        <View style={{ gap: 14 }}><Words size={27}>Or start another way</Words><WayTiles here={here} /></View>
        {far.length ? <View style={{ gap: 14 }}><Words size={27}>Worth the longer drive</Words><PlaceTiles list={far} onFailed={onFailed} /></View> : null}
        <Pressable testID="discover-browse" onPress={onAll} accessibilityRole="button" accessibilityLabel="See everything near you" style={({ pressed }) => ({ minHeight: 62, borderRadius: 18, borderWidth: 3, borderColor: c.ink, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, opacity: pressed ? 0.7 : 1 })}>
          <Words size={20}>See everything near you</Words>
        </Pressable>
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
      <T cap={1.2} numberOfLines={2} color="#5F4A40" style={{ fontSize: 11, lineHeight: 14, paddingTop: 3, paddingHorizontal: 5 }}>{`${p.photo.short}${stamp ? ' · © OpenStreetMap' : ''}`}</T>
    </Pressable>
  );
}
