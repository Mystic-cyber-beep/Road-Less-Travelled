import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { SceneArt } from '../components/art';
import { PLACE_ART } from '../components/artMap';
import { StatusTag } from '../components/brand';
import { WandererGate } from '../components/WandererGate';
import { Button, Card, Row, T } from '../components/ui';
import { MOODS, Mood, Plan, TIME_BUDGETS, TimeBudget } from '../core/planner';
import { PLACE_KINDS, placeLabel } from '../core/places';
import { directionsTo, savePlaceForLater } from '../services/placeActions';
import { planAdventures } from '../services/planner';
import { store } from '../state/store';
import { fmtKm, radius, useTheme } from '../theme';

export default function PlanScreen() {
  return (
    <WandererGate title="Adventure Planner" text="Tell it how long you have and what you feel like. It finds real places at the right distance and favours areas you’ve never explored.">
      <Planner />
    </WandererGate>
  );
}

function Planner() {
  const t = useTheme();
  const [budget, setBudget] = useState<TimeBudget>('half');
  const [mood, setMood] = useState<Mood>('any');
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<{ plans: Plan[]; exact: boolean; offline: boolean; searched: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const again = useRef(0);
  const scroll = useRef<any>(null);

  const run = async (shuffle = false) => {
    if (shuffle) again.current++;
    setBusy('Starting…'); setError(null);
    try {
      const r = await planAdventures(budget, mood, setBusy, again.current);
      setResult(r);
      setTimeout(() => scroll.current?.scrollTo({ y: 520, animated: true }), 200);
    } catch (e: any) {
      setError(String(e?.message ?? e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <ScrollView ref={scroll} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}>
      <View style={{ gap: 4 }}>
        <Row gap={8}><T variant="eyebrow">Wanderer</T><StatusTag kind="preview" /></Row>
        <T variant="display">How long have you got?</T>
      </View>
      <View style={{ gap: 8 }}>
        {(Object.keys(TIME_BUDGETS) as TimeBudget[]).map((k) => {
          const b = TIME_BUDGETS[k]; const on = budget === k;
          return (
            <Pressable key={k} onPress={() => setBudget(k)} accessibilityState={{ selected: on }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.md, backgroundColor: on ? t.primary : t.card, borderWidth: 1, borderColor: on ? t.primary : t.border }}>
              <Ionicons name={k === 'short' ? 'time-outline' : k === 'half' ? 'partly-sunny-outline' : 'sunny-outline'} size={22} color={on ? '#fff' : t.primary} />
              <View style={{ flex: 1 }}>
                <T style={{ fontWeight: '800', color: on ? '#fff' : t.text }}>{b.label}</T>
                <T variant="small" color={on ? '#ffffffcc' : t.muted}>{b.detail}</T>
              </View>
              {on ? <Ionicons name="checkmark-circle" size={22} color="#fff" /> : null}
            </Pressable>
          );
        })}
      </View>
      <T variant="displaySm" style={{ marginTop: 6 }}>What do you feel like?</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {(Object.keys(MOODS) as Mood[]).map((k) => {
          const m = MOODS[k]; const on = mood === k;
          return (
            <Pressable key={k} onPress={() => setMood(k)} accessibilityState={{ selected: on }}
              style={{ width: '31.5%', flexGrow: 1, alignItems: 'center', gap: 6, paddingVertical: 14, borderRadius: radius.md, backgroundColor: on ? t.accent : t.card, borderWidth: 1, borderColor: on ? t.accent : t.border }}>
              <Ionicons name={m.icon as any} size={22} color={on ? '#fff' : t.accent} />
              <T style={{ fontWeight: '700', fontSize: 14, color: on ? '#fff' : t.text }}>{m.label}</T>
            </Pressable>
          );
        })}
      </View>
      <Button title={result ? 'Find again' : 'Plan my adventure'} icon="sparkles" size="lg" loading={!!busy} onPress={() => run(false)} />
      {busy ? <Row><ActivityIndicator color={t.primary} /><T variant="small" style={{ flex: 1 }}>{busy}</T></Row> : null}
      {error ? <Card><T>{error}</T></Card> : null}

      {result && !busy ? (
        <View style={{ gap: 14, marginTop: 6 }}>
          <T variant="displaySm">{result.plans.length ? 'Here’s where you could go' : 'Nothing suitable found'}</T>
          {result.offline ? <T variant="small" color={t.accent}>No connection to the places server, so these come from places already saved on your phone.</T> : null}
          {!result.plans.length ? <T variant="small">Try a different mood or a longer time. ({result.searched} places checked.)</T> : null}
          {result.plans.map((p) => <PlanCard key={p.id} p={p} exact={result.exact} />)}
          {result.plans.length ? <Button title="Show me different ones" icon="shuffle" kind="secondary" onPress={() => run(true)} /> : null}
          <T variant="small" center>Places from OpenStreetMap (test catalogue). Check opening times, access and conditions before you go. Your explored roads never leave your phone.</T>
        </View>
      ) : null}
    </ScrollView>
  );
}

function PlanCard({ p, exact }: { p: Plan; exact: boolean }) {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const k = PLACE_KINDS[p.kind];
  const art = PLACE_ART[p.kind];
  return (
    <View style={{ borderRadius: radius.lg, overflow: 'hidden', backgroundColor: t.card, borderWidth: t.dark ? 1 : 0, borderColor: t.border, shadowColor: t.shadow, shadowOpacity: t.dark ? 0 : 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: t.dark ? 0 : 3 }}>
      <SceneArt motif={art.motif} palette={art.palette} width={width - 32} height={110} />
      <View style={{ position: 'absolute', left: 12, top: 12, backgroundColor: k.color, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4, flexDirection: 'row', gap: 5, alignItems: 'center' }}>
        <Ionicons name={k.icon as any} size={13} color="#fff" /><T style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>{k.label}</T>
      </View>
      <View style={{ padding: 14, gap: 8 }}>
        <T style={{ fontFamily: 'Fraunces_600SemiBold', fontSize: 21, lineHeight: 26 }}>{placeLabel(p)}</T>
        <Row gap={14}>
          <Row gap={5}><Ionicons name="navigate-outline" size={15} color={t.muted} /><T variant="small">{fmtKm(p.distanceKm * 1000, 0)} {exact ? 'away' : 'from map centre'}</T></Row>
          <Row gap={5}><Ionicons name="car-outline" size={15} color={t.muted} /><T variant="small">about {p.driveMinutes >= 60 ? `${Math.floor(p.driveMinutes / 60)} h ${p.driveMinutes % 60 ? (p.driveMinutes % 60) + ' min' : ''}` : `${p.driveMinutes} min`}</T></Row>
        </Row>
        <Row gap={6} style={{ flexWrap: 'wrap' }}>
          {p.reasons.map((r) => (
            <View key={r} style={{ backgroundColor: t.primary + '18', borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 3 }}>
              <T style={{ fontSize: 12, fontWeight: '700', color: t.primary }}>{r}</T>
            </View>
          ))}
        </Row>
        {p.info.description ? <T variant="small" numberOfLines={3}>{p.info.description}</T> : null}
        <Row gap={8} style={{ marginTop: 4 }}>
          <Button title="Explore route" icon="git-branch" size="sm" style={{ flex: 1 }} onPress={() => { store.set({ destination: { name: placeLabel(p), detail: k.label, lonlat: p.lonlat } }); router.navigate('/'); }} />
          <Button title="Save" icon="bookmark-outline" size="sm" kind="secondary" style={{ flex: 0.7 }} onPress={() => savePlaceForLater(p)} />
          <Button title="Go" icon="navigate" size="sm" kind="secondary" style={{ flex: 0.6 }} onPress={() => directionsTo(p)} />
        </Row>
      </View>
    </View>
  );
}
