import { newRoadWords } from '../core/newRoad';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Patch, RouteThumb, SceneArt } from '../components/art';
import { BigStats, ScreenHeader, FooterShield, StatusShield } from '../components/brand';
import { EmptyState } from '../components/EmptyState';
import { SHOW } from '../config/release';
import { forSale } from '../services/wanderer';
import { Card, Chip, Row, SquareButton, T } from '../components/ui';
import { LonLat, decodePolyline } from '../core/geo';
import { MonthMemory, monthArt } from '../core/memories';
import { patchOf } from '../core/passport';
import { PURPOSES } from '../core/purpose';
import { WALK_COLOR } from '../core/walk';
import { usePhotoUri, useMemories } from '../services/memories';
import { openLiveMap } from '../services/placeActions';
import { usePanelTheme } from '../components/nightPanels';
import { deviceLocale, fmtKm, radius } from '../theme';
import { fmtCount } from '../core/units';

/** Memories: your exploring, month by month, with trip photos, places and patches. */
export default function Memories() {
  const t = usePanelTheme();
  const insets = useSafeAreaInsets();
  const all = useMemories();
  // a month with only stamps in it, like the first of January, has nothing to look back at: they are in the passport
  const months = useMemo(() => all && all.filter((m) => m.drives.length + m.walks.length + m.places.length + m.photos.length > 0), [all]);
  const years = useMemo(() => [...new Set((months ?? []).map((m) => m.year))], [months]);
  const [year, setYear] = useState<number | null>(null);
  const y = year ?? years[0] ?? new Date().getFullYear();
  const shown = (months ?? []).filter((m) => m.year === y);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}>
      <ScreenHeader plain eyebrow="Your story so far" title="Memories" seed={41}
        right={<SquareButton icon="close" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.dismissTo('/'))} />}>
        {years.length > 1 ? (
          <Row gap={8} style={{ marginTop: 12, flexWrap: 'wrap' }}>
            {years.map((yy) => <Chip key={yy} label={String(yy)} selected={yy === y} onPress={() => setYear(yy)} />)}
          </Row>
        ) : null}
      </ScreenHeader>

      {months && !months.length ? (
        <EmptyState style={{ margin: 16 }} title="One day you’ll look back at this" text="Every trip, walk, photo and place you save is kept here, month by month. Your first one can be very small." action="Take a little walk" onPress={openLiveMap} />
      ) : null}

      {shown.length ? (
        <Pressable onPress={() => router.push({ pathname: '/recap', params: { year: String(y) } })} accessibilityRole="button" accessibilityLabel={`Your ${y} recap`}
          style={({ pressed }) => [{ margin: 16, marginBottom: 4, borderRadius: 22, overflow: 'hidden', backgroundColor: t.header }, pressed && { opacity: 0.9 }]}>
          <SceneArt motif="horizon" palette="gold" width={400} height={110} crop />
          <Row style={{ padding: 16, justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              {forSale() ? <Row gap={8}><T style={{ color: t.headerMuted, fontSize: 11, fontWeight: '800', letterSpacing: 1.4 }}>WANDERER</T></Row> : null}
              <T style={{ color: t.headerText, fontFamily: 'Barlow_700Bold', fontSize: 22 }}>Your {y} recap</T>
              <T style={{ color: t.headerMuted, fontSize: 13 }}>The year’s roads, places and stamps as a story</T>
            </View>
            <Ionicons name="play-circle" size={40} color={t.headerText} />
          </Row>
        </Pressable>
      ) : null}

      {shown.map((m) => <MonthCard key={m.key} m={m} />)}
    </ScrollView>
    <StatusShield plain />
    <FooterShield />
    </View>
  );
}

function MonthCard({ m }: { m: MonthMemory }) {
  const t = usePanelTheme();
  const { width } = useWindowDimensions();
  const art = monthArt(m.month);
  const name = new Date(m.year, m.month, 1).toLocaleDateString(deviceLocale(), { month: 'long', year: 'numeric' });
  return (
    <Card style={{ marginHorizontal: 16, marginTop: 16, padding: 0, overflow: 'hidden' }}>
      <View>
        <SceneArt motif={art.motif} palette={art.palette} width={width - 32} height={96} crop />
        <View style={{ position: 'absolute', left: 16, bottom: 10 }}>
          {SHOW.today ? <Pressable onPress={() => router.push({ pathname: '/life', params: { period: 'month', at: String(new Date(m.year, m.month, 1).getTime()) } })} accessibilityRole="button" accessibilityLabel={`${name} on the map`} hitSlop={{ top: 12, bottom: 10, right: 20 }} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 }}><Ionicons name="map" size={14} color="#F2C46D" /><T style={{ color: '#fff', fontSize: 13, fontWeight: '800', textShadowColor: '#0008', textShadowRadius: 6 }}>See the map</T></Pressable> : null}
          <T style={{ color: '#fff', fontFamily: 'BarlowCondensed_700Bold', fontSize: 24, textShadowColor: '#0008', textShadowRadius: 6 }}>{name}</T>
        </View>
        <Pressable onPress={() => router.push({ pathname: '/recap', params: { month: m.key } })} accessibilityRole="button" accessibilityLabel={`${name} recap`}
          style={{ position: 'absolute', right: 12, top: 12, backgroundColor: '#0007', borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5, flexDirection: 'row', gap: 4, alignItems: 'center' }}>
          <Ionicons name="sparkles" size={13} color="#F2C46D" />
          <T style={{ color: '#fff', fontSize: 12, fontWeight: '800' }}>Recap</T>
        </Pressable>
      </View>
      <View style={{ padding: 14, gap: 12 }}>
        <BigStats gap={10} items={[
          { value: newRoadWords(m.newM), label: 'new road', color: t.primary },
          { value: fmtCount(m.drives.length), label: m.drives.length === 1 ? 'drive' : 'drives' },
          m.walks.length ? { value: fmtKm(m.walkedM, 1), label: 'walked', color: WALK_COLOR } : { value: fmtCount(m.towns.length), label: 'places passed' },
        ]} />
        {m.photos.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {m.photos.slice(0, 12).map((p, i) => (
              <Pressable key={p.uri + i} onPress={() => p.journeyId ? router.push(`/journey/${p.journeyId}`) : p.placeId ? router.push(`/discovery/${p.placeId}`) : undefined}>
                <MemPhoto uri={p.uri} />
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
        {[...m.drives, ...m.walks].sort((a, b) => b.started_at - a.started_at).slice(0, 4).map((j) => {
          let segs: LonLat[][] = [];
          try { segs = j.route ? (JSON.parse(j.route) as string[]).map((e) => decodePolyline(e)) : []; } catch {}
          const color = j.activity === 'walk' ? WALK_COLOR : PURPOSES[(j.purpose as any) in PURPOSES ? (j.purpose as keyof typeof PURPOSES) : 'adventure'].color;
          return (
            <Pressable key={j.id} onPress={() => router.push(`/journey/${j.id}`)} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              {segs.length ? <RouteThumb segs={segs} color={color} size={46} seed={j.started_at % 31} /> : <View style={{ width: 46, height: 46, borderRadius: 12, backgroundColor: t.cardAlt, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={j.activity === 'walk' ? 'walk' : 'car-sport'} size={24} color={color} /></View>}
              <View style={{ flex: 1 }}>
                <T numberOfLines={1} style={{ fontWeight: '700' }}>{j.title ?? (j.activity === 'walk' ? 'Walk' : 'Drive')}</T>
                <T variant="small" numberOfLines={1}>{new Date(j.started_at).toLocaleDateString(deviceLocale(), { weekday: 'short', day: 'numeric' })} · {fmtKm(j.distance_m)}{j.note ? ` · “${j.note}”` : ''}</T>
              </View>
            </Pressable>
          );
        })}
        {m.drives.length + m.walks.length > 4 ? <Pressable onPress={() => router.dismissTo('/journeys')} accessibilityRole="button" style={{ minHeight: 48, justifyContent: 'center' }}><T color={t.primary} style={{ fontWeight: '800' }}>and {m.drives.length + m.walks.length - 4} more in Journeys</T></Pressable> : null}
        {m.places.length ? (
          <Row gap={6} style={{ flexWrap: 'wrap' }}>
            <Ionicons name="location" size={14} color={t.muted} />
            <T variant="small" style={{ flex: 1 }}>Places: {m.places.map((p) => p.title).join(', ')}</T>
          </Row>
        ) : null}
        {m.patches.length ? (
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            {m.patches.slice(0, 6).map((id) => {
              const p = patchOf(id);
              return p ? <Patch key={id} motif={p.motif} palette={p.palette} shape={p.shape} size={38} /> : null;
            })}
            <T variant="small" style={{ flex: 1 }}>{m.patches.length} stamp{m.patches.length === 1 ? '' : 's'} collected</T>
          </Row>
        ) : null}
      </View>
    </Card>
  );
}

function MemPhoto({ uri }: { uri: string }) {
  const t = usePanelTheme();
  const u = usePhotoUri(uri);
  return u ? <Image source={{ uri: u }} style={{ width: 86, height: 86, borderRadius: radius.md, backgroundColor: t.cardAlt }} />
    : <View style={{ width: 86, height: 86, borderRadius: radius.md, backgroundColor: t.cardAlt }} />;
}
