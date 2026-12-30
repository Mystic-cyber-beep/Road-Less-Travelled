import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import React, { ReactNode, memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, FlatList, PanResponder, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg from 'react-native-svg';
import { LETS_GO } from '../config/release';
import type { FeedPost } from '../core/communityPosts';
import { firstLine, personOf, splitEnding, splitName, storyOf, madeUp } from '../core/feedWords';
import type { PinSource } from '../core/pins';
import { PLACE_KINDS, Place } from '../core/places';
import { FeedRoad } from '../services/feedRoads';
import { away, goWords, learnShape, shapeOf } from '../services/feedShape';
import { GalleryPhoto, placeParam } from '../services/placeGallery';
import { publicSpot, sharedLine } from '../services/stamp';
import { cardShadow, fmtKm, useTheme } from '../theme';
import { ClosedNote } from './ClosedNote';
import { FeedPhoto } from './FeedPhoto';
import { PostcardBack } from './Postcard';
import { INK, PAPER_WHITE, PostmarkArt } from './PostcardArt';
import { IconName, Row, T } from './ui';

/** Anything the Feed shows: someone's post, or a real place of its own. Always somewhere you could go. */
export interface Subject {
  key: string; placeId: string; name: string; where: string; kind: string; icon: IconName; words: string; photos: GalleryPhoto[];
  /** metres from this phone, when it knows */ m: number | null;
  road: FeedRoad | null; post: FeedPost | null; pin: PinSource; liked: boolean; pinned: boolean; /** a person picked it as Photo of the week */ starred?: boolean; /** `words` were written about this very place, not its kind */ said?: boolean; /** when this phone last knew you there */ been?: number | null; /** "Closed for now", when an official page says so */ shut?: string | null; go: () => void;
}
export interface CardDo { like: (s: Subject, on: boolean) => void; save: (s: Subject) => void; choose: (s: Subject) => void; tips: (s: Subject) => void; more: (s: Subject) => void; open: (s: Subject) => void }

/** Close by, the state goes without saying. */
const area = (s: Subject) => (s.m != null && s.m < 400_000 ? s.where.split(', ')[0] : s.where);
const HEART = '#FF4D5E';
const placeOf = (s: Subject): Place | null => (s.pin.kind === 'route' ? null : (s.pin.place as Place));

/** An icon button that gives a little hop when it turns on. */
function Hop({ icon, on, color, label, onPress, onLongPress, hint, still }: { icon: IconName; on: boolean; color: string; label: string; onPress: () => void; onLongPress?: () => void; hint?: string; still: boolean }) {
  const a = useRef(new Animated.Value(1)).current, was = useRef(on);
  useEffect(() => {
    if (on && !was.current && !still) { a.setValue(0.6); Animated.spring(a, { toValue: 1, speed: 22, bounciness: 18, useNativeDriver: true }).start(); }
    was.current = on;
  }, [on, still, a]);
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} delayLongPress={320} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} accessibilityState={{ selected: on }}
      accessibilityActions={onLongPress ? [{ name: 'longpress', label: 'Choose a board' }] : undefined} onAccessibilityAction={onLongPress ? () => onLongPress() : undefined}
      style={({ pressed }) => [{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.6 }]}>
      <Animated.View style={{ transform: [{ scale: a }] }}><Ionicons name={icon} size={28} color={color} /></Animated.View>
    </Pressable>
  );
}

/** What makes this feed different: you can go. It comes first, right under the photo. */
function Go({ s, small }: { s: Subject; small?: boolean }) {
  const t = useTheme(), far = goWords(s.m), size = small ? 14 : 17;
  if (s.shut) return (
    <View style={{ flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: small ? 5 : 8 }}>
      <Ionicons name="time-outline" size={small ? 15 : 20} color={t.accentText} />
      <T cap={1.7} color={t.accentText} style={{ flexShrink: 1, fontSize: size, lineHeight: Math.round(size * 1.3), fontWeight: '800' }}>{s.shut}</T>
    </View>
  );
  return (
    <Pressable onPress={s.go} accessibilityRole="button" accessibilityLabel={`Take me there: ${s.name}${far ? `, ${far}` : ''}`} accessibilityHint="Directions in your maps app"
      style={({ pressed }) => [{ flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: small ? 5 : 8 }, pressed && { opacity: 0.6 }]}>
      <Ionicons name="navigate" size={small ? 15 : 20} color={t.primary} />
      <T cap={1.7} color={t.primary} style={{ flexShrink: 1, fontSize: size, lineHeight: Math.round(size * 1.3), fontWeight: '800' }}>{small ? far || 'Go' : 'Take me there'}{!small && far ? <T cap={1.7} color={t.primary} style={{ fontSize: size, lineHeight: Math.round(size * 1.3), fontWeight: '400' }}>{`  ·  ${far}`}</T> : null}</T>
    </Pressable>
  );
}
const loveColour = (dark: boolean) => (dark ? HEART : '#D92D3A');
function Love({ s, on, still }: { s: Subject; on: CardDo; still: boolean }) {
  const t = useTheme();
  return s.post?.mine ? null : <Hop still={still} icon={s.liked ? 'heart' : 'heart-outline'} on={s.liked} color={s.liked ? loveColour(t.dark) : t.text} label={s.liked ? `You love ${s.name}. Tap to take it back` : `Love ${s.name}`} onPress={() => { if (!s.liked) thump(); on.like(s, !s.liked); }} />;
}
function Keep({ s, on, still }: { s: Subject; on: CardDo; still: boolean }) {
  const t = useTheme();
  return <Hop still={still} icon={s.pinned ? 'pin' : 'pin-outline'} on={s.pinned} color={s.pinned ? t.accentText : t.text} label={s.pinned ? `${s.name} is pinned. Change boards` : `Save ${s.name} to your pins`} hint="Hold to choose a board" onPress={() => (s.pinned ? on.choose(s) : on.save(s))} onLongPress={() => on.choose(s)} />;
}
const thump = () => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); };

/** A small, proud mark on a photo that was picked for everyone's Home. */
export function StarMark({ style }: { style?: object }) {
  const t = useTheme();
  return (
    <View accessible accessibilityLabel="Photo of the week" style={[{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 18, paddingLeft: 10, paddingRight: 13, paddingVertical: 7, backgroundColor: t.cta }, style]}>
      <Ionicons name="star" size={15} color={t.ctaText} /><T cap={1.35} color={t.ctaText} style={{ fontFamily: 'Barlow_700Bold', fontSize: 15, lineHeight: 18 }}>Photo of the week</T>
    </View>
  );
}

/** What a photo's credit says on the card's white edge. */
const credit = (g: GalleryPhoto) => (g.short ? `Photo: ${g.short.replace(/^(©|Photo:) ?/, '').replace(' · ', ', ')}` : null);
const pic = (g?: GalleryPhoto) => (g ? { src: g.asset ?? g.uri!, credit: credit(g) } : null);
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "December 2026" back to a date, without asking the phone to read English. */
const monthOf = (s: string) => { const [m, y] = s.split(' '), i = MONTHS.indexOf(m); return i < 0 || !+y ? null : { month: new Date(+y, i, 1) }; };
/** What every card of a place has in common. */
function cardOf(s: Subject) {
  const [whole, rest] = splitName(s.name), [name, kind] = splitEnding(whole), place = placeOf(s), spot = place ? publicSpot(place) : null, story = s.post ? storyOf(s.post.caption) : s.words, first = firstLine(story);
  return {
    name, town: [kind, area(s).split(', ')[0] || rest].filter(Boolean).join(', ') || null, spot,
    // only a short line is handwriting; everything is on the back in plain letters
    line: first.length <= 58 && (s.post || s.said) ? first : null, story, first,
    // others' posts only ever say the month (the app promises that); your own visits are yours
    day: s.been ?? (s.post ? monthOf(s.post.month) : null), mark: s.liked ? 'liked' as const : s.been ? 'been' as const : null,
  };
}

/** The card's thin paper edge, and the gap to the side of the screen: as little as still looks like a print. */
const EDGE = 5, OUT = 4, noArt = () => {};
/** A real print: a thin white edge, and on the strip below it the place's name and who took it. Nothing is ever put on the photo. */
function Print({ s, g, art, small, tilt = 0, onMore, children }: { s: Subject; g?: GalleryPhoto; /** the credit of what is drawn there instead of a photo */ art: string | null; small?: boolean; tilt?: number; onMore?: () => void; children: ReactNode }) {
  const t = useTheme(), /* their own photo: their name is right underneath */ own = !!s.post && !!g && g.short === `Photo: ${s.post.authorName}`, by = art ?? (own || !g ? null : credit(g));
  return (
    <View style={{ marginHorizontal: small ? 0 : OUT, padding: EDGE, paddingBottom: 6, borderRadius: 3, backgroundColor: PAPER_WHITE, ...cardShadow(t), ...(tilt ? { transform: [{ rotate: `${tilt}deg` }] } : {}) }}>
      {children}
      <View style={{ flexDirection: 'row', paddingHorizontal: small ? 2 : 8, paddingTop: 6 }}>
        <View style={{ flex: 1 }}>
          <Where s={s} size={small ? 15 : 17} short={small} />
          {by ? <T cap={1.8} color="#5F4A40" style={{ fontSize: 12, lineHeight: 16 }}>{by}</T> : null}
        </View>
        {onMore ? <Pressable onPress={onMore} accessibilityRole="button" accessibilityLabel={`More about ${s.name}`} style={({ pressed }) => [{ width: 48, height: 48, marginTop: -13, marginBottom: -13, marginRight: -10, alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.6 }]}><Ionicons name="ellipsis-horizontal" size={20} color="#5F4A40" /></Pressable> : null}
      </View>
    </View>
  );
}
/** The place, and the part of the world it is in. */
function Where({ s, size, short }: { s: Subject; size: number; short?: boolean }) {
  const st = { fontSize: size, lineHeight: Math.round(size * 1.32) }, a = short ? '' : area(s).split(', ')[0];
  return <T cap={1.8} color={INK} style={st}><T cap={1.8} color={INK} style={{ ...st, fontWeight: '800' }}>{splitName(s.name)[0]}</T>{a ? `, ${a}` : ''}</T>;
}
/** The photo and nothing else: no words, no marks, never cropped. */
function Clean({ s, g, w, h, still, onArt, onShape }: { s: Subject; g?: GalleryPhoto; w: number; h: number; still: boolean; onArt: (credit: string | null) => void; onShape?: () => void }) {
  return <FeedPhoto photo={g ?? null} place={placeOf(s)} name={s.name} width={w} height={h} still={still} onArt={onArt} onShape={(r) => { if (g && learnShape(g, r)) onShape?.(); }} />;
}

/** A photo and, under it, where it is and how to get there. Turn it over for the map. `alone`: on its own page. */
export const FeedCard = memo(function FeedCard({ s, shape, w: full, still, on, alone }: { s: Subject; shape: 'photo' | 'drive' | 'words' | 'set'; w: number; still: boolean; on: CardDo; alone?: boolean }) {
  const t = useTheme(), { height, fontScale } = useWindowDimensions();
  const tilt = still || alone || fontScale > 1.3 ? 0 : s.name.length % 2 ? 0.35 : -0.35;
  const w = full - (EDGE + OUT) * 2, c = cardOf(s), g = shape === 'words' ? undefined : s.photos[0], many = shape === 'set' && s.photos.length > 2, place = placeOf(s);
  const [, again] = useState(0), [at, setAt] = useState(0), [turned, setTurned] = useState(false), [stamped, setStamped] = useState(0), [art, setArt] = useState<string | null>(null);
  const flip = useRef(new Animated.Value(0)).current, busy = useRef(false), waiting = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (waiting.current) clearTimeout(waiting.current); }, []);
  // as tall as the photo is; only one taller than the screen is made narrower, so the whole of it still shows
  const most = Math.round(Math.max(320, height * 0.78)), ph = Math.min(most, Math.round(w / (g ? shapeOf(g) : 1.25)));
  const turn = () => {
    if (busy.current) return;
    if (still) { setTurned((x) => !x); return; }
    busy.current = true;
    const go = (toValue: number, then: () => void) => Animated.timing(flip, { toValue, duration: 150, useNativeDriver: true }).start(then);
    go(1, () => { setTurned((x) => !x); flip.setValue(-1); go(0, () => { busy.current = false; }); });
  };
  const now = useRef(turn); now.current = turn;
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, e) => Math.abs(e.dx) > 14 && Math.abs(e.dx) > Math.abs(e.dy) * 1.8,
    onPanResponderRelease: (_, e) => { if (Math.abs(e.dx) > 36) now.current(); },
  }), []);
  const love = () => { thump(); setStamped((n) => n + 1); if (!s.liked) on.like(s, true); };
  // one tap opens it, two love it
  const tap = () => {
    if (waiting.current) { clearTimeout(waiting.current); waiting.current = null; if (!s.post?.mine) love(); return; }
    waiting.current = setTimeout(() => { waiting.current = null; if (alone) turn(); else on.open(s); }, 250);
  };
  const road = s.road && s.road.what !== 'in' ? s.road : null, tips = s.post?.tips ?? 0, shown = many ? s.photos[at] : g;
  const fake = !!s.post && madeUp(s.post), who = s.post ? (s.post.mine && !fake ? 'You' : personOf(s.post.authorName)) : null, words = s.post ? c.story : s.said ? c.story : '';
  const photo = (x: GalleryPhoto | undefined, i = 0) => (
    <Pressable key={x?.key ?? 'none'} onPress={tap} accessibilityRole="button" accessibilityLabel={`${x ? 'Photo of' : 'Map of'} ${s.name}${many ? `, ${i + 1} of ${s.photos.length}` : ''}`} accessibilityHint={alone ? 'Turns it over' : 'Opens this place'} style={{ width: w, height: ph, alignItems: 'center', justifyContent: 'center', backgroundColor: t.cardAlt }}>
      <Clean s={s} g={x} h={Math.min(ph, Math.round(w / (x ? shapeOf(x) : w / ph)))} w={Math.min(w, Math.round(ph * (x ? shapeOf(x) : w / ph)))} still={still} onArt={i ? noArt : setArt} onShape={() => again((n) => n + 1)} />
    </Pressable>
  );
  return (
    <View style={{ paddingBottom: 10 }}>
      <Animated.View {...(many ? null : pan.panHandlers)} style={{ transform: [{ perspective: 1100 }, { rotateY: flip.interpolate({ inputRange: [-1, 0, 1], outputRange: ['-90deg', '0deg', '90deg'] }) }] }}>
        {turned ? (
          <View style={{ paddingHorizontal: 8, paddingVertical: 8 }}>
            <PostcardBack name={c.name} width={full - 16} ratio={0.96} photo={pic(shown)} spot={c.spot} day={c.day} town={c.town} mark={c.mark} onTurn={turn}
              back={{ line: c.line, text: (c.line ? c.story.slice(c.first.length).trim() : c.story) || null, spot: road ? sharedLine(road.line) : c.spot,
                facts: [s.m != null && s.m > 400 ? [away(s.m), s.m < 600_000 ? goWords(s.m) : ''].filter(Boolean).join(', ') : null, road && `The ${road.what} is ${fmtKm(road.km * 1000, road.km < 3 ? 1 : 0)}`],
                children: tips ? <Pressable onPress={() => on.tips(s)} accessibilityRole="button" style={{ minHeight: 48, justifyContent: 'center' }}><T cap={1.6} color="#0A6A75" style={{ fontSize: 15, fontWeight: '800', textDecorationLine: 'underline' }}>{tips === 1 ? 'Read 1 tip' : `Read ${tips} tips`}</T></Pressable> : undefined }} />
          </View>
        ) : <Print s={s} g={shown} art={at ? null : art} tilt={tilt} onMore={() => on.more(s)}>{many ? (
          <FlatList horizontal pagingEnabled data={s.photos} keyExtractor={(x) => x.key} showsHorizontalScrollIndicator={false} initialNumToRender={1} windowSize={3} maxToRenderPerBatch={1} getItemLayout={(_, i) => ({ length: w, offset: w * i, index: i })}
            onScroll={(e) => { const i = Math.max(0, Math.min(s.photos.length - 1, Math.round(e.nativeEvent.contentOffset.x / w))); if (i !== at) setAt(i); }} scrollEventThrottle={32} renderItem={({ item, index }) => photo(item, index)} />
        ) : photo(g)}</Print>}
        {stamped && !turned ? <Thump key={stamped} still={still} onDone={() => setStamped(0)} /> : null}
      </Animated.View>
      <View style={{ paddingHorizontal: 16 }}>
        <Row gap={4}>
          {s.shut && alone ? <View style={{ flex: 1 }} /> : <Go s={s} />}
          {many ? <T variant="small" color={t.muted}>{`${at + 1} of ${s.photos.length}`}</T> : null}
          <Pressable onPress={turn} accessibilityRole="button" accessibilityLabel={turned ? `Show the photo of ${s.name}` : `Turn ${s.name} over to see the map`} style={({ pressed }) => [{ width: 48, height: 48, marginRight: -12, alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.6 }]}><Ionicons name={turned ? 'image-outline' : 'map-outline'} size={24} color={t.text} /></Pressable>
        </Row>
        {s.starred ? <StarMark style={{ marginBottom: 6 }} /> : null}
        {turned ? (fake ? <T cap={1.8} color={t.muted} style={{ fontSize: 14.5, lineHeight: 20 }}>{`By ${who} (made-up)`}</T> : null) : who || words ? <T cap={1.8} numberOfLines={alone ? undefined : 4} style={{ fontSize: 15.5, lineHeight: 21 }}>{who ? <T cap={1.8} style={{ fontSize: 15.5, lineHeight: 21, fontWeight: '800' }}>{who}</T> : null}{fake ? <T cap={1.8} color={t.muted} style={{ fontSize: 13.5, lineHeight: 21 }}> (made-up)</T> : null}{`${who ? '  ' : ''}${words}`}</T>
          : s.name.toLowerCase().includes(s.kind.toLowerCase()) ? null : <T cap={1.8} color={t.muted} style={{ fontSize: 15.5, lineHeight: 21 }}>{s.kind}</T>}
        {alone && place ? <View style={{ marginTop: 4, marginBottom: 6 }}><ClosedNote place={place} brief /></View> : null}
        {s.shut && !alone ? (<Pressable onPress={() => on.open(s)} accessibilityRole="button" style={{ minHeight: 48, justifyContent: 'center' }}><T cap={1.8} color={t.primary} style={{ fontSize: 15.5, lineHeight: 21, fontWeight: '800' }}>See why, and what’s open close by</T></Pressable>) : null}
        {s.been ? <Row gap={5}><Ionicons name="checkmark-circle" size={16} color={t.accentText} /><T cap={1.8} variant="small" color={t.accentText} style={{ fontWeight: '800' }}>You’ve been here</T></Row> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', marginLeft: -11, marginTop: -5, marginBottom: -5 }}>
          <Love s={s} on={on} still={still} />
          {s.post ? <Hop still={still} icon="chatbubble-outline" on={false} color={t.text} label={`Tips about ${s.name}`} onPress={() => on.tips(s)} /> : null}
          <Keep s={s} on={on} still={still} />
          {LETS_GO && place ? <Hop still={still} icon="paper-plane-outline" on={false} color={t.text} label={`Send a postcard of ${s.name}`} onPress={() => router.push({ pathname: '/lets-go', params: { p: placeParam(place) } })} /> : null}
        </View>
      </View>
    </View>
  );
});

/** Loved: a stamp comes down on the photo, and is gone again a moment later. */
function Thump({ still, onDone }: { still: boolean; onDone: () => void }) {
  const a = useRef(new Animated.Value(still ? 1 : 0)).current;
  useEffect(() => {
    const out = Animated.timing(a, { toValue: 2, duration: still ? 0 : 260, delay: 620, useNativeDriver: true });
    (still ? out : Animated.sequence([Animated.spring(a, { toValue: 1, friction: 5, tension: 190, useNativeDriver: true }), out])).start(({ finished }) => { if (finished) onDone(); });
    return () => a.stopAnimation();
  }, []);
  return (
    <Animated.View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', opacity: a.interpolate({ inputRange: [0, 0.3, 1, 2], outputRange: [0, 1, 1, 0] }), transform: [{ scale: a.interpolate({ inputRange: [0, 1, 2], outputRange: [2, 1, 1] }) }, { rotate: '-9deg' }] }]}>
      <Svg width={150} height={150} viewBox="-100 -100 200 200"><PostmarkArt day={['', 'Loved', '']} red /></Svg>
    </Animated.View>
  );
}

/** A smaller photo in its own shape, for a row or two side by side. */
export const SmallCard = memo(function SmallCard({ s, w, h, still, on }: { s: Subject; w: number; h: number; still: boolean; on: CardDo }) {
  const t = useTheme(), g = s.photos[0], pw = w - EDGE * 2, [art, setArt] = useState<string | null>(null);
  return (
    <View style={{ width: w }}>
      <Pressable onPress={() => on.open(s)} accessibilityRole="button" accessibilityLabel={`Photo of ${s.name}`} accessibilityHint="Opens this place" style={({ pressed }) => pressed && { opacity: 0.85 }}>
        <Print s={s} g={g} art={art} small><FeedPhoto photo={g ?? null} place={placeOf(s)} name={s.name} width={pw} height={Math.round((h * pw) / w)} still={still} onArt={setArt} /></Print>
      </Pressable>
      <View style={{ paddingHorizontal: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginRight: -10 }}><Go s={s} small /><Keep s={s} on={on} still={still} /></View>
      </View>
    </View>
  );
});

/** One picture in Explore's wall. Its credit is on the card it opens. */
export const Tile = memo(function Tile({ s, w, h, still, on }: { s: Subject; w: number; h: number; still: boolean; on: CardDo }) {
  return (
    <Pressable onPress={() => on.open(s)} accessibilityRole="button" accessibilityLabel={[s.name, away(s.m) || s.where].filter(Boolean).join('. ')} style={({ pressed }) => [{ width: w, height: h, overflow: 'hidden' }, pressed && { opacity: 0.85 }]}>
      <FeedPhoto photo={s.photos[0] ?? null} place={placeOf(s)} name={s.name} width={w} height={h} still={still} />
    </Pressable>
  );
});
export const placeIcon = (kind: string): IconName => ((PLACE_KINDS as any)[kind]?.icon ?? 'location') as IconName;
