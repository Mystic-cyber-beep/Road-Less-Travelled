import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { BigStats } from '../components/brand';
import { EmptyState } from '../components/EmptyState';
import { WandererGate } from '../components/WandererGate';
import { Card, Row, Section, T } from '../components/ui';
import { InsightJourney, adventureCount, favouriteDay, monthlyBars, newShare, purposeKm, topPlaces } from '../core/insights';
import { PURPOSES, purposesShown } from '../core/purpose';
import { getDb } from '../data/db';
import { openLiveMap } from '../services/placeActions';
import { useApp } from '../state/store';
import { deviceLocale, fmtKm, useTheme } from '../theme';
import { fmtCount } from '../core/units';

export default function InsightsScreen() {
  return (
    <WandererGate title="How far do you really go?" text="Your driving month by month and what it was for, how much is new road, your favourite day to explore, the adventures you’ve recorded and the towns you explore most.">
      <Insights />
    </WandererGate>
  );
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function Insights() {
  const t = useTheme();
  const me = useApp((s) => s.me);
  const version = useApp((s) => s.dataVersion);
  const [js, setJs] = useState<InsightJourney[] | null>(null);

  useFocusEffect(useCallback(() => {
    getDb().then((db) => db.getAllAsync<InsightJourney>("SELECT started_at, distance_m, new_m, purpose, places FROM journeys WHERE user_id = ? AND status = 'complete' AND activity = 'drive'", me.id)).then(setJs).catch(() => setJs([]));
  }, [me.id, version]));

  if (!js) return null;
  if (!js.length) return <View style={{ padding: 16 }}><EmptyState title="Your story starts small" text="Take a trip or two and this page shows how much was new road, your favourite day to explore and the towns you keep going back to." action="Open my map" onPress={openLiveMap} /></View>;

  const bars = monthlyBars(js);
  const max = Math.max(1, ...bars.map((b) => b.adventure + b.everyday + b.work));
  const fav = favouriteDay(js);
  const adv = adventureCount(js);
  const places = topPlaces(js);
  const share30 = newShare(js, Date.now() - 30 * 86400e3);
  const shareAll = newShare(js);
  const pk = purposeKm(js);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
      <T variant="small">Worked out on your phone from your own journeys. Untagged trips use their suggested purpose.</T>

      <Card style={{ marginTop: 16 }}>
        <BigStats items={[
          { value: fmtCount(adv.total), label: adv.total === 1 ? 'adventure recorded' : 'adventures recorded', color: PURPOSES.adventure.color },
          { value: share30 != null ? `${Math.round(share30 * 100)}%` : '–', label: 'new road, last 30 days', color: t.primary },
          { value: shareAll != null ? `${Math.round(shareAll * 100)}%` : '–', label: 'new road, all time' },
        ]} />
      </Card>

      <Section title="Last six months">
        <Card style={{ gap: 12 }}>
          <Row style={{ alignItems: 'flex-end', height: 150, gap: 10 }}>
            {bars.map((b) => {
              const total = b.adventure + b.everyday + b.work;
              return (
                <View key={b.key} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
                  <T variant="small" style={{ fontSize: 11 }}>{total >= 1 ? Math.round(total) : ''}</T>
                  <View style={{ width: '70%', height: Math.max(2, (total / max) * 110), borderRadius: 6, overflow: 'hidden', backgroundColor: t.cardAlt, justifyContent: 'flex-end' }}>
                    {(['work', 'everyday', 'adventure'] as const).map((k) => b[k] > 0 ? <View key={k} style={{ height: `${(b[k] / Math.max(total, 1e-6)) * 100}%`, backgroundColor: PURPOSES[k].color }} /> : null)}
                  </View>
                  <T variant="small" style={{ fontSize: 11 }}>{new Date(b.start).toLocaleDateString(deviceLocale(), { month: 'short' })}</T>
                </View>
              );
            })}
          </Row>
          <Row gap={14} style={{ flexWrap: 'wrap' }}>
            {purposesShown((k) => pk[k] > 0).map((k) => (
              <Row key={k} gap={6}><View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: PURPOSES[k].color }} /><T variant="small">{PURPOSES[k].label} · {fmtKm(pk[k] * 1000, 0)}</T></Row>
            ))}
          </Row>
          <T variant="small">Distance driven each month, by trip purpose.</T>
        </Card>
      </Section>

      <Section title="Patterns">
        <Card style={{ gap: 12 }}>
          <T>{fav ? <>Your favourite day for adventures is <T style={{ fontWeight: '800' }}>{DAYS[fav.day]}</T>.</> : 'Tag a few trips as Adventure to see your favourite day to explore.'}</T>
          <T>{adv.total ? `You’ve recorded ${fmtCount(adv.total)} adventure${adv.total === 1 ? '' : 's'}${adv.month ? `, ${fmtCount(adv.month)} of them this month` : ''}. They’re kept on your map.` : 'When you fancy it, Wander on the map shows the nearest roads you’ve never driven.'}</T>
        </Card>
      </Section>

      {places.length ? (
        <Section title="Places you pass through most">
          <Card style={{ gap: 10 }}>
            {places.map((p, i) => (
              <Row key={p.name} style={{ justifyContent: 'space-between' }}>
                <Row gap={10} style={{ flex: 1 }}><T style={{ fontFamily: 'Barlow_700Bold', width: 20 }}>{i + 1}</T><T style={{ flex: 1 }} numberOfLines={1}>{p.name}</T></Row>
                <T variant="small">{p.trips} trip{p.trips > 1 ? 's' : ''}</T>
              </Row>
            ))}
          </Card>
        </Section>
      ) : null}
    </ScrollView>
  );
}
