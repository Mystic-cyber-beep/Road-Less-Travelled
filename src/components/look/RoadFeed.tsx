import { router } from 'expo-router';
import React, { ReactElement, useMemo } from 'react';
import { postcardWords } from '../PostcardPost';
import { FlatList, View, useWindowDimensions } from 'react-native';
import { outwards, signFor } from '../../core/bigFeed';
import { LonLat } from '../../core/geo';
import { Lead, sawToday } from '../../services/leads';
import { useTheme } from '../../theme';
import { Actions, CardDo, Go, usePage } from '../FeedCard';
import { useTabClearance } from '../tabBar';
import { Button, T } from '../ui';
import { By, MapBy, RoadsMap, Whose, Why, useFirstScreen } from './parts';
import { MapWord, Pictures, RoadStop, picW, usePictures } from './RoadPost';

type Item = { key: string; s: Lead } | { key: 'map' | 'yours' | 'end' };
/** One thing at a time, further and further out. Your own map and a place for your own photo come along the way, laid out just like the rest. */
export function route(all: Lead[], map: boolean): Item[] {
  const xs: Item[] = outwards(all).map((s) => ({ key: s.key, s }));
  if (map) xs.splice(4, 0, { key: 'map' });
  xs.splice(8, 0, { key: 'yours' });
  return [...xs, { key: 'end' }];
}
/** How much of the next one always shows above the bottom bar. */
const PEEK = 46;

/** The Feed as a road: you scroll outwards from where you are, one place at a time. */
export function RoadFeed({ all, map, on, still, bar, onMove }: { onMove: () => void; all: Lead[]; map: LonLat[][] | null; on: CardDo; still: boolean; bar: ReactElement }) {
  const t = useTheme(), p = usePage(), clear = useTabClearance(), { width } = useWindowDimensions(), w = Math.min(width, 640), pw = picW(w);
  const items = useMemo(() => route(all, !!map), [all.map((x) => x.key).join(), !!map]), first = useFirstScreen(clear + PEEK, pw * 0.9), h = Math.min(first.h, Math.round(pw * 1.2)), now = (s: Lead) => all.find((x) => x.key === s.key) ?? s;
  const row = ({ item: x, index }: { item: Item; index: number }) => {
    if ('s' in x) return <Post s={now(x.s)} first={!index} w={w} h={h} on={on} still={still} onLayout={index ? undefined : first.measure('first', h)} />;
    if (x.key === 'map') return map ? <RoadStop w={w} sign="Your own roads" picture={<View style={{ paddingBottom: 10 }}><RoadsMap lines={map} w={pw} h={h} /></View>}><T variant="display" cap={1.4} style={{ fontSize: 25, lineHeight: 29 }}>Look how far you’ve been</T><MapBy p={p} /><Button title="Open my map" icon="map-outline" kind="secondary" size="lg" onPress={() => router.dismissTo('/(tabs)')} /></RoadStop> : null;
    if (x.key === 'yours') return <RoadStop w={w} sign="Your turn"><T variant="display" cap={1.4} style={{ fontSize: 25, lineHeight: 29 }}>Been somewhere good?</T><T cap={1.7} style={{ fontSize: 17.5, lineHeight: 24 }}>Your photo could be the reason someone goes.</T><Button title="Share a photo" icon="camera-outline" kind="secondary" size="lg" onPress={() => router.push('/post-new')} /></RoadStop>;
    return <RoadStop w={w} last sign="That’s today’s road"><T variant="display" cap={1.4} style={{ fontSize: 25, lineHeight: 29 }}>Which one will you go and see?</T><T cap={1.7} style={{ fontSize: 17.5, lineHeight: 24 }}>There’s a different road here tomorrow.</T><Button title="Find more places" icon="compass-outline" kind="secondary" size="lg" onPress={() => router.dismissTo('/(tabs)/discoveries')} /></RoadStop>;
  };
  return <View style={{ flex: 1, backgroundColor: t.bg }}>{bar}<FlatList testID="feed-list" onLayout={first.onBox} onScrollBeginDrag={onMove} viewabilityConfig={SEEN} onViewableItemsChanged={saw} data={items} keyExtractor={(x) => x.key} renderItem={row} style={{ flex: 1, width: w, alignSelf: 'center' }} contentContainerStyle={{ paddingBottom: clear }} showsVerticalScrollIndicator={false} initialNumToRender={2} maxToRenderPerBatch={2} windowSize={5} /></View>;
}

function Post({ s, first, w, h, on, still, onLayout }: { s: Lead; first: boolean; w: number; h: number; on: CardDo; still: boolean; onLayout?: React.ComponentProps<typeof View>['onLayout'] }) {
  const p = usePage(), v = usePictures(s), g = v.photos[v.at], drove = s.post?.card ? postcardWords(s.post.card).line : null; // "16 km I'd never driven before", from their postcard
  return (
    <RoadStop w={w} onLayout={onLayout} sign={signFor(s.m, first, s.spot)} picture={<Pictures s={s} v={v} w={picW(w)} h={h} still={still} onOpen={() => on.open(s)} />}>
      <Why s={s} p={p} size={25} />
      {drove ? <T cap={1.6} color={p.ink} style={{ fontFamily: 'Caveat_700Bold', fontSize: 23, lineHeight: 28 }}>{drove}</T> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 36 }}><View style={{ flex: 1 }}>{v.map ? <MapBy p={p} /> : s.who ? <Whose s={s} p={p} /> : <By s={s} g={g} p={p} />}</View><MapWord s={s} v={v} /></View>
      <View style={{ flexDirection: 'row' }}><Go s={s} p={p} bare /></View>
      <Actions s={s} on={on} still={still} p={p} />
    </RoadStop>
  );
}
const SEEN = { itemVisiblePercentThreshold: 45, minimumViewTime: 700 };
const saw = ({ viewableItems: v }: { viewableItems: { item: Item }[] }) => sawToday(v.flatMap(({ item: x }) => ('s' in x ? [x.s.key] : [])));
