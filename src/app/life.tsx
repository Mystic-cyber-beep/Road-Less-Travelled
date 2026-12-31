import { setMapRange } from '../services/mapRange';
import { newRoadM } from '../services/stats';
import { ALL_TIME, periodMapRange } from '../core/mapRange';
import { openLiveMap } from '../services/placeActions';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { LifeBar, LifeLegend, lifeFacts } from '../components/LifeMapped';
import { TodayPage } from '../components/TodayPage';
import { Patch } from '../components/art';
import { Segmented } from '../components/brand';
import { Button, Row, T } from '../components/ui';
import { SHOW } from '../config/release';
import { LifeJourney, Period, countsInTotals, groupByDay, lifeHeadline, lifeSummary, periodRange } from '../core/lifeMapped';
import { PURPOSE_KEYS, PURPOSES, effectivePurpose } from '../core/purpose';
import { WALK_COLOR } from '../core/walk';
import { getDb } from '../data/db';
import { store, useApp } from '../state/store';
import { deviceLocale, fmtKm, radius, useTheme } from '../theme';

type Row_ = LifeJourney & { title: string | null; role: string };

/** My life mapped: a private look back at a day, week, month, year or everything, from recorded journeys only. */
export default SHOW.today ? TodayPage : LifeMapped;

function LifeMapped() {
  const t = useTheme();
  const me = useApp((s) => s.me);
  const version = useApp((s) => s.dataVersion);
  const [rows, setRows] = useState<Row_[] | null>(null), [allNew, setAllNew] = useState<number>();
  const [period, setPeriod] = useState<Period>('week');
  const [offset, setOffset] = useState(0);

  useFocusEffect(useCallback(() => {
    newRoadM(me.id).then(setAllNew).catch(() => {});
    getDb().then((db) => db.getAllAsync<Row_>('SELECT id, started_at, ended_at, status, distance_m, new_m, purpose, places, activity, steps, moving_ms, title, role FROM journeys WHERE user_id = ? ORDER BY started_at DESC', me.id))
      .then(setRows).catch(() => setRows([]));
  }, [me.id, version]));

  const range = useMemo(() => periodRange(period, Date.now(), offset), [period, offset]);
  const s = useMemo(() => lifeSummary(rows ?? [], range, allNew), [rows, range, allNew]);
  const inRange = useMemo(() => (rows ?? []).filter((j) => countsInTotals(j) && j.started_at >= range.start && j.started_at < range.end), [rows, range]);
  const days = useMemo(() => groupByDay(inRange), [inRange]);
  const earliest = useMemo(() => (rows ?? []).reduce((m, j) => Math.min(m, j.started_at), Date.now()), [rows]);
  const canBack = period !== 'all' && range.start > earliest;
  const facts = lifeFacts(s);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 16 }}>
      <View style={{ gap: 4 }}>
        <T variant="display">{title(period, offset)}</T>
        <T variant="small">{rangeLabel(range.start, range.end, period)}</T>
      </View>

      <Segmented<Period> value={period} onChange={(p) => { setPeriod(p); setOffset(0); }} options={[
        { key: 'day', label: 'Day' }, { key: 'week', label: 'Week' }, { key: 'month', label: 'Month' }, { key: 'year', label: 'Year' }, { key: 'all', label: 'All' },
      ]} />

      {period !== 'all' ? (
        <Row style={{ justifyContent: 'space-between' }}>
          <Button title="Earlier" icon="chevron-back" kind="ghost" size="sm" disabled={!canBack} onPress={() => setOffset(offset - 1)} />
          {offset < 0 ? <Button title="Later" icon="chevron-forward" kind="ghost" size="sm" onPress={() => setOffset(offset + 1)} /> : <View />}
        </Row>
      ) : null}

      <View style={{ backgroundColor: t.card, borderRadius: radius.lg, padding: 18, gap: 12, borderWidth: 1, borderColor: t.border }}>
        {rows == null ? <T variant="small">Loading your journeys…</T> : (
          <>
            <T style={{ fontFamily: 'Barlow_700Bold', fontSize: 22, lineHeight: 28 }}>{lifeHeadline(s, period)}</T>
            {s.trips ? (
              <>
                <LifeBar s={s} height={16} />
                <LifeLegend s={s} />
                <T variant="small" color={t.text}>{facts.join(' · ')}</T>
              </>
            ) : (
              <Row gap={14}>
                <Patch motif="trailhead" palette="forest" size={72} />
                <T variant="small" style={{ flex: 1 }}>Nothing recorded {period === 'day' ? 'this day' : 'in this stretch'}. A short walk or a new street counts just as much as a road trip.</T>
              </Row>
            )}
          </>
        )}
      </View>

      {s.places.length ? (
        <View style={{ gap: 8 }}>
          <T variant="h2">Places along the way</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {s.places.slice(0, 12).map((p) => (
              <View key={p.name} style={{ backgroundColor: t.card, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderColor: t.border }}>
                <T variant="small" color={t.text}>{p.name}{p.times > 1 ? ` · ${p.times}×` : ''}</T>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {days.length ? (
        <View style={{ gap: 10 }}>
          <T variant="h2">{period === 'day' ? 'Journeys' : 'Day by day'}</T>
          {days.slice(0, 31).map((d) => (
            <View key={d.key} style={{ backgroundColor: t.card, borderRadius: radius.md, borderWidth: 1, borderColor: t.border, overflow: 'hidden' }}>
              {period !== 'day' ? <T style={{ fontWeight: '800', paddingHorizontal: 14, paddingTop: 12 }}>{new Date(d.start).toLocaleDateString(deviceLocale(), { weekday: 'long', day: 'numeric', month: 'long' })}</T> : null}
              {d.items.map((j) => {
                const walk = j.activity === 'walk';
                const color = walk ? WALK_COLOR : PURPOSES[effectivePurpose(j).purpose].color;
                return (
                  <Pressable key={j.id} onPress={() => router.push(`/journey/${j.id}`)} accessibilityRole="button" accessibilityLabel={`Open ${j.title ?? (walk ? 'walk' : 'drive')}`}
                    style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10 }, pressed && { backgroundColor: t.cardAlt }]}>
                    <View style={{ width: 4, height: 30, borderRadius: 2, backgroundColor: color }} />
                    <View style={{ flex: 1 }}>
                      <T style={{ fontWeight: '600' }} numberOfLines={1}>{j.title ?? (walk ? 'Walk' : j.role === 'passenger' ? 'Passenger trip' : 'Drive')}</T>
                      <T variant="small">{new Date(j.started_at).toLocaleTimeString(deviceLocale(), { hour: 'numeric', minute: '2-digit' })} · {fmtKm(j.distance_m)}</T>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={t.muted} />
                  </Pressable>
                );
              })}
            </View>
          ))}
          {days.length > 31 ? <T variant="small" center>Showing the latest 31 days. The rest are in Journeys.</T> : null}
        </View>
      ) : null}

      {period !== 'all' ? (
        <Button title={`Show ${periodMapRange(period, offset).kind === 'range' ? (periodMapRange(period, offset) as any).label.replace(/^This /, 'this ').replace(/^Today$/, 'today') : 'it'} on the map`} icon="calendar" kind="cta" onPress={() => {
          setMapRange(periodMapRange(period, offset)); store.set({ viewMode: { kind: 'purpose', show: [...PURPOSE_KEYS] } });
          openLiveMap();
        }} />
      ) : null}
      <Button title="See all your roads by purpose on the map" icon="map" kind="secondary" onPress={() => {
        setMapRange(ALL_TIME); store.set({ viewMode: { kind: 'purpose', show: [...PURPOSE_KEYS] } });
        openLiveMap();
      }} />
      <T variant="small" style={{ fontSize: 12 }}>
        Private to you. Only journeys you recorded are counted; time without a recording isn’t guessed. Trips you haven’t tagged show as unclassified. “Show … on the map” draws only the routes recorded in this period; “all your roads” shows your whole explored map.
      </T>
    </ScrollView>
  );
}

function title(p: Period, offset: number): string {
  if (p === 'all') return 'Your whole map';
  if (offset === 0) return p === 'day' ? 'Your day in numbers' : p === 'week' ? 'Your week in numbers' : p === 'month' ? 'Your month in numbers' : 'Your year in numbers';
  if (offset === -1) return p === 'day' ? 'Yesterday' : p === 'week' ? 'Last week' : p === 'month' ? 'Last month' : 'Last year';
  return p === 'day' ? 'That day' : p === 'week' ? 'That week' : p === 'month' ? 'That month' : 'That year';
}

function rangeLabel(start: number, end: number, p: Period): string {
  const loc = deviceLocale();
  if (p === 'all') return 'Everything you’ve recorded';
  const s = new Date(start);
  if (p === 'day') return s.toLocaleDateString(loc, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  if (p === 'month') return s.toLocaleDateString(loc, { month: 'long', year: 'numeric' });
  if (p === 'year') return String(s.getFullYear());
  const e = new Date(end - 1);
  return `${s.toLocaleDateString(loc, { day: 'numeric', month: 'short' })} – ${e.toLocaleDateString(loc, { day: 'numeric', month: 'short', year: 'numeric' })}`;
}
