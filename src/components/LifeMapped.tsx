import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useMemo } from 'react';
import { Pressable, View } from 'react-native';
import { SHOW } from '../config/release';
import { LifeRow, factsOf, lifeLines, seen } from '../core/today';
import { LifeJourney, LifeSummary, Period, lifeHeadline, lifeSummary, periodRange } from '../core/lifeMapped';
import { PURPOSE_KEYS, PurposeKey, purposeColor, purposeLabel } from '../core/purpose';
import { WALK_COLOR } from '../core/walk';
import { fmtDuration, fmtKm, radius, useTheme } from '../theme';
import { Row, T } from './ui';

/** The coloured split of a period: driving by purpose (untagged shown as unclassified) and walking. */
export function LifeBar({ s, height = 12 }: { s: LifeSummary; height?: number }) {
  const t = useTheme();
  const parts: { key: string; v: number; color: string }[] = [
    ...PURPOSE_KEYS.map((k) => ({ key: k, v: s.km[k], color: purposeColor(k) })),
    { key: 'walk', v: s.walkKm, color: WALK_COLOR },
  ].filter((p) => p.v > 0);
  const total = parts.reduce((a, p) => a + p.v, 0);
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: t.cardAlt, overflow: 'hidden', flexDirection: 'row' }}
      accessibilityLabel={total ? parts.map((p) => `${p.key === 'walk' ? 'Walking' : purposeLabel(p.key as PurposeKey)} ${fmtKm(p.v * 1000)}`).join(', ') : 'Nothing recorded'}>
      {parts.map((p) => <View key={p.key} style={{ flex: p.v / total, backgroundColor: p.color }} />)}
    </View>
  );
}

export function LifeLegend({ s }: { s: LifeSummary }) {
  const items: { label: string; km: number; color: string }[] = [
    ...PURPOSE_KEYS.map((k) => ({ label: purposeLabel(k), km: s.km[k], color: purposeColor(k) })),
    { label: 'Walking', km: s.walkKm, color: WALK_COLOR },
  ].filter((x) => x.km > 0);
  if (!items.length) return null;
  return (
    <Row gap={12} style={{ flexWrap: 'wrap' }}>
      {items.map((x) => (
        <Row key={x.label} gap={5}>
          <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: x.color }} />
          <T variant="small" style={{ fontSize: 12 }}>{x.label} {fmtKm(x.km * 1000, x.km < 10 ? 1 : 0)}</T>
        </Row>
      ))}
    </Row>
  );
}

export function lifeFacts(s: LifeSummary): string[] {
  const out: string[] = [];
  if (s.drives) out.push(`${fmtKm(s.driveKm * 1000, 0)} driven${s.driveDays > 1 ? ` on ${s.driveDays} days` : ''}`);
  if (s.newKm >= 0.05) out.push(`${fmtKm(s.newKm * 1000, s.newKm < 10 ? 1 : 0)} new road`);
  if (s.walks) out.push(`${s.walks} ${s.walks === 1 ? 'walk' : 'walks'}${s.steps != null ? ` · ${s.steps.toLocaleString()} steps` : ''}`);
  if (s.movingMs >= 60_000) out.push(`${fmtDuration(s.movingMs)} on the move`);
  if (s.places.length) out.push(`${s.places.length} ${s.places.length === 1 ? 'place' : 'places'}`);
  return out;
}

/** The way in to Today from Journeys: what today holds so far, in a few words. */
function TodayCard({ rows }: { rows: LifeRow[] }) {
  const t = useTheme();
  const words = useMemo(() => lifeLines(factsOf(seen(rows, false), periodRange('day')), 'day', fmtDuration).slice(0, 2).map((x) => `${x.big} ${x.words}`.trim()).join(' · '), [rows]);
  return (
    <Pressable onPress={() => router.push('/life')} accessibilityRole="button" accessibilityLabel={`Today. ${words || 'See your days, weeks and years on the map'}`}
      style={({ pressed }) => [{ marginHorizontal: 16, backgroundColor: t.header, borderRadius: radius.lg, padding: 18, flexDirection: 'row', alignItems: 'center', gap: 14 }, pressed && { opacity: 0.9 }]}>
      <View style={{ flex: 1, gap: 2 }}>
        <T cap={1.3} style={{ fontFamily: 'Barlow_700Bold', fontSize: 32, lineHeight: 36, letterSpacing: -0.6 }} color={t.headerText}>Today</T>
        <T style={{ fontWeight: '600' }} color={t.headerText}>{words || 'See your days, weeks and years on the map'}</T>
      </View>
      <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: t.cta, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="arrow-forward" size={24} color={t.ctaText} /></View>
    </Pressable>
  );
}
export const LifeCard = ({ rows }: { rows: LifeRow[] }) => (SHOW.today ? <TodayCard rows={rows} /> : <LifeMappedCard rows={rows} />);

/** Compact "Your week in numbers" card; opens the full My life mapped screen. */
function LifeMappedCard({ rows, period = 'week' }: { rows: LifeJourney[]; period?: Period }) {
  const t = useTheme();
  const s = useMemo(() => lifeSummary(rows, periodRange(period)), [rows, period]);
  const facts = lifeFacts(s);
  return (
    <Pressable onPress={() => router.push('/life')} accessibilityRole="button" accessibilityLabel="My life mapped. Your week in numbers"
      style={({ pressed }) => [{ marginHorizontal: 16, backgroundColor: t.card, borderRadius: radius.lg, padding: 16, gap: 10, borderWidth: 1, borderColor: t.border }, pressed && { opacity: 0.9 }]}>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <T variant="label" color={t.primary} style={{ fontSize: 11 }}>My life mapped</T>
          <T style={{ fontFamily: 'Barlow_700Bold', fontSize: 19, lineHeight: 24 }}>Your week in numbers</T>
        </View>
        <Ionicons name="chevron-forward" size={20} color={t.muted} />
      </Row>
      <T variant="small" color={t.text}>{lifeHeadline(s, period, (km) => fmtKm(km * 1000))}</T>
      {s.trips ? <LifeBar s={s} /> : null}
      {facts.length ? <T variant="small" numberOfLines={2}>{facts.join(' · ')}</T> : null}
    </Pressable>
  );
}
