import { Image } from 'expo-image';
import { router } from 'expo-router';
import React, { ReactElement, useMemo, useRef, useState } from 'react';
import { Animated, View, useWindowDimensions } from 'react-native';
import { outwards, paced, signFor } from '../../core/bigFeed';
import { fewWords } from '../../core/freshFeed';
import type { StoredPost } from '../../core/communityPosts';
import { LonLat, haversine } from '../../core/geo';
import { SCENIC_DRIVES, ScenicDrive } from '../../data/scenicDrives';
import { driveLine } from '../../services/feedRoads';
import { Lead, dayNumber, sawToday } from '../../services/leads';
import { useTheme } from '../../theme';
import { Actions, CardDo, usePage } from '../FeedCard';
import { Postcard } from '../Postcard';
import { postcardWords } from '../PostcardPost';
import { StatusShield } from '../brand';
import { useTabClearance } from '../tabBar';
import { Button, T } from '../ui';
import { By, MapBy, OneRoad, RoadsMap, TakeMe, Whose, Why, useFirstScreen } from './parts';
import { Dots, OtherSide, Pictures, RoadBed, RoadStop, picW, usePictures } from './RoadPost';

type Item = { key: string; s: Lead; card?: boolean } | { key: 'drive'; d: ScenicDrive } | { key: 'map' | 'yours' | 'end' };
/** What comes past, in order (the pacing is in core/bigFeed). */
export function route(all: Lead[], map: boolean, drive: ScenicDrive | null, day: number): Item[] {
  const post = all.slice(1).find((x) => x.who?.kind === 'family' && x.photos.length) ?? null;
  const other: Item[] = [...(map ? [{ key: 'map' as const }] : []), ...(drive ? [{ key: 'drive' as const, d: drive }] : [])]; if (day % 2) other.reverse();
  return [...paced<Item>(outwards(all.filter((x) => x !== post)).map((s) => ({ key: s.key, s })), [...(post ? [{ key: post.key, s: post, card: true }] : []), ...other]), { key: 'yours' }, { key: 'end' }];
}
/** A drive close enough to go and do, whose real road is on the phone: a different one each day. */
export function driveFor(day: number, near: LonLat | null): ScenicDrive | null {
  const xs = near ? SCENIC_DRIVES.filter((d) => driveLine(d.id) && haversine(near, d.from) < 120_000) : [];
  return xs.length ? xs[day % xs.length] : null;
}
/** How much of the next one always shows above the bottom bar. */
const PEEK = 44;
const Big = ({ children }: { children: string }) => <T variant="display" cap={1.4} style={{ fontSize: 25, lineHeight: 29 }}>{children}</T>;

/** The Feed as a road: you scroll outwards from where you are, one place at a time. */
export function RoadFeed({ all, map, here, on, still, bar, onMove }: { onMove: () => void; all: Lead[]; map: LonLat[][] | null; here: LonLat | null; on: CardDo; still: boolean; bar: ReactElement }) {
  const t = useTheme(), p = usePage(), clear = useTabClearance(), { width } = useWindowDimensions(), w = Math.min(width, 640), pw = picW(w), day = dayNumber(), y = useRef(new Animated.Value(0)).current;
  const drive = useMemo(() => driveFor(day, here), [day, here]), items = useMemo(() => route(all, !!map, drive, day), [all.map((x) => x.key).join(), !!map, drive, day]);
  const first = useFirstScreen(clear + PEEK, pw * 0.9), h = Math.min(first.h, Math.round(pw * 1.25)), tall = Math.max(h, Math.min(first.tall, Math.round(pw * 1.25))), now = (s: Lead) => all.find((x) => x.key === s.key) ?? s;
  const [box, setBox] = useState(0), [top, setTop] = useState(0), [long, setLong] = useState(0);
  const row = ({ item: x, index }: { item: Item; index: number }) => {
    if ('s' in x) return x.card ? <Card s={now(x.s)} w={w} on={on} still={still} /> : <Post s={now(x.s)} first={!index} w={w} h={index ? tall : h} on={on} still={still} onLayout={index ? undefined : first.measure('first', h)} />;
    if (x.key === 'drive') { const d = (x as { d: ScenicDrive }).d; return <RoadStop w={w} wide sign="A road worth driving" picture={<OneRoad line={driveLine(d.id)!} name={d.name} w={w} h={tall} />}><Big>{d.name}</Big><T cap={1.7} style={{ fontSize: 17.5, lineHeight: 24 }}>{fewWords(d.why, 90)}</T><MapBy p={p} /><Button title="See this drive" icon="car-outline" kind="secondary" size="lg" onPress={() => router.push({ pathname: '/scenic-drives', params: { drive: d.id } })} /></RoadStop>; }
    if (x.key === 'map') return map ? <RoadStop w={w} wide sign="Your own roads" picture={<RoadsMap lines={map} w={w} h={tall} />}><Big>Look how far you’ve been</Big><MapBy p={p} /><Button title="Open my map" icon="map-outline" kind="secondary" size="lg" onPress={() => router.dismissTo('/(tabs)')} /></RoadStop> : null;
    if (x.key === 'yours') return <RoadStop w={w} sign="Your turn"><Big>Been somewhere good?</Big><T cap={1.7} style={{ fontSize: 17.5, lineHeight: 24 }}>Your photo could be the reason someone goes.</T><Button title="Share a photo" icon="camera-outline" kind="secondary" size="lg" onPress={() => router.push('/post-new')} /></RoadStop>;
    return <RoadStop w={w} last sign="That’s today’s road"><Big>Which one will you go and see?</Big><T cap={1.7} style={{ fontSize: 17.5, lineHeight: 24 }}>There’s a different road here tomorrow.</T><Button title="Find more places" icon="compass-outline" kind="secondary" size="lg" onPress={() => router.dismissTo('/(tabs)/discoveries')} /></RoadStop>;
  };
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <View style={{ flex: 1, width: w, alignSelf: 'center' }}>
        {box ? <RoadBed still={still} y={y} h={box} top={top} end={long - box} /> : null}
        <Animated.FlatList testID="feed-list" onLayout={(e) => { first.onBox(e); setBox(Math.round(e.nativeEvent.layout.height)); }} onContentSizeChange={(_, n) => setLong(Math.round(n))} onScrollBeginDrag={onMove} viewabilityConfig={SEEN} onViewableItemsChanged={saw}
          onScroll={Animated.event([{ nativeEvent: { contentOffset: { y } } }], { useNativeDriver: true })} scrollEventThrottle={16}
          ListHeaderComponent={<View style={{ backgroundColor: t.bg }} onLayout={(e) => { first.measure('top')(e); setTop(Math.round(e.nativeEvent.layout.height)); }}>{bar}</View>} ListFooterComponent={<View style={{ height: clear, backgroundColor: t.bg }} />}
          data={items} keyExtractor={(x) => x.key} renderItem={row} style={{ flex: 1 }} showsVerticalScrollIndicator={false} initialNumToRender={2} maxToRenderPerBatch={2} windowSize={5} />
      </View>
      <StatusShield plain />
    </View>
  );
}

function Post({ s, first, w, h, on, still, onLayout }: { s: Lead; first: boolean; w: number; h: number; on: CardDo; still: boolean; onLayout?: React.ComponentProps<typeof View>['onLayout'] }) {
  const p = usePage(), v = usePictures(s), g = v.photos[v.at], drove = s.post?.card ? postcardWords(s.post.card).line : null; // "16 km I'd never driven before", from their postcard
  return (
    <RoadStop w={w} onLayout={onLayout} sign={signFor(s.m, first, s.spot)} end={<Dots v={v} />} picture={<Pictures s={s} v={v} w={picW(w)} h={h} still={still} onOpen={() => on.open(s)} />}>
      <View style={{ flexDirection: 'row', gap: 12 }}><View style={{ flex: 1, minHeight: 84, justifyContent: 'center', gap: 6 }}><Why s={s} p={p} size={25} />{drove ? <T cap={1.6} color={p.ink} style={{ fontFamily: 'Caveat_700Bold', fontSize: 23, lineHeight: 28 }}>{drove}</T> : null}{s.who ? <Whose s={s} p={p} /> : null}</View><OtherSide s={s} v={v} /></View>
      <TakeMe name={s.name} m={s.m} at={s.spot} shut={s.shut} go={s.go} tight />
      <View style={{ flexDirection: 'row', alignItems: 'center' }}><Actions s={s} on={on} still={still} p={p} /><View style={{ flex: 1, alignItems: 'flex-end' }}>{v.map ? null : <By s={s} g={g} p={p} right />}<MapBy p={p} short /></View></View>
    </RoadStop>
  );
}
/** A family member's place, as the postcard they might have sent. */
function Card({ s, w, on, still }: { s: Lead; w: number; on: CardDo; still: boolean }) {
  const p = usePage(), g = s.photos[0], who = s.who!;
  return (
    <RoadStop w={w} wide sign={`From ${who.name}, ${signFor(s.m, false, s.spot)}`} picture={<View style={{ paddingHorizontal: 12, paddingVertical: 4 }}><Postcard name={s.name} width={w - 24} ratio={0.86} tilt={false} photo={{ src: g.asset ?? g.uri!, credit: `Photo: ${who.name}` }} spot={null} line={s.why || null} day={s.at ? { month: s.at } : null} onPress={() => on.open(s)} /></View>}>
      <Whose s={s} p={p} />
      <TakeMe name={s.name} m={s.m} at={s.spot} shut={s.shut} go={s.go} tight />
      <Actions s={s} on={on} still={still} p={p} />
    </RoadStop>
  );
}
const SEEN = { itemVisiblePercentThreshold: 45, minimumViewTime: 700 };
const saw = ({ viewableItems: v }: { viewableItems: { item: Item }[] }) => sawToday(v.flatMap(({ item: x }) => ('s' in x ? [x.s.key] : [])));
/** Somebody has just posted and wonders where it went: their photo, and that it is being looked at. Gone once it is decided. */
export function Waiting({ post }: { post: StoredPost }) {
  const t = useTheme(), name = post.place?.name;
  return (
    <View accessible accessibilityRole="text" accessibilityLabel={`Your photo${name ? ` of ${name}` : ''}. We’re looking at it first. Only you can see it for now.`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 6 }}>
      {post.photo ? <Image source={{ uri: post.photo }} style={{ width: 46, height: 46, borderRadius: 10, backgroundColor: t.cardAlt }} contentFit="cover" /> : null}
      <View style={{ flex: 1 }}>
        <T cap={1.6} style={{ fontSize: 16, lineHeight: 21, fontWeight: '800' }}>{name ?? 'Your photo'}</T>
        <T cap={1.6} color={t.muted} style={{ fontSize: 14.5, lineHeight: 19 }}>We’re looking at it first. Only you see it for now.</T>
      </View>
    </View>
  );
}
