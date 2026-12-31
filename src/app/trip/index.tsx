import { router } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { EmptyState } from '../../components/EmptyState';
import { PrintStack } from '../../components/PrintStack';
import { todayUtc, whenWords } from '../../components/TripParts';
import { BigRow, Button, T } from '../../components/ui';
import { Board } from '../../core/pins';
import { DEMO_NAME } from '../../data/tripDemo';
import { sortBoards, summarise, usePins } from '../../services/pins';
import { DEMO_ID, TripRow, listTrips } from '../../services/tripStories';
import { isTrip } from '../../services/trips';
import { useApp } from '../../state/store';
import { useTheme } from '../../theme';

/** My trips: the one way in. Each is one page, before, during and after. */
export default function Trips() {
  const t = useTheme(), { width } = useWindowDimensions(), s = usePins(), version = useApp((x) => x.dataVersion), [rows, setRows] = useState<TripRow[] | null>(null);
  useEffect(() => { let on = true; listTrips().then((r) => { if (on) setRows(r); }, () => { if (on) setRows([]); }); return () => { on = false; }; }, [version]);
  const trips = useMemo(() => {
    const ids = new Set((rows ?? []).map((r) => r.board.id)), now = todayUtc(), all = sortBoards(s).filter((b) => isTrip(b, s, ids)), end = (b: Board) => b.endsAt ?? b.startsAt ?? null;
    const next = all.filter((b) => end(b) != null && end(b)! >= now).sort((a, b) => a.startsAt! - b.startsAt!), some = all.filter((b) => end(b) == null), past = all.filter((b) => end(b) != null && end(b)! < now).sort((a, b) => b.startsAt! - a.startsAt!);
    return [...next, ...some, ...past];
  }, [s.boards, s.days, rows]);
  const open = (id: string) => router.push({ pathname: '/trip/[id]', params: { id } });
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 28, gap: 6 }}>
        {rows && s.ready && !trips.length ? <EmptyState page="trips" figure="vehicle" /> : null}
        {rows ? trips.map((b) => { const x = summarise(s, b), r = rows.find((y) => y.board.id === b.id), sub = [whenWords(b.startsAt, b.endsAt) ?? 'Some day', r?.media].filter(Boolean).join(', '); return (
          <Pressable key={b.id} onPress={() => open(b.id)} accessibilityRole="button" accessibilityLabel={`${b.name}, ${sub}`} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 8, opacity: pressed ? 0.8 : 1 })}>
            <PrintStack pins={x.pins} cover={x.cover} width={Math.min(150, width * 0.36)} height={104} />
            <View style={{ flex: 1, gap: 2 }}><T variant="display">{b.name}</T><T style={{ fontWeight: '700' }} color={t.muted}>{sub}</T></View>
          </Pressable>); }) : null}
        <BigRow icon="film-outline" title={DEMO_NAME} sub="Made up, to try the player" onPress={() => open(DEMO_ID)} />
      </ScrollView>
      <View style={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: 16 }}><Button testID="new-trip" title="Plan a trip" icon="add" kind="cta" size="lg" onPress={() => router.push('/trip/new')} /></View>
    </View>
  );
}
