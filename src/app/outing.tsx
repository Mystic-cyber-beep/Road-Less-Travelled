import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { ReactNode, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ClosedNote } from '../components/ClosedNote';
import { EmptyState } from '../components/EmptyState';
import { PlacePhoto } from '../components/PlacePhoto';
import { Num, PlanMap } from '../components/PlanMap';
import { ReportPlaceButton } from '../components/ReportPlace';
import { TierLine } from '../components/TierLine';
import { ScreenHeader, StatusShield } from '../components/brand';
import { BigRow, Button, IconName, Row, Section, SquareButton, T } from '../components/ui';
import { LonLat } from '../core/geo';
import { Outing, OutingStop, fmtBudget, fmtDuration, outingWaypoints, overBudget } from '../core/outings';
import { kindsLabel, placeLabel } from '../core/places';
import { closureFor } from '../services/closures';
import { openDirections } from '../services/navigation';
import { SavedOuting, deleteOuting, markVisited, moveStop, plannedOuting, saveOuting, skipStop, useSavedOutings } from '../services/outings';
import { placeParam } from '../services/placeGallery';
import { startJourney } from '../services/tracking';
import { store, toast } from '../state/store';
import { fmtKm, useTheme } from '../theme';

const back = () => (router.canGoBack() ? router.back() : router.replace('/plan'));

/** A plan, opened: the day on a map, one way to start it, and its stops in order. A stop opens on a page of its own (`stop`). */
export default function OutingScreen() {
  const t = useTheme();
  const { id, plan, stop } = useLocalSearchParams<{ id?: string; plan?: string; stop?: string }>();
  const saved = useSavedOutings();
  const [savedId, setSavedId] = useState<string | undefined>(id);
  useEffect(() => { if (id) setSavedId(id); }, [id]);
  const s = saved?.find((x) => x.id === savedId) ?? null;
  const draft = !savedId && plan ? plannedOuting(plan) : null;
  const from: LonLat | null = s?.from ?? draft?.from ?? null;
  const o: Outing | null = s?.outing ?? draft?.outing ?? null;
  const n = o && stop ? o.stops.findIndex((x) => x.place.id === stop) : -1;
  const gone = !!o && !!stop && n < 0; // skipped: back to the plan it was in
  useEffect(() => { if (gone) back(); }, [gone]);
  if (gone) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  if (!o || !from) {
    return saved === null ? <View style={{ flex: 1, backgroundColor: t.bg }} /> : (
      <Page title="Your plan">
        <EmptyState title="Time for a new plan" text="This one isn’t on your phone any more. Tell us how long you’ve got and we’ll find somewhere worth going." action="Show me somewhere close" onPress={() => router.replace('/how-long')}
          also={{ title: 'Open the Adventure Planner', onPress: () => router.replace('/plan') }} />
      </Page>
    );
  }
  return n >= 0 ? <StopPage st={o.stops[n]} n={n + 1} count={o.stops.length} s={s} /> : <PlanPage o={o} from={from} s={s} onSaved={setSavedId} open={(st) => router.push({ pathname: '/outing', params: { ...(s ? { id: s.id } : { plan: plan! }), stop: st.place.id } })} />;
}

/** The same top as every other page. */
function Page({ title, label = 'Close the plan', icon = 'close', children }: { title: string; label?: string; icon?: IconName; children: ReactNode }) {
  const t = useTheme(), { bottom } = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: bottom + 40 }}>
        <ScreenHeader plain title={title} right={<SquareButton icon={icon} label={label} onPress={back} />} />
        <View style={{ paddingHorizontal: 20, paddingTop: 10 }}>{children}</View>
      </ScrollView>
      <StatusShield plain />
    </View>
  );
}

function PlanPage({ o, from, s, onSaved, open }: { o: Outing; from: LonLat; s: SavedOuting | null; onSaved: (id: string) => void; open: (st: OutingStop) => void }) {
  const t = useTheme(), { width } = useWindowDimensions();
  const save = async () => { if (!s) onSaved((await saveOuting(from, o)).id); };
  const go = async () => {
    await save();
    if (!store.get().recording) {
      const r = await startJourney('driver');
      if (r.ok) toast('Recording your day out. You can lock your phone now.', 'radio-button-on');
    }
    const left = o.stops.filter((x) => !s?.visited[x.place.id]), stops = outingWaypoints({ stops: left });
    const names = [...left.flatMap((x) => outingWaypoints({ stops: [x] }).map(() => placeLabel(x.place))), o.finish?.name ?? 'Back to the start'];
    // directions through the stops you haven't been to, ending at the finish (or back where you
    // started); a chosen start that isn't where you are is the route's origin
    openDirections(o.finish?.lonlat ?? from, { waypoints: stops, names, ...(o.startName ? { origin: from } : {}) });
  };
  const trips = s?.trips ?? [];
  return (
    <Page title={o.title}>
      <PlanMap from={from} to={o.finish?.lonlat} stops={o.stops} width={width - 40} height={Math.round((width - 40) * 0.66)} />
      <T variant="displaySm" style={{ marginTop: 14 }}>{`About ${fmtDuration(o.totalMin)}, ${fmtKm(o.totalKm * 1000, 0)} ${o.finish ? 'one way' : 'there and back'}`}</T>
      {o.newRoads !== 'familiar' ? <T style={{ marginTop: 2 }}>{o.newRoads === 'mostly new' ? 'Mostly roads you’ve never driven' : 'Some roads you’ve never driven'}</T> : null}
      {overBudget(o) ? <T color={t.accentText} style={{ marginTop: 6, fontWeight: '700' }}>{`That’s more than the ${fmtBudget(o.budgetMin!)} you planned for. Leave out a stop to bring it back.`}</T> : null}
      {s?.completedAt ? (
        <View style={{ marginTop: 16 }}>
          <T variant="display">You did it</T>
          <T style={{ marginTop: 2 }}>The places you reached are in Discover, under Been there. A photo helps other people find them.</T>
          {trips.map((j, i) => <BigRow key={j} icon="map-outline" title={trips.length > 1 ? `See trip ${i + 1}` : 'See the trip'} onPress={() => router.push(`/journey/${j}`)} />)}
        </View>
      ) : null}
      <Button testID="plan-go" title="Take me there" icon="navigate" kind="cta" size="lg" onPress={go} style={{ marginTop: 16 }} />
      {s ? null : <Button title="Save it for later" icon="bookmark-outline" kind="secondary" style={{ marginTop: 10 }} onPress={async () => { await save(); toast('Saved. It’s in the Adventure Planner.', 'bookmark'); }} />}
      <T variant="small" style={{ marginTop: 10 }}>This opens your maps app with every stop (Waze takes them one at a time) and records the trip. Set it up before you drive, never while driving.</T>

      <Section title="Your stops">
        <End icon="home-outline" text={o.startName ? `Start from ${o.startName}` : s ? 'Start from where you planned it' : 'Start from here'} />
        {o.stops.map((st, i) => <StopRow key={st.place.id} st={st} n={i + 1} been={!!s?.visited[st.place.id]} onPress={() => open(st)} />)}
        <End icon={o.finish ? 'flag-outline' : 'home-outline'} text={`${o.finish ? `Finish at ${o.finish.name}` : o.startName ? `Back to ${o.startName}` : 'Home'}, ${fmtDuration(o.homeMin)} drive`} />
      </Section>

      <Section title="Good to know">
        <T variant="small">{`${fmtDuration(o.driveMin)} driving and ${fmtDuration(o.visitMin)} at the stops${o.allowanceMin ? `, with ${fmtDuration(o.allowanceMin)} for parking` : ''}. These are estimates from straight lines, not a checked route: real roads, traffic and how long you linger will change them.`}</T>
        {o.finish && o.directMin != null ? <T variant="small" style={{ marginTop: 8 }}>{`Straight to ${o.finish.name} would take about ${fmtDuration(o.directMin)}.`}</T> : null}
        {o.finish ? null : <T variant="small" style={{ marginTop: 8 }}>Want another way home? Turn on Wander on the map before you head back, and roads you’ve never driven show up.</T>}
        <T variant="small" style={{ marginTop: 8 }}>Places from OpenStreetMap and Wikimedia. Check opening times, access, fees, closures and conditions before you go.</T>
      </Section>
      {s ? (
        <Button title="Delete this plan" icon="trash-outline" kind="ghost" style={{ marginTop: 16 }} onPress={() =>
          Alert.alert('Delete this plan?', 'Your recorded journeys and saved places stay.', [
            { text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: async () => { await deleteOuting(s.id); back(); } }])} />
      ) : null}
    </Page>
  );
}

function End({ icon, text }: { icon: IconName; text: string }) {
  const t = useTheme();
  return <Row gap={14} style={{ minHeight: 48 }}><View style={{ width: 34, alignItems: 'center' }}><Ionicons name={icon} size={22} color={t.muted} /></View><T style={{ flex: 1 }}>{text}</T></Row>;
}

/** One stop: its number, its name, what it is, and what to know before going. */
function StopRow({ st, n, been, onPress }: { st: OutingStop; n: number; been: boolean; onPress: () => void }) {
  const t = useTheme(), shut = !!closureFor(st.place);
  const line = `${kindsLabel(st.place)}, ${fmtDuration(st.legMin)} drive`;
  return (
    <View>
      <Pressable testID={`plan-stop-${n}`} onPress={onPress} accessibilityRole="button" accessibilityLabel={`Stop ${n}. ${placeLabel(st.place)}. ${line}${been ? '. You’ve been' : ''}${shut ? '. Closed, see below' : ''}. Open this stop`}
        style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10, minHeight: 76 }, pressed && { opacity: 0.6 }]}>
        {been ? <Ionicons name="checkmark-circle" size={34} color={t.primary} /> : <Num n={n} />}
        <View style={{ flex: 1 }}>
          <T variant="displaySm">{placeLabel(st.place)}</T>
          <T variant="small">{line}</T>
        </View>
        <Ionicons name="chevron-forward" size={20} color={t.muted} />
      </Pressable>
      {shut ? <View style={{ marginLeft: 48, marginBottom: 10 }}><ClosedNote place={st.place} brief /></View> : null}
    </View>
  );
}

/** Everything about one stop, one level down. */
function StopPage({ st, n, count, s }: { st: OutingStop; n: number; count: number; s: SavedOuting | null }) {
  const t = useTheme(), { width } = useWindowDimensions(), p = st.place, been = !!s?.visited[p.id];
  const note = (icon: IconName, text: string, color: string) => <Row key={text} gap={12} style={{ alignItems: 'flex-start' }}><Ionicons name={icon} size={20} color={color} style={{ marginTop: 1 }} /><T style={{ flex: 1 }}>{text}</T></Row>;
  return (
    <Page title={placeLabel(p)} label="Back to the plan" icon="chevron-back">
      <PlacePhoto place={p} width={width - 40} height={Math.round((width - 40) * 0.72)} radius={22} />
      <T variant="displaySm" style={{ marginTop: 14 }}>{p.route ? `Drive it${st.reversed ? ' from the far end' : ''}, about ${fmtKm(p.route.km * 1000, 0)}` : `Stay about ${fmtDuration(st.visitMin)}`}</T>
      <T style={{ marginTop: 2 }}>{`${kindsLabel(p)}. ${st.extra ? 'An extra close by, not on your board.' : st.main ? 'The place this day is about.' : 'On the way.'}`}</T>
      <View style={{ gap: 12, marginTop: 14 }}>
        <ClosedNote place={p} />
        {p.context ? <T>{p.context[0].toUpperCase() + p.context.slice(1)}</T> : null}
        {st.why.map((w) => note('heart-outline', w, t.primary))}
        {st.cautions.map((c) => note('alert-circle-outline', c, t.accentText))}
        <TierLine p={p} />
      </View>
      <View style={{ marginTop: 14 }}>
        <BigRow icon="images-outline" title="See photos" onPress={() => router.push({ pathname: '/place-photos', params: { p: placeParam(p) } })} />
        {s ? (
          <>
            <BigRow icon={been ? 'checkmark-circle' : 'checkmark-circle-outline'} title={been ? 'You’ve been. Undo' : 'I’ve been'} onPress={() => markVisited(s.id, p.id, !been)} />
            {n > 1 ? <BigRow icon="arrow-up" title="Go here earlier" onPress={() => { moveStop(s.id, p.id, -1); toast(`Now stop ${n - 1}`, 'arrow-up'); }} /> : null}
            {n < count ? <BigRow icon="arrow-down" title="Go here later" onPress={() => { moveStop(s.id, p.id, 1); toast(`Now stop ${n + 1}`, 'arrow-down'); }} /> : null}
            {st.main ? null : <BigRow icon="close" title="Leave this stop out" onPress={() => skipStop(s.id, p.id)} />}
          </>
        ) : count > 1 ? <T variant="small" style={{ marginVertical: 8 }}>Save the plan to change the order or leave a stop out.</T> : null}
        <ReportPlaceButton place={p} compact />
      </View>
    </Page>
  );
}
