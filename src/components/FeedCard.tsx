import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, FlatList, GestureResponderEvent, Linking, Pressable, View, useWindowDimensions } from 'react-native';
import type { FeedPost } from '../core/communityPosts';
import { firstLine, nameSize, personOf, splitName, storyOf } from '../core/feedWords';
import type { PinSource } from '../core/pins';
import { PLACE_KINDS } from '../core/places';
import { FeedRoad } from '../services/feedRoads';
import { GalleryPhoto } from '../services/placeGallery';
import { ON_PHOTO, fmtKm, useTheme } from '../theme';
import { FeedPhoto, PhotoState, usePhotoState } from './FeedPhoto';
import { Face } from './FeedParts';
import { PhotoOnMap, hasPoster } from './PosterMap';
import { RoadTrace } from './RoadTrace';
import { IconName, Row, T } from './ui';

/** Anything the Feed shows: someone's post, or a real place of its own. Always somewhere you could go. */
export interface Subject {
  key: string; placeId: string; name: string; where: string; kind: string; icon: IconName; words: string; photos: GalleryPhoto[];
  /** metres from this phone, when it knows */ m: number | null;
  road: FeedRoad | null; post: FeedPost | null; pin: PinSource; liked: boolean; pinned: boolean; /** a person picked it as Photo of the week */ starred?: boolean; go: () => void;
}
export interface CardDo { like: (s: Subject, on: boolean) => void; save: (s: Subject) => void; choose: (s: Subject) => void; tips: (s: Subject) => void; more: (s: Subject) => void; open: (s: Subject) => void }

/** "26 km away". Never a guess: nothing when the phone doesn't know where it is. */
export const away = (m: number | null) => (m == null ? '' : m < 400 ? 'Right here' : `${fmtKm(m, m < 10_000 ? 1 : 0)} away`.replace(/ /g, '\u00a0'));
/** Close by, the state goes without saying. */
const line2 = (s: Subject) => [s.m != null && s.m < 400_000 ? s.where.split(', ')[0] : s.where, away(s.m)].filter(Boolean).join(' · ');
const HEART = '#FF4D5E';

/** The heart that jumps up where you double-tapped, and is gone in under a second. */
function Burst({ x, y, still, onDone }: { x: number; y: number; still: boolean; onDone: () => void }) {
  const a = useRef(new Animated.Value(0)).current, b = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (still) { a.setValue(1); const end = setTimeout(onDone, 500); return () => clearTimeout(end); }
    Animated.sequence([
      Animated.parallel([Animated.spring(a, { toValue: 1, speed: 26, bounciness: 16, useNativeDriver: true }), Animated.timing(b, { toValue: 0.6, duration: 380, easing: Easing.out(Easing.quad), useNativeDriver: true })]),
      Animated.timing(b, { toValue: 1, duration: 240, easing: Easing.in(Easing.quad), useNativeDriver: true }),
    ]).start(onDone);
  }, []);
  const fade = b.interpolate({ inputRange: [0, 0.6, 1], outputRange: [1, 1, 0] });
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: x - 70, top: y - 70, width: 140, height: 140, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={{ position: 'absolute', width: 120, height: 120, borderRadius: 60, borderWidth: 5, borderColor: '#fff', opacity: b.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0.9, 0, 0] }), transform: [{ scale: b.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0.3, 1.2, 1.2] }) }] }} />
      <Animated.View style={{ opacity: fade, transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] }) }, { rotate: a.interpolate({ inputRange: [0, 1], outputRange: ['-24deg', '-8deg'] }) }, { translateY: b.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, 0, -46] }) }] }}>
        <Ionicons name="heart" size={104} color={HEART} style={{ textShadowColor: ON_PHOTO.shade(0.35), textShadowRadius: 12 }} />
      </Animated.View>
    </View>
  );
}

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

/** Like, tips, save, and the one that matters: Take me there. */
function Actions({ s, on, still }: { s: Subject; on: CardDo; still: boolean }) {
  const t = useTheme();
  const { fontScale, width } = useWindowDimensions(), own = fontScale > 1.35 && width < 520;
  return (
    <View style={{ flexDirection: 'row', flexWrap: own ? 'wrap' : 'nowrap', alignItems: 'center', paddingLeft: 6, paddingRight: 14, paddingTop: 4 }}>
      {s.post?.mine ? null : <Hop still={still} icon={s.liked ? 'heart' : 'heart-outline'} on={s.liked} color={s.liked ? (t.dark ? HEART : '#D92D3A') : t.text} label={s.liked ? `You like ${s.name}. Tap to take it back` : `Like ${s.name}`} onPress={() => on.like(s, !s.liked)} />}
      {s.post ? <Hop still={still} icon="chatbubble-outline" on={false} color={t.text} label={`Tips about ${s.name}`} onPress={() => on.tips(s)} /> : null}
      <Hop still={still} icon={s.pinned ? 'bookmark' : 'bookmark-outline'} on={s.pinned} color={s.pinned ? t.accentText : t.text} label={s.pinned ? `${s.name} is saved. Change boards` : `Save ${s.name} to your pins`} hint="Hold to choose a board" onPress={() => (s.pinned ? on.choose(s) : on.save(s))} onLongPress={() => on.choose(s)} />
      <View style={{ flex: own ? 0 : 1 }} />
      <Pressable onPress={s.go} accessibilityRole="button" accessibilityLabel={`Take me there: ${s.name}`} accessibilityHint="Directions in your maps app"
        style={({ pressed }) => [{ minHeight: 48, borderRadius: 24, backgroundColor: t.cta, paddingHorizontal: 18, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 }, own && { width: '100%', marginLeft: 8 }, pressed && { opacity: 0.85, transform: [{ scale: 0.97 }] }]}>
        <T cap={1.5} color={t.ctaText} style={{ fontFamily: 'Barlow_700Bold', fontSize: 17, lineHeight: 21 }}>Take me there</T>
        <Ionicons name="navigate" size={16} color={t.ctaText} />
      </Pressable>
    </View>
  );
}

/** A small, proud mark on a photo that was picked for everyone's Home. */
export function StarMark({ style }: { style?: object }) {
  const t = useTheme();
  return (
    <View accessible accessibilityLabel="Photo of the week" pointerEvents="none" style={[{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 18, paddingLeft: 10, paddingRight: 13, paddingVertical: 7, backgroundColor: t.cta }, style]}>
      <Ionicons name="star" size={15} color={t.ctaText} /><T cap={1.35} color={t.ctaText} style={{ fontFamily: 'Barlow_700Bold', fontSize: 15, lineHeight: 18 }}>Photo of the week</T>
    </View>
  );
}

/** Who, or for a place of its own, what it is. */
function Head({ s, on }: { s: Subject; on: CardDo }) {
  const t = useTheme();
  const p = s.post, near = s.m != null && s.m < 80_000;
  const trip = s.road && s.road.what !== 'in' ? `${s.road.what === 'walk' ? 'Walk' : 'Drive'}, ${fmtKm(s.road.km * 1000, s.road.km < 3 ? 1 : 0)}` : s.kind;
  return (
    <Row gap={10} style={{ paddingLeft: 14, paddingRight: 4, minHeight: 58 }}>
      {p ? <Face post={p} size={40} /> : <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.primary, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={s.icon} size={20} color={t.primaryText} /></View>}
      <View accessible style={{ flex: 1 }}>
        <T cap={1.5} style={{ fontSize: 15.5, lineHeight: 20, fontWeight: '800' }}>{p ? (p.mine ? 'You' : personOf(p.authorName)) : near ? 'Near you' : 'Worth the trip'}</T>
        <T cap={1.5} variant="small" style={{ lineHeight: 17 }}>{[trip, p ? (p.mine ? 'your test account' : p.test ? 'made-up person' : p.month) : ''].filter(Boolean).join(' · ')}</T>
      </View>
      <Pressable onPress={() => on.more(s)} accessibilityRole="button" accessibilityLabel={`More about ${s.name}`} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="ellipsis-horizontal" size={21} color={t.muted} /></Pressable>
    </Row>
  );
}

const GAP = 8;
/** One post: who, a big photo (or its map), what you can do, a few words. `shape` only changes the middle. */
export const FeedCard = memo(function FeedCard({ s, shape, w, active, still, on, tall }: { s: Subject; shape: 'photo' | 'drive' | 'words' | 'set'; w: number; active: boolean; still: boolean; on: CardDo; tall?: boolean }) {
  const t = useTheme();
  const box = w - GAP * 2;
  const [big, rest] = splitName(s.name);
  const poster = hasPoster(s.placeId) && !!s.road;
  const [map, setMap] = useState(shape === 'drive' && poster);
  const [at, setAt] = useState(0);
  const [all, setAll] = useState(false);
  const [burst, setBurst] = useState<{ n: number; x: number; y: number } | null>(null);
  const tapped = useRef(0);
  const photo = s.photos[shape === 'set' ? at : 0] ?? null, ratio = s.photos[0]?.ratio ?? 1.3;
  const [state, setState] = usePhotoState(photo);
  const h = Math.round(box * (shape === 'drive' ? 1.02 : ratio < 0.95 ? 1.26 : tall ? 1.14 : 0.94));
  // twice to like: the heart comes up under your finger. Once does nothing, as people expect
  const tap = useCallback((e: GestureResponderEvent) => {
    const now = Date.now(), { locationX, locationY } = e.nativeEvent;
    if (now - tapped.current < 300) {
      tapped.current = 0;
      if (s.post?.mine) return;
      setBurst({ n: now, x: locationX || box / 2, y: locationY || h / 2 });
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      if (!s.liked) on.like(s, true);
    } else tapped.current = now;
  }, [s, on, box, h]);
  const story = s.post ? storyOf(s.post.caption) : s.words, line = firstLine(story), more = story !== line || line.length > 130;
  const heart = burst ? <Burst key={burst.n} x={burst.x} y={burst.y} still={still} onDone={() => setBurst(null)} /> : null;
  const size = Math.round(Math.min(44, nameSize(big, box - 32) * 0.72));
  const label = `${s.name}. ${line2(s)}`;

  // a place whose photo won't come (no reception) still says why to go, rather than showing an empty frame
  if (shape === 'words' || (!s.post && state === 'failed' && shape !== 'drive' && at === 0)) {
    const bg = ['#0F3B47', '#BF4128', '#5B2A4E'][s.name.length % 3];
    return (
      <View style={{ paddingBottom: 18 }}>
        <Head s={s} on={on} />
        <Pressable onPress={tap} accessible={false} style={{ marginHorizontal: GAP, borderRadius: 22, backgroundColor: bg, padding: 22, gap: 20, overflow: 'hidden' }}>
          <T cap={1.4} color="#FFF6E6" style={{ fontFamily: 'Barlow_700Bold', fontSize: story.length > 110 ? 25 : 30, lineHeight: story.length > 110 ? 31 : 36, letterSpacing: -0.3 }}>{shape === 'words' && s.post ? story : line}</T>
          <Row gap={8} style={{ alignItems: 'flex-start' }}>
            <Ionicons name="location" size={19} color="#FFC24A" />
            <View accessible accessibilityLabel={label} style={{ flex: 1 }}>
              <T cap={1.5} color="#FFF6E6" style={{ fontSize: 16, lineHeight: 20, fontWeight: '800' }}>{s.name}</T>
              <T cap={1.5} color="#F1E3D0" style={{ fontSize: 14, lineHeight: 18 }}>{line2(s)}</T>
            </View>
          </Row>
          {heart}
        </Pressable>
        <Actions s={s} on={on} still={still} />
      </View>
    );
  }
  return (
    <View style={{ paddingBottom: 18 }}>
      <Head s={s} on={on} />
      <View style={{ marginHorizontal: GAP, height: h, borderRadius: 22, overflow: 'hidden', backgroundColor: t.header }}>
        {shape === 'set' ? (
          <FlatList horizontal pagingEnabled data={s.photos} keyExtractor={(g) => g.key} showsHorizontalScrollIndicator={false} getItemLayout={(_, i) => ({ length: box, offset: box * i, index: i })} initialNumToRender={1} windowSize={3} maxToRenderPerBatch={1}
            onScroll={(e) => { const i = Math.round(e.nativeEvent.contentOffset.x / box); if (i !== at) setAt(Math.max(0, Math.min(s.photos.length - 1, i))); }} scrollEventThrottle={32}
            renderItem={({ item, index }) => <Pressable onPress={tap} accessible={false}><FeedPhoto photo={item} name={s.name} width={box} height={h} still={still} onState={index === at ? setState : undefined} /></Pressable>} />
        ) : (
          <Pressable onPress={tap} accessible={false}>
            {poster ? <PhotoOnMap id={s.placeId} photo={photo} name={s.name} w={box} h={h} open={map} active={active} still={still} walk={s.road!.what === 'walk'} km={s.road!.km} onState={setState} />
              : <FeedPhoto photo={photo} name={s.name} width={box} height={h} still={still} onState={setState} />}
          </Pressable>
        )}
        <LinearGradient pointerEvents="none" colors={map ? ['rgba(60,14,5,0)', 'rgba(60,14,5,0.72)'] : [ON_PHOTO.shade(0), ON_PHOTO.shade(0.42), ON_PHOTO.shade(0.8)]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: Math.min(h * 0.55, 210) }} />
        {s.road && !map && s.road.what !== 'in' ? <View pointerEvents="none" style={{ position: 'absolute', left: box * 0.2, top: 22 }}><RoadTrace line={s.road.line} width={box * 0.6} height={h * 0.5} on={active} still={still} /></View> : null}
        <View pointerEvents="none" accessible accessibilityRole="header" accessibilityLabel={label} style={{ position: 'absolute', left: 16, right: poster ? 78 : 16, bottom: s.photos.length > 1 && shape === 'set' ? 30 : 14 }}>
          <T variant="place" cap={1.2} color="#FFFFFF" style={{ fontSize: size, lineHeight: Math.round(size * 1.03), textShadowColor: ON_PHOTO.shade(0.45), textShadowRadius: 12 }}>{big}</T>
          <T cap={1.5} color="#FFFFFF" style={{ fontSize: 15, lineHeight: 20, fontWeight: '700', marginTop: 3, textShadowColor: ON_PHOTO.shade(0.5), textShadowRadius: 8 }}>{[rest, line2(s)].filter(Boolean).join(' · ')}</T>
        </View>
        {shape === 'set' ? (
          <>
            <Row gap={5} style={{ position: 'absolute', left: 0, right: 0, bottom: 12, justifyContent: 'center' }}>{s.photos.map((g, i) => <View key={g.key} style={{ width: i === at ? 18 : 6, height: 6, borderRadius: 3, backgroundColor: i === at ? '#FFFFFF' : 'rgba(255,255,255,0.55)' }} />)}</Row>
            <View pointerEvents="none" accessible accessibilityLabel={`Photo ${at + 1} of ${s.photos.length}`} style={{ position: 'absolute', right: 12, top: 12, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: ON_PHOTO.glass }}><T cap={1.3} color="#fff" style={{ fontSize: 13, lineHeight: 17, fontWeight: '800' }}>{at + 1}/{s.photos.length}</T></View>
          </>
        ) : null}
        {poster ? (
          <Pressable onPress={() => setMap((x) => !x)} accessibilityRole="button" accessibilityLabel={map ? `Show the photo of ${s.name}` : `Show ${s.name} on its map`} style={({ pressed }) => [{ position: 'absolute', right: 14, bottom: 16, width: 50, height: 50, borderRadius: 25, backgroundColor: ON_PHOTO.paper, alignItems: 'center', justifyContent: 'center' }, pressed && { transform: [{ scale: 0.92 }] }]}>
            <Ionicons name={map ? 'image' : 'map'} size={23} color={ON_PHOTO.ink} />
          </Pressable>
        ) : null}
        {s.starred && !map ? <StarMark style={{ position: 'absolute', left: 12, top: 12 }} /> : null}
        {heart}
      </View>
      <Actions s={s} on={on} still={still} />
      <Pressable disabled={!more} onPress={() => setAll((x) => !x)} accessibilityRole={more ? 'button' : 'text'} accessibilityLabel={story} accessibilityState={more ? { expanded: all } : undefined} style={{ paddingHorizontal: 14, paddingTop: 2, paddingBottom: 4, }} hitSlop={{ top: 6, bottom: 6 }}>
        <T numberOfLines={all || story !== line ? undefined : 3} style={{ fontSize: 16, lineHeight: 22 }}>{s.post ? <T style={{ fontSize: 16, fontWeight: '800' }}>{s.post.mine ? 'You' : personOf(s.post.authorName)} </T> : null}{all || !more ? story : line}{story !== line && !all ? <T color={t.muted} style={{ fontSize: 16 }}>{'\u00a0more'}</T> : null}</T>
      </Pressable>
      {s.post?.tips ? <Pressable onPress={() => on.tips(s)} accessibilityRole="button" style={{ minHeight: 40, justifyContent: 'center', paddingHorizontal: 14 }}><T color={t.muted} style={{ fontSize: 15 }}>{s.post.tips === 1 ? 'Read 1 tip' : `Read ${s.post.tips} tips`}</T></Pressable> : null}
      <Credit photo={photo} state={state} map={map} />
    </View>
  );
});

/** Who took it and the licence, only while the picture is really there. Opens the photo's own page. */
function Credit({ photo, state, map }: { photo: GalleryPhoto | null; state: PhotoState; map?: boolean }) {
  const t = useTheme();
  const text = [photo && state === 'shown' && photo.short ? `Photo: ${photo.short.replace('© ', '').replace(' · ', ', ')}` : state === 'failed' ? 'The photo couldn’t load just now.' : '', map ? 'Map: © OpenStreetMap' : ''].filter(Boolean).join('. ');
  if (!text) return <View style={{ height: 20 }} />;
  const link = state === 'shown' ? photo?.link : undefined;
  return (
    <Pressable disabled={!link} onPress={() => link && Linking.openURL(link).catch(() => {})} hitSlop={{ top: 12, bottom: 12 }} accessibilityRole={link ? 'link' : 'text'} accessibilityLabel={`${text}${link ? '. Opens the photo’s page and licence' : ''}`} style={{ paddingHorizontal: 14, minHeight: 20 }}>
      <T cap={1.5} color={t.muted} style={{ fontSize: 12, lineHeight: 16 }}>{text}</T>
    </Pressable>
  );
}

/** A smaller picture of a place, for pairs, the row near you and Explore. Tap for the whole post; the corner keeps it. */
export const Tile = memo(function Tile({ s, w, h, still, on, bare, credit }: { s: Subject; w: number; h: number; still: boolean; on: CardDo; bare?: boolean; credit?: boolean }) {
  const t = useTheme();
  const photo = s.photos[0] ?? null, [state, setState] = usePhotoState(photo);
  const big = splitName(s.name)[0], size = Math.min(21, nameSize(big, w - 24));
  return (
    <View style={{ width: w }}>
      <Pressable onPress={() => on.open(s)} accessibilityRole="button" accessibilityLabel={`${s.name}. ${line2(s)}`} style={({ pressed }) => [{ width: w, height: h, borderRadius: bare ? 0 : 18, overflow: 'hidden' }, pressed && { opacity: 0.85 }]}>
        <FeedPhoto photo={photo} name={s.name} width={w} height={h} still={still} onState={setState} />
        {bare ? null : (
          <>
            <LinearGradient pointerEvents="none" colors={[ON_PHOTO.shade(0), ON_PHOTO.shade(0.82)]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: Math.min(h * 0.6, 130) }} />
            <View style={{ position: 'absolute', left: 12, right: 10, bottom: 11 }}>
              <T cap={1.25} color="#fff" style={{ fontFamily: 'Barlow_700Bold', fontSize: size, lineHeight: Math.round(size * 1.12) }}>{big}</T>
              <T cap={1.35} color="#fff" style={{ fontSize: 13.5, lineHeight: 17, fontWeight: '700' }}>{away(s.m) || s.where}</T>
            </View>
          </>
        )}
      </Pressable>
      {bare ? null : (
        <Pressable onPress={() => (s.pinned ? on.choose(s) : on.save(s))} onLongPress={() => on.choose(s)} accessibilityRole="button" accessibilityLabel={s.pinned ? `${s.name} is saved. Change boards` : `Save ${s.name} to your pins`} accessibilityState={{ selected: s.pinned }}
          style={{ position: 'absolute', right: 2, top: 2, width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: s.pinned ? t.cta : ON_PHOTO.glass, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={s.pinned ? 'bookmark' : 'bookmark-outline'} size={18} color={s.pinned ? t.ctaText : '#fff'} /></View>
        </Pressable>
      )}
      {credit && state === 'shown' && photo?.short ? (
        <Pressable disabled={!photo.link} onPress={() => photo.link && Linking.openURL(photo.link).catch(() => {})} hitSlop={{ top: 4, bottom: 14 }} accessibilityRole="link" style={{ paddingTop: 5, paddingHorizontal: 2 }}><T cap={1.4} color={t.muted} style={{ fontSize: 11.5, lineHeight: 15 }}>{photo.short.replace('© ', '').replace(' · ', ', ')}</T></Pressable>
      ) : null}
    </View>
  );
});
export const placeIcon = (kind: string): IconName => ((PLACE_KINDS as any)[kind]?.icon ?? 'location') as IconName;
