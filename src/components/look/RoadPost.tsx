import React, { ReactNode, useState } from 'react';
import { LayoutChangeEvent, Pressable, ScrollView, View } from 'react-native';
import { MAP_BY } from '../../core/bigFeed';
import { towards } from '../../core/lampRoad';
import { isSecret } from '../../core/postWords';
import type { Lead } from '../../services/leads';
import { borrowed } from '../../services/peoplePosts';
import { CREDIT, radius, useTheme } from '../../theme';
import { placeOf, usePage } from '../FeedCard';
import { FeedPhoto } from '../FeedPhoto';
import { PostcardMap, postcardWords } from '../PostcardPost';
import { T } from '../ui';
import { BigMap, By } from './parts';

/** Everything has this same left edge. */
const EDGE = 16;
/** The fixed space round each, for working out what is left for the picture: over a stop, and over, under and inside a card. */
export const ROUND = { stop: 10, card: 40 };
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
/** Round a post: over its name, and between the name and the photo. */
export const POST = { top: 8, gap: 10, bottom: 30, /** the place's name: the title, and well under a page's own, the same on every post */ name: { fontSize: 19, lineHeight: 24 } };
/**
 * A post, and every one is laid out exactly like this: the name and where it is, the photo with nothing on it, whose photo it is,
 * what they wrote with it if they did, then one row of what you can do.
 */
export function Post({ name, place, more, picture, by, words, dots, children, w, onOver, onUnder }: { name: string; /** where it is and how far, on one line */ place: string; /** three dots, on somebody's own post */ more?: ReactNode; picture: ReactNode; by: ReactNode; /** what they wrote with it, if anything */ words?: ReactNode; dots?: ReactNode; children: ReactNode; w: number; /** how tall what is over and under the photo is */ onOver?: (e: LayoutChangeEvent) => void; onUnder?: (e: LayoutChangeEvent) => void }) {
  const p = usePage();
  return (
    <View style={{ width: w, paddingHorizontal: EDGE, paddingTop: POST.top, paddingBottom: POST.bottom }}>
      <View onLayout={onOver} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <T variant="display" cap={1.4} color={p.ink} style={POST.name}>{name}</T>
          <T cap={1.5} color={p.soft} style={{ fontSize: 15.5, lineHeight: 20 }}>{place}</T>
        </View>
        {more ? <View style={{ marginRight: -11 }}>{more}</View> : null}
      </View>
      <View style={{ marginTop: POST.gap, borderRadius: radius.photo, overflow: 'hidden' }}>{picture}</View>
      <View onLayout={onUnder}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingTop: 7, paddingBottom: 3 }}>
          <View style={{ flex: 1 }}>{by}</View>
          {dots}
        </View>
        {words}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 4 }}>{children}</View>
      </View>
    </View>
  );
}

/** Which picture of a post is showing. The map is always the one after the last photo. */
export function usePictures(s: Lead) {
  const photos = s.photos.slice(0, 4), [at, setAt] = useState(0), [used, setUsed] = useState(false), [art, setArt] = useState<string | null>(null);
  // a post with no photo, or one that won't load, has the place drawn from the map in the very same space
  return { photos, at, setAt, used, setUsed, /** what is there instead of the photo: its credit */ art: at ? null : art, setArt, shots: Math.max(1, photos.length), map: at === Math.max(1, photos.length), /** a map to show: never for a secret spot */ has: (!!placeOf(s) || !!s.post?.card) && !isSecret(s.pin.place) };
}
type Showing = ReturnType<typeof usePictures>;
const noArt = () => {};
/** A post's photos, one at a time: swipe for the next, and the map after the last. */
export function Pictures({ s, v, w, h, still, onOpen }: { s: Lead; v: Showing; w: number; h: number; still: boolean; onOpen: () => void }) {
  const t = useTheme(), { photos, at, used, shots } = v, n = shots + (v.has ? 1 : 0);
  return (
    <View style={{ width: w }}>
      <View style={{ backgroundColor: t.cardAlt }}>
        <ScrollView horizontal pagingEnabled nestedScrollEnabled showsHorizontalScrollIndicator={false} scrollEnabled={n > 1} style={{ width: w, height: h }} onScrollBeginDrag={() => v.setUsed(true)} scrollEventThrottle={48}
          onScroll={(e) => { const x = e.nativeEvent.contentOffset.x, i = Math.max(0, Math.min(n - 1, Math.round(x / w))); if (x > 1 && !used) v.setUsed(true); if (i !== at) v.setAt(i); }}>
          {(photos.length ? photos : [null]).map((g, i) => (
            <Pressable key={g?.key ?? 'none'} onPress={onOpen} accessibilityRole="button" accessibilityLabel={!g || (!i && v.art) ? `Drawing of ${s.name}. Opens it` : `Photo ${photos.length > 1 ? `${i + 1} of ${photos.length} ` : ''}of ${s.name}. Opens it`} style={{ width: w, height: h }}>
              {i === 0 || (used && Math.abs(i - at) < 2) ? <FeedPhoto photo={g} place={placeOf(s)} name={s.name} width={w} height={h} still={still} onArt={i ? noArt : v.setArt} /> : null}
            </Pressable>
          ))}
          {v.has ? <View style={{ width: w, height: h }}>{used && at >= shots - 1 ? (s.post?.card ? <PostcardMap card={s.post.card} width={w} height={h} /> : <BigMap s={s} w={w} h={h} />) : null}</View> : null}
        </ScrollView>
      </View>
    </View>
  );
}
/** The road a post is about: the author's own trip as they shared it, or the real road to a place. Nothing is made up: empty when there is none. */
export const roadLines = (s: Lead) => (s.post?.card ? s.post.card.way : s.road ? [s.road.what === 'in' ? towards(s.road.line, s.road.pin) : s.road.line] : []).filter((l) => l.length > 1);
/** What to say about it. `been`: null while that isn't known, and then nothing is. */
export function roadWords(s: Lead, been: boolean | null): string | null {
  const card = s.post?.card, way = (card ? card.by === 'walk' : s.road?.what === 'walk') ? 'path' : 'road';
  return (card && postcardWords(card).line) || (!roadLines(s).length || been == null ? null : been ? `You’ve been down this ${way}` : `A ${way} you haven’t been down yet`);
}
/** How many there are to swipe through, under them so nothing lies on a photo. The last is the map. */
export function Dots({ v }: { v: Showing }) {
  const t = useTheme(), n = v.shots + (v.has ? 1 : 0); if (n < 2) return null;
  return <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ flexDirection: 'row', gap: 6, paddingTop: 6 }}>{Array.from({ length: n }, (_, i) => <View key={i} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: i === v.at ? t.text : t.border }} />)}</View>;
}
/** Whose photo it is, always in this one place: who took it, or the person who posted it. Somebody made up is always said to be. */
export function Credit({ s, v, onWho }: { s: Lead; v: Showing; onWho?: (s: Lead) => void }) {
  const p = usePage(), g = v.photos[v.at], who = s.who, st = { ...CREDIT.photo, paddingVertical: 2 }; // the same as `By`, so nothing below moves
  const says = (text: string) => <T cap={1.6} color={p.soft} style={st}>{text}</T>;
  if (v.map) return says((s.post?.card && postcardWords(s.post.card).line) || MAP_BY);
  // a sample post borrows the place's own photo: whoever took that is thanked, never the one who posted it
  const lent = !!who && !!s.post && !v.art && !!g && !!borrowed(s.post, g);
  if (who) {
    const said = who.kind === 'you' ? (v.art || lent ? 'Your post' : 'Your photo') : `${v.art || lent ? 'Posted by' : 'Photo:'} ${who.name}`, words = [`${said}, ${who.when}`, lent ? null : who.seenBy].filter(Boolean).join('. ');
    const line = who.kind === 'explorer' && onWho ? <Pressable onPress={() => onWho(s)} accessibilityRole="button" accessibilityLabel={`${words}. Shows only their posts`} hitSlop={{ top: 6, bottom: 8 }}>{says(words)}</Pressable> : says(words);
    return lent ? <View>{line}<By s={{ ...s, who: undefined }} g={g} p={p} /></View> : line;
  }
  return !g || v.art ? says(v.art ?? '') : <By s={s} g={g} p={p} />;
}

/** A quiet row for "what else": a small picture, a name, a few words, and one thing to press at the end. */
export function PlaceRow({ s, sub, onPress, label, end }: { s: Lead; sub: string | null; onPress: () => void; label: string; end?: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 13 }, pressed && { opacity: 0.7 }]}>
        <View style={{ borderRadius: radius.photo, overflow: 'hidden' }}><FeedPhoto photo={s.photos[0]} name={s.name} width={92} height={92} /></View>
        <View style={{ flex: 1 }}><T cap={1.5} style={{ fontSize: 17, lineHeight: 21, fontWeight: '800' }}>{s.name.split(',')[0]}</T>{sub ? <T cap={1.5} color={t.muted} style={{ fontSize: 15, lineHeight: 20 }}>{sub}</T> : null}</View>
      </Pressable>
      {end}
    </View>
  );
}
