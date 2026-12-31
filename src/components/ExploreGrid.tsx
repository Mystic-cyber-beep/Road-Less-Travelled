import { Ionicons } from '@expo/vector-icons';
import React, { ReactNode, useMemo, useState } from 'react';
import { FlatList, Modal, Platform, Pressable, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { gridRows } from '../core/feedMix';
import { haversine } from '../core/geo';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { CardDo, FeedCard, SmallCard, Subject, Tile } from './FeedCard';
import { shapeOf, sideBySide } from '../services/feedShape';
import { BarIcon, TopBar } from './ScrollFeed';
import { useTabClearance } from './tabBar';
import { T } from './ui';
import { CloseWithPage } from './CloseWithPage';

type Only = 'all' | 'near' | 'liked' | 'saved';
const ONLY: { id: Only; label: string }[] = [{ id: 'all', label: 'Everywhere' }, { id: 'near', label: 'Near me' }, { id: 'liked', label: 'Liked' }, { id: 'saved', label: 'Saved' }];
const gap = 3;

/** A wall of real places. Tap one to see it properly; type to find one. */
export function ExploreGrid({ all, find, on, still, note, onClose }: { all: Subject[]; find: (q: string) => Subject[]; on: CardDo; still: boolean; note: ReactNode; onClose: () => void }) {
  const t = useTheme();
  const clear = useTabClearance();
  const width = Math.min(useWindowDimensions().width, 760);
  const [q, setQ] = useState('');
  const [only, setOnly] = useState<Only>('all');
  const rows = useMemo(() => {
    let xs = q.trim().length > 1 ? find(q.trim()) : all;
    if (only === 'near') xs = xs.filter((s) => s.m != null && s.m < 80_000).sort((a, b) => a.m! - b.m!);
    if (only === 'liked') xs = xs.filter((s) => s.liked);
    if (only === 'saved') xs = xs.filter((s) => s.pinned);
    return gridRows(xs.filter((s) => s.photos.length).map((s) => ({ ...s, id: s.key })));
  }, [q, only, all, find]);
  const c = (width - gap * 2) / 3;
  const cell = (s: Subject, k: 1 | 2) => { const z = k === 1 ? c : c * 2 + gap; return <Tile key={s.key} s={s} w={z} h={k === 1 ? c * 1.18 : c * 2.36 + gap} still={still} on={on} />; };
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TopBar title="Explore"><BarIcon icon="close" label="Close Explore" onPress={onClose} /></TopBar>
      <FlatList data={rows} keyExtractor={(r) => r.key} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" style={{ width, alignSelf: 'center' }} contentContainerStyle={{ gap, paddingBottom: clear }} initialNumToRender={5} windowSize={5} maxToRenderPerBatch={3} removeClippedSubviews={Platform.OS === 'android'}
        ListHeaderComponent={
          <View style={{ paddingTop: 12, paddingBottom: 10, gap: 10 }}>
            <View style={{ marginHorizontal: 12, minHeight: 50, borderRadius: 25, backgroundColor: t.card, borderWidth: 1.5, borderColor: t.border, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 9 }}>
              <Ionicons name="search" size={20} color={t.muted} />
              <TextInput value={q} onChangeText={setQ} placeholder="Waterfall, jetty, Adelaide Hills" placeholderTextColor={t.muted} accessibilityLabel="Find a place" returnKeyType="search" autoCorrect={false} maxFontSizeMultiplier={1.5} style={{ flex: 1, minHeight: 48, fontSize: 16.5, color: t.text }} />
              {q ? <Pressable onPress={() => setQ('')} accessibilityRole="button" accessibilityLabel="Clear" hitSlop={12}><Ionicons name="close-circle" size={21} color={t.muted} /></Pressable> : null}
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12, gap: 8 }}>
              {ONLY.map((o) => <Pressable key={o.id} onPress={() => setOnly(o.id)} accessibilityRole="button" accessibilityState={{ selected: only === o.id }} style={{ minHeight: 48, justifyContent: 'center' }}><View style={{ minHeight: 38, borderRadius: 20, paddingHorizontal: 16, justifyContent: 'center', backgroundColor: only === o.id ? t.primary : t.cardAlt }}><T cap={1.4} color={only === o.id ? t.primaryText : t.text} style={{ fontSize: 15, lineHeight: 19, fontWeight: '800' }}>{o.label}</T></View></Pressable>)}
            </ScrollView>
            <T variant="small" color={t.muted} style={{ paddingHorizontal: 16 }}>Tap a photo to see who took it.</T>
          </View>
        }
        ListEmptyComponent={<T center color={t.muted} style={{ padding: 36, fontSize: 16 }}>{q.trim().length > 1 ? 'Nothing with that name and a photo yet.' : only === 'liked' ? 'Double-tap a photo to like it.' : only === 'saved' ? 'Tap the bookmark on a place to keep it.' : 'Turn on location to see what’s close.'}</T>}
        renderItem={({ item: r }) => (
          <View style={{ flexDirection: 'row', gap }}>
            {r.kind === 'three' ? r.cells.map((s) => cell(s, 1)) : r.kind === 'left' ? <>{cell(r.cells[0], 2)}<View style={{ gap }}>{cell(r.cells[1], 1)}{cell(r.cells[2], 1)}</View></> : <><View style={{ gap }}>{cell(r.cells[1], 1)}{cell(r.cells[2], 1)}</View>{cell(r.cells[0], 2)}</>}
          </View>
        )} />
      {note}
    </View>
  );
}

/** One place, opened from a small picture, with others close to it underneath. */
export function OnePlace({ s, all, on, still, note, onClose }: { s: Subject; all: Subject[]; on: CardDo; still: boolean; note: ReactNode; onClose: () => void }) {
  const t = useTheme();
  const w = Math.min(useWindowDimensions().width, 640), insets = useSafeAreaInsets();
  const at = s.pin.kind === 'route' ? null : s.pin.place.lonlat;
  const near = useMemo(() => (at ? all.filter((x) => x.key !== s.key && x.placeId !== s.placeId && x.photos.length && !x.shut && x.pin.kind !== 'route').map((x) => ({ x, d: haversine(at, (x.pin as any).place.lonlat) })).filter((y) => y.d < 120_000).sort((a, b) => a.d - b.d).map((y) => y.x).filter((x, i, xs) => x.photos[0].key !== s.photos[0]?.key && xs.findIndex((y) => y.photos[0].key === x.photos[0].key) === i /* never the same photo twice */).slice(0, 6) : []), [s.key, all]);
  return (
    <Modal visible animationType={still ? 'none' : 'slide'} onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <CloseWithPage onClose={onClose} />
      {/* it ends above the phone's own buttons, so the last row is never half under them */}
      <View style={{ flex: 1, backgroundColor: t.bg, paddingBottom: insets.bottom }}>
        <TopBar title={s.name}><BarIcon icon="close" label="Close" onPress={onClose} /></TopBar>
        <ScrollView key={s.key} style={{ width: w, alignSelf: 'center' }} contentContainerStyle={{ paddingTop: 6, paddingBottom: note ? 130 : 24 }}>
          <FeedCard s={s} shape={s.photos.length > 2 ? 'set' : s.photos.length ? 'photo' : 'words'} w={w} still={still} on={on} alone />
          {near.length ? <T cap={1.4} variant="displaySm" style={{ paddingHorizontal: 16, paddingBottom: 10, paddingTop: 6 }}>{s.shut ? 'Open, and close to here' : 'Close to here'}</T> : null}
          {pairs(near).map((two) => { const size = two.length > 1 ? sideBySide(two[0], two[1], w - 8) : [{ w: Math.round(w / 2), h: Math.round(w / 2 / shapeOf(two[0].photos[0])) }]; return <View key={two[0].key} style={{ flexDirection: 'row', gap: 3, paddingHorizontal: 4, paddingBottom: 12 }}>{two.map((x, i) => <SmallCard key={x.key} s={x} {...size[i]} still={still} on={on} />)}</View>; })}
        </ScrollView>
        {note}
      </View>
    </Modal>
  );
}
const pairs = <X,>(xs: X[]) => xs.reduce<X[][]>((a, x, i) => (i % 2 ? a[a.length - 1].push(x) : a.push([x]), a), []);
