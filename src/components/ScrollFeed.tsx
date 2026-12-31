import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { ReactElement, ReactNode, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, FlatList, Platform, Pressable, RefreshControl, ScrollView, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MixItem } from '../core/feedMix';
import { Place } from '../core/places';
import { stampEdge } from '../core/postcard';
import { MemJourney } from '../core/memories';
import { decodePolyline } from '../core/geo';
import { kvGet, kvSet } from '../data/db';
import { GalleryPhoto } from '../services/placeGallery';
import { BIG_FONT, ON_PHOTO, deviceLocale, fmtKm, useTheme } from '../theme';
import { RouteThumb } from './art';
import { CardDo, FeedCard, SmallCard, Subject } from './FeedCard';
import { shapeOf } from '../services/feedShape';
import { FeedPhoto } from './FeedPhoto';
import { useThemeStatusBar } from './brand';
import { useTabClearance } from './tabBar';
import { BigTitle, Button, IconName, Row, T } from './ui';

// ——— the bar along the top: plain paper, like the rest ———
export function TopBar({ title, sub, onTitle, children }: { title: string; /** a few small words under it */ sub?: string; onTitle?: () => void; children?: ReactNode }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  useThemeStatusBar();
  return (
    <View style={{ backgroundColor: t.bg, paddingTop: insets.top + 2, paddingLeft: 16, paddingRight: 4, minHeight: insets.top + 56, flexDirection: 'row', alignItems: 'center' }}>
      <Pressable onPress={onTitle} disabled={!onTitle} accessibilityRole="header" accessibilityLabel={sub ? `${title}, ${sub}` : title} accessibilityHint={onTitle ? 'Goes back to the top' : undefined} style={{ flex: 1, minHeight: 50, justifyContent: 'center' }}>
        <T variant={title.length > 13 && children ? 'displaySm' : 'display'} cap={1.25} style={{ paddingTop: 4 }}>{title}</T>
        {sub ? <T cap={1.4} color={t.muted} style={{ fontSize: 14, lineHeight: 18, marginTop: -2 }}>{sub}</T> : null}
      </Pressable>
      {children}
    </View>
  );
}
export function BarIcon({ icon, label, onPress, on }: { icon: IconName; label: string; onPress: () => void; on?: boolean }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.6 }]}>
      <Ionicons name={icon} size={26} color={t.text} />
      {on ? <View style={{ position: 'absolute', right: 9, top: 10, width: 11, height: 11, borderRadius: 6, backgroundColor: t.cta, borderWidth: 1.5, borderColor: t.bg }} /> : null}
    </Pressable>
  );
}

// ——— today's post ———
/** A small pile of the day's photos beside the words, and the first one straight underneath. */
function Pile({ cards, still, known }: { cards: Subject[]; still: boolean; known: boolean }) {
  const t = useTheme(), { fontScale } = useWindowDimensions(), n = cards.length, w = 46, step = 23;
  const near = known && cards.every((c) => c.m != null && c.m < 80_000);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', paddingHorizontal: 16, paddingTop: 2, paddingBottom: 12, gap: 10 }}>
      <View style={{ flexGrow: 1, flexBasis: fontScale > 1.3 ? '100%' : 170, flexShrink: 1 }}>
        <T variant="displaySm" cap={1.6} header>Today’s post</T>
        <T cap={1.8} color={t.muted} style={{ fontSize: 15, lineHeight: 20 }}>{`${n} ${n === 1 ? 'place' : 'places'} ${near ? 'you could get to today' : 'worth getting out for'}`}</T>
      </View>
      {fontScale > 1.3 ? null : <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ width: w + step * (n - 1), height: 58 }}>
        {cards.map((s, i) => (
          <View key={s.key} style={{ position: 'absolute', left: i * step, top: 4 + (i % 2) * 3, width: w, height: 50, padding: 2.5, borderRadius: 3, backgroundColor: '#FFFDF8', borderWidth: 1, borderColor: '#E3D6B4', transform: [{ rotate: still ? '0deg' : `${[-6, 4, -3, 6, -4][i % 5]}deg` }] }}>
            <FeedPhoto photo={s.photos[0] ?? null} place={s.pin.kind === 'route' ? null : (s.pin.place as Place)} name={s.name} width={w - 7} height={43} still={still} />
          </View>
        ))}
      </View>}
    </View>
  );
}
/** The honest end of the day's cards. */
function Done({ more }: { more: boolean }) {
  const t = useTheme();
  return (
    <View style={{ paddingHorizontal: 24, paddingTop: 10, paddingBottom: 30 }}>
      <BigTitle max={36} lines={3}>That’s today’s post. Go and see one.</BigTitle>
      {more ? <T color={t.muted} style={{ marginTop: 6, fontSize: 16, lineHeight: 22 }}>Older cards are below, for when you’re home.</T> : null}
    </View>
  );
}

// ——— stamps: somebody, or an area, to see only theirs ———
export interface Stamp { key: string; label: string; a11y: string; face?: ReactElement; photo?: GalleryPhoto | null; on: boolean; go: () => void }
const SW = 78, SH = 92, EDGE = stampEdge(SW, SH, 7);
export const Stamps = memo(function Stamps({ items, still }: { items: Stamp[]; still: boolean }) {
  const t = useTheme();
  if (!items.length) return null;
  return (
    <View style={{ paddingBottom: 26 }}>
      <T variant="displaySm" style={{ paddingHorizontal: 16, paddingBottom: 8 }}>See more from</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 14, gap: 14 }}>
        {items.map((c, i) => (
          <Pressable key={c.key} onPress={c.go} accessibilityRole="button" accessibilityLabel={c.a11y} accessibilityState={{ selected: c.on }} style={({ pressed }) => [{ width: SW + 8, alignItems: 'center', gap: 6, paddingTop: 4 }, pressed && { opacity: 0.7 }]}>
            <View style={{ width: SW, height: SH, transform: [{ rotate: still ? '0deg' : `${i % 2 ? 1.8 : -1.6}deg` }] }}>
              <Svg width={SW} height={SH} style={{ position: 'absolute' }}><Path d={EDGE} fill={c.on ? t.cta : '#FFFDF8'} stroke="#D9C9B4" strokeWidth={0.8} /></Svg>
              <View style={{ position: 'absolute', left: 8, top: 8, width: SW - 16, height: SH - 16, overflow: 'hidden', backgroundColor: t.cardAlt, alignItems: 'center', justifyContent: 'center' }}>
                {c.face ?? <FeedPhoto photo={c.photo ?? null} name={c.label} width={SW - 16} height={SH - 16} still={still} />}
              </View>
            </View>
            <T cap={1.35} center style={{ fontSize: 13.5, lineHeight: 17, fontWeight: '700' }}>{c.label}</T>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
});

// ——— saved, just now ———
export interface Saved { n: number; s: Subject; board: { id: string; name: string } }
/** A small word that it's kept, where, and a way to put it somewhere else. Gone by itself. */
export function SavedNote({ saved, still, onChange, onDone }: { saved: Saved; still: boolean; onChange: () => void; onDone: () => void }) {
  const t = useTheme();
  const clear = useTabClearance();
  const a = useRef(new Animated.Value(still ? 1 : 0)).current;
  useEffect(() => {
    if (!still) Animated.spring(a, { toValue: 1, speed: 18, bounciness: 9, useNativeDriver: true }).start();
    const x = setTimeout(() => { if (still) onDone(); else Animated.timing(a, { toValue: 0, duration: 200, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(onDone); }, 3600);
    return () => clearTimeout(x);
  }, []);
  return (
    <Animated.View accessibilityLiveRegion="polite" style={{ position: 'absolute', left: 14, right: 14, bottom: clear + 4, opacity: a.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1] }), transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [70, 0] }) }] }}>
      <Row gap={12} style={{ backgroundColor: t.text, borderRadius: 20, padding: 8, paddingRight: 4 }}>
        <View style={{ width: 48, height: 48, borderRadius: 14, overflow: 'hidden' }}><FeedPhoto photo={saved.s.photos[0] ?? null} name={saved.s.name} width={48} height={48} still /></View>
        <View style={{ flex: 1 }}>
          <T cap={1.4} color={t.bg} style={{ fontSize: 15.5, lineHeight: 19, fontWeight: '800' }}>Saved</T>
          <T cap={1.4} color={t.bg} style={{ fontSize: 14, lineHeight: 18 }}>{saved.board.name}</T>
        </View>
        <Pressable onPress={onChange} accessibilityRole="button" accessibilityLabel="Choose a different board" style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: 14 }}><T cap={1.4} color={t.bg} style={{ fontSize: 15, fontWeight: '800', textDecorationLine: 'underline' }}>Change</T></Pressable>
      </Row>
    </Animated.View>
  );
}

function MemoryCard({ memory, w }: { memory: { trip: MemJourney; label: string }; w: number }) {
  const t = useTheme(), { trip } = memory;
  const segs = useMemo(() => { try { return (JSON.parse(trip.route ?? '[]') as string[]).map((e) => decodePolyline(e)).filter((l) => l.length > 1); } catch { return []; } }, [trip.route]);
  return (
    <Pressable onPress={() => router.push(`/journey/${trip.id}`)} accessibilityRole="button" accessibilityLabel={`${memory.label}: ${trip.title ?? 'your trip'}. Only you can see this`} style={({ pressed }) => [{ marginHorizontal: 8, marginBottom: 20, borderRadius: 22, backgroundColor: t.cardAlt, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 14 }, pressed && { opacity: 0.85 }]}>
      <RouteThumb segs={segs} size={Math.min(104, w * 0.27)} color={t.cta} />
      <View style={{ flex: 1, gap: 2 }}>
        <T style={{ fontWeight: '800' }} color={t.accentText}>{memory.label}</T>
        <T cap={1.4} style={{ fontFamily: BIG_FONT, fontSize: 21, lineHeight: 25 }}>{trip.title ?? 'You were out exploring'}</T>
        <T variant="small">{new Date(trip.started_at).toLocaleDateString(deviceLocale(), { day: 'numeric', month: 'long', year: 'numeric' })} · {fmtKm(trip.distance_m, 0)} · only you can see this</T>
      </View>
      <Ionicons name="chevron-forward" size={20} color={t.muted} />
    </Pressable>
  );
}

function End({ onTop, narrow }: { onTop: () => void; narrow?: boolean }) {
  return (
    <View style={{ paddingHorizontal: 26, paddingTop: 26, paddingBottom: 34, gap: 12, alignItems: 'center' }}>
      <T center cap={1.3} style={{ fontSize: 30, lineHeight: 34 }} variant="display">{narrow ? 'That’s all of these.' : 'You’re all caught up.\nThe next one’s outside.'}</T>
      <Button title="Find somewhere near me" icon="compass-outline" kind="secondary" onPress={() => router.push('/gem-nearby')} style={{ alignSelf: 'stretch' }} />
      <Button title="Back to the top" icon="arrow-up" kind="ghost" onPress={onTop} />
    </View>
  );
}

/** The Feed itself: keep scrolling, the next one is always peeking in. Lists only ever hold a few posts at once. */
export function ScrollFeed({ items, get, memory, on, stamps, today, known, bar, still, note, refreshing, onRefresh, narrow, remember }: {
  items: MixItem[]; get: (key: string) => Subject | undefined; memory: { trip: MemJourney; label: string } | null; on: CardDo; stamps: Stamp[]; /** how many of the first cards are today's post */ today: number; known: boolean; bar: (top: () => void) => ReactElement; still: boolean; note: ReactNode;
  refreshing: boolean; onRefresh: () => void; narrow?: boolean; remember: boolean;
}) {
  const t = useTheme();
  const clear = useTabClearance();
  const w = Math.min(useWindowDimensions().width, 640);
  const list = useRef<FlatList<MixItem>>(null);
  const top = useCallback(() => list.current?.scrollToOffset({ offset: 0, animated: !still }), [still]);

  // where you were: offered after the app has been closed, never jumped to
  const [back, setBack] = useState<number | null>(null);
  useEffect(() => { if (remember) kvGet<string | null>(AT, null).then((k) => { const i = k ? items.findIndex((x) => x.key === k) : -1; if (i > 2) { setBack(i); setTimeout(() => setBack(null), 9000); } }).catch(() => {}); }, []);
  const jump = (i: number) => list.current?.scrollToIndex({ index: i, animated: false, viewOffset: 8 });

  const live = useRef({ remember }); live.current = { remember };
  const seen = useRef(({ viewableItems }: { viewableItems: { item: MixItem }[] }) => {
    const it = viewableItems[0]?.item; if (!it) return;
    clearTimeout(saveAt); if (live.current.remember) saveAt = setTimeout(() => { kvSet(AT, it.key).catch(() => {}); }, 700);
  }).current;
  const render = useCallback(({ item, index }: { item: MixItem; index: number }) => {
    if (item.shape === 'done') return <Done more={items.length > index + 2} />;
    if (item.shape === 'stamps') return <Stamps items={stamps} still={still} />;
    if (item.shape === 'memory') return memory ? <MemoryCard memory={memory} w={w} /> : null;
    if (item.shape === 'end') return <End onTop={top} narrow={narrow} />;
    if (item.shape === 'near') {
      const xs = item.places.map(get).filter((x): x is Subject => !!x);
      return (
        <View style={{ paddingBottom: 24 }}>
          <T cap={1.4} style={{ paddingHorizontal: 16, paddingBottom: 4 }} variant="displaySm">Close to you</T>
          <FlatList horizontal data={xs} keyExtractor={(s) => s.key} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 14, paddingVertical: 8, gap: 10 }} initialNumToRender={3} windowSize={3} renderItem={({ item: s }) => <SmallCard s={s} {...inRow(s, w)} still={still} on={on} />} />
        </View>
      );
    }
    const s = get('post' in item ? item.post : (item as { place: string }).place);
    return s ? <FeedCard s={s} shape={item.shape} w={w} still={still} on={on} /> : null;
  }, [get, memory, w, still, on, top, narrow, stamps, items.length]);
  const pile = useMemo(() => items.slice(0, today).map((x) => get('post' in x ? x.post : (x as { place: string }).place)).filter((x): x is Subject => !!x), [items, today, get]);
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {bar(top)}
      <FlatList ref={list} testID="feed-list" data={items} keyExtractor={(x) => x.key} renderItem={render} style={{ flex: 1, width: w, alignSelf: 'center' }}
        contentContainerStyle={{ paddingBottom: clear }} showsVerticalScrollIndicator={false} ListHeaderComponent={pile.length ? <Pile cards={pile} still={still} known={known} /> : undefined}
        initialNumToRender={3} maxToRenderPerBatch={2} updateCellsBatchingPeriod={40} windowSize={5} removeClippedSubviews={Platform.OS === 'android'}
        viewabilityConfig={VIEW} onViewableItemsChanged={seen} onScrollToIndexFailed={(e) => { list.current?.scrollToOffset({ offset: e.averageItemLength * e.index, animated: false }); setTimeout(() => jump(e.index), 160); }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[t.primary]} tintColor={t.primary} progressBackgroundColor={t.card} />} />
      {back != null ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: clear + 8, alignItems: 'center' }}>
          <Pressable onPress={() => { jump(back); setBack(null); }} accessibilityRole="button" style={{ minHeight: 48, borderRadius: 24, paddingHorizontal: 20, backgroundColor: ON_PHOTO.ink, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name="arrow-down" size={18} color="#fff" /><T cap={1.4} color="#fff" style={{ fontSize: 15, fontWeight: '800' }}>Back to where you were</T>
          </Pressable>
        </View>
      ) : null}
      {note}
    </View>
  );
}
/** A row's photos are one height, each in its own shape. */
const inRow = (s: Subject, w: number) => { const r = shapeOf(s.photos[0]), h = Math.min(200, (w * 0.8) / r); return { w: Math.max(132, Math.round(h * r)), h: Math.round(Math.max(h, r < 0.66 ? 132 / r : 0)) }; };
const AT = 'feed:at', VIEW = { itemVisiblePercentThreshold: 55, minimumViewTime: 180 };
let saveAt: any = null;
