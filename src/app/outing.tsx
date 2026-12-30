import { closureFor } from '../services/closures';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { EmptyState } from '../components/EmptyState';
import { PlacePhoto } from '../components/PlacePhoto';
import { StatusTag } from '../components/brand';
import { Button, Card, Row, T } from '../components/ui';
import { LonLat } from '../core/geo';
import { Outing, OutingStop, fmtBudget, fmtDuration, outingWaypoints, overBudget } from '../core/outings';
import { PLACE_KINDS, kindsLabel, placeLabel } from '../core/places';
import { openDirections } from '../services/navigation';
import { RoutePreview } from '../components/RoutePreview';
import { ReportPlaceButton } from '../components/ReportPlace';
import { deleteOuting, markVisited, moveStop, plannedOuting, saveOuting, skipStop, useSavedOutings } from '../services/outings';
import { heroOf, placeParam, usePlaceGallery } from '../services/placeGallery';
import { startJourney } from '../services/tracking';
import { store, toast } from '../state/store';
import { fmtKm, radius, useTheme } from '../theme';
import { OutingSummary } from '../components/OutingSummary';
import { TierLine } from '../components/TierLine';

/** One outing as an itinerary: follow it, skip or reorder stops, save it, tick off where you've been. */
export default function OutingScreen() {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const { id, plan } = useLocalSearchParams<{ id?: string; plan?: string }>();
  const saved = useSavedOutings();
  const [savedId, setSavedId] = useState<string | undefined>(id);
  useEffect(() => { if (id) setSavedId(id); }, [id]);
  const s = saved?.find((x) => x.id === savedId) ?? null;
  const draft = !savedId && plan ? plannedOuting(plan) : null;
  const from: LonLat | null = s?.from ?? draft?.from ?? null;
  const o: Outing | null = s?.outing ?? draft?.outing ?? null;
  if (!o || !from) {
    return saved === null ? null : (
      <View style={{ flex: 1, backgroundColor: t.bg, padding: 16 }}>
        <EmptyState title="Time for a new plan" text="This one isn’t on your phone any more. Tell us how long you’ve got and we’ll find somewhere worth going." action="Show me somewhere close" onPress={() => router.replace('/how-long')}
          also={{ title: 'Open the Adventure Planner', onPress: () => router.replace('/plan') }} />
      </View>
    );
  }
  const main = o.stops.find((x) => x.main)!;
  const ensureSaved = async () => {
    if (s) return s.id;
    const n = await saveOuting(from, o);
    setSavedId(n.id);
    return n.id;
  };
  const go = async () => {
    const sid = await ensureSaved();
    if (!store.get().recording) {
      const r = await startJourney('driver');
      if (r.ok) toast('Recording your outing. You can lock your phone now.', 'radio-button-on');
    }
    const left = o.stops.filter((x) => !s?.visited[x.place.id]), stops = outingWaypoints({ stops: left });
    const names = [...left.flatMap((x) => outingWaypoints({ stops: [x] }).map(() => placeLabel(x.place))), o.finish?.name ?? 'Back to the start'];
    // directions through the stops you haven't been to, ending at the finish (or back where you
    // started); a chosen start that isn't where you are is the route's origin
    openDirections(o.finish?.lonlat ?? from, { waypoints: stops, names, ...(o.startName ? { origin: from } : {}) });
    return sid;
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ paddingBottom: 48 }}>
      <PlacePhoto place={main.place} width={width} height={220} />
      <View style={{ padding: 16, gap: 12 }}>
        <Row gap={8}><T variant="eyebrow">{o.style}</T></Row>
        <T variant="display">{o.title}</T>
        <OutingSummary o={o} />
        <RoutePreview from={from} to={o.finish?.lonlat} stops={o.stops} width={width - 32} />
        <T variant="small">Estimated: {fmtDuration(o.driveMin)} driving, {fmtDuration(o.visitMin)} at the stops (walking there included){o.allowanceMin ? ` and ${fmtDuration(o.allowanceMin)} for parking and getting out` : ''}. Drive times come from straight-line distance, not a checked route: real roads, traffic and how long you linger will change it; after the trip, Journeys shows what you actually drove.</T>
        {o.budgetMin != null ? (
          <T variant="small" color={overBudget(o) ? t.accentText : t.muted}>{overBudget(o)
            ? `With your changes this is now about ${fmtBudget(Math.ceil(o.totalMin / 5) * 5)}, more than the ${fmtBudget(o.budgetMin)} you planned for. Skip a stop to bring it back.`
            : `Planned to fit in ${fmtBudget(o.budgetMin)}.`}</T>
        ) : null}
        {s?.completedAt ? (
          <Card style={{ gap: 4, borderWidth: 1, borderColor: t.primary }}>
            <Row gap={8}><Ionicons name="ribbon" size={20} color={t.primary} /><T style={{ fontWeight: '800', color: t.primary }}>Outing done</T></Row>
            <T variant="small">The places you reached are in Discoveries under Been there. Was it worth it? Add a photo to help others find them.</T>
            {(s.trips ?? []).map((j, i) => (
              <Button key={j} title={(s.trips ?? []).length > 1 ? `See trip ${i + 1} in Journeys` : 'See the trip in Journeys'} icon="map-outline" kind="ghost" size="sm" onPress={() => router.push(`/journey/${j}`)} />
            ))}
          </Card>
        ) : null}
        <Row gap={8}>
          <Button title={s ? 'Start outing' : 'Save & start'} icon="navigate" style={{ flex: 1.2 }} onPress={go} />
          {s ? null : <Button title="Save for later" icon="bookmark-outline" kind="secondary" style={{ flex: 1 }} onPress={async () => { await ensureSaved(); toast('Outing saved. It’s in the Adventure Planner.', 'bookmark'); }} />}
        </Row>
        <T variant="small" color={t.muted}>Start opens your maps app with every stop (Waze takes them one at a time), and records the trip. Set everything up before you drive: never use the phone while driving.</T>

        <T variant="eyebrow" style={{ marginTop: 8 }}>The plan</T>
        <Leg icon="home" text={o.startName ? `Start from ${o.startName}` : s ? 'Start from where you planned it' : 'Start from here'} />
        {o.stops.map((st, i) => (
          <View key={st.place.id} style={{ gap: 8 }}>
            <Leg icon="car" text={`about ${fmtDuration(st.legMin)} · ${fmtKm(st.legKm * 1000, 0)}`} />
            <StopCard st={st} n={i + 1} count={o.stops.length} savedId={s?.id ?? null} visited={!!s?.visited[st.place.id]} />
          </View>
        ))}
        <Leg icon={o.finish ? 'flag' : 'car'} text={`about ${fmtDuration(o.homeMin)} · ${fmtKm(o.homeKm * 1000, 0)} ${o.finish ? `to ${o.finish.name} (finish)` : o.startName ? `back to ${o.startName}` : 'home'}`} />
        {o.finish ? null : <Card style={{ gap: 6, backgroundColor: t.paper }}>
          <Row gap={8}><Ionicons name="compass" size={18} color={t.primary} /><T style={{ fontWeight: '800' }}>A different way home?</T></Row>
          <T variant="small">Turn on Wander on the map before you head back: roads you’ve never driven show in amber, so you can choose a new route home.</T>
        </Card>}
        {s ? (
          <Button title="Delete this outing" icon="trash-outline" kind="ghost" size="sm" onPress={() =>
            Alert.alert('Delete this outing?', 'Your recorded journeys and saved places stay.', [
              { text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: async () => { await deleteOuting(s.id); router.back(); } }])} />
        ) : null}
        <T variant="small" center>Places from OpenStreetMap and Wikimedia. Check opening times, access, fees, closures and conditions before you go.</T>
      </View>
    </ScrollView>
  );
}

function Leg({ icon, text }: { icon: any; text: string }) {
  const t = useTheme();
  return (
    <Row gap={10} style={{ paddingLeft: 10 }}>
      <View style={{ width: 2, height: 22, backgroundColor: t.border, marginRight: 6 }} />
      <Ionicons name={icon} size={15} color={t.muted} />
      <T variant="small">{text}</T>
    </Row>
  );
}

function StopCard({ st, n, count, savedId, visited }: { st: OutingStop; n: number; count: number; savedId: string | null; visited: boolean }) {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const k = PLACE_KINDS[st.place.kind], shut = closureFor(st.place); // it may have closed since the day was planned
  // the destination's photo already leads the page: its card shows another view, when there is one
  const gallery = usePlaceGallery(st.main ? st.place : null);
  const avoid = st.main && gallery.length > 1 ? heroOf(st.place, gallery)?.key : undefined;
  return (
    <Card style={{ padding: 0, overflow: 'hidden', borderWidth: st.main ? 2 : 0, borderColor: t.accent }}>
      <PlacePhoto place={st.place} width={width - 32 - (st.main ? 4 : 0)} height={140} avoid={avoid} />
      <View style={{ padding: 14, gap: 8 }}>
        <Row gap={8}>
          <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: st.main ? t.accent : k.color, alignItems: 'center', justifyContent: 'center' }}>
            <T style={{ color: '#fff', fontSize: 12, fontWeight: '800' }}>{n}</T>
          </View>
          <T variant="label" color={t.accentText} style={{ flex: 1 }}>{st.main ? 'The destination · ' : st.extra ? 'Extra nearby, not on your board · ' : 'On the way · '}{kindsLabel(st.place)}</T>
          {visited ? <Ionicons name="checkmark-circle" size={20} color={t.primary} /> : null}
        </Row>
        <T style={{ fontFamily: 'Barlow_700Bold', fontSize: 20, lineHeight: 25 }}>{st.place.name}</T>
        {shut ? <Row gap={8} style={{ alignItems: 'flex-start' }}><Ionicons name="alert-circle" size={20} color={t.accentText} /><T style={{ flex: 1, fontWeight: '700' }} color={t.accentText}>{shut.note}</T></Row> : null}
        <TierLine p={st.place} />
        <ReportPlaceButton place={st.place} compact />
        {st.place.context ? <T variant="small" color={t.muted}>{st.place.context[0].toUpperCase() + st.place.context.slice(1)}</T> : null}
        {st.place.route
          ? <Row gap={5}><Ionicons name="car-sport-outline" size={14} color={t.muted} /><T variant="small">Drive it{st.reversed ? ' (from the far end)' : ''}: about {fmtKm(st.place.route.km * 1000, 0)}</T></Row>
          : <Row gap={5}><Ionicons name="hourglass-outline" size={14} color={t.muted} /><T variant="small">Plan about {fmtDuration(st.visitMin)} here</T></Row>}
        <View style={{ gap: 4 }}>
          {st.why.map((w) => <Row key={w} gap={6} style={{ alignItems: 'flex-start' }}><Ionicons name="star" size={12} color={t.accent} style={{ marginTop: 3 }} /><T variant="small" style={{ flex: 1 }}>{w}</T></Row>)}
          {st.cautions.map((c) => <Row key={c} gap={6} style={{ alignItems: 'flex-start' }}><Ionicons name="alert-circle-outline" size={13} color={t.muted} style={{ marginTop: 2 }} /><T variant="small" color={t.muted} style={{ flex: 1 }}>{c}</T></Row>)}
        </View>
        <Row gap={6} style={{ flexWrap: 'wrap' }}>
          <Button title="Photos" icon="images-outline" size="sm" kind="ghost" onPress={() => router.push({ pathname: '/place-photos', params: { p: placeParam(st.place) } })} />
          {savedId ? (
            <>
              <Button title={visited ? 'Visited' : 'I’ve been'} icon={visited ? 'checkmark-circle' : 'checkmark-circle-outline'} size="sm" kind="ghost" onPress={() => markVisited(savedId, st.place.id, !visited)} />
              {n > 1 ? <IconBtn icon="arrow-up" label="Move earlier" onPress={() => moveStop(savedId, st.place.id, -1)} /> : null}
              {n < count ? <IconBtn icon="arrow-down" label="Move later" onPress={() => moveStop(savedId, st.place.id, 1)} /> : null}
              {!st.main ? <Button title="Skip" icon="close" size="sm" kind="ghost" onPress={() => skipStop(savedId, st.place.id)} /> : null}
            </>
          ) : null}
        </Row>
      </View>
    </Card>
  );
}

function IconBtn({ icon, label, onPress }: { icon: any; label: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6}
      style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: t.cardAlt }}>
      <Ionicons name={icon} size={18} color={t.primary} />
    </Pressable>
  );
}
