import { Image } from 'expo-image';
import { router } from 'expo-router';
import React, { ReactElement, memo, useMemo } from 'react';
import { FlatList, View, ViewProps, useWindowDimensions } from 'react-native';
import { outwards, paced, signFor } from '../../core/bigFeed';
import { fewWords } from '../../core/freshFeed';
import type { PostCard, StoredPost } from '../../core/communityPosts';
import { LonLat, haversine } from '../../core/geo';
import { SCENIC_DRIVES, ScenicDrive } from '../../data/scenicDrives';
import { driveLine } from '../../services/feedRoads';
import { Lead, dayNumber, roadsNear, sawToday, useBeenDown } from '../../services/leads';
import { useTheme } from '../../theme';
import { Actions, CardDo, usePage } from '../FeedCard';
import { StatusShield } from '../brand';
import { useTabClearance } from '../tabBar';
import { Button, T } from '../ui';
import { By, MapBy, RoadsMap, TakeMe, Whose, useFirstScreen } from './parts';
import { CardStop, Dots, Pictures, ROUND, RoadStop, picW, usePictures, footOf, footWords, linesOf, Foot, NightRoad } from './RoadPost';

type Item = { key: string; s: Lead } | { key: 'drive'; d: ScenicDrive } | { key: 'map' | 'yours' | 'end' };
/** What comes past, in order: places and people's own posts, further and further out (the pacing is in core/bigFeed). */
export function route(all: Lead[], map: boolean, drive: ScenicDrive | null, day: number): Item[] {
  const other: Item[] = [...(map ? [{ key: 'map' as const }] : []), ...(drive ? [{ key: 'drive' as const, d: drive }] : [])]; if (day % 2) other.reverse();
  return [...paced<Item>(outwards(all).map((s) => ({ key: s.key, s })), other), { key: 'yours' }, { key: 'end' }];
}
/** A drive close enough to go and do, whose real road is on the phone: a different one each day. */
export function driveFor(day: number, near: LonLat | null): ScenicDrive | null {
  const xs = near ? SCENIC_DRIVES.filter((d) => driveLine(d.id) && haversine(near, d.from) < 120_000) : [];
  return xs.length ? xs[day % xs.length] : null;
}
const driveCard = (d: ScenicDrive): PostCard => ({ figure: null, tail: null, line: '', way: [driveLine(d.id)!], fresh: [], at: d.to, by: 'car' });
/** How much of the next one always shows above the bottom bar, and how tall the road at the foot of a card is. */
const PEEK = 26, STRIP = 92, LOW = 66;
const Big = ({ children }: { children: string }) => <T variant="display" cap={1.4} style={{ fontSize: 25, lineHeight: 29 }}>{children}</T>;
const Say = ({ children }: { children: string }) => <T cap={1.7} style={{ fontSize: 17.5, lineHeight: 24 }}>{children}</T>;

/** Postcards from where you could go, one at a time, further and further from where you are. */
export function RoadFeed({ all, trips, here, on, still, bar, onMove }: { onMove: () => void; all: Lead[]; /** your own, for the map of them and to light the roads you know */ trips: LonLat[][] | null; here: LonLat | null; on: CardDo; still: boolean; bar: ReactElement }) {
  const t = useTheme(), p = usePage(), clear = useTabClearance(), { width, height } = useWindowDimensions(), w = Math.min(width, 640), pw = picW(w), day = dayNumber(), foot = height < 780 ? LOW : STRIP; // a short phone still has the photo, the road and the buttons on its first screen
  const map = useMemo(() => roadsNear(trips), [trips]), drive = useMemo(() => driveFor(day, here), [day, here]);
  const roads = useMemo(() => [...(drive ? [{ key: drive.id, lines: [driveLine(drive.id)!] }] : []), ...all.flatMap((s) => { const lines = linesOf(footOf(s)); return lines.length ? [{ key: s.key, lines }] : []; })], [all, drive]), been = useBeenDown(roads, trips);
  const items = useMemo(() => route(all, !!map, drive, day), [all.map((x) => x.key).join(), !!map, drive, day]);
  const first = useFirstScreen(clear + PEEK, pw * 0.8), h = Math.min(first.h, pw), tall = Math.max(h, Math.min(first.tall, Math.round(pw * 1.1))), now = (s: Lead) => all.find((x) => x.key === s.key) ?? s;
  const row = ({ item: x, index }: { item: Item; index: number }) => {
    if ('s' in x) return <Post s={now(x.s)} foot={foot} been={x.s.who?.kind === 'you' ? true : been?.[x.s.key] ?? null} w={w} h={index ? tall : h} on={on} still={still} words={index ? undefined : first.measure('card', ROUND.card)} under={index ? undefined : first.measure('under')} />;
    if (x.key === 'drive') { const d = (x as { d: ScenicDrive }).d; return <DriveStop d={d} lit={been?.[d.id] ?? null} w={w} h={Math.min(tall, Math.round(pw * 0.8))} />; }
    if (x.key === 'map') return map ? <CardStop w={w} name="Your own roads" line="Look how far you’ve been" picture={<RoadsMap lines={map} w={pw} h={tall} />}><Button title="Open my map" icon="map-outline" kind="secondary" size="lg" onPress={() => router.dismissTo('/(tabs)')} /><MapBy p={p} /></CardStop> : null;
    if (x.key === 'yours') return <RoadStop w={w}><Big>Been somewhere good?</Big><Say>Your photo could be the reason someone goes.</Say><Button title="Share a photo" icon="camera-outline" kind="secondary" size="lg" onPress={() => router.push('/post-new')} /></RoadStop>;
    return <RoadStop w={w}><Big>Which one will you go and see?</Big><Say>There are different ones here tomorrow.</Say><Button title="Find more places" icon="compass-outline" kind="secondary" size="lg" onPress={() => router.dismissTo('/(tabs)/discoveries')} /></RoadStop>;
  };
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <FlatList testID="feed-list" onLayout={first.onBox} onScrollBeginDrag={onMove} viewabilityConfig={SEEN} onViewableItemsChanged={saw}
        ListHeaderComponent={<View onLayout={first.measure('top')}>{bar}</View>} ListFooterComponent={<View style={{ height: clear }} />}
        data={items} keyExtractor={(x) => x.key} renderItem={row} style={{ flex: 1, width: w, alignSelf: 'center' }} showsVerticalScrollIndicator={false} initialNumToRender={2} maxToRenderPerBatch={1} windowSize={5} />
      <StatusShield plain />
    </View>
  );
}

/** Drawn again only when something about it has changed: the list draws all it holds each time one more comes in, and that was the longest wait while scrolling. */
const Post = memo(function Post({ s, foot, been, w, h, on, still, words, under }: { s: Lead; foot: number; /** has whoever is looking been down its road; null while that isn't known */ been: boolean | null; w: number; h: number; on: CardDo; still: boolean; /** only for the first: they measure what isn't the photo */ words?: ViewProps['onLayout']; under?: ViewProps['onLayout'] }) {
  const { fontScale } = useWindowDimensions();
  const p = usePage(), v = usePictures(s), g = v.photos[v.at], card = useMemo(() => footOf(s), [s.key, !!s.road]), road = !!linesOf(card).length, tall = h + (road || words ? 0 : foot); // with no road to show there is no strip, and the photo has its room
  return (
    <CardStop w={w} onWords={words} onUnder={under} name={s.name} far={signFor(s.m, false, s.spot, s.from)} line={s.post?.card?.line || s.why} from={s.who ? <Whose s={s} p={p} /> : null} strip={card && road ? <Foot s={s} v={v} card={card} lit={!!been} w={picW(w)} h={foot} /> : null} note={footWords(card, been)} dots={<Dots v={v} />}
      picture={<Pictures s={s} v={v} w={picW(w)} h={tall} still={still} onOpen={() => on.open(s)} />}>
      <TakeMe name={s.name} m={s.m} at={s.spot} from={s.from} shut={s.shut} go={s.go} tight />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' }}><Actions s={s} on={on} still={still} p={p} more /><View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 82 * Math.min(1.5, fontScale) /* "OpenStreetMap" on one line: with no room for it beside the buttons it goes under them */, alignItems: 'flex-end' }}>{v.map ? null : <By s={s} g={g} p={p} right />}{road || v.map ? <MapBy p={p} short /> : null}</View></View>
    </CardStop>
  );
});
/** A drive's own card: a big road, worked out once and not each time the list grows. */
const DriveStop = memo(function DriveStop({ d, lit, w, h }: { d: ScenicDrive; lit: boolean | null; w: number; h: number }) {
  const p = usePage(), card = useMemo(() => driveCard(d), [d]);
  return <CardStop w={w} name={d.name} line={fewWords(d.why, 90)} note={footWords(card, lit)} picture={<View accessible accessibilityRole="image" accessibilityLabel={`Map of ${d.name}`}><NightRoad card={card} lit={!!lit} w={picW(w)} h={h} /></View>}><Button title="See this drive" icon="car-outline" kind="secondary" size="lg" onPress={() => router.push({ pathname: '/scenic-drives', params: { drive: d.id } })} /><MapBy p={p} /></CardStop>;
});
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
