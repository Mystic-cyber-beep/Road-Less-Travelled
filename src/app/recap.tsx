import { newRoadWords } from '../core/newRoad';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, Share, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Patch, RouteThumb, SceneArt, Topo } from '../components/art';
import { useStatusBar } from '../components/brand';
import { EmptyState } from '../components/EmptyState';
import { WandererGate } from '../components/WandererGate';
import { T } from '../components/ui';
import { ACHIEVEMENTS } from '../core/achievements';
import { decodePolyline, LonLat } from '../core/geo';
import { MonthMemory, monthArt, yearRecap } from '../core/memories';
import { patchOf } from '../core/passport';
import { PURPOSE_ORDER, PURPOSES, purposesShown } from '../core/purpose';
import { usePhotoUri, useMemories } from '../services/memories';
import { openLiveMap } from '../services/placeActions';
import { useApp } from '../state/store';
import { deviceLocale, fmtKm } from '../theme';
import { fmtCount } from '../core/units';

const INK = '#FFF8EA';
const GOLD = '#F2C46D';

/** A year (or month) of exploring as a story of illustrated pages. Wanderer preview. */
export default function Recap() {
  const params = useLocalSearchParams<{ year?: string; month?: string }>();
  const insets = useSafeAreaInsets();
  useStatusBar('light', 'light'); // dark green to both edges, in every theme
  return (
    <View style={{ flex: 1, backgroundColor: '#14241C', paddingTop: insets.top }}>
      <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Close recap" hitSlop={10}
        style={{ position: 'absolute', zIndex: 5, top: insets.top + 10, right: 16, width: 48, height: 48, borderRadius: 24, backgroundColor: '#000A', alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="close" size={22} color="#fff" />
      </Pressable>
      <WandererGate title="Your story, told back to you" text="Monthly and yearly recaps turn your roads, places, walks and stamps into a story you can share.">
        <Story year={params.year ? Number(params.year) : undefined} month={params.month} />
      </WandererGate>
    </View>
  );
}

function Story({ year, month }: { year?: number; month?: string }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const months = useMemories();
  const me = useApp((s) => s.me);
  const [page, setPage] = useState(0);
  const sel: MonthMemory[] = useMemo(() => (months ?? []).filter((m) => (month ? m.key === month : m.year === year)), [months, year, month]);
  const r = useMemo(() => (sel.length ? { ...yearRecap(sel, sel[0].year) } : null), [sel]);
  if (!months) return null;
  if (!r) return (
    <View style={{ padding: 16, paddingTop: 68 }}>
      <EmptyState title="This story hasn’t started yet" text="Every trip, walk, photo and place you save goes into it. Even once around the block counts." action="Open my map" onPress={openLiveMap} />
    </View>
  );
  const label = month ? new Date(sel[0].year, sel[0].month, 1).toLocaleDateString(deviceLocale(), { month: 'long', year: 'numeric' }) : String(year);
  const art = month ? monthArt(sel[0].month) : { motif: 'horizon' as const, palette: 'gold' as const };
  const pageH = height - insets.top - insets.bottom - 40;
  const photos = sel.flatMap((m) => m.photos).slice(0, 6);
  const best = r.best;
  let bestSegs: LonLat[][] = [];
  try { bestSegs = best?.route ? (JSON.parse(best.route) as string[]).map((e) => decodePolyline(e)) : []; } catch {}
  const totalPurpose = PURPOSE_ORDER.reduce((s, k) => s + r.purposeM[k], 0) || 1;
  const patchName = (id: string) => ACHIEVEMENTS.find((a) => a.id === id)?.title ?? id;

  const pages: React.ReactNode[] = [
    <Page key="cover" w={width} h={pageH} seed={3}>
      <SceneArt motif={art.motif} palette={art.palette} width={width - 48} height={(width - 48) * 0.75} style={{ borderRadius: 24, overflow: 'hidden' }} crop />
      <T style={{ color: GOLD, fontSize: 13, fontWeight: '800', letterSpacing: 2, marginTop: 24 }}>{(me.name || 'YOUR').toUpperCase()}’S RECAP</T>
      <T style={{ color: INK, fontFamily: 'BarlowCondensed_700Bold', fontSize: 44, lineHeight: 50 }}>{label}</T>
      <T style={{ color: INK + 'cc', fontSize: 17 }}>The roads you found, the places you stopped, the stamps you collected.</T>
    </Page>,
    <Page key="road" w={width} h={pageH} seed={7}>
      <T style={{ color: GOLD, fontSize: 13, fontWeight: '800', letterSpacing: 2 }}>NEW ROAD</T>
      <T style={{ color: INK, fontFamily: 'BarlowCondensed_700Bold', fontSize: 64 }}>{newRoadWords(r.newM)}</T>
      <T style={{ color: INK + 'dd', fontSize: 18 }}>of road you had never driven, out of {fmtKm(r.drivenM, 0)} in {r.drives} drive{r.drives === 1 ? '' : 's'}.</T>
      {r.towns.length ? <T style={{ color: INK + 'cc', fontSize: 16, marginTop: 18 }}>You passed through {r.towns.length} place{r.towns.length === 1 ? '' : 's'}: {r.towns.slice(0, 8).join(', ')}{r.towns.length > 8 ? '…' : ''}</T> : null}
    </Page>,
    <Page key="mix" w={width} h={pageH} seed={11}>
      <T style={{ color: GOLD, fontSize: 13, fontWeight: '800', letterSpacing: 2 }}>WHY YOU DROVE</T>
      <T style={{ color: INK, fontFamily: 'BarlowCondensed_700Bold', fontSize: 40, lineHeight: 46 }}>{Math.round((r.purposeM.adventure / totalPurpose) * 100)}% adventure</T>
      <View style={{ flexDirection: 'row', height: 18, borderRadius: 9, overflow: 'hidden', marginVertical: 18 }}>
        {PURPOSE_ORDER.map((k) => <View key={k} style={{ flex: r.purposeM[k] || 0.0001, backgroundColor: PURPOSES[k].color }} />)}
      </View>
      {purposesShown((k) => r.purposeM[k] > 0).map((k) => (
        <T key={k} style={{ color: INK + 'dd', fontSize: 16 }}>● {PURPOSES[k].label}: {fmtKm(r.purposeM[k], 0)}</T>
      ))}
      {r.walks ? <T style={{ color: '#9FE0C8', fontSize: 16, marginTop: 14 }}>Plus {r.walks} walk{r.walks === 1 ? '' : 's'}: {fmtKm(r.walkedM, 1)} on foot.</T> : null}
    </Page>,
    ...(best && bestSegs.length ? [
      <Page key="best" w={width} h={pageH} seed={17}>
        <T style={{ color: GOLD, fontSize: 13, fontWeight: '800', letterSpacing: 2 }}>THE BIG ONE</T>
        <RouteThumb segs={bestSegs} color={GOLD} size={width - 120} seed={5} style={{ alignSelf: 'center', marginVertical: 16 }} />
        <T style={{ color: INK, fontFamily: 'BarlowCondensed_700Bold', fontSize: 28 }}>{best.title ?? 'Your longest drive'}</T>
        <T style={{ color: INK + 'cc', fontSize: 16 }}>{fmtKm(best.distance_m)} · {new Date(best.started_at).toLocaleDateString(deviceLocale(), { day: 'numeric', month: 'long' })}</T>
      </Page>,
    ] : []),
    ...(photos.length ? [
      <Page key="photos" w={width} h={pageH} seed={23}>
        <T style={{ color: GOLD, fontSize: 13, fontWeight: '800', letterSpacing: 2 }}>MOMENTS</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
          {photos.map((p, i) => <StoryPhoto key={p.uri + i} uri={p.uri} size={(width - 64) / 2} />)}
        </View>
        <T style={{ color: INK + 'cc', fontSize: 15, marginTop: 12 }}>{r.photos} photo{r.photos === 1 ? '' : 's'} and {r.places} place{r.places === 1 ? '' : 's'} saved.</T>
      </Page>,
    ] : []),
    <Page key="patches" w={width} h={pageH} seed={29}>
      <T style={{ color: GOLD, fontSize: 13, fontWeight: '800', letterSpacing: 2 }}>STAMPS COLLECTED</T>
      <T style={{ color: INK, fontFamily: 'BarlowCondensed_700Bold', fontSize: 52 }}>{r.patches.length}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 8 }}>
        {r.patches.slice(0, 9).map((id) => {
          const p = patchOf(id);
          return (
            <View key={id} style={{ width: (width - 76) / 3, alignItems: 'center', gap: 4 }}>
              <Patch motif={p.motif} palette={p.palette} shape={p.shape} size={74} />
              <T style={{ color: INK, fontSize: 12, fontWeight: '700', textAlign: 'center' }} numberOfLines={2}>{patchName(id)}</T>
            </View>
          );
        })}
      </View>
      {!r.patches.length ? <T style={{ color: INK + 'cc', fontSize: 16 }}>None this time. The Passport shows which are closest.</T> : null}
    </Page>,
    <Page key="end" w={width} h={pageH} seed={31}>
      <Patch motif="compass" palette="gold" shape="hex" size={140} />
      <T style={{ color: INK, fontFamily: 'BarlowCondensed_700Bold', fontSize: 34, marginTop: 18 }}>Adventure is closer than you think.</T>
      <T style={{ color: INK + 'cc', fontSize: 16, marginTop: 6 }}>Where to next?</T>
      <Pressable accessibilityRole="button" onPress={() => Share.share({ message:
        `My ${label} on Road Less Travelled: ${newRoadWords(r.newM)} of new road, ${fmtCount(r.drives)} drives${r.walks ? `, ${fmtCount(r.walks)} walks` : ''}, ${r.places} places saved and ${r.patches.length} stamps collected.` })}
        style={{ marginTop: 24, backgroundColor: GOLD, borderRadius: 26, paddingVertical: 14, paddingHorizontal: 22, flexDirection: 'row', gap: 8, alignItems: 'center', alignSelf: 'flex-start' }}>
        <Ionicons name="share-outline" size={20} color="#1F3B2E" />
        <T style={{ color: '#1F3B2E', fontWeight: '800', fontSize: 16 }}>Share a summary</T>
      </Pressable>
      <T style={{ color: INK + '99', fontSize: 12, marginTop: 10 }}>Shares the numbers only: no map, routes or places.</T>
    </Page>,
  ];

  return (
    <View style={{ flex: 1 }}>
      <Row2 n={pages.length} i={page} />
      <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}>
        {pages}
      </ScrollView>
    </View>
  );
}

function Row2({ n, i }: { n: number; i: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 4, paddingHorizontal: 16, paddingTop: 12, paddingRight: 70 }}>
      {Array.from({ length: n }, (_, k) => <View key={k} style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: k <= i ? GOLD : '#ffffff33' }} />)}
    </View>
  );
}

function Page({ w, h, seed, children }: { w: number; h: number; seed: number; children: React.ReactNode }) {
  return (
    <View style={{ width: w, height: h, padding: 24, paddingTop: 28, overflow: 'hidden' }}>
      <Topo width={w} height={h} seed={seed} color="#7FA88F" opacity={0.18} />
      {children}
    </View>
  );
}

function StoryPhoto({ uri, size }: { uri: string; size: number }) {
  const u = usePhotoUri(uri);
  return u ? <Image source={{ uri: u }} style={{ width: size, height: size, borderRadius: 16 }} /> : <View style={{ width: size, height: size, borderRadius: 16, backgroundColor: '#ffffff22' }} />;
}

