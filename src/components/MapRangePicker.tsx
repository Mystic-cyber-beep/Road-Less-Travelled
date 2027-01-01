import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { fmtDuration } from '../core/outings';
import { ALL_TIME, MapRange, dayRange, daysRange, rangeFor } from '../core/mapRange';
import { getDb } from '../data/db';
import { setMapRange } from '../services/mapRange';
import { store } from '../state/store';
import { fmtKm, radius, useTheme } from '../theme';
import { Sheet } from './PinButton';
import { Button, Row, T } from './ui';
import type { RangeMap } from '../services/mapRange';
import { fmtCount } from '../core/units';

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** When on the map: Today, Yesterday, this week / month / year, a day or range from a calendar, or All time. */
export function MapRangeSheet({ visible, onClose, value, onPicked }: { visible: boolean; onClose: () => void; value: MapRange; onPicked?: () => void }) {
  const t = useTheme();
  const now = Date.now();
  const [month, setMonth] = useState(() => { const d = new Date(value.kind === 'range' ? value.start : now); return new Date(d.getFullYear(), d.getMonth(), 1).getTime(); });
  const [first, setFirst] = useState<number | null>(null);
  const [recorded, setRecorded] = useState<Set<string>>(new Set());
  const m = new Date(month), opened = useRef(false);
  // which days of this month have a recording (a dot under the date)
  useEffect(() => {
    if (!visible) return;
    const end = new Date(m.getFullYear(), m.getMonth() + 1, 1).getTime();
    getDb().then((db) => db.getAllAsync<{ s: number; e: number | null }>('SELECT started_at AS s, ended_at AS e FROM journeys WHERE user_id = ? AND started_at < ? AND COALESCE(ended_at, started_at) >= ?', store.get().me.id, end, month))
      .then((rows) => {
        const days = new Set<string>();
        for (const r of rows) for (let x = r.s; x <= (r.e ?? r.s); x = new Date(new Date(x).getFullYear(), new Date(x).getMonth(), new Date(x).getDate() + 1).getTime()) days.add(new Date(x).toDateString());
        setRecorded(days);
      }).catch(() => {});
  }, [visible, month]);
  const cells = useMemo(() => {
    const lead = (m.getDay() + 6) % 7;
    const n = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
    return [...Array(lead).fill(null), ...Array.from({ length: n }, (_, i) => new Date(m.getFullYear(), m.getMonth(), i + 1).getTime())];
  }, [month]);
  const pick = (r: MapRange) => { setMapRange(r); setFirst(null); onClose(); onPicked?.(); };
  const tapDay = (d: number) => {
    if (first == null) { setFirst(d); setMapRange(dayRange(d)); return; } // one tap: that day; a second tap: the range
    pick(daysRange(first, d));
  };
  const sel = (d: number) => value.kind === 'range' && d >= value.start && d < value.end;
  const presets: { label: string; r: MapRange }[] = [
    { label: 'Today', r: rangeFor('today') }, { label: 'Yesterday', r: rangeFor('yesterday') },
    { label: 'This week', r: rangeFor('week') }, { label: 'This month', r: rangeFor('month') }, { label: 'This year', r: rangeFor('year') },
    { label: 'All time', r: ALL_TIME },
  ];
  opened.current ||= visible;
  if (!opened.current) return null; // a month of days is not made ready with the map, only once somebody asks for it
  return (
    <Sheet visible={visible} onClose={() => { setFirst(null); onClose(); }} title="Show on the map" subtitle="Only the routes you recorded in that time. Your explored roads and history don’t change.">
      <View style={{ paddingHorizontal: 20, gap: 12 }}>
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          {presets.map((p) => {
            const on = p.r.kind === 'all' ? value.kind === 'all' : value.kind === 'range' && value.start === p.r.start && value.end === p.r.end;
            return (
              <Pressable key={p.label} onPress={() => pick(p.r)} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={`Show ${p.label}`}
                style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill, backgroundColor: on ? t.primary : t.card, borderWidth: 1, borderColor: on ? t.primary : t.border }}>
                <T style={{ fontWeight: '800', color: on ? t.primaryText : t.text }}>{p.label}</T>
              </Pressable>
            );
          })}
        </Row>
        <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <Pressable onPress={() => setMonth(new Date(m.getFullYear(), m.getMonth() - 1, 1).getTime())} accessibilityLabel="Previous month" hitSlop={10}><Ionicons name="chevron-back" size={22} color={t.text} /></Pressable>
          <T style={{ fontWeight: '800' }}>{m.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</T>
          <Pressable onPress={() => setMonth(new Date(m.getFullYear(), m.getMonth() + 1, 1).getTime())} accessibilityLabel="Next month" hitSlop={10}><Ionicons name="chevron-forward" size={22} color={t.text} /></Pressable>
        </Row>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {WEEKDAYS.map((w, i) => <View key={i} style={{ width: `${100 / 7}%`, alignItems: 'center', paddingBottom: 4 }}><T variant="small" color={t.muted}>{w}</T></View>)}
          {cells.map((d, i) => d == null ? <View key={`x${i}`} style={{ width: `${100 / 7}%`, height: 42 }} /> : (
            <Pressable key={d} onPress={() => tapDay(d)} disabled={d > now} accessibilityRole="button"
              accessibilityLabel={`${new Date(d).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}${recorded.has(new Date(d).toDateString()) ? ', recorded' : ''}`}
              style={{ width: `${100 / 7}%`, height: 42, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: sel(d) ? t.primary : 'transparent', opacity: d > now ? 0.35 : 1 }}>
                <T style={{ fontWeight: '700', color: sel(d) ? t.primaryText : t.text }}>{new Date(d).getDate()}</T>
                {recorded.has(new Date(d).toDateString()) ? <View style={{ position: 'absolute', bottom: 3, width: 5, height: 5, borderRadius: 3, backgroundColor: sel(d) ? t.primaryText : t.cta }} /> : null}
              </View>
            </Pressable>
          ))}
        </View>
        <T variant="small" color={t.muted}>{first != null ? 'Tap another day to show the days in between too, or Done.' : 'Tap a day to show it. Dots are days you recorded.'}</T>
        <Button title={onPicked ? 'Show on the map' : 'Done'} icon={onPicked ? 'map' : 'checkmark'} kind="cta" onPress={() => { const picked = first != null; setFirst(null); onClose(); if (picked) onPicked?.(); }} />
      </View>
    </Sheet>
  );
}

/** Under the map chips while a time is chosen: what's shown, and the way back to all time. */
export function MapRangeSummary({ range, map, loading, onChange }: { range: Extract<MapRange, { kind: 'range' }>; map: RangeMap | null; loading: boolean; onChange: () => void }) {
  const t = useTheme();
  const text = loading && !map ? 'Loading your routes…'
    : !map || !map.journeys ? 'Nothing recorded in this time.'
    : [`${fmtCount(map.journeys)} ${map.journeys === 1 ? 'journey' : 'journeys'}`, map.driveKm >= 0.05 ? `${fmtKm(map.driveKm * 1000)} driven` : '', map.walkKm >= 0.05 ? `${fmtKm(map.walkKm * 1000)} walked` : '', map.ms >= 60_000 ? fmtDuration(Math.round(map.ms / 60_000)) : ''].filter(Boolean).join(' · ');
  return (
    <View style={{ backgroundColor: t.overlay, borderRadius: radius.lg, paddingVertical: 10, paddingHorizontal: 14, borderWidth: 1, borderColor: t.border, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Pressable onPress={onChange} style={{ flex: 1 }} accessibilityRole="button" accessibilityLabel={`Change the time shown: ${range.label}. ${text}`}>
        <T style={{ fontWeight: '800' }}>{range.label}</T>
        <T variant="small">{text}</T>
      </Pressable>
      <Button title="All time" icon="close" kind="secondary" size="sm" onPress={() => setMapRange(ALL_TIME)} />
    </View>
  );
}
