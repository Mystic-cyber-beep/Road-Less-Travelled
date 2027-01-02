import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';
import { BackButton } from '../../components/BackButton';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GuideMap, useGuidePoster } from '../../components/GuideMap';
import { ClosedNote } from '../../components/ClosedNote';
import { VoiceRow } from '../../components/VoiceRow';
import { useStatusBar } from '../../components/brand';
import { Button, Chip, IconButton, Row, T, ToggleRow } from '../../components/ui';
import { LonLat, haversine } from '../../core/geo';
import { Rise } from '../../components/motion';
import { mapState } from '../../state/mapState';
import { Route, planOf, awayWords, factWords, turnWords } from '../../core/navigation';
import { Place } from '../../core/places';
import { arrivalFor } from '../../services/curation';
import { closedByName, wayToOpenPart } from '../../services/closedAsk';
import { closureFor } from '../../services/closures';
import { getHere, noLocationReason } from '../../services/exploreActions';
import { Trip, keptWords, startGuidance, toldNoRoute, whyNoRoute } from '../../services/guidance';
import { kvGet, kvSet } from '../../data/db';
import { mapsAppsFor, openIn, viaFromParam } from '../../services/navigation';
import { NAV_NAME, realPlace } from '../../core/navApps';
import { NoRoute, PATIENCE_MS, RoutePrefs, routeInTime, routeProvider } from '../../services/routing';
import { placeFromParam } from '../../services/placeGallery';
import { shippedDate } from '../../services/shippedRoads';
import { useDriverLocked } from '../../hooks/useDriverLocked';
import { hasVoice } from '../../services/voice';
import { useApp } from '../../state/store';
import { fmtDuration, fmtKm, fmtShort, radius, useTheme } from '../../theme';

const TOLD = 'nav:told';
/** After this long, say it's slow rather than only spin. */
const SLOW_MS = 6_000;

/**
 * The way to a place the person has already chosen, by car or on foot, before setting out (test builds
 * only, config/release.ts). Choosing the place is asking for the way, so where the phone works it out it starts at once,
 * and only downloads the road map for the area. A route service would be told where they are, so there it waits for a
 * press. The other maps apps are one press away the whole time, and with no answer no line is drawn.
 */
export default function RoutePreview() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const onMap = useApp((s) => s.destination);
  // "Take me there" says where; otherwise the place chosen on the map
  const q = useLocalSearchParams<{ lat?: string; lon?: string; name?: string; walk?: string; arrival?: string; place?: string; now?: string; person?: string; via?: string }>(), via = useMemo(() => viaFromParam(q.via), [q.via]);
  const chosen = useMemo((): { name: string; detail?: string; lonlat: LonLat; arrival?: string } | null => {
    const at: LonLat = [Number(q.lon ?? NaN), Number(q.lat ?? NaN)];
    return realPlace(at) ? { name: q.name || 'the place you chose', lonlat: at, arrival: q.arrival } : onMap;
  }, [q.lat, q.lon, q.name, q.arrival, onMap]);
  const [walk, setWalk] = useState(q.walk === '1');
  const [turns, setTurns] = useState(false);
  const [got, setGot] = useState<string | null>(null);
  const locked = useDriverLocked();
  const { height } = useWindowDimensions(), poster = useGuidePoster();
  const onMapNow = !locked && !!chosen, bar = (onMapNow ? poster.look.night : t.dark) ? 'light' : 'dark';
  useStatusBar(bar, t.dark ? 'light' : 'dark');
  const [prefs, setPrefs] = useState<RoutePrefs>({});
  const [more, setMore] = useState(false);
  const place = useMemo(() => placeFromParam(q.place), [q.place]);
  const by = useMemo(() => routeProvider(), []);
  const [route, setRoute] = useState<Route | null>(null);
  // where the phone works it out it starts by itself, so the page opens already looking
  const [busy, setBusy] = useState(!!by?.onPhone), [from, setFrom] = useState<LonLat | null>(() => mapState.userPos);
  const [auto, setAuto] = useState(false);
  const [helper, setHelper] = useState(false);
  // the day the roads that came with the app are from
  const [mapOf, setMapOf] = useState<number | null>(null);
  useEffect(() => { if (by?.onPhone) shippedDate().then(setMapOf); }, [by]);
  const [problem, setProblem] = useState<string | null>(null);
  // no route in time, or no reception: their maps app instead, right here, with this place filled in
  const [instead, setInstead] = useState<{ saved: string | null; offline: boolean } | null>(null);
  const ask = useRef<AbortController | null>(null);
  useEffect(() => () => ask.current?.abort(), []);

  // a checked car park or entrance, when this is a place that has one
  const trip = useMemo((): Trip | null => {
    if (!chosen) return null;
    if (chosen.arrival) return { name: chosen.name, to: chosen.lonlat, arrival: chosen.arrival, walk, via };
    const a = arrivalFor({ id: `geo:${chosen.lonlat.join()}`, kind: 'area' as Place['kind'], name: chosen.name, lonlat: chosen.lonlat, source: 'osm', info: {} });
    return { name: chosen.name, to: (q.person ? chosen.lonlat : a?.lonlat ?? chosen.lonlat) as LonLat, ...(a && !q.person ? { arrival: a.label } : {}), ...(q.person ? { person: true } : {}), walk, via };
  }, [chosen, walk, q.person, via]);

  // closed by its own official page: that is said before any way there is
  // (somebody waiting inside a closed park is still somebody to go and get)
  const closed = useMemo(() => {
    if (q.person) return null;
    const info = place ? closureFor(place) : null;
    return place && info ? { place, info } : chosen ? closedByName(chosen.name, chosen.lonlat) : null;
  }, [chosen, place, q.person]);
  // no way there at all, unless the part that is open has its own checked entrance
  const shut = !!closed && !wayToOpenPart(closed.place, closed.info);
  // they chose the place, and working it out here tells nobody
  const findNow = useRef<(() => void) | null>(null);
  useEffect(() => { if (!shut && by?.onPhone) findNow.current?.(); }, [walk]);
  // the first time, once: what this is and isn't
  const [told, setTold] = useState(true);
  useEffect(() => { kvGet(TOLD, false).then(setTold).catch(() => {}); }, []);

  if (locked) return (
    <View style={{ flex: 1, backgroundColor: t.bg, justifyContent: 'center', padding: 28, gap: 16 }}>
      <T variant="h2" center>Eyes on the road</T>
      <T center>Choose a route before you leave, or once you’re parked.</T>
      <Button title="Back" icon="arrow-back" kind="secondary" onPress={() => router.back()} />
    </View>
  );
  if (!trip || !chosen) return (
    <View style={{ flex: 1, backgroundColor: t.bg, justifyContent: 'center', padding: 28, gap: 16 }}>
      <T center>Choose where you’re going first.</T>
      <Button title="Search for a place" icon="search" onPress={() => router.replace('/search')} />
      <Button title="Back" icon="arrow-back" kind="secondary" onPress={() => router.back()} />
    </View>
  );

  const clear = () => { ask.current?.abort(); setBusy(false); setGot(null); setRoute(null); setProblem(null); setInstead(null); setTurns(false); };
  const go = (on: boolean) => { if (on !== walk) { clear(); setWalk(on); } };
  // changing your mind about the kind of road works it out again, once there's a route: here that tells nobody
  const like = (p: RoutePrefs) => { const had = !!route; clear(); setPrefs(p); if (had && by?.onPhone) find(p); };
  const find = async (p = prefs) => {
    const c = (ask.current = new AbortController());
    setBusy(true); setProblem(null); setInstead(null); setGot(null);
    const began = Date.now(), slow = setTimeout(() => { if (!c.signal.aborted) setGot('Still getting the roads: the free road map is slow right now. You can wait, or use another maps app.'); }, SLOW_MS);
    try {
      const from = await getHere({ fresh: true });
      if (c.signal.aborted) return;
      setFrom((was) => (was && from && haversine(was, from) < 150 ? was : from)); // a small move is no reason to move the map
      if (!from) { setProblem(await noLocationReason()); return; }
      const r = await routeInTime({ from, to: trip.to, via, walk, prefs: p }, c.signal, by, undefined, Math.max(20_000, PATIENCE_MS - (Date.now() - began)));
      if (c.signal.aborted) return;
      setRoute(r);
      if (by?.onPhone && !walk && !via.length) (require('../../services/phoneRoutes') as typeof import('../../services/phoneRoutes')).streetsBeside(r.line).catch(() => {});
    } catch (e) {
      if (c.signal.aborted) return;
      setProblem(whyNoRoute(e, by, walk));
      if (e instanceof NoRoute && (e.why === 'slow' || e.why === 'offline')) { setInstead({ saved: keptWords(e), offline: e.why === 'offline' }); toldNoRoute(e, Date.now() - began, mapsAppsFor(trip.to, walk, via)); }
    } finally { clearTimeout(slow); if (!c.signal.aborted) { setBusy(false); setGot(null); } }
  };
  findNow.current = () => find();
  const plan = route ? planOf(route, trip.to) : null, top = Math.round(height * 0.44);
  const facts = route ? [route.unsealed ? `${route.unsealed < 950 ? fmtShort(Math.round(route.unsealed / 50) * 50) : fmtKm(route.unsealed)} unsealed` : null, prefs.fresh && route.fresh != null ? `${fmtKm(route.fresh)} you’ve never been on` : null].filter(Boolean).join(' · ') : '';
  const byWay = via.flatMap((v) => v.name ?? []).join(', ');
  const others = route ? factWords({ about: route.about?.filter((f) => f !== 'unsealed') }) : null;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <GuideMap poster={poster} plan={plan} to={trip.to} walk={walk} height={top} under={26} finding={busy && !shut ? from : null} />
      <BackButton float />
      <ScrollView style={{ flex: 1, marginTop: -26, backgroundColor: t.bg, borderTopLeftRadius: 26, borderTopRightRadius: 26 }} contentContainerStyle={{ padding: 20, gap: 14, paddingBottom: shut || instead ? insets.bottom + 20 : 12 }}>
        <View accessible accessibilityLabel={`From where you are now, to ${trip.name}${byWay ? `, by way of ${byWay}` : ''}${trip.arrival ? `. Arriving at: ${trip.arrival}` : chosen.detail ? `, ${chosen.detail}` : ''}`} style={{ gap: 2 }}>
          <T variant="hero">{trip.name}</T>
          {byWay ? <T variant="small">{`By way of ${byWay}`}</T> : null}
          {trip.arrival || chosen.detail ? <T variant="small">{trip.arrival ? `Arriving at: ${trip.arrival}` : chosen.detail}</T> : null}
        </View>
        {closed ? <ClosedNote place={closed.place} /> : null}
        {!told && !shut ? (
          <View accessible style={{ borderRadius: radius.md, backgroundColor: t.cardAlt, padding: 16, gap: 6 }}>
            <T variant="displaySm">Our own directions are new</T>
            <T>They don’t know about traffic or closed roads. Follow the signs and the road first, always.</T>
          </View>
        ) : null}
        {route ? (
          <View accessible style={{ gap: 2 }}>
            <T variant="displaySm">About {fmtDuration(route.duration * 1000)} · {fmtKm(route.distance)}</T>
            {facts ? <T style={{ fontWeight: '800' }}>{facts}</T> : null}
            {others ? <T variant="small">{others}</T> : null}
            {route.note ? <T variant="small">{route.note}</T> : null}
          </View>
        ) : null}
        {route && !walk ? <ToggleRow title="A passenger has the phone" subtitle={helper ? 'Waze and Google Maps stay one tap away while you’re moving.' : 'Off: nothing can be pressed until the car stops.'} value={helper} onChange={setHelper} /> : null}
        {shut ? null : <Row gap={8} style={{ flexWrap: 'wrap' }}>
          <Chip big icon="car" label="Drive" selected={!walk} onPress={() => go(false)} /><Chip big icon="walk" label="Walk" selected={walk} onPress={() => go(true)} />
          {by?.onPhone ? <Chip big icon="sparkles" label="Roads I’ve never been on" selected={!!prefs.fresh} onPress={() => like({ ...prefs, fresh: !prefs.fresh })} /> : null}
          {by?.onPhone && !walk ? <Chip big icon="trail-sign" label="Dirt roads welcome" selected={!!prefs.dirt} onPress={() => like({ ...prefs, dirt: !prefs.dirt })} /> : null}
        </Row>}
        {prefs.dirt && !walk ? <T variant="small">Dirt can be rough, or closed after rain. The map can’t see today’s surface, so turn back if it doesn’t suit your car.</T> : null}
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
        {!by && !shut ? <T>{whyNoRoute(new NoRoute('nobody'))} Your maps app can.</T> : null}
        {instead && problem ? (
          <View style={{ gap: 10 }}>
            <View accessible accessibilityLiveRegion="polite" style={{ gap: 4 }}><T style={{ fontWeight: '800' }}>{problem}</T><T>{instead.offline ? 'Your maps app may still have the way.' : 'Your maps app can take you there now.'}</T></View>
            <Row gap={8} style={{ flexWrap: 'wrap' }}>
              {mapsAppsFor(trip.to, walk, via).map((a) => <Button key={a} title={NAV_NAME[a]} icon="open-outline" onPress={() => { openIn(a, trip.to, { walk, name: trip.name, via }); }} />)}
            </Row>
            <Button title="Keep trying" icon="refresh" kind="secondary" onPress={() => find()} />
            {instead.saved ? <T variant="small">{instead.saved}</T> : null}
          </View>
        ) : problem ? <View accessibilityLiveRegion="polite"><T color={t.danger}>{problem} Your maps app may still have the way.</T></View> : null}
        {route && by && !by.onPhone ? <ToggleRow title="Find a new way if I leave the route" subtitle={`Each time, ${by.name} is told where you are and which way you’re facing. Off: the line stays on the map, and a button asks once you’ve stopped.`} value={auto} onChange={setAuto} /> : null}
        {shut ? null : <VoiceRow />}
        <Row gap={8} style={{ alignItems: 'center' }}>
          <T variant="small" style={{ flex: 1 }}>New, and not yet proven on the road. Signs come first.</T>
          <Button title={more ? 'Close' : 'Good to know'} icon="information-circle" size="sm" kind="ghost" onPress={() => setMore(!more)} />
        </Row>
        {more ? <View style={{ gap: 8 }}>{[
          'These directions have never been tried on a real road.',
          'It doesn’t know today’s traffic, roadworks, floods, fires or closed roads, so the time is an estimate. There may be tolls or gates the map doesn’t have.',
          mapOf ? `The road map is from ${new Date(mapOf).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}. A road opened or changed since then isn’t on it.` : 'A new or changed road may be missing.',
          walk ? 'Footpaths, steps and crossings are only as good as the map.' : 'Banned turns and one-way streets are followed where the map has them. It doesn’t know lanes or speed limits.',
          trip.arrival || trip.person ? null : 'We haven’t checked where to park or enter.',
          by?.onPhone ? 'The phone works the way out itself, so nobody is told where you are or where you’re going. Roads it doesn’t have yet come from OpenStreetMap, which sees only the area.' : null,
          by?.onPhone ? 'Leave the route and it finds a new way by itself, even with no reception.' : null,
          hasVoice() ? 'Directions are spoken by your phone and the screen stays on, which uses battery.' : 'This build has no voice yet. The screen stays on, which uses battery.',
          route ? `Route by ${route.by}. ${route.credit}.` : 'Map © OpenStreetMap contributors.',
        ].filter(Boolean).map((x) => <T key={x} variant="small">{x}</T>)}</View> : null}
      </ScrollView>
      {/* always in reach, however much there is to read above it; and the other maps apps beside it from the first moment */}
      {shut || instead ? null : (
        <View style={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: insets.bottom + 12, gap: 8, backgroundColor: t.bg }}>
          {!route && got ? <T variant="small" center>{got}</T> : null}
          {route ? <Rise><Button title="Start" icon="navigate" kind="cta" size="xl" onPress={() => { kvSet(TOLD, true).catch(() => {}); startGuidance({ ...trip, prefs, helper: helper && !walk, ...(place ? { place } : {}) }, route, { by, auto }); router.push('/nav/guide'); }} /></Rise>
            : busy ? (from ? <View accessible accessibilityRole="progressbar" accessibilityLiveRegion="polite" accessibilityLabel="Finding the way" style={{ height: 1 }} /> : <T variant="small" center>Finding the way</T>)
            : by ? <Button title={problem ? 'Try again' : 'Show the route'} icon="map" size="xl" onPress={() => find()} /> : null}
          {by && !by.onPhone && !route ? <T variant="small">{`This tells ${by.name} where you are and where you’re going, once. Nobody else is told.`}</T> : null}
          <Row gap={8} style={{ alignItems: 'center' }}>
            <T variant="small">Or use</T>
            {mapsAppsFor(trip.to, walk, via).map((a) => <Button key={a} title={NAV_NAME[a]} kind="secondary" style={{ flex: 1, paddingHorizontal: 6 }} onPress={() => { openIn(a, trip.to, { walk, name: trip.name, via }); }} />)}
          </Row>
        </View>
      )}
    </View>
  );
}
