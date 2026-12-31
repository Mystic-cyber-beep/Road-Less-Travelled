import React, { ReactNode, useRef, useState } from 'react';
import { Animated, LayoutChangeEvent, Pressable, ScrollView, View } from 'react-native';
import type { GalleryPhoto } from '../../services/placeGallery';
import type { Lead } from '../../services/leads';
import { useTheme } from '../../theme';
import { placeOf } from '../FeedCard';
import { FeedPhoto } from '../FeedPhoto';
import { PostcardMap } from '../PostcardPost';
import { T } from '../ui';
import { BigMap, TinyMap } from './parts';

/** Everything on the road has this same left edge, and pictures run on to the right edge of the screen. The road is in the margin, always in the same place. */
const EDGE = 28, RIGHT = 16, ROAD_X = 14, WIDE = 12, PLAIN = 16;
/** How wide a picture is on a page this wide. */
export const picW = (w: number, road = true) => (road ? w - EDGE : w - PLAIN * 2);

/**
 * The road itself, lying still behind the page while its centre line goes by with the posts. It fills in behind you as you scroll,
 * down to the middle of the screen, which is where you are up to.
 */
export function RoadBed({ y, h, top, end, still }: { /** less movement asked for: the road is simply all there */ still?: boolean; y: Animated.Value; /** how tall the page is */ h: number; /** where the first stop begins */ top: number; /** how far the page scrolls */ end: number }) {
  const t = useTheme(), mid = Math.round(h * 0.5), start = Math.min(mid - 1, top + 28), a = mid - start, far = Math.max(end, a + 2), b = Math.max(a + 1, far - h * 0.4);
  const at = y.interpolate({ inputRange: [0, a, b, far], outputRange: [start, mid, mid, Math.round(h * 0.86)], extrapolate: 'clamp' });
  return (
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ position: 'absolute', left: ROAD_X - 10, top: 0, bottom: 0, width: 20, overflow: 'hidden' }}>
      <View style={{ position: 'absolute', left: 10 - WIDE / 2, top: 0, bottom: 0, width: WIDE, backgroundColor: t.dark ? '#3B4A46' : '#E2D0AC' }} />
      <Animated.View style={{ position: 'absolute', left: 0, top: -h, width: 20, height: h, transform: [{ translateY: still ? h : at }] }}>
        <View style={{ position: 'absolute', left: 10 - WIDE / 2, top: 0, bottom: 0, width: WIDE, borderBottomLeftRadius: WIDE / 2, borderBottomRightRadius: WIDE / 2, backgroundColor: t.cta }} />
      </Animated.View>
    </View>
  );
}
/** The line down the middle of the road. */
function Centre({ last }: { last?: boolean }) {
  const t = useTheme();
  return (
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: EDGE - 4 }}>
      <View style={{ position: 'absolute', left: ROAD_X - 1, top: 0, bottom: 0, width: 0, borderLeftWidth: 2, borderStyle: 'dashed', borderColor: '#FFFBF0' }} />
      {last ? <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 34, backgroundColor: t.bg }} /> : null}
    </View>
  );
}
/** How far from you, on a small sign that stands on the road. */
function OnRoad({ children, end }: { children: string; end?: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingLeft: 5, paddingRight: RIGHT, paddingBottom: 9 }}>
      <View style={{ flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32, borderRadius: 16, borderWidth: 2, borderColor: t.cta, backgroundColor: t.card, paddingLeft: 5, paddingRight: 13, paddingVertical: 3 }}>
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: t.cta }} />
        <T cap={1.5} header style={{ flexShrink: 1, fontSize: 16, lineHeight: 21, fontWeight: '800' }}>{children}</T>
      </View>
      {end}
    </View>
  );
}

/** One stop: the sign, a picture, then the words, always in this order and always in the same place. */
export function RoadStop({ sign, end, picture, wide, children, w, last, road = true, onLayout }: { sign?: string | null; /** on the same line as the sign, at the right */ end?: ReactNode; picture?: ReactNode; /** now and then a picture runs the whole width of the screen */ wide?: boolean; children: ReactNode; w: number; /** the road ends here */ last?: boolean; /** false on a page without the road: the same layout stands on its own */ road?: boolean; onLayout?: (e: LayoutChangeEvent) => void }) {
  return (
    <View onLayout={onLayout} style={{ width: w, paddingTop: 10 }}>
      {road ? <Centre last={last} /> : null}
      {sign ? <OnRoad end={end}>{sign}</OnRoad> : null}
      {picture ? <View style={{ marginLeft: wide ? 0 : road ? EDGE : PLAIN }}>{picture}</View> : null}
      <View style={{ paddingLeft: road ? EDGE : PLAIN, paddingRight: road ? RIGHT : PLAIN, paddingTop: picture ? 10 : 0, paddingBottom: 14, gap: 8 }}>{children}</View>
    </View>
  );
}

/** Which picture of a post is showing. The map is always the one after the last photo. */
export function usePictures(s: Lead) {
  const photos = s.photos.slice(0, 4), [at, setAt] = useState(0), [used, setUsed] = useState(false), jump = useRef<(i: number) => void>(() => {});
  return { photos, at, setAt, used, setUsed, jump, map: at === photos.length, has: !!placeOf(s) || !!s.post?.card };
}
type Showing = ReturnType<typeof usePictures>;
/** A post's photos, one at a time: swipe for the next, and the map after the last. */
export function Pictures({ s, v, w, h, still, onOpen }: { s: Lead; v: Showing; w: number; h: number; still: boolean; onOpen: () => void }) {
  const t = useTheme(), { photos, at, used } = v, n = photos.length + (v.has ? 1 : 0), ref = useRef<React.ComponentRef<typeof ScrollView>>(null);
  v.jump.current = (to) => { v.setUsed(true); ref.current?.scrollTo({ x: to * w, animated: !still && Math.abs(to - at) < 2 }); v.setAt(to); };
  return (
    <View style={{ width: w }}>
      <View style={{ borderTopLeftRadius: 14, borderBottomLeftRadius: 14, overflow: 'hidden', backgroundColor: t.cardAlt }}>
        <ScrollView ref={ref} horizontal pagingEnabled nestedScrollEnabled showsHorizontalScrollIndicator={false} scrollEnabled={n > 1} style={{ width: w, height: h }} onScrollBeginDrag={() => v.setUsed(true)}
          onMomentumScrollEnd={(e) => v.setAt(Math.max(0, Math.min(n - 1, Math.round(e.nativeEvent.contentOffset.x / w))))}>
          {photos.map((g, i) => (
            <Pressable key={g.key} onPress={onOpen} accessibilityRole="button" accessibilityLabel={`Photo ${photos.length > 1 ? `${i + 1} of ${photos.length} ` : ''}of ${s.name}. Opens it`} style={{ width: w, height: h }}>
              {i === 0 || (used && Math.abs(i - at) < 2) ? <FeedPhoto photo={g} place={i ? placeOf(s) : undefined} name={s.name} width={w} height={h} still={still} /> : null}
            </Pressable>
          ))}
          {v.has ? <View style={{ width: w, height: h }}>{used && at >= photos.length - 1 ? (s.post?.card ? <PostcardMap card={s.post.card} width={w} height={h} /> : <BigMap s={s} w={w} h={h} />) : null}</View> : null}
        </ScrollView>
      </View>
    </View>
  );
}
/** How many photos there are to swipe through, beside the sign so nothing lies on the photo. */
export function Dots({ v }: { v: Showing }) {
  const t = useTheme(), n = v.photos.length + (v.has ? 1 : 0); if (v.photos.length < 2) return null;
  return <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ flexDirection: 'row', gap: 6 }}>{Array.from({ length: n }, (_, i) => <View key={i} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: i === v.at ? t.text : t.border }} />)}</View>;
}
/** The other side of the post, small, beside its name: the map while the photo is up, and the photo while the map is. */
export function OtherSide({ s, v, size = 80 }: { s: Lead; v: Showing; size?: number }) {
  const t = useTheme(); if (!v.has) return null;
  return (
    <Pressable onPress={() => v.jump.current(v.map ? 0 : v.photos.length)} accessibilityRole="button" accessibilityLabel={v.map ? `Back to the photo of ${s.name}` : s.road ? `Show the road to ${s.name} on a map` : `Show ${s.name} on a map`} style={({ pressed }) => [{ alignSelf: 'flex-start', borderRadius: 14, borderWidth: 2, borderColor: t.border, overflow: 'hidden', transform: [{ scale: pressed ? 0.95 : 1 }] }]}>
      {v.map ? <FeedPhoto photo={v.photos[0]} name={s.name} width={size} height={size} /> : s.post?.card ? <PostcardMap card={s.post.card} width={size} height={size} /> : <TinyMap s={s} size={size} />}
    </Pressable>
  );
}

/** A quiet row for "what else": a small picture, a name, a few words, and one thing to press at the end. */
export function PlaceRow({ s, sub, onPress, label, end }: { s: Lead; sub: string | null; onPress: () => void; label: string; end?: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 13 }, pressed && { opacity: 0.7 }]}>
        <View style={{ borderRadius: 12, overflow: 'hidden' }}><FeedPhoto photo={s.photos[0]} name={s.name} width={92} height={92} /></View>
        <View style={{ flex: 1 }}><T cap={1.5} style={{ fontSize: 17, lineHeight: 21, fontWeight: '800' }}>{s.name.split(',')[0]}</T>{sub ? <T cap={1.5} color={t.muted} style={{ fontSize: 15, lineHeight: 20 }}>{sub}</T> : null}</View>
      </Pressable>
      {end}
    </View>
  );
}
