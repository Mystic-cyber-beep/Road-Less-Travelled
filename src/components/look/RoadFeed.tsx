import { Image } from 'expo-image';
import { router } from 'expo-router';
import React, { ComponentProps, ReactElement, memo, useMemo, useState } from 'react';
import { FlatList, RefreshControl, View, ViewProps, useWindowDimensions } from 'react-native';
import { outwards, signFor } from '../../core/bigFeed';
import type { StoredPost } from '../../core/communityPosts';
import { Lead, sawToday, useBeenDown, useMyTrips } from '../../services/leads';
import { away } from '../../services/feedShape';
import { useTheme } from '../../theme';
import { Actions, CardDo, MoreAbout, usePage } from '../FeedCard';
import { isSecret, townOf } from '../../core/postWords';
import { PostWords } from '../PostWords';
import { SkyStrip, useSkyClock } from '../PosterPage';
import { useTabClearance } from '../tabBar';
import { Button, T } from '../ui';
import { OpenLead, TakeMe, useFirstScreen } from './parts';
import { Credit, Dots, POST, Pictures, Post, RoadStop, picW, roadLines, roadWords, usePictures } from './RoadPost';

/** Kept free under the first post, so the next one's name and the top of its photo show above the bottom bar. */
const PEEK = POST.bottom + POST.top + 46 + POST.gap + 10;
/** "McLaren Vale, 40 min away": the last part only when this phone knows where it is. */
export const placeLine = (s: Pick<Lead, 'name' | 'where' | 'kind' | 'm' | 'spot' | 'from'> & Partial<Pick<Lead, 'pin'>>): string => {
  // a secret spot's title says the town already, so the next bigger thing is said here
  const secret = !!s.pin && isSecret(s.pin.place), town = (secret ? s.where.split(', ').filter((x) => x !== townOf({ id: s.pin!.place.id, name: s.name }))[0] ?? '' : s.where.split(', ')[0]), far = s.m == null ? null : s.m > 600_000 ? away(s.m) : signFor(s.m, false, s.spot, s.from);
  return [town && town !== s.name ? town : null, far].filter(Boolean).join(', ') || s.kind;
};

/**
 * Where you could go, one big photo at a time and every one laid out the same. Everybody's: further and further from where you are.
 * `only`: just some of it (one area or one person), in the order given, with the bar staying put so there is a way back.
 */
export function RoadFeed({ all, on, still, bar, onMove, onWho, only, refreshing, onRefresh }: { onMove?: () => void; all: Lead[]; on: CardDo; still: boolean; bar: ReactElement; onWho?: (s: Lead) => void; only?: boolean; refreshing: boolean; onRefresh: () => void }) {
  const t = useTheme(), clear = useTabClearance(), { width } = useWindowDimensions(), w = Math.min(width, 640), pw = picW(w);
  const keys = all.map((x) => x.key).join(), order = useMemo(() => (only ? all : outwards(all)).map((x) => x.key), [keys, !only]);
  const items = useMemo(() => { const m = new Map(all.map((x) => [x.key, x])); return order.flatMap((k) => m.get(k) ?? []); }, [all, order]);
  // every photo the same size: as tall as leaves the first post whole above the bar, never taller than a phone's own upright photo
  const first = useFirstScreen(clear + PEEK, pw * 1.1), h = Math.round(Math.max(pw * 0.76, Math.min(first.h, pw * 1.25)));
  const [past, setPast] = useState(false); // the sky has gone up out of the way. With `only`, the bar stays and so does its sky
  useSkyClock(past);
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {only ? bar : null}
      <FlatList testID="feed-list" onLayout={first.onBox} onScrollBeginDrag={onMove} onScroll={only ? undefined : (e) => setPast(e.nativeEvent.contentOffset.y > 60)} scrollEventThrottle={100} viewabilityConfig={SEEN} onViewableItemsChanged={only ? unseen : saw}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.primary} colors={[t.primary]} />}
        ListHeaderComponent={only ? undefined : <View onLayout={first.measure('top')}>{bar}</View>}
        ListFooterComponent={<View style={{ paddingBottom: clear }}><RoadStop w={w}>
          <T variant="display" cap={1.4}>{only ? 'That’s all of them' : 'Where to first?'}</T>
          {only ? null : <Button title="Find more places" icon="compass-outline" kind="secondary" size="lg" onPress={() => router.dismissTo('/(tabs)/discoveries')} />}
        </RoadStop></View>}
        data={items} keyExtractor={(x) => x.key} style={{ flex: 1, width: w, alignSelf: 'center' }} showsVerticalScrollIndicator={false} initialNumToRender={2} maxToRenderPerBatch={1} windowSize={5}
        renderItem={({ item, index }) => <OnePost s={item} w={w} h={h} on={on} still={still} onWho={onWho} over={index ? undefined : first.measure('over', POST.top + POST.gap)} under={index ? undefined : first.measure('under')} />} />
      {only ? null : <SkyStrip past={past} />}
    </View>
  );
}

/** Drawn again only when something about it has changed: the list draws all it holds each time one more comes in, and that was the longest wait while scrolling. */
const OnePost = memo(function OnePost({ s, w, h, on, still, onWho, over, under }: { s: Lead; w: number; h: number; on: CardDo; still: boolean; onWho?: (s: Lead) => void; /** only for the first: they measure what isn't the photo */ over?: ViewProps['onLayout']; under?: ViewProps['onLayout'] }) {
  const p = usePage(), v = usePictures(s), [open, setOpen] = useState(false);
  return (
    <Post w={w} onOver={over} onUnder={v.at || open ? undefined : under /* a longer credit further along, or the rest of the words, must not move the photo */} name={s.name} place={placeLine(s)} more={s.post ? <MoreAbout s={s} on={on} p={p} /> : null}
      picture={<Pictures s={s} v={v} w={picW(w)} h={h} still={still} onOpen={() => on.open(s)} />} by={<Credit s={s} v={v} onWho={onWho} />} words={s.who && s.note ? <View style={{ paddingTop: 2, paddingBottom: 4 }}><PostWords words={s.note} w={picW(w)} p={p} onOpen={setOpen} /></View> : null} dots={<Dots v={v} />}>
      <View style={{ marginLeft: -6 }}><Actions s={s} on={on} still={still} p={p} close /></View>
      <TakeMe near={isSecret(s.pin.place)} name={s.name} m={s.m} at={s.spot} from={s.from} shut={s.shut} go={s.go} pill />
    </Post>
  );
}, (a, b) => a.s === b.s && a.w === b.w && a.h === b.h && a.on === b.on && a.still === b.still && a.onWho === b.onWho && !a.over === !b.over);
const SEEN = { itemVisiblePercentThreshold: 45, minimumViewTime: 700 };
const saw = ({ viewableItems: v }: { viewableItems: { item: Lead }[] }) => sawToday(v.map((x) => x.item.key));
const unseen = () => {};
/** A place, opened, with whether you have been down the road there. Worked out on this phone for this one place, and told to nobody. */
export function OpenPost(x: ComponentProps<typeof OpenLead>) {
  const lines = useMemo(() => roadLines(x.s), [x.s.key]), trips = useMyTrips(lines.length > 0), been = useBeenDown(useMemo(() => (lines.length ? [{ key: x.s.key, lines }] : []), [lines]), trips);
  return <OpenLead {...x} road={roadWords(x.s, x.s.who?.kind === 'you' ? true : been?.[x.s.key] ?? null)} />;
}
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
