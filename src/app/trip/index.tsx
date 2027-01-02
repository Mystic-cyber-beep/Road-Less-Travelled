import { router } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { EmptyState } from '../../components/EmptyState';
import { LetsGoButton } from '../../components/LetsGoButton';
import { Sheet } from '../../components/PinButton';
import { MapsLine } from '../../components/PictureCredit';
import { PrintStack } from '../../components/PrintStack';
import { todayUtc, whenWords } from '../../components/TripParts';
import { BigRow, Button, T } from '../../components/ui';
import { SHOW } from '../../config/release';
import { tripOrder } from '../../core/bigTrip';
import { DEMO_NAME } from '../../data/tripDemo';
import { sortBoards, summarise, usePins } from '../../services/pins';
import { DEMO_ID, TripRow, listTrips } from '../../services/tripStories';
import { startTrip } from '../../services/trips';
import { toast, useApp } from '../../state/store';
import { useTheme } from '../../theme';

/** My trips: the one way in. Each is one page, before, during and after. */
export default function Trips() {
  const t = useTheme(), { width, fontScale } = useWindowDimensions(), under = fontScale > 1.3 && width < 500, s = usePins(), version = useApp((x) => x.dataVersion), [rows, setRows] = useState<TripRow[] | null>(null), [from, setFrom] = useState(false);
  useEffect(() => { let on = true; listTrips().then((r) => { if (on) setRows(r); }, () => { if (on) setRows((x) => x ?? []); }); return () => { on = false; }; }, [version]);
  const trips = useMemo(() => tripOrder(rows ?? [], todayUtc()), [rows]), boards = rows ? sortBoards(s).filter((b) => b.system !== 'wish' && !rows.some((r) => r.board.id === b.id)) : [];
  const open = (id: string) => router.push({ pathname: '/trip/[id]', params: { id } });
  const make = async (id: string) => { setFrom(false); try { await startTrip(id); setTimeout(() => open(id), 350); } catch { toast('That didn’t save. Try again.', 'alert-circle-outline'); } };
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 28, gap: 6 }}>
        {rows && !trips.length ? <EmptyState page="trips" figure="vehicle" /> : null}
        {trips.map(({ board: b, media }) => { const x = summarise(s, b), sub = [whenWords(b.startsAt, b.endsAt) ?? 'Some day', media].filter(Boolean).join(', '); return (
          <Pressable key={b.id} onPress={() => open(b.id)} accessibilityRole="button" accessibilityLabel={`${b.name}, ${sub}`} style={({ pressed }) => ({ flexDirection: under ? 'column' : 'row', alignItems: under ? 'flex-start' : 'center', gap: under ? 8 : 16, paddingVertical: 8, opacity: pressed ? 0.8 : 1 })}>
            <PrintStack pins={x.pins} cover={x.cover} width={Math.min(150, width * 0.36)} height={104} />
            <View style={{ ...(under ? null : { flex: 1 }), gap: 2 }}><T variant="display">{b.name}</T><T style={{ fontWeight: '700' }} color={t.muted}>{sub}</T></View>
          </Pressable>); })}
        {trips.length ? <MapsLine /> : null}
        {boards.length ? <BigRow icon="albums-outline" title="Start from a board" onPress={() => setFrom(true)} /> : null}
        {SHOW.testTools ? <BigRow icon="film-outline" title={DEMO_NAME} sub="Made up, to try the player" onPress={() => open(DEMO_ID)} /> : null}
      </ScrollView>
      <View style={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: 16, gap: 10 }}><LetsGoButton size="lg" kind="secondary" /><Button testID="new-trip" title="Plan a trip" icon="add" kind="cta" size="lg" onPress={() => router.push('/trip/new')} /></View>
      <Sheet visible={from} onClose={() => setFrom(false)} title="Start from a board">
        <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 12 }}>
          {boards.map((b) => <BigRow key={b.id} icon="albums-outline" title={b.name} label={`Make ${b.name} a trip`} onPress={() => make(b.id)} />)}
        </ScrollView>
      </Sheet>
    </View>
  );
}
