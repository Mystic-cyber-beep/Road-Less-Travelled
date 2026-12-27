import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, TextInput, View } from 'react-native';
import { LonLat, haversine } from '../core/geo';
import { fmtBudget, fmtDuration, legEstimate } from '../core/outings';
import { Place as Found, searchPlaces } from '../services/geocode';
import { PlanEnd, PlanEnds } from '../services/outings';
import { mapState } from '../state/mapState';
import { radius, useTheme } from '../theme';
import { Sheet } from './PinButton';
import { Row, T } from './ui';

/**
 * Where a plan starts and ends, shown above the time budget. Start: your location by default, or a
 * town, place or map point anywhere (a base you haven't reached yet). Finish: back to the start by
 * default, or somewhere else (a one-way trip with stops on the way). Kept on the phone only.
 */
export function PlanEndsPicker({ ends, onChange, here, budget }: { ends: PlanEnds; onChange: (e: PlanEnds) => void; here: LonLat | null; budget: number }) {
  const t = useTheme();
  const [editing, setEditing] = useState<'start' | 'finish' | null>(null);
  const start = ends.start?.lonlat ?? here;
  const oneWay = !!ends.finish && !!start && haversine(start, ends.finish.lonlat) > 1500;
  const direct = oneWay ? legEstimate(start!, ends.finish!.lonlat) : null;
  const row = (which: 'start' | 'finish', icon: any, label: string, value: string) => (
    <Pressable onPress={() => setEditing(which)} accessibilityRole="button" accessibilityLabel={`${label}: ${value}. Change`}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: radius.md, backgroundColor: t.card, borderWidth: 1, borderColor: t.border }, pressed && { opacity: 0.85 }]}>
      <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: t.header, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={17} color={t.headerText} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T variant="label">{label}</T>
        <T style={{ fontWeight: '800' }} numberOfLines={2}>{value}</T>
      </View>
      <T style={{ fontWeight: '800', color: t.primary }}>Change</T>
    </Pressable>
  );
  return (
    <View style={{ gap: 8 }}>
      {row('start', 'navigate', 'Start', ends.start?.name ?? 'Your location')}
      {row('finish', 'flag', 'Finish', ends.finish?.name ?? 'Back to the start (round trip)')}
      {direct ? (
        <T variant="small" color={direct.min > budget ? t.accentText : t.muted}>
          {direct.min > budget
            ? `The drive alone is about ${fmtDuration(direct.min)} (an estimate), more than ${fmtBudget(budget)}: allow more time or choose a nearer finish.`
            : `One way. The direct drive is about ${fmtDuration(direct.min)}, leaving about ${fmtDuration(budget - direct.min)} for stops on the way (estimates).`}
        </T>
      ) : null}
      <EndSheet which={editing} near={start} onClose={() => setEditing(null)}
        onPick={(e) => { onChange(editing === 'start' ? { ...ends, start: e } : { ...ends, finish: e }); setEditing(null); }} />
    </View>
  );
}

// streets, buildings and shops are rarely a start or finish: towns, suburbs and landmarks first
const SKIP_KEYS = ['highway', 'building', 'shop', 'office', 'craft', 'railway', 'public_transport'];
const PLACE_RANK: Record<string, number> = { city: 0, town: 0, village: 1, suburb: 1, island: 1, hamlet: 2, locality: 2, neighbourhood: 2, state: 3, region: 3, country: 4 };
export function placesFirst(list: Found[]): Found[] {
  return list.filter((r) => !(r.key && SKIP_KEYS.includes(r.key)))
    .map((r, i) => ({ r, i, k: r.key === 'place' || r.key === 'boundary' ? PLACE_RANK[r.kind] ?? 2.5 : 3.5 }))
    .sort((a, b) => a.k - b.k || a.i - b.i).map((x) => x.r);
}

export function EndSheet({ which, near, onClose, onPick, title, subtitle, extra }: { title?: string; subtitle?: string; extra?: { icon: string; title: string; sub: string; end: PlanEnd } | null; which: 'start' | 'finish' | 'spot' | null; near: LonLat | null; onClose: () => void; onPick: (e: PlanEnd | null) => void }) {
  const t = useTheme();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Found[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  useEffect(() => { if (!which) { setQ(''); setResults([]); } }, [which]);
  useEffect(() => {
    if (q.trim().length < 2) { setResults([]); return; }
    const my = ++seq.current;
    const timer = setTimeout(async () => {
      setLoading(true); setError(null);
      try { const r = await searchPlaces(q, near ?? mapState.center); if (my === seq.current) setResults(placesFirst(r).slice(0, 8)); }
      catch { if (my === seq.current) setError('Search needs an internet connection.'); }
      finally { if (my === seq.current) setLoading(false); }
    }, 350);
    return () => clearTimeout(timer);
  }, [q]);
  const option = (icon: any, title: string, sub: string, on: () => void) => (
    <Pressable key={title + sub} onPress={on} accessibilityRole="button" accessibilityLabel={`Choose ${title}, ${sub}`} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }, pressed && { opacity: 0.7 }]}>
      <Ionicons name={icon} size={20} color={t.primary} />
      <View style={{ flex: 1 }}>
        <T style={{ fontWeight: '700' }} numberOfLines={1}>{title}</T>
        <T variant="small" numberOfLines={1}>{sub}</T>
      </View>
    </Pressable>
  );
  const mapPoint = mapState.zoom >= 8 ? mapState.center : null;
  return (
    <Sheet visible={!!which} onClose={onClose} title={title ?? (which === 'start' ? 'Where do you start?' : 'Where do you finish?')}
      subtitle={title ?? (which === 'start' ? 'Anywhere: where you are, or a base you haven’t reached yet.' : 'Back where you started, or somewhere else on the way.')}>
      <View style={{ paddingHorizontal: 20, gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: radius.md, backgroundColor: t.cardAlt }}>
        <Ionicons name="search" size={18} color={t.muted} />
        <TextInput value={q} onChangeText={setQ} placeholder="Search a town or place" placeholderTextColor={t.muted} autoCorrect={false} autoComplete="off" spellCheck={false}
          accessibilityLabel="Search a town or place" style={{ flex: 1, paddingVertical: 12, color: t.text, fontSize: 16 }} />
        {loading ? <ActivityIndicator color={t.primary} /> : null}
      </View>
      <ScrollView style={{ maxHeight: 380, flexShrink: 1 }} keyboardShouldPersistTaps="handled">
        {error ? <T variant="small" style={{ paddingVertical: 8 }}>{error}</T> : null}
        {!q.trim() ? (
          <>
            {extra ? option(extra.icon, extra.title, extra.sub, () => onPick(extra.end)) : null}
            {which === 'spot' ? null : which === 'start'
              ? option('locate', 'Your location', 'Where the phone is when you plan', () => onPick(null))
              : option('repeat', 'Back to the start', 'A round trip', () => onPick(null))}
            {mapPoint ? option('map', 'The middle of the map', `${mapPoint[1].toFixed(3)}, ${mapPoint[0].toFixed(3)}`, () => onPick({ lonlat: mapPoint, name: 'Map point', kind: 'map' })) : null}
          </>
        ) : null}
        {results.map((r) => option('location', r.name, r.detail, () => onPick({ lonlat: r.lonlat, name: r.name, kind: 'place' })))}
      </ScrollView>
      <T variant="small" color={t.muted}>{which === 'spot' ? '' : 'Your start and finish stay on your phone. '}Searching sends only what you type to the map search service.</T>
      </View>
    </Sheet>
  );
}
