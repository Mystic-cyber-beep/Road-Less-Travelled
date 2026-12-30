import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { ReactNode, useState } from 'react';
import { FlatList, Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg from 'react-native-svg';
import { STAMP } from '../../core/postcard';
import { LonLat } from '../../core/geo';
import type { Pick } from '../../services/discoverPicks';
import { directionsTo } from '../../services/placeActions';
import { publicSpot, useStamp } from '../../services/stamp';
import { useApp } from '../../state/store';
import { HAND_FONT, cardShadow, useTheme } from '../../theme';
import { INK, PAPER_WHITE, StampArt, stampLook } from '../PostcardArt';
import { Go, Sky, usePage } from '../PosterPage';
import { MapCredit } from '../Sky';
import { usePanelBottom } from '../tabBar';
import { SquareButton, T } from '../ui';
import { AllButton } from './RoadOut';
import { DRIVES_WHERE, Photo, Tiles, WAYS, WayMap, Words, drivesPhoto, minWords, openPlace, srcOf } from './parts';

/**
 * Direction B, "A handful of postcards". The poster map is the page; postcards of places near you lie on it, and it
 * swings to each one as you flick. The first screen is laid out from the outside in: the words, the strip of map and the
 * button take what they need and the photo gets all that is left, so nothing ever lies over anything else. Underneath
 * are more places to open, with the other ways in between them.
 */
export function CardRack({ here, top, rest, more, onAll, unlit, onFailed }: { here: LonLat | null; top: Pick | null; rest: Pick[]; more: () => void; onAll: () => void; unlit?: ReactNode; onFailed: (id: string) => void }) {
  const c = usePage(), { width, height, fontScale } = useWindowDimensions(), insets = useSafeAreaInsets(), bottom = usePanelBottom(), [i, setI] = useState(0);
  const lead = rest.filter((x) => x.top), deck = [...(top ? [top] : []), ...(lead.length > 2 ? lead : rest.slice(0, 5))].slice(0, 7), p = deck[Math.min(i, deck.length - 1)];
  const others = rest.filter((x) => !deck.includes(x)), close = others.filter((x) => x.min <= 30).slice(0, 5), far = others.filter((x) => x.min > 30).slice(0, 5);
  const screen = height - bottom - 12, roomy = height / fontScale > 690, strip = roomy ? 74 : 0, wide = Math.min(width - 40, 420), step = wide + 10;
  // the map is bigger than the page and centred on the pin, so the pin stands exactly in its strip however far the map leans
  const pinX = width * 0.76, pinY = screen - 64 - 14, drives = drivesPhoto(), inner = width - 32;
  return (
    <View style={{ backgroundColor: c.look.land }}>
      {p ? (
        <View style={{ height: screen + 34, overflow: 'hidden' }}>
          {strip ? <View style={{ position: 'absolute', left: 0, top: 0 }}><WayMap still closeUp={10.4} here={here} to={p.place.lonlat} width={pinX * 2} height={pinY * 2} top={0} bottom={0} /></View> : null}
          <Sky width={width} height={insets.top + 250} />
          <View style={{ height: screen, paddingTop: insets.top + 8 }}>
            <View style={{ paddingLeft: 20, paddingRight: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Words size={roomy ? 40 : 30} cap={1.1} color={c.look.skyText}>{minWords(p)}</Words>
                {roomy ? <T cap={1.2} color={c.look.skyText} style={{ fontWeight: '700', fontSize: 15, lineHeight: 20, marginTop: 1 }}>{p.today ?? 'Not on your map yet.'}</T> : null}
              </View>
              <SquareButton icon="ellipsis-horizontal" label="More: your lists, and save a place" testID="discover-more" onPress={more} />
            </View>
            <FlatList data={deck} horizontal showsHorizontalScrollIndicator={false} snapToInterval={step} decelerationRate="fast" keyExtractor={(x) => x.place.id} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: (width - step) / 2, paddingTop: 12, paddingBottom: 14 }}
              onScroll={(ev) => { const n = Math.max(0, Math.min(deck.length - 1, Math.round(ev.nativeEvent.contentOffset.x / step))); if (n !== i) setI(n); }} scrollEventThrottle={48} initialNumToRender={3} windowSize={5}
              renderItem={({ item, index }) => <View style={{ width: step, paddingHorizontal: 5 }}><Card p={item} tilt={index % 2 ? 0.9 : -0.9} roomy={roomy} onFailed={() => onFailed(item.place.id)} /></View>} />
            <View style={{ height: strip }}>{strip ? <View pointerEvents="none" style={{ position: 'absolute', left: 6, bottom: 6, width: pinX - 40 }}><View style={{ alignSelf: 'flex-start', width: 262, maxWidth: '100%', height: 18 }}><MapCredit bottom={0} /></View></View> : null}</View>
            <View style={{ paddingHorizontal: 16 }}><Go title="Take me there" icon={p.foot ? 'walk' : 'navigate'} onPress={() => directionsTo(p.place, false, !!p.foot)} hint={`Opens directions to ${p.place.name}`} /></View>
          </View>
        </View>
      ) : (
        <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 20, paddingBottom: 16, flexDirection: 'row' }}><Words size={38} color={c.look.text} style={{ flex: 1 }}>Which way today?</Words><SquareButton icon="ellipsis-horizontal" label="More: your lists, and save a place" testID="discover-more" onPress={more} /></View>
      )}
      <View style={{ backgroundColor: c.panel, borderTopLeftRadius: 28, borderTopRightRadius: 28, marginTop: p ? -22 : 0, paddingHorizontal: 16, paddingTop: 26, gap: 30, paddingBottom: 24 }}>
        {close.length ? <View style={{ gap: 12 }}><Words size={30}>Not far away</Words><Tiles list={close} width={inner} onOpen={(x) => openPlace(x, 'map')} onFailed={onFailed} /></View> : null}
        {unlit}
        <Way way={WAYS.street} picture={here ? <View style={{ height: 170, overflow: 'hidden' }}><WayMap still closeUp={14.6} here={here} to={here} width={inner} height={170} top={0} bottom={0} /><MapCredit bottom={4} /></View> : null} />
        <Way way={WAYS.long} />
        {far.length ? <View style={{ gap: 12 }}><Words size={30}>Worth the longer drive</Words><Tiles list={far} width={inner} onOpen={(x) => openPlace(x, 'map')} onFailed={onFailed} /></View> : null}
        <Way way={WAYS.drives} credit={drives ? `${drives.short} · ${DRIVES_WHERE}` : undefined} picture={drives ? <Photo photo={drives} height={Math.round(inner * 0.62)} label="Green cliffs above the sea at Rapid Bay" credit={false} /> : null} />
        <Way way={WAYS.plan} />
        <AllButton onPress={onAll} />
      </View>
    </View>
  );
}

/** A postcard as tall as the room it is given: its words are always whole, and the photo has the rest. */
function Card({ p, tilt, roomy, onFailed }: { p: Pick; tilt: number; roomy: boolean; onFailed: () => void }) {
  const t = useTheme(), look = stampLook(useApp((s) => s.palette)), spot = publicSpot(p.place), stamp = useStamp(roomy ? spot : null), name = p.place.name ?? '', w = STAMP.w + 60, h = STAMP.h + 64, sw = 40;
  return (
    <Pressable onPress={() => openPlace(p, 'map')} accessibilityRole="button" accessibilityLabel={`${name}. ${p.when}. ${p.why} ${p.photo.credit}. Open it`}
      style={({ pressed }) => [{ flex: 1, backgroundColor: PAPER_WHITE, borderRadius: 5, padding: 8, paddingBottom: 7, transform: [{ rotate: `${tilt}deg` }], opacity: pressed ? 0.94 : 1 }, cardShadow(t)]}>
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

function Way({ way, picture, credit }: { way: (typeof WAYS)[keyof typeof WAYS]; picture?: ReactNode; credit?: string }) {
  const c = usePage();
  return (
    <Pressable testID={way.id} onPress={way.go} accessibilityRole="button" accessibilityLabel={`${way.title}. ${way.sub}`} style={({ pressed }) => ({ borderRadius: 22, overflow: 'hidden', backgroundColor: c.soft, opacity: pressed ? 0.88 : 1 })}>
      {picture}
      <View style={{ padding: 16, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Ionicons name={way.icon} size={30} color={useTheme().accentText} />
        <View style={{ flex: 1 }}><Words size={23}>{way.title}</Words><T color={c.ink} style={{ marginTop: 2 }}>{way.sub}</T>
          {credit ? <T cap={1.4} color={c.ink} style={{ fontSize: 11.5, lineHeight: 15, opacity: 0.78, marginTop: 5 }}>{credit}</T> : null}</View>
        <Ionicons name="chevron-forward" size={22} color={c.ink} />
      </View>
    </Pressable>
  );
}
