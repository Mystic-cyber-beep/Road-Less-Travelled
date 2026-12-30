import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { ReactElement, ReactNode, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, FlatList, Platform, Pressable, RefreshControl, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MixItem } from '../core/feedMix';
import { MemJourney } from '../core/memories';
import { decodePolyline } from '../core/geo';
import { kvGet, kvSet } from '../data/db';
import { GalleryPhoto } from '../services/placeGallery';
import { ON_PHOTO, deviceLocale, fmtKm, useTheme } from '../theme';
import { RouteThumb } from './art';
import { CardDo, FeedCard, Subject, Tile } from './FeedCard';
import { FeedPhoto } from './FeedPhoto';
import { useLightStatusBar, BrandMark } from './brand';
import { useTabClearance } from './tabBar';
import { Button, IconName, Row, T } from './ui';

// ——— the bar along the top ———
export function TopBar({ title, onTitle, children }: { title: string; onTitle?: () => void; children?: ReactNode }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  useLightStatusBar();
  return (
    <View style={{ backgroundColor: t.header, paddingTop: insets.top + 2, paddingLeft: 14, paddingRight: 4, minHeight: insets.top + 54, flexDirection: 'row', alignItems: 'center' }}>
      <Pressable onPress={onTitle} disabled={!onTitle} accessibilityRole="header" accessibilityLabel={title} accessibilityHint={onTitle ? 'Goes back to the top' : undefined} style={{ flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 9 }}>
        <BrandMark size={25} color={t.headerText} />
        <T cap={1.3} color={t.headerText} style={{ flexShrink: 1, fontFamily: 'Barlow_700Bold', fontSize: 25, lineHeight: 30, letterSpacing: -0.4 }}>{title}</T>
      </Pressable>
      {children}
    </View>
  );
}
export function BarIcon({ icon, label, onPress, on }: { icon: IconName; label: string; onPress: () => void; on?: boolean }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.6 }]}>
      <Ionicons name={icon} size={26} color={t.headerText} />
      {on ? <View style={{ position: 'absolute', right: 9, top: 10, width: 10, height: 10, borderRadius: 5, backgroundColor: t.cta, borderWidth: 1.5, borderColor: t.header }} /> : null}
    </Pressable>
  );
}

// ——— the round pictures ———
export interface Circle { key: string; label: string; a11y: string; face?: ReactElement; photo?: GalleryPhoto | null; fresh?: boolean; plus?: boolean; on: boolean; go: () => void }
export const Circles = memo(function Circles({ items, still }: { items: Circle[]; still: boolean }) {
  const t = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 10, paddingTop: 12, paddingBottom: 8 }}>
      {items.map((c) => (
        <Pressable key={c.key} onPress={c.go} accessibilityRole="button" accessibilityLabel={c.a11y} accessibilityState={{ selected: c.on }} style={({ pressed }) => [{ width: 82, alignItems: 'center', gap: 5 }, pressed && { opacity: 0.7 }]}>
          <View style={{ width: 72, height: 72, borderRadius: 36, borderWidth: c.on || c.fresh ? 3 : 1.5, borderColor: c.on ? t.text : c.fresh ? t.cta : t.border, alignItems: 'center', justifyContent: 'center' }}>
            {c.face ?? <View style={{ width: 60, height: 60, borderRadius: 30, overflow: 'hidden' }}><FeedPhoto photo={c.photo ?? null} name={c.label} width={60} height={60} still={still} /></View>}
            {c.plus ? <View style={{ position: 'absolute', right: -3, bottom: -2, width: 26, height: 26, borderRadius: 13, backgroundColor: t.cta, borderWidth: 2.5, borderColor: t.bg, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="add" size={17} color={t.ctaText} /></View> : null}
          </View>
          <T cap={1.35} center numberOfLines={2} style={{ fontSize: 12.5, lineHeight: 15, paddingHorizontal: 5, fontWeight: c.on || c.fresh ? '800' : '600' }}>{c.label}</T>
        </Pressable>
      ))}
    </ScrollView>
  );
});

// ——— saved, just now ———
export interface Saved { n: number; s: Subject; board: string }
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
          <T cap={1.4} color={t.bg} style={{ fontSize: 14, lineHeight: 18 }}>{saved.board}</T>
        </View>
        <Pressable onPress={onChange} accessibilityRole="button" accessibilityLabel="Choose a different board" style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: 14 }}><T cap={1.4} color={t.bg} style={{ fontSize: 15, fontWeight: '800', textDecorationLine: 'underline' }}>Change</T></Pressable>
      </Row>
    </Animated.View>
  );
}

function MemoryCard({ memory, w }: { memory: { trip: MemJourney; label: string }; w: number }) {
  const t = useTheme(), { trip } = memory;
  const segs = useMemo(() => { try { const l = trip.route ? decodePolyline(trip.route) : []; return l.length > 1 ? [l] : []; } catch { return []; } }, [trip.route]);
  return (
    <Pressable onPress={() => router.push(`/journey/${trip.id}`)} accessibilityRole="button" accessibilityLabel={`${memory.label}: ${trip.title ?? 'your trip'}. Only you can see this`} style={({ pressed }) => [{ marginHorizontal: 8, marginBottom: 20, borderRadius: 22, backgroundColor: t.cardAlt, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 14 }, pressed && { opacity: 0.85 }]}>
      <RouteThumb segs={segs} size={Math.min(104, w * 0.27)} color={t.cta} />
      <View style={{ flex: 1, gap: 2 }}>
        <T style={{ fontWeight: '800' }} color={t.accentText}>{memory.label}</T>
        <T cap={1.4} style={{ fontFamily: 'Barlow_700Bold', fontSize: 21, lineHeight: 25 }}>{trip.title ?? 'You were out exploring'}</T>
        <T variant="small">{new Date(trip.started_at).toLocaleDateString(deviceLocale(), { day: 'numeric', month: 'long', year: 'numeric' })} · {fmtKm(trip.distance_m, 0)} · only you can see this</T>
      </View>
      <Ionicons name="chevron-forward" size={20} color={t.muted} />
    </Pressable>
  );
}

function End({ onTop, narrow }: { onTop: () => void; narrow?: boolean }) {
  return (
    <View style={{ paddingHorizontal: 26, paddingTop: 26, paddingBottom: 34, gap: 12, alignItems: 'center' }}>
      <T center cap={1.3} style={{ fontFamily: 'Barlow_700Bold', fontSize: 30, lineHeight: 34, letterSpacing: -0.4 }}>{narrow ? 'That’s all of these.' : 'You’re all caught up.\nThe next one’s outside.'}</T>
      <Button title="Find somewhere near me" icon="compass-outline" kind="cta" onPress={() => router.push('/gem-nearby')} style={{ alignSelf: 'stretch' }} />
      <Button title="Back to the top" icon="arrow-up" kind="ghost" onPress={onTop} />
    </View>
  );
}

/** The Feed itself: keep scrolling, the next one is always peeking in. Lists only ever hold a few posts at once. */
export function ScrollFeed({ items, get, memory, on, circles, bar, still, note, refreshing, onRefresh, onSeen, narrow, remember }: {
  items: MixItem[]; get: (key: string) => Subject | undefined; memory: { trip: MemJourney; label: string } | null; on: CardDo; circles: Circle[]; bar: (top: () => void) => ReactElement; still: boolean; note: ReactNode;
  refreshing: boolean; onRefresh: () => void; onSeen: (s: Subject) => void; narrow?: boolean; remember: boolean;
}) {
  const t = useTheme();
  const clear = useTabClearance();
  const w = Math.min(useWindowDimensions().width, 640);
  const list = useRef<FlatList<MixItem>>(null);
  const [active, setActive] = useState<string | null>(null);
  const top = useCallback(() => list.current?.scrollToOffset({ offset: 0, animated: !still }), [still]);

  // where you were: offered after the app has been closed, never jumped to
  const [back, setBack] = useState<number | null>(null);
  useEffect(() => { if (remember) kvGet<string | null>(AT, null).then((k) => { const i = k ? items.findIndex((x) => x.key === k) : -1; if (i > 2) { setBack(i); setTimeout(() => setBack(null), 9000); } }).catch(() => {}); }, []);
  const jump = (i: number) => list.current?.scrollToIndex({ index: i, animated: false, viewOffset: 8 });

  const live = useRef({ get, onSeen, remember }); live.current = { get, onSeen, remember };
  const seen = useRef(({ viewableItems }: { viewableItems: { item: MixItem }[] }) => {
    const it = viewableItems[0]?.item; if (!it) return;
    setActive(it.key);
    for (const { item } of viewableItems) if ('post' in item) { const s = live.current.get(item.post); if (s) live.current.onSeen(s); }
    clearTimeout(saveAt); if (live.current.remember) saveAt = setTimeout(() => { kvSet(AT, it.key).catch(() => {}); }, 700);
  }).current;
  const render = useCallback(({ item, index }: { item: MixItem; index: number }) => {
    if (item.shape === 'memory') return memory ? <MemoryCard memory={memory} w={w} /> : null;
    if (item.shape === 'end') return <End onTop={top} narrow={narrow} />;
    if (item.shape === 'near' || item.shape === 'pair') {
      const xs = item.places.map(get).filter((x): x is Subject => !!x);
      if (item.shape === 'pair') { const c = (w - 24) / 2; return <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 8, paddingBottom: 26 }}>{xs.map((s) => <Tile key={s.key} s={s} w={c} h={Math.round(c * 1.36)} still={still} on={on} credit />)}</View>; }
      return (
        <View style={{ paddingBottom: 24 }}>
          <T cap={1.4} style={{ fontFamily: 'Barlow_700Bold', fontSize: 21, lineHeight: 26, paddingHorizontal: 14, paddingBottom: 9 }}>Near you today</T>
          <FlatList horizontal data={xs} keyExtractor={(s) => s.key} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 8, gap: 8 }} initialNumToRender={3} windowSize={3} renderItem={({ item: s }) => <Tile s={s} w={156} h={204} still={still} on={on} credit />} />
        </View>
      );
    }
    const s = get('post' in item ? item.post : (item as { place: string }).place);
    return s ? <FeedCard s={s} shape={item.shape} w={w} active={active === item.key} still={still} on={on} tall={index % 5 === 0} /> : null;
  }, [get, memory, w, active, still, on, top, narrow]);
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {bar(top)}
      <FlatList ref={list} testID="feed-list" data={items} keyExtractor={(x) => x.key} renderItem={render} extraData={active} style={{ flex: 1, width: w, alignSelf: 'center' }}
        contentContainerStyle={{ paddingBottom: clear }} showsVerticalScrollIndicator={false} ListHeaderComponent={<Circles items={circles} still={still} />}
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
const AT = 'feed:at', VIEW = { itemVisiblePercentThreshold: 55, minimumViewTime: 180 };
let saveAt: any = null;
