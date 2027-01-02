import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, Pressable, View, useWindowDimensions } from 'react-native';
import { driveSaid } from '../core/driveEstimate';
import { ClosedNote } from '../components/ClosedNote';
import { EmptyState } from '../components/EmptyState';
import { PhotoOver, PlaceCard } from '../components/PlaceCard';
import { BeforeYouGo } from '../components/BeforeYouGo';
import { PlainPage } from '../components/PlainPage';
import { PlanMap } from '../components/PlanMap';
import { WarningLine, stopWords, whereName } from '../components/PlanStops';
import { ScaleBar } from '../components/DurationScale';
import { clock } from '../core/live';
import { ReportPlaceButton } from '../components/ReportPlace';
import { TierLine, VisitNote } from '../components/TierLine';
import { BigRow, Button, IconName, Row, Section, T } from '../components/ui';
import { LonLat } from '../core/geo';
import { Outing, OutingStop, fmtBudget, fmtDuration, outingWaypoints, overBudget } from '../core/outings';
import { accessSentence, kindsLabel, placeLabel } from '../core/places';
import { accessRead } from '../services/catalogue';
import { openDirections } from '../services/navigation';
import { SavedOuting, deleteOuting, markVisited, moveStop, plannedOuting, saveOuting, skipStop, useSavedOutings } from '../services/outings';
import { goodPhotos, placeParam } from '../services/placeGallery';
import { startJourney } from '../services/tracking';
import { store, toast } from '../state/store';
import { fmtKm, useTheme } from '../theme';

const back = () => (router.canGoBack() ? router.back() : router.replace('/plan'));

/** A plan, opened: the day on a map, one way to start it, and its stops in order. A stop opens on a page of its own (`stop`). */
/** A day made from a board is called after the place it is for, not after the board. */
const dayName = (o: Outing) => (o.id.startsWith('board:') && o.stops.length && !/^Day \d/.test(o.title) ? placeLabel((o.stops.find((x) => x.main) ?? o.stops[0]).place) : o.title);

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
      <PlainPage title="Your plan" label="Close the plan" icon="close" home="/plan">
        <EmptyState title="Time for a new plan" text="This one isn’t on your phone any more. Tell us how long you’ve got and we’ll find somewhere worth going." action="Show me somewhere close" onPress={() => router.replace('/how-long')}
          also={{ title: 'Plan a day out', onPress: () => router.replace('/plan') }} />
      </PlainPage>
    );
  }
  return n >= 0 ? <StopPage st={o.stops[n]} n={n + 1} count={o.stops.length} s={s} /> : <PlanPage o={o} from={from} s={s} onSaved={setSavedId} open={(st) => router.push({ pathname: '/outing', params: { ...(s ? { id: s.id } : { plan: plan! }), stop: st.place.id } })} />;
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
    const names = [...left.flatMap((x) => outingWaypoints({ stops: [x] }).map((_, i, all) => (i && i < all.length - 1 ? `Along the road ${i}` : i || all.length === 1 ? placeLabel(x.place) : `The start of ${placeLabel(x.place)}`))), o.finish?.name ?? 'Back to the start'];
    // directions through the stops you haven't been to, ending at the finish (or back where you
    // started); a chosen start that isn't where you are is the route's origin
    openDirections(o.finish?.lonlat ?? from, { waypoints: stops, names, ...(o.startName ? { origin: from } : {}) });
  };
  const trips = s?.trips ?? [];
  return (
    <PlainPage title={dayName(o)} label="Close the plan" icon="close" home="/plan">
      <DayAhead o={o} open={open} go={go} saved={!!s} save={save} />
      <Section title="On the map">
      <PlanMap from={from} to={o.finish?.lonlat} stops={o.stops} width={width - 40} height={Math.round((width - 40) * 0.66)} />
      </Section>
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
      <T variant="small" style={{ marginTop: 10 }}>This opens your maps app with every stop (Waze takes them one at a time) and records the trip. Set it up before you drive, never while driving.</T>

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
    </PlainPage>
  );
}

const HALF = 30 * 60_000;
/** The day as it will feel: the place it is about, when to leave, and each stop at its time with its picture. */
function DayAhead({ o, open, go, saved, save }: { o: Outing; open: (st: OutingStop) => void; go: () => void; saved: boolean; save: () => Promise<void> }) {
  const t = useTheme(), { width } = useWindowDimensions(), w = width - 40;
  const [first] = useState(() => { const d = new Date(); if (d.getHours() >= 15) d.setDate(d.getDate() + 1); d.setHours(6, 0, 0, 0); return d.getTime(); });
  const [at, setAt] = useState(6), leave = first + at * HALF, round = (x: number) => clock(Math.round(x / 300_000) * 300_000);
  let now = leave;
  const stops = o.stops.map((st) => { now += st.legMin * 60_000; const there = now; now += (st.visitMin + 5) * 60_000; return { st, there }; }), home = leave + o.totalMin * 60_000;
  const main = o.stops.find((x) => x.main) ?? o.stops[0], rest = o.stops.length - 1;
  const [lost, setLost] = useState(false), [lead, second] = goodPhotos(main.place), danger = o.stops.map((st) => ({ name: placeLabel(st.place), texts: stopWords(st) }));
  const drive = (min: number) => <Row gap={14} style={{ minHeight: 56, paddingLeft: 12 }}><View style={{ width: 0, height: 56, borderLeftWidth: 4, borderStyle: 'dotted', borderColor: t.primary }} /><Ionicons name="car-outline" size={20} color={t.muted} /><T style={{ color: t.muted }}>{`${driveSaid(min)} on the road`}</T></Row>;
  const time = (x: number, word: string) => <Row gap={10} style={{ alignItems: 'baseline' }}><T cap={1.4} style={{ fontFamily: 'Barlow_700Bold', fontSize: 24, lineHeight: 30, color: t.primary }}>{round(x)}</T><T style={{ fontSize: 16, fontWeight: '700', flex: 1 }}>{word}</T></Row>;
  return (
    <View style={{ gap: 16 }}>
      {lead && !lost ? <View style={{ marginHorizontal: -20 }}><PhotoOver photo={lead} name={placeLabel(main.place)} width={width} height={Math.round(width * 0.92)} pad={20} onLost={() => setLost(true)} /></View> : <PlaceCard place={main.place} photo={null} width={w} ratio={0.85} />}
      <T style={{ fontSize: 18, lineHeight: 26 }}>{`${main.why[0] ?? kindsLabel(main.place)}${rest ? ` And ${rest === 1 ? 'a good stop' : `${rest} good stops`} on the way.` : ''}`}</T>
      <View style={{ backgroundColor: t.card, borderRadius: 24, padding: 16, gap: 4 }}>
        <T center style={{ fontWeight: '800' }}>Leave at</T>
        <ScaleBar at={at} count={29} onChange={setAt} big={clock(leave)} small={`Home about ${round(home)}`} label="Leave at" said={`${clock(leave)}, home about ${round(home)}`} ticks={[0, 6, 12, 18, 24].map((i) => ({ at: i, text: clock(first + i * HALF).replace(':00', '') }))} less="Earlier" more="Later" />
      </View>
      <BeforeYouGo items={danger} />
      <Button testID="outing-go" title="Let’s go" icon="navigate" kind="cta" size="lg" onPress={go} />
      {saved ? null : <Button title="Save it for later" icon="bookmark-outline" kind="secondary" size="lg" onPress={async () => { await save(); toast('Saved. You’ll find it under “Plan a day out”.', 'bookmark'); }} />}
      <Section title="How the day goes">
        {time(leave, o.startName ? `Leave from ${whereName(o.startName)}` : 'Out the door')}
        {stops.map(({ st, there }, i) => (
          <View key={st.place.id}>
            {drive(st.legMin)}
            <View style={{ gap: 8 }}>
              <Pressable testID={`plan-stop-${i + 1}`} onPress={() => open(st)} accessibilityRole="button" accessibilityLabel={`${round(there)}. ${placeLabel(st.place)}. ${fmtDuration(st.visitMin)} there. Open this stop`} style={{ minHeight: 48, justifyContent: 'center' }}>{time(there, placeLabel(st.place))}</Pressable>
              {st.main ? (second && !lost ? <PhotoOver photo={second} name={placeLabel(st.place)} width={w} height={Math.round(w * 0.66)} /> : null)
                : <PlaceCard place={st.place} width={Math.round(w * 0.88)} ratio={0.62} line={st.place.route ? `Drive it, about ${fmtKm(st.place.route.km * 1000, 0)}` : `${fmtDuration(st.visitMin)} to enjoy it`} onPress={() => open(st)} />}
              <T style={{ fontSize: 16, lineHeight: 23 }}>{st.main ? `What the day is for. ${fmtDuration(st.visitMin)} to enjoy it.` : st.why[0] ?? kindsLabel(st.place)}</T>
              <WarningLine texts={stopWords(st)} />
            </View>
          </View>
        ))}
        {drive(o.homeMin)}
        {time(home, o.finish ? `There: ${o.finish.name}` : 'Home, with a story')}
      </Section>
    </View>
  );
}

/** The map keeps some hours in a code ("Apr Su[1]-Oct"): say what it means for you instead of printing it. */
const readable = (c: string) => (/^Hours on the map:.*\[/.test(c) ? 'Its hours change through the year: check before you go' : c);

/** Everything about one stop, one level down. */
function StopPage({ st, n, count, s }: { st: OutingStop; n: number; count: number; s: SavedOuting | null }) {
  const t = useTheme(), { width } = useWindowDimensions(), p = st.place, [gone, setGone] = useState(false), photo = gone ? null : goodPhotos(p)[0] ?? null, been = !!s?.visited[p.id], read = accessRead(p) ?? accessSentence(p);
  const note = (icon: IconName, text: string, color: string) => <Row key={text} gap={12} style={{ alignItems: 'flex-start' }}><Ionicons name={icon} size={20} color={color} style={{ marginTop: 1 }} /><T style={{ flex: 1 }}>{text}</T></Row>;
  return (
    <PlainPage title={placeLabel(p)} label="Back to the plan" home="/plan">
      {photo ? <PhotoOver photo={photo} name={placeLabel(p)} width={width - 40} height={Math.round((width - 40) * 0.72)} onLost={() => setGone(true)} /> : <PlaceCard place={p} photo={null} width={width - 40} />}
      <T variant="displaySm" style={{ marginTop: 14 }}>{p.route ? `Drive it${st.reversed ? ' from the far end' : ''}, about ${fmtKm(p.route.km * 1000, 0)}` : `Stay about ${fmtDuration(st.visitMin)}`}</T>
      <T style={{ marginTop: 2 }}>{`${kindsLabel(p)}. ${st.extra ? 'An extra close by, not on your board.' : st.main ? 'The place this day is about.' : 'On the way.'}`}</T>
      <View style={{ gap: 12, marginTop: 14 }}>
        <ClosedNote place={p} />
        {p.context ? <T>{p.context[0].toUpperCase() + p.context.slice(1)}</T> : null}
        {st.why.map((w) => note('heart-outline', w, t.primary))}
        {st.cautions.filter((c) => c !== read && c !== `Access: ${read}`).map((c) => note('alert-circle-outline', readable(c), t.accentText))}
        <VisitNote p={p} />
        <TierLine p={p} dated />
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
    </PlainPage>
  );
}
