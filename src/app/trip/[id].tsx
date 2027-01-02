import { router, useFocusEffect, useLocalSearchParams, useNavigation } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { EmptyCard } from '../../components/EmptyCard';
import { NotReady } from '../../components/NotReady';
import { Sheet } from '../../components/PinButton';
import { TripGoingTab } from '../../components/TripGoingTab';
import { WhoKey, todayUtc, whenWords } from '../../components/TripParts';
import { TripPlanTab } from '../../components/TripPlanTab';
import { TripWatchTab } from '../../components/TripWatchTab';
import { Segmented } from '../../components/brand';
import { BigRow, Button, T } from '../../components/ui';
import { daysOf, tripPlan } from '../../core/bigTrip';
import { boardPins, savingSaidHere, usePins, useSaving } from '../../services/pins';
import { usePinShapes } from '../../services/pinShapes';
import { DEMO_ID, useStory } from '../../services/tripStories';
import { startTrip, useExtras } from '../../services/trips';
import { radius, useTheme } from '../../theme';

export type TripPart = 'plan' | 'going' | 'watch';
/** The one page of a trip: plan it, go on it, and watch it again. Before it, it opens on the plan; during it, on what is happening; after, on the film of it. */
export default function Trip() {
  const { id, part } = useLocalSearchParams<{ id: string; part?: TripPart }>(), t = useTheme(), nav = useNavigation(), { width } = useWindowDimensions();
  const { story, ready, failed, again } = useStory(id), s = usePins(), extras = useExtras(id), shapes = usePinShapes(), board = s.boards.find((b) => b.id === id) ?? null, demo = id === DEMO_ID;
  const [tab, setTab] = useState<TripPart | null>(part ?? null), [adding, setAdding] = useState(false);
  useEffect(() => { nav.setOptions({ title: board?.name ?? story?.board.name ?? 'Trip' }); }, [nav, board?.name, story?.board.name]);
  // a board that was never a trip, opened as one. Not one whose story has just been taken off here
  const had = useRef(false); if (story) had.current = true;
  useEffect(() => { if (ready && !story && board && !had.current) startTrip(board.id).catch(() => {}); }, [ready, !story, board?.id]);
  const pins = useMemo(() => boardPins(s, id), [s.pins, s.entries, id]);
  const plan = useMemo(() => (board ? tripPlan(board, s.days, s.entries, pins, story?.legs ?? [], extras.stays) : null), [board, s.days, s.entries, pins, story?.legs, extras.stays]);
  const saving = useSaving();
  useFocusEffect(useCallback(() => savingSaidHere(), []));
  if (failed) return <NotReady again={again} />;
  if (!ready || !s.ready || !shapes || (board && (!story || !extras.ready))) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  if (!story) return <View style={{ flex: 1, backgroundColor: t.bg, padding: 16 }}><EmptyCard icon="airplane-outline" title="This trip is no longer here" text="It may have been deleted on this phone. Your journeys are still in Journeys." /></View>;
  const now = todayUtc(), from = board?.startsAt ?? null, to = board?.endsAt ?? from, been = story.legs.some((l) => l.status === 'completed' && !l.missing);
  const guess: TripPart = demo ? 'watch' : story.info.finishedAt || (to != null && now > to && been) ? 'watch' : story.info.startedAt || (from != null && now >= from && now <= to!) ? 'going' : from == null && been && !pins.length ? 'going' : 'plan', at = tab ?? guess;
  const add = (go: () => void) => { setAdding(false); setTimeout(go, 350); };
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 28, gap: 18 }}>
        {demo || !board ? <View style={{ backgroundColor: t.cardAlt, borderRadius: radius.md, padding: 12 }}><T style={{ fontWeight: '800' }}>Made up for testing</T><T variant="small" color={t.text}>Nobody took this trip. The times and stops are invented, on real public roads; the pictures are credited ones already in the app.</T></View>
          : <Pressable onPress={() => router.push({ pathname: '/trip/new', params: { id } })} accessibilityRole="button" accessibilityLabel={`${whenWords(from, to) ?? 'No dates yet'}. ${extras.people.length ? `With ${extras.people.map((p) => p.name).join(', ')}` : 'Just you'}. Change it`} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, opacity: pressed ? 0.7 : 1 })}>
            <View style={{ flex: 1, gap: 2 }}><T style={{ fontSize: 17, lineHeight: 23, fontWeight: '800' }}>{[whenWords(from, to) ?? 'Some day', from != null && to !== from ? `${daysOf(board)} days` : ''].filter(Boolean).join(', ')}</T>{extras.people.length ? <WhoKey people={extras.people} /> : null}</View>
            <Ionicons name="create-outline" size={22} color={t.muted} />
          </Pressable>}
        <Segmented<TripPart> value={at} onChange={setTab} options={[...(demo ? [] : [{ key: 'plan' as const, label: 'Plan' }]), { key: 'going', label: 'Going' }, { key: 'watch', label: 'Watch it' }]} />
        {at === 'plan' && board && plan ? <TripPlanTab board={board} plan={plan} pins={pins} extras={extras} width={width} onAdd={() => router.push({ pathname: '/trip/board', params: { id, add: '1' } })} />
          : at === 'going' ? <TripGoingTab id={id} story={story} /> : <TripWatchTab id={id} story={story} plan={plan} width={width} />}
      </ScrollView>
      {/* in a place of its own: the bubble came down over the dates and names */}
      {saving ? <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 10, paddingTop: 10, paddingHorizontal: 20 }}><ActivityIndicator color={t.primary} /><T style={{ fontWeight: '700' }}>Saving…</T></View> : null}
      {at === 'plan' && board ? <View style={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: 16 }}><Button title="Add" icon="add" kind="cta" size="lg" label="Add to the trip" onPress={() => setAdding(true)} /></View> : null}
      <Sheet visible={adding} onClose={() => setAdding(false)} title="Add">
        <View style={{ paddingHorizontal: 20 }}>
          <BigRow icon="pin-outline" title="A place" onPress={() => add(() => router.push({ pathname: '/trip/board', params: { id, add: '1' } }))} />
          <BigRow icon="airplane-outline" title="A plane, bus, train or ferry" onPress={() => add(() => router.push({ pathname: '/trip/leg', params: { trip: id } }))} />
          <BigRow icon="bed-outline" title="Somewhere to stay" onPress={() => add(() => router.push({ pathname: '/trip/stay', params: { trip: id } }))} />
        </View>
      </Sheet>
    </View>
  );
}
