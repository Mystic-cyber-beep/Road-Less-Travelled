import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ExploreMap, ExploreMapHandle } from '../../components/ExploreMap';
import { Button, Chip, Row, T, ToggleRow } from '../../components/ui';
import { LonLat } from '../../core/geo';
import { Route, awayWords, factWords, turnWords } from '../../core/navigation';
import { Place } from '../../core/places';
import { arrivalFor } from '../../services/curation';
import { getHere, noLocationReason } from '../../services/exploreActions';
import { Trip, startGuidance, whyNoRoute } from '../../services/guidance';
import { openDirections } from '../../services/navigation';
import { realPlace } from '../../core/navApps';
import { NoRoute, getRoute, routeProvider } from '../../services/routing';
import { useDriverLocked } from '../../hooks/useDriverLocked';
import { useApp } from '../../state/store';
import { fmtDuration, fmtKm, useTheme } from '../../theme';

/**
 * The way to a place the person has already chosen, by car or on foot, before setting out (test builds
 * only, config/release.ts). Nothing is worked out until they tap: with a route service, asking tells it
 * where they are; without one the phone does it, and only downloads the road map for the area. With no
 * answer, no line is drawn: their own maps app is always there instead.
 */
export default function RoutePreview() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const onMap = useApp((s) => s.destination);
  // "Take me there" says where; otherwise the place chosen on the map
  const q = useLocalSearchParams<{ lat?: string; lon?: string; name?: string; walk?: string; arrival?: string }>();
  const chosen = useMemo((): { name: string; detail?: string; lonlat: LonLat; arrival?: string } | null => {
    const at: LonLat = [Number(q.lon ?? NaN), Number(q.lat ?? NaN)];
    return realPlace(at) ? { name: q.name || 'the place you chose', lonlat: at, arrival: q.arrival } : onMap;
  }, [q.lat, q.lon, q.name, q.arrival, onMap]);
  const [walk, setWalk] = useState(q.walk === '1');
  const [turns, setTurns] = useState(false);
  const [got, setGot] = useState<string | null>(null);
  const locked = useDriverLocked();
  const map = useRef<ExploreMapHandle>(null);
  const by = useMemo(() => routeProvider(), []);
  const [route, setRoute] = useState<Route | null>(null);
  const [busy, setBusy] = useState(false);
  const [auto, setAuto] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const ask = useRef<AbortController | null>(null);
  useEffect(() => () => ask.current?.abort(), []);

  // a checked car park or entrance, when this is a place that has one
  const trip = useMemo((): Trip | null => {
    if (!chosen) return null;
    if (chosen.arrival) return { name: chosen.name, to: chosen.lonlat, arrival: chosen.arrival, walk };
    const a = arrivalFor({ id: `geo:${chosen.lonlat.join()}`, kind: 'area' as Place['kind'], name: chosen.name, lonlat: chosen.lonlat, source: 'osm', info: {} });
    return { name: chosen.name, to: (a?.lonlat ?? chosen.lonlat) as LonLat, ...(a ? { arrival: a.label } : {}), walk };
  }, [chosen, walk]);

  if (locked) return (
    <View style={{ flex: 1, backgroundColor: t.bg, justifyContent: 'center', padding: 28, gap: 16 }}>
      <T variant="h2" center>Eyes on the road</T>
      <T center>Choose a route before you leave, or once you’re parked.</T>
    </View>
  );
  if (!trip || !chosen) return (
    <View style={{ flex: 1, backgroundColor: t.bg, justifyContent: 'center', padding: 28, gap: 16 }}>
      <T center>Choose where you’re going first.</T>
      <Button title="Search for a place" icon="search" onPress={() => router.replace('/search')} />
    </View>
  );

  const go = (on: boolean) => { if (on === walk) return; ask.current?.abort(); setBusy(false); setGot(null); setRoute(null); setProblem(null); setTurns(false); setWalk(on); };
  const find = async () => {
    const c = (ask.current = new AbortController());
    setBusy(true); setProblem(null); setGot(null);
    try {
      const from = await getHere();
      if (c.signal.aborted) return;
      if (!from) { setProblem(await noLocationReason()); return; }
      const r = await getRoute({ from, to: trip.to, walk }, c.signal, by, (d, n) => { if (!c.signal.aborted) setGot(`Getting the road map: ${d} of ${n}`); });
      if (c.signal.aborted) return;
      setRoute(r);
      setTimeout(() => map.current?.fitTo(r.line, { top: 60, bottom: 60, left: 40, right: 40 }), 300);
    } catch (e) { if (!c.signal.aborted) setProblem(whyNoRoute(e, by, walk)); } finally { if (!c.signal.aborted) { setBusy(false); setGot(null); } }
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <View style={{ flex: 1, minHeight: 160 }}>
        <ExploreMap ref={map} initial={{ center: trip.to, zoom: 12 }} destination={trip.to} route={route?.line ?? null} prefetchRoads={false} showExplored={false} />
      </View>
      <ScrollView style={{ maxHeight: '58%', flexGrow: 0 }} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 16 }}>
        <T variant="small" style={{ fontWeight: '800' }}>Test only. These directions have never been tried on a road.</T>
        <Row gap={8}><Chip label="Drive" selected={!walk} onPress={() => go(false)} /><Chip label="Walk" selected={walk} onPress={() => go(true)} /></Row>
        <View accessible accessibilityLabel={`From where you are now, to ${trip.name}${chosen.detail ? `, ${chosen.detail}` : ''}`} style={{ gap: 4 }}>
          <Row gap={8}><Ionicons name="navigate" size={18} color={t.muted} /><T style={{ flex: 1 }}>From where you are now</T></Row>
          <Row gap={8} style={{ alignItems: 'flex-start' }}>
            <Ionicons name="flag" size={18} color={t.primary} />
            <View style={{ flex: 1 }}>
              <T style={{ fontWeight: '800' }}>To {trip.name}</T>
              {chosen.detail ? <T variant="small">{chosen.detail}</T> : null}
              <T variant="small">{trip.arrival ? `Arriving at: ${trip.arrival}` : 'We haven’t checked where to park or enter.'}</T>
            </View>
          </Row>
        </View>
        {route ? (
          <View accessible style={{ gap: 2 }}>
            <T variant="title">About {fmtKm(route.distance)} · about {fmtDuration(route.duration * 1000)}</T>
            {factWords(route) ? <T variant="small">{factWords(route)}</T> : null}
            {route.note ? <T variant="small">{route.note}</T> : null}
            <T variant="small">An estimate that doesn’t know today’s traffic, roadworks or closures. Signs and road rules come first.</T>
            <T variant="small">Route by {route.by} · {route.credit}</T>
          </View>
        ) : null}
        {route ? (
          <View style={{ gap: 8 }}>
            <Button title={turns ? 'Hide the turns' : `See the ${route.steps.length} steps`} icon="list" size="sm" kind="ghost" onPress={() => setTurns(!turns)} />
            {turns ? route.steps.map((s, i) => (
              <Row key={i} gap={10} style={{ alignItems: 'flex-start' }}>
                <T variant="small" style={{ width: 64, textAlign: 'right' }}>{s.at < 1 ? 'Start' : awayWords(Math.max(30, s.at))}</T>
                <T style={{ flex: 1 }}>{turnWords(s)}{s.turn === 'arrive' ? ` at ${trip.arrival ?? trip.name}` : ''}</T>
              </Row>
            )) : null}
          </View>
        ) : null}
        {!by ? <T>{whyNoRoute(new NoRoute('nobody'))} Your maps app can.</T> : null}
        {problem ? <View accessibilityLiveRegion="polite"><T color={t.danger}>{problem} Your maps app may still have the way.</T></View> : null}
        {by && !route ? (
          <View style={{ gap: 6 }}>
            <Button title={problem ? 'Try again' : 'Show the route'} icon="map" loading={busy} onPress={find} />
            {got ? <T variant="small">{got}</T> : null}
            <T variant="small">{by.onPhone ? 'Worked out on this phone, so nobody is told where you are or where you’re going. Roads it doesn’t have yet are downloaded from OpenStreetMap, which sees only the area.' : `This tells ${by.name} where you are and where you’re going, once. Nobody else is told.`}</T>
          </View>
        ) : null}
        {route && by?.onPhone ? <T variant="small">If you leave the route, the phone finds a new way by itself, even with no reception.</T> : null}
        {route && by && !by.onPhone ? <ToggleRow title="Find a new way if I leave the route" subtitle={`Each time, ${by.name} is told where you are and which way you’re facing. Off: the line stays on the map, and a button asks once you’ve stopped.`} value={auto} onChange={setAuto} /> : null}
        {route ? <Button title="Start directions" icon="navigate" onPress={() => { startGuidance(trip, route, { by, auto }); router.push('/nav/guide'); }} /> : null}
        <Button title="Open in Waze, Google or Apple" icon="open-outline" kind="secondary" onPress={() => { openDirections(trip.to, { ask: true, elsewhere: true, walk, names: [trip.name] }); }} />
      </ScrollView>
    </View>
  );
}
