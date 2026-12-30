import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { EmptyCard } from '../../components/EmptyCard';
import { LetsGoButton } from '../../components/LetsGoButton';
import { Button, Input, T } from '../../components/ui';
import { phoneZone } from '../../core/tripTime';
import { DEMO_NAME } from '../../data/tripDemo';
import { boardWhen } from '../../components/PinBoard';
import { createBoard, usePins } from '../../services/pins';
import { DEMO_ID, TripRow, listTrips, makeTrip } from '../../services/tripStories';
import { useApp } from '../../state/store';
import { radius, useTheme } from '../../theme';

/** My Trips: each one is a board, before, during and after. */
export default function Trips() {
  const t = useTheme(), s = usePins(), version = useApp((x) => x.dataVersion);
  const [rows, setRows] = useState<TripRow[] | null>(null);
  const [name, setName] = useState('');
  useFocusEffect(useCallback(() => { let on = true; listTrips().then((r) => { if (on) setRows(r); }, () => { if (on) setRows([]); }); return () => { on = false; }; }, [version]));
  const boards = s.boards.filter((b) => b.system !== 'wish' && !(rows ?? []).some((r) => r.board.id === b.id));
  const open = (id: string) => router.push({ pathname: '/trip/[id]', params: { id } });
  const from = async (id: string) => { await makeTrip(id, phoneZone()); open(id); };
  const row = (key: string, icon: any, title: string, sub: string, onPress: () => void) => (
    <Pressable key={key} onPress={onPress} accessibilityRole="button" accessibilityLabel={`${title}, ${sub}`}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, minHeight: 64, borderRadius: radius.md, backgroundColor: t.card, borderWidth: 1, borderColor: t.border, opacity: pressed ? 0.85 : 1 })}>
      <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: t.cardAlt, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={icon} size={22} color={t.primary} /></View>
      <View style={{ flex: 1 }}><T style={{ fontWeight: '800' }}>{title}</T><T variant="small">{sub}</T></View>
      <Ionicons name="chevron-forward" size={18} color={t.muted} />
    </Pressable>
  );
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
      <T>Plan a trip, record it, then watch it again on the map with your photos.</T>
      <LetsGoButton size="lg" />
      {rows?.map((r) => row(r.board.id, 'airplane', r.board.name, [boardWhen(r.board), `${r.journeys} ${r.journeys === 1 ? 'journey' : 'journeys'}`, r.photos ? `${r.photos} ${r.photos === 1 ? 'photo' : 'photos'}` : ''].filter(Boolean).join(' · '), () => open(r.board.id)))}
      {rows && !rows.length ? <EmptyCard icon="airplane-outline" title="No trips yet" text="Name one below. You can add dates, places and flights whenever you know them." /> : null}
      <View style={{ gap: 8, marginTop: 8 }}>
        <Input label="A new trip" value={name} onChangeText={setName} placeholder="e.g. Bali 2027" maxLength={60} />
        <Button title="Make this trip" icon="add" disabled={!name.trim()} onPress={async () => { const b = await createBoard({ name }); setName(''); await from(b.id); }} />
        <T variant="small">It also becomes a board in My Pins, for the places you want to see.</T>
      </View>
      {boards.length ? <T variant="label" style={{ marginTop: 10 }}>Or start from a board you have</T> : null}
      {boards.map((b) => row(b.id, 'albums-outline', b.name, 'Make this board a trip', () => from(b.id)))}
      <T variant="label" style={{ marginTop: 10 }}>For testing</T>
      {row('demo', 'film-outline', DEMO_NAME, 'Not a real trip. Shows how the player works.', () => open(DEMO_ID))}
    </ScrollView>
  );
}
