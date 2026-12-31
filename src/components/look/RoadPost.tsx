import { Ionicons } from '@expo/vector-icons';
import React, { ReactNode, memo, useRef, useState } from 'react';
import { LayoutChangeEvent, Pressable, ScrollView, View } from 'react-native';
import type { PostCard } from '../../core/communityPosts';
import { towards } from '../../core/lampRoad';
import type { GalleryPhoto } from '../../services/placeGallery';
import type { Lead } from '../../services/leads';
import { cardShadow, useTheme } from '../../theme';
import { placeOf, usePage } from '../FeedCard';
import { FeedPhoto } from '../FeedPhoto';
import { PAPER_WHITE } from '../PostcardArt';
import { PostcardMap, postcardWords } from '../PostcardPost';
import { TripMapArt } from '../TripCardArt';
import { T } from '../ui';
import { BigMap } from './parts';

/** Everything has this same left edge. A postcard's paper goes a little wider, so what is printed on it lines up with the page. */
const EDGE = 16, PAPER = 8;
/** The fixed space round each, for working out what is left for the picture: over a stop, and over, under and inside a card. */
export const ROUND = { stop: 10, card: 6 + 18 + PAPER * 2 };
export const picW = (w: number) => w - EDGE * 2;

/** One thing on a page: a picture, then the words, always in this order and always in the same place. */
export function RoadStop({ picture, children, w, onLayout, onWords }: { picture?: ReactNode; children: ReactNode; w: number; onLayout?: (e: LayoutChangeEvent) => void; /** how tall everything but the picture is: `ROUND.stop` more than this */ onWords?: (e: LayoutChangeEvent) => void }) {
  return (
    <View onLayout={onLayout} style={{ width: w, paddingTop: ROUND.stop }}>
      {picture ? <View style={{ marginLeft: EDGE }}>{picture}</View> : null}
      <View onLayout={onWords} style={{ paddingHorizontal: EDGE, paddingTop: picture ? 10 : 0, paddingBottom: 26, gap: 8 }}>{children}</View>
    </View>
  );
}
/**
 * A postcard: a big photo with nothing on it, the name with how far away it is, a line written by hand, and a few words about the
 * road there, which open the map. Under the card, one row of what you can do. Every one in the feed is laid out exactly like this.
 */
export function CardStop({ picture, dots, name, far, line, from, road, children, w, onWords, onUnder }: { picture: ReactNode; dots?: ReactNode; name: string; /** "25 min away" */ far?: string | null; line?: string | null; /** whose it is, when it is somebody's own */ from?: ReactNode; /** small, at the foot */ road?: ReactNode; children: ReactNode; w: number; /** how tall what is under the picture is, on the card and below it: with `ROUND.card`, all of it but the picture */ onWords?: (e: LayoutChangeEvent) => void; onUnder?: (e: LayoutChangeEvent) => void }) {
  const t = useTheme(), p = usePage();
  return (
    <View style={{ width: w, paddingTop: 6, paddingBottom: 18 }}>
      <View style={{ marginHorizontal: EDGE - PAPER, padding: PAPER, borderRadius: 8, backgroundColor: t.dark ? t.card : PAPER_WHITE, ...cardShadow(t) }}>
        <View style={{ borderRadius: 4, overflow: 'hidden' }}>{picture}</View>
        <View onLayout={onWords}>
        <View style={{ height: 13, alignItems: 'center', justifyContent: 'center' }}>{dots}</View>
        <View style={{ gap: 5, paddingBottom: road ? 0 : 4 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 12 }}>
            <T variant="display" cap={1.4} color={p.ink} style={{ flexShrink: 1, fontSize: 25, lineHeight: 29 }}>{name}</T>
            {far ? <T cap={1.5} color={p.soft} style={{ fontSize: 16, lineHeight: 21, fontWeight: '700' }}>{far}</T> : null}
          </View>
          {line ? <T cap={1.5} color={p.ink} style={{ fontFamily: 'Caveat_700Bold', fontSize: 25, lineHeight: 28 }}>{line}</T> : null}
          {from}
        </View>
        {road}
        </View>
      </View>
      <View onLayout={onUnder} style={{ paddingHorizontal: EDGE, paddingTop: 8, gap: 2 }}>{children}</View>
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
      <View style={{ backgroundColor: t.cardAlt }}>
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
/** How many photos there are to swipe through, under them so nothing lies on a photo. */
export function Dots({ v }: { v: Showing }) {
  const t = useTheme(), n = v.photos.length + (v.has ? 1 : 0); if (v.photos.length < 2) return null;
  return <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ flexDirection: 'row', gap: 6 }}>{Array.from({ length: n }, (_, i) => <View key={i} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: i === v.at ? t.text : t.border }} />)}</View>;
}
/** The road a post is about: the author's own trip as they shared it, or the real road to a place, ending there. Nothing is made up: with no road it is only the spot. */
export function footOf(s: Lead): PostCard | null {
  const place = placeOf(s), r = s.road;
  return s.post?.card ?? (place ? { figure: null, tail: null, line: '', way: r ? [r.what === 'in' ? towards(r.line, r.pin) : r.line] : [], fresh: [], at: place.lonlat, by: r?.what === 'walk' ? 'walk' : 'car' } : null);
}
export const linesOf = (c: PostCard | null) => c?.way.filter((l) => l.length > 1) ?? [];
/** The words under it. Never that a road has lights: the lamps are only our way of drawing where you have been. */
export function footWords(card: PostCard | null, lit: boolean | null): string | null {
  const way = card?.by === 'walk' ? 'path' : 'road', own = card ? postcardWords(card).line : null;
  return own ?? (!linesOf(card).length || lit == null ? null : lit ? `You’ve been down this ${way}` : `A ${way} you haven’t been down yet`);
}
/** A road is always seen by night, whatever the app's colours: one you know is lit, one you don't is dark, and that is plain at a glance. */
export const NightRoad = memo(function NightRoad({ card, lit, w, h }: { card: PostCard; lit: boolean; w: number; h: number }) {
  return <TripMapArt look="dark" width={w} height={h} lit={lit} map={{ by: card.by ?? null, way: card.way, fresh: card.fresh, pin: { name: '', lonlat: card.at } }} />;
});
/** The road there, in a few words. Pressing them shows its map where the photo is, and again puts the photo back. */
export function RoadWords({ s, v, words }: { s: Lead; v: Showing; words: string | null }) {
  const p = usePage(), t = useTheme();
  if (!v.has) return words ? <T cap={1.5} color={p.soft} style={{ fontSize: 15, lineHeight: 20, paddingVertical: 6 }}>{words}</T> : null;
  return (
    <Pressable onPress={() => v.jump.current(v.map ? 0 : v.photos.length)} accessibilityRole="button" accessibilityLabel={v.map ? `Back to the photo of ${s.name}` : `${words ? `${words}. ` : ''}Shows ${s.name} on the map`}
      hitSlop={{ top: 4, bottom: 8 }} style={({ pressed }) => [{ minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 8 }, pressed && { opacity: 0.6 }]}>
      <Ionicons name={v.map ? 'image-outline' : 'map-outline'} size={19} color={t.primary} />
      <T cap={1.5} color={p.soft} style={{ flexShrink: 1, fontSize: 15, lineHeight: 20, fontWeight: '600' }}>{v.map ? 'Back to the photo' : words ?? 'See it on the map'}</T>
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
