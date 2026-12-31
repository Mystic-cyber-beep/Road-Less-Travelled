import { Ionicons } from '@expo/vector-icons';
import React, { ReactNode, useRef, useState } from 'react';
import { LayoutChangeEvent, Pressable, ScrollView, View } from 'react-native';
import type { GalleryPhoto } from '../../services/placeGallery';
import type { Lead } from '../../services/leads';
import { useTheme } from '../../theme';
import { placeOf } from '../FeedCard';
import { FeedPhoto } from '../FeedPhoto';
import { PostcardMap } from '../PostcardPost';
import { T } from '../ui';
import { BigMap } from './parts';

/** Everything on the road has this same left edge. The road itself is the slim line in the margin, always in the same place. */
const EDGE = 38, RIGHT = 14, ROAD_X = 19;
/** How wide a picture is on a page this wide. */
export const picW = (w: number) => w - EDGE - RIGHT;

/** The road: one quiet line down the margin, without a break from the first stop to the last. */
function Road({ last }: { last?: boolean }) {
  const t = useTheme();
  return (
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ position: 'absolute', left: ROAD_X - 4, top: 0, bottom: last ? 34 : 0, width: 8, borderBottomLeftRadius: last ? 4 : 0, borderBottomRightRadius: last ? 4 : 0, backgroundColor: t.dark ? '#46534F' : '#CDBFA6', alignItems: 'center', overflow: 'hidden' }}>
      <View style={{ width: 0, flex: 1, borderLeftWidth: 1.5, borderStyle: 'dashed', borderColor: t.dark ? '#A9B5B0' : '#FFFBF0' }} />
    </View>
  );
}
/** How far from you, on a small sign that stands on the road. */
function OnRoad({ children }: { children: string }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', paddingLeft: ROAD_X - 14.5, paddingRight: RIGHT, paddingBottom: 10 }}>
      <View style={{ flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 32, borderRadius: 16, borderWidth: 1.5, borderColor: t.dark ? '#46534F' : '#CDBFA6', backgroundColor: t.card, paddingLeft: 9, paddingRight: 13, paddingVertical: 4 }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.primary }} />
        <T cap={1.5} header style={{ flexShrink: 1, fontSize: 16, lineHeight: 21, fontWeight: '800' }}>{children}</T>
      </View>
    </View>
  );
}

/** One stop: the sign, a picture, then the words, always in this order and always in the same place. */
export function RoadStop({ sign, picture, children, w, last, onLayout }: { sign?: string | null; picture?: ReactNode; children: ReactNode; w: number; /** the road ends here */ last?: boolean; onLayout?: (e: LayoutChangeEvent) => void }) {
  return (
    <View onLayout={onLayout} style={{ width: w, paddingTop: 12 }}>
      <Road last={last} />
      {sign ? <OnRoad>{sign}</OnRoad> : null}
      {picture ? <View style={{ marginLeft: EDGE }}>{picture}</View> : null}
      <View style={{ paddingLeft: EDGE, paddingRight: RIGHT, paddingBottom: 30, gap: 8 }}>{children}</View>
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
      <View style={{ borderRadius: 14, overflow: 'hidden', backgroundColor: t.cardAlt }}>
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
      {/* the same space with or without dots, so the name is always in the same place */}
      <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ height: 22, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' }}>{photos.length > 1 ? Array.from({ length: n }, (_, i) => <View key={i} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: i === at ? t.text : t.border }} />) : null}</View>
    </View>
  );
}
/** Straight to the map, and back to the photo. */
export function MapWord({ s, v }: { s: Lead; v: Showing }) {
  const t = useTheme(); if (!v.has) return null;
  return (
    <Pressable onPress={() => v.jump.current(v.map ? 0 : v.photos.length)} accessibilityRole="button" accessibilityLabel={v.map ? `Back to the photo of ${s.name}` : `Show ${s.name} on a map`} hitSlop={{ top: 8, bottom: 6, left: 14, right: 12 }} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 34 }, pressed && { opacity: 0.6 }]}>
      <Ionicons name={v.map ? 'image-outline' : 'map-outline'} size={20} color={t.text} /><T cap={1.5} style={{ fontSize: 16, lineHeight: 20, fontWeight: '800' }}>{v.map ? 'Photo' : 'Map'}</T>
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
