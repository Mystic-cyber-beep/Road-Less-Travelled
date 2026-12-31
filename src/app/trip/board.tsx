import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useWords } from '../../components/CloseWithPage';
import { PinThumb, Sheet } from '../../components/PinButton';
import { PinSheet } from '../../components/PinSheet';
import { Back, ME, PinHead, SeaBoard } from '../../components/PinUp';
import { asWall } from '../../components/PinWall';
import { WhoKey } from '../../components/TripParts';
import { BigTitle, Button, Input, T } from '../../components/ui';
import { friendOf } from '../../core/bigTrip';
import { haversine } from '../../core/geo';
import { Pin, centreOf, pinAsPlace, samePinPlace } from '../../core/pins';
import { PLACE_KINDS } from '../../core/places';
import { CatalogueEntry, asPlace, searchCatalogue } from '../../services/catalogue';
import { usePinShapes } from '../../services/pinShapes';
import { boardPins, pinTo, usePins } from '../../services/pins';
import { ideasFor, saidBy, useExtras } from '../../services/trips';
import { mapState } from '../../state/mapState';
import { toast } from '../../state/store';
import { useTheme } from '../../theme';

/** The trip's board, whole: everybody's ideas pinned up, each with the pin of whoever thought of it. */
export default function TripBoard() {
  const t = useTheme(), { width } = useWindowDimensions(), { top, bottom } = useSafeAreaInsets(), { id, add: now } = useLocalSearchParams<{ id: string; add?: string }>(), s = usePins(), shapes = usePinShapes(), extras = useExtras(id);
  const board = s.boards.find((b) => b.id === id) ?? null, pins = useMemo(() => boardPins(s, id), [s.pins, s.entries, id]);
  const [open, setOpen] = useState<Pin | null>(null), [adding, setAdding] = useState(now === '1'), [whose, setWhose] = useState<string | null>(null), [text, setText] = useState('');
  useWords(adding && !!text.trim());
  const ink = t.dark ? '#F4F7F2' : '#0C2B31', { people } = extras;
  const ideas = useMemo(() => {
    if (!adding || !board) return [];
    const there = ideasFor(board.region ?? '') ?? ideasFor(board.name), near = pins.length ? centreOf(pins.map((p) => p.place.lonlat))! : there?.near;
    const from: CatalogueEntry[] = text.trim() ? searchCatalogue({ text }, 20) : there?.places ?? (near ? searchCatalogue({ near, photo: true }, 30).filter((p) => haversine(near, p.lonlat) < 120_000) : []), out: Pin[] = [];
    for (const e of from) { const w = asWall(asPlace(e)); if (![...pins, ...out].some((p) => samePinPlace(p.place, w.place))) out.push(w); if (out.length >= 20) break; }
    return out;
  }, [adding, board?.id, pins, text]);
  if (!board || !shapes) return <Back look="sea" dark={t.dark}><View /></Back>;
  const pin = async (p: Pin) => { try { const x = await pinTo([board.id], { kind: 'place', place: pinAsPlace(p) }); await saidBy(board.id, x.id, whose); } catch { toast('That didn’t save. Try again.', 'alert-circle-outline'); } };
  const round = (icon: keyof typeof Ionicons.glyphMap, label: string, on: () => void) => <Pressable onPress={on} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => ({ width: 48, height: 48, borderRadius: 24, backgroundColor: '#FFFDF8', alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1 })}><Ionicons name={icon} size={24} color="#0C2B31" /></Pressable>;
  return (
    <Back look="sea" dark={t.dark}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingTop: top + 10, paddingBottom: 40 + bottom, gap: 12 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>{round('chevron-back', 'Back to the trip', () => (router.canGoBack() ? router.back() : router.replace({ pathname: '/trip/[id]', params: { id } })))}{round('add', 'Pin a place', () => setAdding(true))}</View>
        <BigTitle width={width - 36} max={42} lines={2} color={ink}>{board.name}</BigTitle>
        {people.length ? <WhoKey people={people} ink={ink} /> : null}
        {pins.length ? <View style={{ paddingTop: 8 }}><SeaBoard pins={pins} width={width - 36} by={people.length ? (p) => friendOf(extras, p.id) : undefined} onOpen={setOpen} /></View>
          : <View style={{ paddingTop: 60 }}><Button title="Pin a place" icon="add" kind="paper" size="lg" onPress={() => setAdding(true)} /></View>}
      </ScrollView>
      <PinSheet board={board} pin={open} here={mapState.userPos} onClose={() => setOpen(null)} />
      <Sheet visible={adding} onClose={() => { setAdding(false); setText(''); }} title="Pin a place">
        <View style={{ paddingHorizontal: 20, gap: 12 }}>
          {people.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {[{ id: null as string | null, name: ME.name, color: ME.color }, ...people].map((p) => { const on = whose === p.id; return (
              <Pressable key={p.id ?? 'me'} onPress={() => setWhose(p.id)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={p.id ? `${p.name}’s idea` : 'Your idea'} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48, paddingHorizontal: 14, borderRadius: 24, borderWidth: 2, borderColor: on ? t.primary : t.border, backgroundColor: on ? t.cardAlt : t.card }}>
                <PinHead color={p.color} size={22} /><T style={{ fontWeight: '800' }}>{p.id ? `${p.name}’s idea` : 'My idea'}</T></Pressable>); })}
          </ScrollView> : null}
          <Input value={text} onChangeText={setText} placeholder="Find a place" accessibilityLabel="Find a place" autoCorrect={false} />
          <ScrollView style={{ maxHeight: 380 }} keyboardShouldPersistTaps="handled">
            {ideas.map((p) => (
              <Pressable key={p.id} onPress={() => pin(p)} accessibilityRole="button" accessibilityLabel={`Pin ${p.place.name}`} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 72, opacity: pressed ? 0.6 : 1 })}>
                <PinThumb pin={p} size={60} radius={6} />
                <View style={{ flex: 1 }}><T style={{ fontWeight: '800', fontSize: 17 }} numberOfLines={2}>{p.place.name}</T><T variant="small">{PLACE_KINDS[p.place.kind as keyof typeof PLACE_KINDS]?.label ?? 'Place'}</T></View>
                <Ionicons name="add-circle" size={30} color={t.primary} />
              </Pressable>
            ))}
            {!ideas.length ? <T style={{ paddingVertical: 16 }}>{text.trim() ? 'We don’t know that one. Try another name.' : 'Type a place to pin it.'}</T> : null}
          </ScrollView>
        </View>
      </Sheet>
    </Back>
  );
}
