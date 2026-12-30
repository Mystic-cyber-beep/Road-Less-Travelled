import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { ReactNode, useState } from 'react';
import { FlatList, Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LonLat } from '../../core/geo';
import type { Pick } from '../../services/discoverPicks';
import { directionsTo } from '../../services/placeActions';
import { publicSpot } from '../../services/stamp';
import { Postcard } from '../Postcard';
import { Go, usePage } from '../PosterPage';
import { tabBarTop } from '../tabBar';
import { SquareButton, T } from '../ui';
import { MapCredit } from '../Sky';
import { AllButton } from './RoadOut';
import { DRIVES_WHERE, Photo, WAYS, Way, WayMap, Words, drivesPhoto, minWords, openPlace } from './parts';

/**
 * Direction B, "A handful of postcards". The poster map is the page; postcards of places near you lie on it, and it
 * swings to each one as you flick. The other ways in are posters underneath.
 */
export function CardRack({ here, top, rest, more, onAll, unlit, onFailed }: { here: LonLat | null; top: Pick | null; rest: Pick[]; more: () => void; onAll: () => void; unlit?: ReactNode; onFailed: (id: string) => void }) {
  const c = usePage(), { width, height } = useWindowDimensions(), insets = useSafeAreaInsets(), [i, setI] = useState(0);
  const deck = [...(top ? [top] : []), ...rest].slice(0, 12), p = deck[Math.min(i, deck.length - 1)];
  const page = height - 40, wide = Math.min(width - 64, 380), sky = insets.top + 94, ratio = Math.max(0.55, Math.min(0.9, (height - tabBarTop(insets.bottom) - sky - 350) / wide)), step = wide + 14;
  const [a, b, e] = c.look.sky, drives = drivesPhoto(), tile = (width - 32 - 12) / 2;
  return (
    <View style={{ backgroundColor: c.look.land }}>
      {p ? (
        <View style={{ height: page }}>
          <View style={{ position: 'absolute', left: 0, top: 0 }}><WayMap still closeUp here={here} to={p.place.lonlat} width={width} height={page} top={sky + wide * ratio + 300} bottom={page - (height - tabBarTop(insets.bottom)) + 84} /></View>
          <MapCredit bottom={page - (height - tabBarTop(insets.bottom)) + 80} />
          <LinearGradient pointerEvents="none" colors={[a, b, e, `${e}00`]} locations={[0, 0.4, 0.75, 1]} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: sky + 120 }} />
          <View style={{ height: sky, paddingTop: insets.top + 8, paddingLeft: 20, paddingRight: 12, flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Words size={44} color={c.look.skyText}>{minWords(p)}</Words>
              <T color={c.look.skyText} style={{ fontWeight: '700', marginTop: 3 }}>{p.today ?? 'You haven’t been here yet.'}</T>
            </View>
            <SquareButton icon="ellipsis-horizontal" label="More: your lists, and save a place" testID="discover-more" onPress={more} />
          </View>
          <FlatList data={deck} horizontal showsHorizontalScrollIndicator={false} snapToInterval={step} decelerationRate="fast" keyExtractor={(x) => x.place.id} style={{ flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: (width - wide) / 2 - 7, paddingTop: 10, paddingBottom: 18 }}
            onScroll={(ev) => { const n = Math.max(0, Math.min(deck.length - 1, Math.round(ev.nativeEvent.contentOffset.x / step))); if (n !== i) setI(n); }} scrollEventThrottle={48} initialNumToRender={3} windowSize={5}
            renderItem={({ item }) => (
              <View style={{ width: step, alignItems: 'center' }}>
                <Postcard swipe={false} name={item.place.name ?? ''} width={wide} ratio={ratio} spot={publicSpot(item.place)} line={item.why} photo={{ src: item.photo.asset ?? { uri: item.photo.uri }, credit: item.photo.credit }} onPress={() => openPlace(item, 'map')} onPhotoFailed={() => onFailed(item.place.id)} />
              </View>
            )} />
          <View style={{ position: 'absolute', left: 16, right: 16, top: height - tabBarTop(insets.bottom) - 78 }}><Go title="Take me there" icon={p.foot ? 'walk' : 'navigate'} onPress={() => directionsTo(p.place, false, !!p.foot)} hint={`Opens directions to ${p.place.name}`} /></View>
        </View>
      ) : (
        <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 20, paddingBottom: 16, flexDirection: 'row' }}><Words size={38} color={c.look.text} style={{ flex: 1 }}>Which way today?</Words><SquareButton icon="ellipsis-horizontal" label="More: your lists, and save a place" testID="discover-more" onPress={more} /></View>
      )}
      <View style={{ backgroundColor: c.panel, borderTopLeftRadius: 28, borderTopRightRadius: 28, marginTop: p ? -26 : 0, paddingHorizontal: 16, paddingTop: 24, gap: 12, paddingBottom: 24 }}>
        <Words size={30} style={{ marginLeft: 4, marginBottom: 2 }}>Or go your own way</Words>
        {unlit}
        <Poster way={WAYS.street} width={width - 32} height={132} bg={c.go} ink={c.goInk} />
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Poster way={WAYS.long} width={tile} height={196} bg={c.look.sea} ink={c.look.waterText} />
          <Poster way={WAYS.plan} width={tile} height={196} bg={c.look.night ? c.soft : c.look.wood} ink={c.look.text} />
        </View>
        {drives ? (
          <Pressable testID={WAYS.drives.id} onPress={WAYS.drives.go} accessibilityRole="button" accessibilityLabel={`${WAYS.drives.title}. ${WAYS.drives.sub}`} style={({ pressed }) => ({ borderRadius: 22, overflow: 'hidden', backgroundColor: c.soft, opacity: pressed ? 0.88 : 1 })}>
            <Photo photo={drives} height={190} label="Green cliffs above the sea at Rapid Bay" credit={false} />
            <View style={{ padding: 16 }}><Words size={24}>{WAYS.drives.title}</Words><T color={c.ink}>{WAYS.drives.sub}</T><T cap={1.4} color={c.ink} style={{ fontSize: 11.5, lineHeight: 15, opacity: 0.78, marginTop: 6 }}>{`${drives.short} · ${DRIVES_WHERE}`}</T></View>
          </Pressable>
        ) : <Poster way={WAYS.drives} width={width - 32} height={132} bg={c.soft} ink={c.ink} />}
        <AllButton onPress={onAll} />
      </View>
    </View>
  );
}

function Poster({ way, width, height, bg, ink }: { way: Way; width: number; height: number; bg: string; ink: string }) {
  return (
    <Pressable testID={way.id} onPress={way.go} accessibilityRole="button" accessibilityLabel={`${way.title}. ${way.sub}`} style={({ pressed }) => ({ width, minHeight: height, borderRadius: 22, backgroundColor: bg, padding: 16, justifyContent: 'space-between', gap: 10, opacity: pressed ? 0.88 : 1 })}>
      <Ionicons name={way.icon} size={34} color={ink} />
      <View><Words size={width > 220 ? 27 : 23} color={ink}>{way.title}</Words><T color={ink} style={{ marginTop: 3 }}>{way.sub}</T></View>
    </Pressable>
  );
}
