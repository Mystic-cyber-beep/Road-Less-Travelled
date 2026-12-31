import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, FlatList, PanResponder, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg from 'react-native-svg';
import { LETS_GO } from '../config/release';
import { driveTo } from '../services/curation';
import type { FeedPost } from '../core/communityPosts';
import type { LonLat } from '../core/geo';
import { firstLine, personOf, splitEnding, splitName, madeUp } from '../core/feedWords';
import { KEPT, isSecret, keptLine, wordsOf } from '../core/postWords';
import type { PinSource } from '../core/pins';
import { PostAction, postActions, turnButton } from '../core/postActions';
import { PLACE_KINDS, Place } from '../core/places';
import { FeedRoad } from '../services/feedRoads';
import { away, goWords, learnShape, shapeOf } from '../services/feedShape';
import { GalleryPhoto, placeParam } from '../services/placeGallery';
import { publicSpot, sharedLine } from '../services/stamp';
import { cardShadow, fmtKm, useTheme } from '../theme';
import { ClosedNote } from './ClosedNote';
import { FeedPhoto } from './FeedPhoto';
import { PostWords } from './PostWords';
import { PostcardBack } from './Postcard';
import { INK, PAPER_WHITE, PostmarkArt } from './PostcardArt';
import { IconName, T } from './ui';

/** Anything the Feed shows: someone's post, or a real place of its own. Always somewhere you could go. */
export interface Subject {
  key: string; placeId: string; name: string; where: string; kind: string; icon: IconName; words: string; photos: GalleryPhoto[];
  /** metres from this phone, when it knows */ m: number | null; /** where the phone is, for the time there */ from?: LonLat | null;
  road: FeedRoad | null; post: FeedPost | null; pin: PinSource; liked: boolean; pinned: boolean; /** a person picked it as Photo of the week */ starred?: boolean; /** `words` were written about this very place, not its kind */ said?: boolean; /** when this phone last knew you there */ been?: number | null; /** "Closed for now", when an official page says so */ shut?: string | null; go: () => void;
}
export interface CardDo { like: (s: Subject, on: boolean) => void; save: (s: Subject) => void; choose: (s: Subject) => void; tips: (s: Subject) => void; more: (s: Subject) => void; open: (s: Subject) => void }

/** Close by, the state goes without saying. */
const area = (s: Subject) => (s.m != null && s.m < 400_000 ? s.where.split(', ')[0] : s.where);
const HEART = '#FF4D5E';
/** How long it takes to get there. Nothing for a secret spot: it would be to the town. */
const farOf = (s: Subject) => (isSecret(s.pin.place) ? '' : goWords(s.m, endOf(s), s.from));
const takeOf = (s: Subject) => (isSecret(s.pin.place) ? 'Take me nearby' : 'Take me there');
export const placeOf = (s: Subject): Place | null => (s.pin.kind === 'route' ? null : (s.pin.place as Place));
const endOf = (s: Subject) => { const p = placeOf(s); return p ? driveTo(p) : s.pin.place.lonlat; };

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

/** The paper a post is printed on, and its inks. White paper in every look, as in My Pins and on the postcards. */
export interface Paper { bg: string; ink: string; soft: string; act: string; onAct: string; rule: string; red: string; star: string }
const usePaper = (): Paper => {
  const t = useTheme();
  return { bg: PAPER_WHITE, ink: INK, soft: '#5F4A40', act: t.dark ? '#0A6A75' : t.primary, onAct: t.dark ? '#FFFFFF' : t.primaryText, rule: '#EADFCF', red: '#D92D3A', star: '#A32B16' };
};

/** The same inks for a post that lies straight on the page. */
export const usePage = (): Paper => { const t = useTheme(); return { bg: t.bg, ink: t.text, soft: t.muted, act: t.primary, onAct: t.primaryText, rule: t.border, red: t.dark ? HEART : '#D92D3A', star: t.accentText }; };

/** What makes this feed different: you can go. One solid button on the post itself; when it is closed, that is said there instead. */
export function Go({ s, p }: { s: Subject; p: Paper }) {
  const t = useTheme(), far = farOf(s), take = takeOf(s);
  if (s.shut) return (
    <View style={{ flexGrow: 1, flexBasis: 170, minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 4 }}>
      <Ionicons name="time-outline" size={20} color={p.star} />
      <T cap={1.7} color={p.star} style={{ flexShrink: 1, fontSize: 17, lineHeight: 22, fontWeight: '800' }}>{s.shut}</T>
    </View>
  );
  return (
    <Pressable onPress={s.go} accessibilityRole="button" accessibilityLabel={`${take}: ${s.name}${far ? `, ${far}` : ''}`} accessibilityHint="Directions in your maps app"
      style={({ pressed }) => [{ flexGrow: 1, flexBasis: 170, minHeight: 52, borderRadius: 18, backgroundColor: t.cta, paddingHorizontal: 16, paddingVertical: 7, flexDirection: 'row', alignItems: 'center', gap: 11 }, pressed && { opacity: 0.8 }]}>
      <Ionicons name="navigate" size={21} color={t.ctaText} />
      <View style={{ flexShrink: 1 }}>
        <T cap={1.6} color={t.ctaText} style={{ fontSize: 16.5, lineHeight: 20, fontWeight: '800' }}>{take}</T>
        {far ? <T cap={1.6} color={t.ctaText} style={{ fontSize: 13.5, lineHeight: 17 }}>{far.charAt(0).toUpperCase() + far.slice(1)}</T> : null}
      </View>
    </Pressable>
  );
}
/** Turns the print over. It says what is on the other side, so nobody has to find that out by pressing the photo. */
export function Turn({ turned, name, onPress, p, word }: { turned: boolean; name: string; onPress: () => void; p: Paper; /** instead of what is on the other side */ word?: string }) {
  const other = turnButton(turned, name);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={other.label}
      style={({ pressed }) => [{ minHeight: 52, borderRadius: 14, borderWidth: 1.5, borderColor: p.act, paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }, pressed && { opacity: 0.6 }]}>
      <Ionicons name={other.icon} size={21} color={p.act} />
      <T cap={1.6} color={p.act} style={{ fontSize: 16.5, lineHeight: 21, fontWeight: '800' }}>{word ?? other.word}</T>
    </Pressable>
  );
}
/** The same buttons in the same order under every post (core/postActions.ts). */
export function Actions({ s, on, still, p, more, close }: { s: Subject; on: CardDo; still: boolean; p: Paper; /** where nothing else opens the post's own sheet (on a print, its three dots do) */ more?: boolean; /** nearer each other, with a button beside them */ close?: boolean }) {
  // somebody's own spot: it isn't sent on or commented on, and a family member's isn't copied either, so it goes when they stop sharing it
  const own = /^(mine|family):/.exec(s.placeId)?.[1], place = placeOf(s), send = LETS_GO && !own ? place ?? s.post?.place ?? null : null;
  const acts = postActions({ name: s.name, liked: s.liked, pinned: s.pinned, tips: s.post?.tips ?? 0, send: !!send || (LETS_GO && !!own), more: more && !!s.post });
  // on somebody's own spot only what works is there, each still in its own place
  const off = (id: PostAction['id']) => !!own && id !== 'love' && !(id === 'keep' && own === 'mine');
  const press: Record<PostAction['id'], () => void> = {
    love: () => { if (!s.liked) thump(); on.like(s, !s.liked); },
    comment: () => on.tips(s),
    keep: () => (s.pinned ? on.choose(s) : on.save(s)),
    send: () => {LETS_GO && send ? router.push({ pathname: '/lets-go', params: { p: placeParam(send as Place) } }) : null; },
    more: () => on.more(s),
  };
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', marginLeft: -6 }}>
      {acts.map((a) => (off(a.id) ? <View key={a.id} style={{ width: close ? 48 : 54, height: 48 }} /> :
        <View key={a.id} style={{ flexDirection: 'row', alignItems: 'center', minWidth: close ? 48 : 54 }}>
          <Hop still={still} icon={a.icon} on={a.on} color={a.id === 'more' ? p.soft : !a.on ? p.ink : a.id === 'love' ? p.red : p.star} label={a.label} onPress={press[a.id]} {...(a.id === 'keep' ? { onLongPress: () => on.choose(s), hint: 'Hold to choose a board' } : {})} />
          {a.count ? <T cap={1.5} color={p.ink} style={{ marginLeft: -5, marginRight: close ? 0 : 8, fontSize: 15, lineHeight: 20, fontWeight: '700' }}>{a.count}</T> : null}
        </View>
      ))}
    </View>
  );
}
/** Report it, block them, or take your own down: three dots beside whose post it is, so what is under every post is the same. */
export const MoreAbout = ({ s, on, p }: { s: Subject; on: CardDo; p: Paper }) => (s.post ? <Hop still icon="ellipsis-horizontal" on={false} color={p.soft} label={`More about ${s.name}`} onPress={() => on.more(s)} /> : null);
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
  const [whole, rest] = splitName(s.name), [name, kind] = splitEnding(whole), place = placeOf(s), spot = place && !isSecret(place) ? publicSpot(place) : null, story = s.post ? wordsOf(s.post) : s.words, first = firstLine(story);
  return {
    name, town: [kind, area(s).split(', ')[0] || rest].filter(Boolean).join(', ') || null, spot,
    // only a short line is handwriting; everything is on the back in plain letters
    line: first.length <= 58 && (s.post || s.said) ? first : null, story, first,
    // others' posts only ever say the month (the app promises that); your own visits are yours
    day: s.been ?? (s.post ? monthOf(s.post.month) : null), mark: s.liked ? 'liked' as const : s.been ? 'been' as const : null,
  };
}

/** The print's thin white edge, and the gap to the side of the screen: as little as still looks like a print. */
const EDGE = 5, OUT = 4, noArt = () => {};
/** Who took it, or what is drawn there instead. Their own photo: their name is on the post already. */
const byline = (s: Subject, g: GalleryPhoto | undefined, art: string | null) => art ?? (!g || (s.post && g.short === `Photo: ${s.post.authorName}`) ? null : credit(g));
/** The place, the part of the world it is in, and the photo's credit: the first lines under the photo. */
function Where({ s, by, p, small }: { s: Subject; by: string | null; p: Paper; small?: boolean }) {
  const size = small ? 15 : 17, st = { fontSize: size, lineHeight: Math.round(size * 1.3) }, secret = isSecret(s.pin.place), a = small || secret ? '' : area(s).split(', ')[0];
  return (
    <View style={{ flex: small ? undefined : 1 }}>
      <T cap={1.8} color={p.ink} style={st}><T cap={1.8} color={p.ink} style={{ ...st, fontWeight: '800' }}>{splitName(s.name)[0]}</T>{a ? `, ${a}` : ''}</T>
      {secret ? <T cap={1.8} color={p.soft} style={{ fontSize: 14, lineHeight: 18 }}>{small ? KEPT : keptLine(s.where, s.name)}</T> : null}
      {by ? <T cap={1.8} color={p.soft} style={{ fontSize: 12, lineHeight: 16 }}>{by}</T> : null}
    </View>
  );
}
/** The photo and nothing else: no words, no marks, never cropped. */
function Clean({ s, g, w, h, still, onArt, onShape }: { s: Subject; g?: GalleryPhoto; w: number; h: number; still: boolean; onArt: (credit: string | null) => void; onShape?: () => void }) {
  return <FeedPhoto photo={g ?? null} place={placeOf(s)} name={s.name} width={w} height={h} still={still} onArt={onArt} onShape={(r) => { if (g && learnShape(g, r)) onShape?.(); }} />;
}

/**
 * One post, one print: the photo, where it is, what they said, how to get there and what you can do are all on the same
 * piece of paper. Turn it over for the map. `alone`: on its own page.
 */
export const FeedCard = memo(function FeedCard({ s, shape, w: full, still, on, alone }: { s: Subject; shape: 'photo' | 'drive' | 'words' | 'set'; w: number; still: boolean; on: CardDo; alone?: boolean }) {
  const t = useTheme(), p = usePaper(), { height } = useWindowDimensions();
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
    if (waiting.current) { clearTimeout(waiting.current); waiting.current = null; love(); return; }
    waiting.current = setTimeout(() => { waiting.current = null; if (alone) turn(); else on.open(s); }, 250);
  };
  const road = s.road && s.road.what !== 'in' ? s.road : null, shown = many ? s.photos[at] : g;
  const fake = !!s.post && madeUp(s.post), who = s.post ? (s.post.mine && !fake ? 'You' : personOf(s.post.authorName)) : null, words = s.post ? c.story : s.said ? c.story : '';
  const photo = (x: GalleryPhoto | undefined, i = 0) => (
    <Pressable key={x?.key ?? 'none'} onPress={tap} accessibilityRole="button" accessibilityLabel={`${x ? 'Photo of' : 'Map of'} ${s.name}${many ? `, ${i + 1} of ${s.photos.length}` : ''}`} accessibilityHint={alone ? 'Turns it over' : 'Opens this place'} style={{ width: w, height: ph, alignItems: 'center', justifyContent: 'center', backgroundColor: t.cardAlt }}>
      <Clean s={s} g={x} h={Math.min(ph, Math.round(w / (x ? shapeOf(x) : w / ph)))} w={Math.min(w, Math.round(ph * (x ? shapeOf(x) : w / ph)))} still={still} onArt={i ? noArt : setArt} onShape={() => again((n) => n + 1)} />
    </Pressable>
  );
  const line = { fontSize: 15.5, lineHeight: 21 };
  const said = who || words ? (
    <PostWords words={words} w={w - 18} p={p} all={alone} first={who ? <>{who ? <T cap={1.8} color={p.ink} style={{ ...line, fontWeight: '800' }}>{who}</T> : null}{fake ? <T cap={1.8} color={p.soft} style={{ fontSize: 13.5, lineHeight: 21 }}> (made-up)</T> : null}{words ? '  ' : ''}</> : null} />
  ) : s.name.toLowerCase().includes(s.kind.toLowerCase()) ? null : <T cap={1.8} color={p.soft} style={line}>{s.kind}</T>;
  return (
    <Animated.View {...(many ? null : pan.panHandlers)} style={{ marginHorizontal: OUT, marginBottom: alone ? 22 : 26, padding: EDGE, borderRadius: 4, backgroundColor: p.bg, ...cardShadow(t), transform: [{ perspective: 1100 }, { rotateY: flip.interpolate({ inputRange: [-1, 0, 1], outputRange: ['-90deg', '0deg', '90deg'] }) }] }}>
      {turned ? (
        <PostcardBack name={c.name} width={w} ratio={0.96} photo={pic(shown)} spot={c.spot} day={c.day} town={c.town} mark={c.mark} onTurn={turn} style={{ shadowOpacity: 0, elevation: 0 }}
          back={{ line: c.line, text: (c.line ? c.story.slice(c.first.length).trim() : c.story) || null, spot: road ? sharedLine(road.line) : c.spot,
            facts: [isSecret(s.pin.place) ? KEPT : s.m != null && s.m > 400 ? [away(s.m), s.m < 600_000 ? goWords(s.m, endOf(s), s.from) : ''].filter(Boolean).join(', ') : null, road && `The ${road.what} is ${fmtKm(road.km * 1000, road.km < 3 ? 1 : 0)}`] }} />
      ) : many ? (
        <FlatList horizontal pagingEnabled data={s.photos} keyExtractor={(x) => x.key} showsHorizontalScrollIndicator={false} initialNumToRender={1} windowSize={3} maxToRenderPerBatch={1} getItemLayout={(_, i) => ({ length: w, offset: w * i, index: i })}
          onScroll={(e) => { const i = Math.max(0, Math.min(s.photos.length - 1, Math.round(e.nativeEvent.contentOffset.x / w))); if (i !== at) setAt(i); }} scrollEventThrottle={32} renderItem={({ item, index }) => photo(item, index)} />
      ) : photo(g)}
      <View style={{ paddingHorizontal: 9, paddingTop: 9, gap: 10 }}>
        {turned ? (fake ? <T cap={1.8} color={p.soft} style={{ fontSize: 14.5, lineHeight: 20 }}>{`By ${who} (made-up)`}</T> : null) : (
          <View style={{ gap: 5 }}>
            <View style={{ flexDirection: 'row' }}>
              <Where s={s} by={byline(s, shown, at ? null : art)} p={p} />
              {many ? <T cap={1.5} color={p.soft} style={{ fontSize: 13.5, lineHeight: 23, marginLeft: 8 }}>{`${at + 1} of ${s.photos.length}`}</T> : null}
              <Pressable onPress={() => on.more(s)} accessibilityRole="button" accessibilityLabel={`More about ${s.name}`} style={({ pressed }) => [{ width: 48, height: 48, marginTop: -13, marginBottom: -13, marginRight: -10, alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.6 }]}><Ionicons name="ellipsis-horizontal" size={20} color={p.soft} /></Pressable>
            </View>
            {s.starred ? <StarMark style={{ marginVertical: 2 }} /> : null}
            {said}
            {s.been ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><Ionicons name="checkmark-circle" size={16} color={p.act} /><T cap={1.8} color={p.act} style={{ fontSize: 14, lineHeight: 19, fontWeight: '800' }}>You’ve been here</T></View> : null}
          </View>
        )}
        {alone && place && s.shut ? <ClosedNote place={place} brief /> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}><Go s={s} p={p} /><Turn turned={turned} name={s.name} onPress={turn} p={p} /></View>
        {s.shut && !alone ? <Pressable onPress={() => on.open(s)} accessibilityRole="button" style={{ minHeight: 48, marginVertical: -6, justifyContent: 'center' }}><T cap={1.8} color={p.act} style={{ ...line, fontWeight: '800' }}>See why, and what’s open close by</T></Pressable> : null}
        <View style={{ marginHorizontal: -9, borderTopWidth: 1, borderColor: p.rule, paddingHorizontal: 9, paddingTop: 2, marginBottom: -2 }}><Actions s={s} on={on} still={still} p={p} /></View>
      </View>
      {stamped && !turned ? <View pointerEvents="none" style={{ position: 'absolute', left: EDGE, top: EDGE, width: w, height: ph }}><Thump key={stamped} still={still} onDone={() => setStamped(0)} /></View> : null}
    </Animated.View>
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

/** A smaller print in its own shape, for a row or two side by side: how far it is, and its pin, on the same paper. */
export const SmallCard = memo(function SmallCard({ s, w, h, still, on }: { s: Subject; w: number; h: number; still: boolean; on: CardDo }) {
  const t = useTheme(), p = usePaper(), g = s.photos[0], pw = w - EDGE * 2, [art, setArt] = useState<string | null>(null), far = farOf(s), keep = postActions({ name: s.name, liked: false, pinned: s.pinned, tips: 0, send: false })[2];
  return (
    <View style={{ width: w, padding: EDGE, paddingBottom: 0, borderRadius: 3, backgroundColor: p.bg, ...cardShadow(t) }}>
      <Pressable onPress={() => on.open(s)} accessibilityRole="button" accessibilityLabel={`Photo of ${s.name}`} accessibilityHint="Opens this place" style={({ pressed }) => [{ flexGrow: 1 }, pressed && { opacity: 0.85 }]}>
        <FeedPhoto photo={g ?? null} place={placeOf(s)} name={s.name} width={pw} height={Math.round((h * pw) / w)} still={still} onArt={setArt} />
        <View style={{ paddingHorizontal: 3, paddingTop: 6 }}><Where s={s} by={byline(s, g, art)} p={p} small /></View>
      </Pressable>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 3, marginRight: -4 }}>
        {s.shut ? <T cap={1.6} color={p.star} style={{ flex: 1, fontSize: 14, lineHeight: 18, fontWeight: '800' }}>{s.shut}</T> : (
          <Pressable onPress={s.go} accessibilityRole="button" accessibilityLabel={`${takeOf(s)}: ${s.name}${far ? `, ${far}` : ''}`} accessibilityHint="Directions in your maps app" style={({ pressed }) => [{ flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 5 }, pressed && { opacity: 0.6 }]}>
            <Ionicons name="navigate" size={15} color={p.act} /><T cap={1.6} color={p.act} style={{ flexShrink: 1, fontSize: 14, lineHeight: 18, fontWeight: '800' }}>{far || 'Go'}</T>
          </Pressable>
        )}
        <Hop still={still} icon={keep.icon} on={keep.on} color={s.pinned ? p.star : p.ink} label={keep.label} hint="Hold to choose a board" onPress={() => (s.pinned ? on.choose(s) : on.save(s))} onLongPress={() => on.choose(s)} />
      </View>
    </View>
  );
});

/** One picture in Explore's wall. Its credit is on the card it opens. */
export const Tile = memo(function Tile({ s, w, h, still, on }: { s: Subject; w: number; h: number; still: boolean; on: CardDo }) {
  return (
    <Pressable onPress={() => on.open(s)} accessibilityRole="button" accessibilityLabel={[s.name, isSecret(s.pin.place) ? KEPT : away(s.m) || s.where].filter(Boolean).join('. ')} style={({ pressed }) => [{ width: w, height: h, overflow: 'hidden' }, pressed && { opacity: 0.85 }]}>
      <FeedPhoto photo={s.photos[0] ?? null} place={placeOf(s)} name={s.name} width={w} height={h} still={still} />
    </Pressable>
  );
});
export const placeIcon = (kind: string): IconName => ((PLACE_KINDS as any)[kind]?.icon ?? 'location') as IconName;
