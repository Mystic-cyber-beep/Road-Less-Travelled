import { Ionicons } from '@expo/vector-icons';
import { Camera, CameraRef, Layer, Map, Marker } from '@maplibre/maplibre-react-native';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MapSource } from '../../components/MapSource';
import { BIG, Figure } from '../../components/SmallSteps';
import { useReduceMotion } from '../../components/TripMap';
import { Topo } from '../../components/art';
import { Button, IconButton, T } from '../../components/ui';
import { LonLat, bearing, haversine, simplify } from '../../core/geo';
import { Call, callBig, callWords, listed } from '../../core/leftRight';
import { useDriverLocked } from '../../hooks/useDriverLocked';
import { Prefs, beginLeftRight, endLeftRight, hasVoice, leftRightPrefs, setLeftRightPrefs, setOffFrom, stopCalls, useLeftRight, wasLeftRight } from '../../services/leftRight';
import { openDirections } from '../../services/navigation';
import { processJourney } from '../../services/processing';
import { finishJourney, resumeJourney, startJourney } from '../../services/tracking';
import { store, toast, useApp } from '../../state/store';
import { MAP_STYLES, MAP_STYLE_FALLBACK, fmtKm, useTheme } from '../../theme';

type Who = 'passenger' | 'driver' | 'walk';
const WHO: { key: Who; icon: React.ComponentProps<typeof Ionicons>['name']; title: string }[] = [
  { key: 'passenger', icon: 'people', title: 'A passenger has the phone' },
  { key: 'driver', icon: 'phone-portrait-outline', title: 'I’m driving, phone in its holder' },
  { key: 'walk', icon: 'walk', title: 'We’re on foot' },
];

/** No plan: someone calls left, right or straight, and the map draws where you end up. */
export default function LeftRight() {
  const rec = useApp((s) => s.recording), id = rec?.journeyId ?? null;
  const [going, setGoing] = useState<string | null>(null);
  // coming back to a trip that was already being made this way
  useEffect(() => { if (id) wasLeftRight(id).then((y) => { if (y) setGoing(id); }).catch(() => {}); }, [id]);
  // it ended by itself (the phone noticed the stop long ago): straight to the picture of it
  const was = useRef<string | null>(null);
  useEffect(() => { if (going && id === going) was.current = going; else if (!id && was.current) { const x = was.current; was.current = null; router.replace(`/left-right/${x}`); } }, [id, going]);
  return going && id === going ? <Going walk={rec!.activity === 'walk'} driver={rec!.role === 'driver' && rec!.activity !== 'walk'} paused={rec!.state === 'paused'} done={() => { was.current = null; }} /> : <Start onGo={() => { const x = store.get().recording?.journeyId; if (x) setGoing(x); }} />;
}

function Pick({ on, title, text, icon, onPress, radio }: { on: boolean; title: string; text?: string; icon?: React.ComponentProps<typeof Ionicons>['name']; onPress: () => void; radio?: boolean }) {
  const t = useTheme(), ink = radio && on ? t.header : t.headerText;
  return (
    <Pressable onPress={onPress} accessibilityRole={radio ? 'radio' : 'switch'} accessibilityState={{ checked: on }} accessibilityLabel={[title, text].filter(Boolean).join('. ')}
      style={({ pressed }) => ({ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 18, paddingVertical: 10, paddingHorizontal: 16, backgroundColor: radio && on ? t.headerText : t.headerText + '14', opacity: pressed ? 0.8 : 1 })}>
      {icon ? <Ionicons name={icon} size={24} color={ink} /> : null}
      <View style={{ flex: 1 }}>
        <T color={ink} style={{ fontSize: 18, lineHeight: 24, fontWeight: '700' }}>{title}</T>
        {text ? <T variant="small" color={radio && on ? t.header : t.headerText}>{text}</T> : null}
      </View>
      {radio ? null : <View style={{ width: 52, height: 32, borderRadius: 16, padding: 3, backgroundColor: on ? t.cta : t.headerText + '33', alignItems: on ? 'flex-end' : 'flex-start' }}><View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: on ? t.ctaText : t.headerText }} /></View>}
    </Pressable>
  );
}

function Start({ onGo }: { onGo: () => void }) {
  const t = useTheme(), insets = useSafeAreaInsets(), { width, height } = useWindowDimensions();
  const rec = useApp((s) => s.recording), moving = useDriverLocked(), voice = hasVoice();
  const [who, setWho] = useState<Who>(rec?.activity === 'walk' ? 'walk' : rec?.role === 'driver' ? 'driver' : 'passenger'), [p, setP] = useState<Prefs>({ calls: true, dirt: false }), [busy, setBusy] = useState(false);
  useEffect(() => { leftRightPrefs().then(setP).catch(() => {}); }, []);
  const change = (x: Partial<Prefs>) => { const n = { ...p, ...x }; setP(n); setLeftRightPrefs(n).catch(() => {}); };
  const canCall = voice || who !== 'driver';
  const go = async () => {
    setBusy(true);
    try {
      const r = await startJourney(who === 'walk' ? 'passenger' : who, who === 'walk' ? 'walk' : 'drive');
      if (!r.ok) { if (r.reason) Alert.alert('It hasn’t started', r.reason); return; }
      await beginLeftRight(canCall);
      onGo();
    } catch { Alert.alert('It hasn’t started', 'Please try again.'); } finally { setBusy(false); }
  };
  return (
    <View style={{ flex: 1, backgroundColor: t.header }}>
      <View style={{ position: 'absolute' }}><Topo width={width} height={height} seed={31} opacity={0.12} color={t.headerText} /></View>
      <ScrollView contentContainerStyle={{ flexGrow: 1, padding: 22, paddingTop: insets.top + 76, paddingBottom: 18, gap: 18, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
        <View style={{ gap: 8 }}>
          <T color={t.headerText} style={{ ...BIG, fontSize: 52, lineHeight: 52, letterSpacing: -1.5 }}>Left, right or straight?</T>
          <T color={t.headerText} style={{ fontSize: 19, lineHeight: 27 }}>No plan. Someone calls the way, and you see where you end up.</T>
          <T color={t.headerText} style={{ fontSize: 15, lineHeight: 21, fontWeight: '700' }}>{who === 'walk' ? 'Signs, gates and your own eyes come first. The map can be wrong.' : 'The driver only drives. Road signs come first: the map can be wrong. Miss one? Just carry on.'}</T>
        </View>
        <View style={{ gap: 8 }} accessibilityRole="radiogroup">
          {WHO.map((w) => <Pick key={w.key} radio on={who === w.key} icon={w.icon} title={w.title} onPress={() => setWho(w.key)} />)}
        </View>
        <View style={{ gap: 8 }}>
          {canCall ? <Pick on={p.calls} title={voice ? 'The app calls some too' : 'The app suggests some too'} text={voice ? 'Out loud, well before the corner. It leans to roads you haven’t been on.' : 'Shown well before the corner, for a passenger to read out. It leans to roads you haven’t been on.'} onPress={() => change({ calls: !p.calls })} /> : null}
          {canCall && p.calls ? <Pick on={p.dirt} title="Dirt roads too" text="What a road is made of comes from the map and may be wrong. Check conditions, and your hire car’s rules." onPress={() => change({ dirt: !p.dirt })} /> : null}
        </View>
      </ScrollView>
      <View style={{ paddingHorizontal: 22, paddingTop: 10, paddingBottom: insets.bottom + 18, gap: 8, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
        {moving ? <T color={t.headerText} style={{ fontWeight: '800' }}>Start this while you’re parked.</T> : null}
        <Pressable onPress={go} disabled={busy || moving} accessibilityRole="button" accessibilityLabel="Go" accessibilityHint="Starts recording your trip" accessibilityState={{ busy, disabled: busy || moving }}
          style={({ pressed }) => ({ minHeight: 80, borderRadius: 40, backgroundColor: t.cta, alignItems: 'center', justifyContent: 'center', opacity: busy || moving ? 0.55 : pressed ? 0.85 : 1 })}>
          <T color={t.ctaText} style={{ ...BIG, fontSize: 48, lineHeight: 54 }}>{busy ? 'Starting…' : 'Go'}</T>
        </Pressable>
      </View>
      <IconButton icon="arrow-back" label="Back" size={52} bg={t.headerText + '1F'} color={t.headerText} onPress={() => router.back()} style={{ position: 'absolute', left: insets.left + 14, top: insets.top + 12 }} />
    </View>
  );
}

const fc = (lines: LonLat[][]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: lines.filter((l) => l.length > 1).map((l) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: l } })) });
const WORLD: GeoJSON.Feature = { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]]] } };
const cap = { 'line-cap': 'round', 'line-join': 'round' } as const;
/** A gap in the recording is a gap in the line. */
function unbroken(track: LonLat[]): LonLat[][] {
  const out: LonLat[][] = [[]];
  track.forEach((p, i) => { if (i && haversine(track[i - 1], p) > 1500) out.push([]); out[out.length - 1].push(p); });
  return out;
}

function Going({ walk, driver, paused, done }: { walk: boolean; driver: boolean; paused: boolean; done: () => void }) {
  const t = useTheme(), insets = useSafeAreaInsets(), { width, height } = useWindowDimensions(), still = useReduceMotion(), wide = width > height;
  const live = useApp((s) => s.live), v = useLeftRight(), locked = useDriverLocked(), voice = hasVoice();
  const cam = useRef<CameraRef>(null), [failed, setFailed] = useState(false), [busy, setBusy] = useState(false), [panel, setPanel] = useState(260);
  useFocusEffect(useCallback(() => { beginLeftRight(voice || !driver).catch(() => {}); return endLeftRight; }, [voice, driver]));
  const track = live.track as LonLat[], at = track[track.length - 1] ?? null;
  const heading = useMemo(() => { for (let i = track.length - 2; i >= 0 && i > track.length - 30; i--) if (haversine(track[i], track[track.length - 1]) > 10) return bearing(track[i], track[track.length - 1]); return null; }, [track]);
  const line = useMemo(() => fc(unbroken(track).map((l) => (walk || l.length < 3 ? l : simplify(l, 5)))), [track, walk]);
  const zoom = walk ? 16.5 : (live.speed ?? 0) > 18 ? 14.2 : 15.2;
  const first = useRef(true);
  useEffect(() => { if (!at) return; if (first.current || still) { cam.current?.jumpTo({ center: at, zoom }); first.current = false; } else cam.current?.easeTo({ center: at, zoom, duration: 900 }); }, [at?.[0], at?.[1], zoom, still]);
  // without a voice of its own the app's words also reach a screen reader
  const c: Call | null = v.call;
  useEffect(() => { if (c && !voice) AccessibilityInfo.announceForAccessibility(callWords(c)); }, [c?.at]);

  const finish = async () => {
    setBusy(true);
    try {
      const id = await finishJourney();
      if (id) { done(); processJourney(id).catch(() => {}); router.replace(`/left-right/${id}`); } else { done(); toast('There was nothing to keep this time', 'leaf'); router.back(); }
    } catch { Alert.alert('It couldn’t be saved just now', 'It’s still recording and nothing is lost. Please try again.'); } finally { setBusy(false); }
  };
  const home = async () => {
    const id = store.get().recording?.journeyId, to = id ? await setOffFrom(id).catch(() => null) : null;
    if (!to) { toast('The phone hasn’t got a clear start for this trip', 'alert-circle'); return; }
    stopCalls();
    openDirections(to, { walk, names: ['Where you set off'] }).catch(() => {});
  };
  const big = walk ? fmtKm(live.distance) : fmtKm(Math.min(v.newM, live.distance));
  return (
    <View style={{ flex: 1, backgroundColor: t.header }}>
      <View style={{ position: 'absolute', left: 0, top: 0, width: wide ? width * 0.58 : width, height: wide ? height : height - panel + 30 }} pointerEvents="none" accessible accessibilityRole="image" accessibilityLabel="A plain map with the line you’re drawing">
        <Map style={{ flex: 1 }} mapStyle={failed ? MAP_STYLE_FALLBACK : t.dark ? MAP_STYLES.dark : MAP_STYLES.light} logo={false} attribution attributionPosition={{ bottom: wide ? 8 : 38, left: 8 }} compass={false} scaleBar={false} onDidFailLoadingMap={() => setFailed(true)}>
          <Camera ref={cam} initialViewState={at ? { center: at, zoom } : { center: [134, -26], zoom: 3 }} />
          {/* the whole map in the theme's own colour, so what stands out is the line */}
          <MapSource id="lr-all" data={WORLD}><Layer id="lr-wash" type="fill" paint={{ 'fill-color': t.header, 'fill-opacity': t.dark ? 0.6 : 0.87, 'fill-antialias': false }} /></MapSource>
          <MapSource id="lr-line" data={line}>
            <Layer id="lr-glow" type="line" layout={cap} paint={{ 'line-color': t.cta, 'line-opacity': 0.28, 'line-width': 24, 'line-blur': 12 }} />
            <Layer id="lr-core" type="line" layout={cap} paint={{ 'line-color': t.cta, 'line-width': 9 }} />
          </MapSource>
          {at ? <Marker id="lr-me" lngLat={at} anchor={walk ? 'bottom' : 'center'}><Figure walk={walk} heading={heading} walking={walk && !still && (live.speed ?? 0) > 0.4} size={92} /></Marker> : null}
        </Map>
      </View>
      {c && !paused ? (
        <View accessible accessibilityLiveRegion="polite" accessibilityLabel={callWords(c)} style={{ position: 'absolute', top: insets.top + (wide ? 76 : 74), left: 18, width: (wide ? width * 0.58 : width) - 36, backgroundColor: t.headerText, borderRadius: 28, paddingVertical: 16, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <Ionicons name={c.dir === 'left' ? 'arrow-back' : c.dir === 'right' ? 'arrow-forward' : c.dir === 'straight' ? 'arrow-up' : 'shuffle'} size={54} color={t.header} />
          <View style={{ flex: 1 }}>
            <T color={t.header} style={{ ...BIG, fontSize: 44, lineHeight: 46 }}>{callBig(c)}</T>
            <T color={t.header} style={{ fontSize: 17, lineHeight: 23, fontWeight: '600' }}>{c.dir === 'choose' ? `${listed(c.among)[0].toUpperCase()}${listed(c.among).slice(1)}` : `${c.name && c.dir !== 'straight' ? `${c.name.split(/[;/]/)[0].trim()}, if you like` : 'If you like'}${c.dirt ? '. Dirt, says the map' : ''}`}</T>
          </View>
        </View>
      ) : null}
      {!locked ? <IconButton icon="map-outline" label="Back to the map. The trip keeps recording." size={52} bg={t.headerText + '26'} color={t.headerText} onPress={() => router.dismissTo('/')} style={{ position: 'absolute', left: insets.left + 14, top: insets.top + 12 }} /> : null}
      <View onLayout={(e) => setPanel(Math.round(e.nativeEvent.layout.height))} style={{ position: 'absolute', right: 0, bottom: 0, left: wide ? width * 0.58 : 0, top: wide ? 0 : undefined, maxHeight: wide ? undefined : height * 0.6, backgroundColor: t.header, borderTopLeftRadius: wide ? 0 : 30, borderTopRightRadius: wide ? 0 : 30 }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 22, paddingBottom: insets.bottom + 18, gap: 16 }}>
          {paused ? <><T color={t.headerText} style={BIG}>Paused.</T><Button title="Carry on" icon="play" kind="cta" size="lg" onPress={() => resumeJourney().catch(() => {})} /></> : (
            <View accessible accessibilityLabel={walk ? `${big} so far` : v.roads === false ? `${fmtKm(live.distance)} so far` : `About ${big} of road new to you, out of ${fmtKm(live.distance)}`}>
              <T color={t.headerText} style={{ ...BIG, fontSize: 64, lineHeight: 66, letterSpacing: -2 }} numberOfLines={1} adjustsFontSizeToFit>{!walk && v.roads === false && !v.newM ? fmtKm(live.distance) : big}</T>
              <T color={t.headerText} style={{ fontSize: 18, lineHeight: 25 }}>{walk ? 'so far' : v.roads === false && !v.newM ? 'so far. No road map here yet, so new roads are counted later.' : `new to you, of ${fmtKm(live.distance)}`}</T>
            </View>
          )}
          {!v.calls && !paused && !driver ? <T color={t.headerText} style={{ fontSize: 16, lineHeight: 22 }}>You call it: left, right or straight?</T> : v.calls && v.roads === false ? <T color={t.headerText} style={{ fontSize: 16, lineHeight: 22 }}>You call it. The app has no junctions here.</T> : null}
          <View style={{ gap: 10 }}>
            <Button title="Take me home" icon="home" kind="cta" size="lg" disabled={locked} onPress={home} />
            <T variant="small" center color={t.headerText}>{locked ? 'Pull over first, then the buttons work.' : 'Opens directions to where you set off'}</T>
            {!locked ? <Pressable onPress={finish} disabled={busy} accessibilityRole="button" accessibilityLabel="Finish and see your picture" accessibilityState={{ busy, disabled: busy }} style={({ pressed }) => ({ minHeight: 56, borderRadius: 28, borderWidth: 2, borderColor: t.headerText + '66', alignItems: 'center', justifyContent: 'center', opacity: busy || pressed ? 0.6 : 1 })}><T color={t.headerText} style={{ fontSize: 19, lineHeight: 25, fontWeight: '700' }}>{busy ? 'Saving…' : 'We’re done'}</T></Pressable> : null}
          </View>
        </ScrollView>
      </View>
    </View>
  );
}
