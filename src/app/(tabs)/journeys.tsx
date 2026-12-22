import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { RefreshControl, SectionList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card, Empty, Row, T } from '../../components/ui';
import { getDb } from '../../data/db';
import { processPending } from '../../services/processing';
import { useApp } from '../../state/store';
import { deviceLocale, fmtDate, fmtDuration, fmtKm, useTheme } from '../../theme';

export interface JourneyRow {
  id: string;
  started_at: number;
  ended_at: number | null;
  status: string;
  role: string;
  distance_m: number;
  new_m: number;
  repeat_m: number;
  title: string | null;
  error: string | null;
}

export default function Journeys() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const me = useApp((s) => s.me);
  const version = useApp((s) => s.dataVersion);
  const [rows, setRows] = useState<JourneyRow[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const db = await getDb();
    setRows(await db.getAllAsync<JourneyRow>('SELECT id, started_at, ended_at, status, role, distance_m, new_m, repeat_m, title, error FROM journeys WHERE user_id = ? ORDER BY started_at DESC', me.id));
  }, [me.id]);

  useFocusEffect(useCallback(() => { load(); }, [load, version]));

  const sections = groupByMonth(rows);
  const total = rows.reduce((s, r) => s + r.distance_m, 0);
  const totalNew = rows.reduce((s, r) => s + r.new_m, 0);

  return (
    <SectionList
      style={{ backgroundColor: t.bg }}
      contentContainerStyle={{ padding: 16, paddingTop: insets.top + 16, paddingBottom: 40 }}
      sections={sections}
      keyExtractor={(r) => r.id}
      stickySectionHeadersEnabled={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await processPending(); await load(); setRefreshing(false); }} />}
      ListHeaderComponent={
        <View style={{ marginBottom: 8 }}>
          <T variant="title">Journeys</T>
          {rows.length ? <T variant="small">{rows.length} drives · {fmtKm(total, 0)} driven · {fmtKm(totalNew, 0)} of new road</T> : null}
        </View>
      }
      ListEmptyComponent={<Empty icon="car-sport" title="No journeys yet" text="Tap “Start drive” on the Explore map. Your drives will appear here with their routes and the new roads you explored." />}
      renderSectionHeader={({ section }) => <T variant="label" style={{ marginTop: 18, marginBottom: 8, marginLeft: 4 }}>{section.title}</T>}
      ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
      renderItem={({ item }) => <JourneyCard j={item} />}
    />
  );
}

function JourneyCard({ j }: { j: JourneyRow }) {
  const t = useTheme();
  const newShare = j.distance_m > 0 ? Math.min(1, j.new_m / j.distance_m) : 0;
  const status =
    j.status === 'recording' || j.status === 'paused' ? { label: 'Recording now', color: t.record, icon: 'radio-button-on' } :
    j.status === 'pending' ? { label: 'Waiting for reception', color: t.accent, icon: 'cloud-offline' } :
    j.status === 'processing' ? { label: 'Processing…', color: t.accent, icon: 'time' } : null;
  return (
    <Card onPress={() => router.push(`/journey/${j.id}`)}>
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ width: 46, height: 46, borderRadius: 14, backgroundColor: t.primary + '1A', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={j.role === 'passenger' ? 'happy' : 'car-sport'} size={24} color={t.primary} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <T style={{ fontWeight: '700' }} numberOfLines={1}>{j.title ?? 'Drive'}</T>
          <T variant="small">{fmtDate(j.started_at, true)}{j.ended_at ? ` · ${fmtDuration(j.ended_at - j.started_at)}` : ''}</T>
          {status ? (
            <Row gap={6}><Ionicons name={status.icon as any} size={14} color={status.color} /><T variant="small" color={status.color}>{status.label}</T></Row>
          ) : (
            <View style={{ marginTop: 8, gap: 6 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T variant="small"><T variant="small" color={t.text} style={{ fontWeight: '700' }}>{fmtKm(j.distance_m)}</T> driven</T>
                <T variant="small" color={t.primary} style={{ fontWeight: '700' }}>{fmtKm(j.new_m)} new</T>
              </Row>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: t.cardAlt, overflow: 'hidden' }}>
                <View style={{ width: `${newShare * 100}%`, height: '100%', backgroundColor: t.primary }} />
              </View>
            </View>
          )}
        </View>
      </Row>
    </Card>
  );
}

function groupByMonth(rows: JourneyRow[]) {
  const out: { title: string; data: JourneyRow[] }[] = [];
  for (const r of rows) {
    const title = new Date(r.started_at).toLocaleDateString(deviceLocale(), { month: 'long', year: 'numeric' });
    let s = out[out.length - 1];
    if (!s || s.title !== title) out.push((s = { title, data: [] }));
    s.data.push(r);
  }
  return out;
}
