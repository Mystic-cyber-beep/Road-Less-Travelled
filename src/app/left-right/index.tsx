import { Ionicons } from '@expo/vector-icons';
import { Camera, CameraRef, Layer, Map, Marker } from '@maplibre/maplibre-react-native';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { LittleScene } from '../../components/LittleScene';
import { MapSource } from '../../components/MapSource';
import { BIG, Chips, Go, Quiet, Sky, usePage } from '../../components/PosterPage';
import { FEET, Figure } from '../../components/SmallSteps';
import { useReduceMotion } from '../../components/TripMap';
import { IconButton, T } from '../../components/ui';
import { LonLat, bearing, bearingDiff, haversine, simplify } from '../../core/geo';
import { Call, Dir, callBig, callWords, listed } from '../../core/leftRight';
import { useDriverLocked } from '../../hooks/useDriverLocked';
import { Prefs, beginLeftRight, endLeftRight, hasVoice, leftRightPrefs, setLeftRightPrefs, setOffFrom, stopCalls, useLeftRight, wasLeftRight } from '../../services/leftRight';
import { openDirections } from '../../services/navigation';
import { processJourney } from '../../services/processing';
import { useLook } from '../../services/mapLook';
import { askToShowRecording, finishJourney, resumeJourney, startJourney, willAskToShow } from '../../services/tracking';
import { store, toast, useApp } from '../../state/store';
import { fmtKm } from '../../theme';

type Who = 'passenger' | 'driver' | 'walk';
const WHO = [['passenger', 'Passenger', 'people'], ['driver', 'Driver', 'car-sport'], ['walk', 'On foot', 'walk']] as const;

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

function Switch({ on, title, text, onPress }: { on: boolean; title: string; text: string; onPress: () => void }) {
  const c = usePage();
  return (
    <Pressable onPress={onPress} accessibilityRole="switch" accessibilityState={{ checked: on }} accessibilityLabel={`${title}. ${text}`} style={({ pressed }) => ({ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 14, opacity: pressed ? 0.8 : 1 })}>
      <View style={{ flex: 1 }}><T color={c.ink} style={{ fontSize: 17, lineHeight: 23, fontWeight: '800' }}>{title}</T><T variant="small" color={c.ink}>{text}</T></View>
      <View style={{ width: 52, height: 32, borderRadius: 16, padding: 3, backgroundColor: on ? c.go : c.soft, alignItems: on ? 'flex-end' : 'flex-start' }}><View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: on ? c.goInk : c.ink }} /></View>
    </Pressable>
  );
}

function Start({ onGo }: { onGo: () => void }) {
  const c = usePage(), insets = useSafeAreaInsets(), { width, height, fontScale } = useWindowDimensions(), look = useLook(), wide = width > height;
  const rec = useApp((s) => s.recording), moving = useDriverLocked(), voice = hasVoice();
  const [who, setWho] = useState<Who>(rec?.activity === 'walk' ? 'walk' : rec?.role === 'driver' ? 'driver' : 'passenger'), [p, setP] = useState<Prefs>({ calls: true, dirt: false }), [busy, setBusy] = useState(false), [more, setMore] = useState(false);
  useEffect(() => { leftRightPrefs().then(setP).catch(() => {}); }, []);
  const change = (x: Partial<Prefs>) => { const n = { ...p, ...x }; setP(n); setLeftRightPrefs(n).catch(() => {}); };
  const canCall = voice || who !== 'driver';
  const go = async () => {
    setBusy(true);
    try {
      if (await willAskToShow().catch(() => false)) await askToShowRecording().catch(() => {});
      const r = await startJourney(who === 'walk' ? 'passenger' : who, who === 'walk' ? 'walk' : 'drive');
      if (!r.ok) { if (r.reason) Alert.alert('It hasn’t started', r.reason); return; }
      await beginLeftRight(canCall);
      onGo();
    } catch { Alert.alert('It hasn’t started', 'Please try again.'); } finally { setBusy(false); }
  };
  const marker = who === 'walk' ? (look.walk === 'dot' ? 'walk' : look.walk) : look.drive === 'dot' ? 'car' : look.drive, big = fontScale > 1.4;
  return (
    <View style={{ flex: 1, backgroundColor: c.look.land }}>
      <LittleScene width={width} height={height} horizon={wide ? 0.5 : 0.44} feet={wide ? 0.9 : 0.69} marker={marker} color={c.line} size={Math.min(width * 0.58, height * (big ? 0.2 : 0.3))} />
      <ScrollView style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'space-between', paddingTop: insets.top + 76, paddingBottom: insets.bottom + 16, paddingHorizontal: 16, gap: 24 }}>
        <T cap={1.15} color={c.look.skyText} style={{ ...BIG, fontSize: width < 350 ? 42 : 56, lineHeight: width < 350 ? 43 : 56, letterSpacing: -1.8, paddingHorizontal: 4 }}>{'Left, right or straight?'}</T>
        <View style={{ gap: 10, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
          {more ? (
            <View style={{ backgroundColor: c.panel, borderRadius: 18, padding: 16, gap: 12 }}>
              <T color={c.ink} style={{ fontSize: 17, lineHeight: 24 }}>{who === 'driver' ? 'Go wherever anyone says. The map draws where you’ve been.' : 'Someone calls the way. You go there. The map draws where you’ve been.'}</T>
              {canCall ? <Switch on={p.calls} title="The app joins in" text={voice ? 'It calls one out loud now and then, well before the corner, to roads you haven’t been on.' : 'It suggests one now and then, well before the corner, for a passenger to read out. Mostly roads you haven’t been on.'} onPress={() => change({ calls: !p.calls })} /> : null}
              {canCall && p.calls ? <Switch on={p.dirt} title="Dirt roads too" text="What a road is made of comes from the map and may be wrong. Check conditions, and your hire car’s rules." onPress={() => change({ dirt: !p.dirt })} /> : null}
            </View>
          ) : null}
          <View style={{ backgroundColor: c.panel, borderRadius: 14, paddingLeft: 14, paddingRight: 4, flexDirection: 'row', alignItems: 'center' }}>
            <T cap={1.35} color={c.ink} style={{ flex: 1, fontSize: 15, lineHeight: 21, fontWeight: '700', paddingVertical: 8 }}>{moving ? 'Start this while you’re parked.' : who === 'walk' ? 'Signs and gates come first. The map can be wrong.' : 'The driver only drives. Road signs come first.'}</T>
            <Quiet title={more ? 'Close' : 'How?'} label={more ? 'Close how it works' : 'How it works, and choices'} onPress={() => setMore(!more)} />
          </View>
          <Chips list={WHO} value={who} onPick={setWho} />
          <Go title={busy ? 'Starting…' : 'Go'} busy={busy} disabled={moving} big onPress={go} hint="Starts recording your trip" />
        </View>
      </ScrollView>
      <IconButton icon="arrow-back" label="Back" size={52} bg={c.panel} color={c.ink} onPress={() => router.back()} style={{ position: 'absolute', left: insets.left + 14, top: insets.top + 10 }} />
    </View>
  );
}

const fc = (lines: LonLat[][]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: lines.filter((l) => l.length > 1).map((l) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: l } })) });
const cap = { 'line-cap': 'round', 'line-join': 'round' } as const;
/** A gap in the recording is a gap in the line. */
function unbroken(track: LonLat[]): LonLat[][] {
  const out: LonLat[][] = [[]];
  track.forEach((p, i) => { if (i && haversine(track[i - 1], p) > 1500) out.push([]); out[out.length - 1].push(p); });
  return out;
}

const WAYS: { dir: Dir; title: string; icon: React.ComponentProps<typeof Ionicons>['name'] }[] = [{ dir: 'left', title: 'Left', icon: 'arrow-back' }, { dir: 'straight', title: 'Straight', icon: 'arrow-up' }, { dir: 'right', title: 'Right', icon: 'arrow-forward' }];

function Going({ walk, driver, paused, done }: { walk: boolean; driver: boolean; paused: boolean; done: () => void }) {
  const poster = usePage(), p = poster, insets = useSafeAreaInsets(), { width, height } = useWindowDimensions(), still = useReduceMotion(), wide = width > height;
  const live = useApp((s) => s.live), v = useLeftRight(), locked = useDriverLocked(), voice = hasVoice();
  const cam = useRef<CameraRef>(null), [busy, setBusy] = useState(false), [foot, setFoot] = useState(250), [head, setHead] = useState(200), [mine, setMine] = useState<Dir | null>(null);
  useFocusEffect(useCallback(() => { beginLeftRight(voice || !driver).catch(() => {}); return endLeftRight; }, [voice, driver]));
  const track = live.track as LonLat[], at = track[track.length - 1] ?? null;
  const heading = useMemo(() => { for (let i = track.length - 2; i >= 0 && i > track.length - 30; i--) if (haversine(track[i], track[track.length - 1]) > 14) return bearing(track[i], track[track.length - 1]); return null; }, [track]);
  const line = useMemo(() => fc(unbroken(track).map((l) => (walk || l.length < 3 ? l : simplify(l, 5)))), [track, walk]);
  // the road ahead goes up the page, as it does through the windscreen; a small wobble doesn't turn the map
  const turned = useRef(0);
  if (heading != null && !still && bearingDiff(turned.current, heading) > 14) turned.current = heading;
  const up = turned.current, zoom = walk ? 17 : (live.speed ?? 0) > 18 ? 14.6 : 15.7, padding = { top: head, bottom: foot, left: 0, right: 0 };
  const first = useRef(true);
  useEffect(() => { if (!at) return; const to = { center: at, zoom, bearing: up, pitch: 55 * p.lean, padding }; if (first.current || still) { cam.current?.jumpTo(to); first.current = false; } else cam.current?.easeTo({ ...to, duration: 900 }); }, [at?.[0], at?.[1], zoom, up, still, foot, head]);
  const c: Call | null = paused ? null : v.call;
  // without a voice of its own the app's words also reach a screen reader
  useEffect(() => { if (c && !voice) AccessibilityInfo.announceForAccessibility(callWords(c)); }, [c?.at]);
  // a passenger's own call stays up for a moment, and beats the app's
  useEffect(() => { if (!mine) return; const id = setTimeout(() => setMine(null), 7000); return () => clearTimeout(id); }, [mine]);
  const call = (d: Dir) => { setMine(d); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); };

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
  const known = !walk && !(v.roads === false && !v.newM), gone = fmtKm(live.distance), fresh = fmtKm(Math.min(v.newM, live.distance));
  const title = paused ? 'Paused.' : mine ? `${WAYS.find((w) => w.dir === mine)!.title}!` : c ? `${callBig(c)}${c.dir === 'choose' ? '!' : '?'}` : known ? fresh : gone;
  const under = paused ? 'Nothing is being drawn.' : mine ? 'Off we go.' : c ? (c.dir === 'choose' ? `${listed(c.among)[0].toUpperCase()}${listed(c.among).slice(1)}.` : `${c.name && c.dir !== 'straight' ? `${c.name.split(/[;/]/)[0].trim()}, if you like.` : 'If you like.'}${c.dirt ? ' Dirt, says the map.' : ''}`)
    : known ? `new to you, of ${gone}` : v.roads === false && !walk ? 'so far. New roads are counted later.' : 'so far';
  const huge = wide ? 48 : (title.length > 8 ? 56 : 76) * (width < 350 ? 0.8 : 1);
  const lit = (d: Dir) => (mine ? mine === d : !!c && (c.dir === 'choose' ? c.among.includes(d) : c.dir === d));
  return (
    <View style={{ flex: 1, backgroundColor: p.look.land }}>
      <View style={{ flex: 1 }} pointerEvents="none" accessible accessibilityRole="image" accessibilityLabel="The road ahead, and the line you’re drawing">
        <Map style={{ flex: 1 }} mapStyle={poster.mapStyle} onDidFailLoadingMap={poster.onMapFail} logo={false} attribution attributionPosition={{ bottom: foot + 4, left: 8 }} compass={false} scaleBar={false}>
          <Camera ref={cam} initialViewState={at ? { center: at, zoom, bearing: up, pitch: 55 * p.lean, padding } : { center: [134, -26], zoom: 3 }} />
          <MapSource id="lr-line" data={line}>
            <Layer id="lr-edge" type="line" layout={cap} paint={{ 'line-color': p.edge, 'line-width': 17 }} />
            <Layer id="lr-core" type="line" layout={cap} paint={{ 'line-color': p.line, 'line-width': 11 }} />
          </MapSource>
          {at ? <Marker id="lr-me" lngLat={at} anchor={walk ? 'bottom' : 'center'}><View style={walk ? { transform: [{ translateY: 112 * (1 - FEET) }] } : null}><Figure walk={walk} heading={heading} map={up} walking={walk && !still && (live.speed ?? 0) > 0.4} size={112} /></View></Marker> : null}
        </Map>
      </View>
      <Sky width={width} height={head + (wide ? 30 : 90)} />
      <View onLayout={(e) => setHead(Math.round(e.nativeEvent.layout.height))} pointerEvents="none" accessible accessibilityLiveRegion="polite" accessibilityLabel={c && !mine ? callWords(c) : `${title} ${under}`}
        style={{ position: 'absolute', left: 0, right: 0, top: 0, paddingTop: insets.top + (wide ? 10 : 74), paddingLeft: wide ? insets.left + 84 : 20, paddingRight: 20 }}>
        <T cap={1.1} color={p.look.skyText} style={{ ...BIG, fontSize: huge, lineHeight: huge, letterSpacing: -2 }}>{title}</T>
        <T color={p.look.skyText} style={{ fontSize: 20, lineHeight: 27, fontWeight: '700' }}>{under}</T>
      </View>
      {!locked ? <IconButton icon="map-outline" label="Back to the map. The trip keeps recording." size={52} bg={p.panel} color={p.ink} onPress={() => router.dismissTo('/')} style={{ position: 'absolute', left: insets.left + 14, top: insets.top + 10 }} /> : null}
      {!locked ? <View style={{ position: 'absolute', right: insets.right + 14, top: insets.top + 10, backgroundColor: p.panel, borderRadius: 26, paddingHorizontal: 10, minHeight: 52, justifyContent: 'center' }}><Quiet title={busy ? 'Saving…' : 'We’re done'} label="We’re done. Finish and see your picture" disabled={busy} onPress={finish} /></View> : null}
      <View onLayout={(e) => setFoot(Math.round(e.nativeEvent.layout.height))} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 14, paddingBottom: insets.bottom + 14, gap: 10, flexDirection: wide ? 'row' : 'column', justifyContent: 'center' }}>
        {paused ? <Go title="Carry on" icon="play" onPress={() => resumeJourney().catch(() => {})} /> : driver ? null : (
          <View style={{ flexDirection: 'row', gap: 8, flex: wide ? 2.4 : undefined }}>
            {WAYS.map((w) => { const on = lit(w.dir); return (
              <Pressable key={w.dir} onPress={() => call(w.dir)} accessibilityRole="button" accessibilityLabel={`Call ${w.title.toLowerCase()}`} accessibilityState={{ selected: on }}
                style={({ pressed }) => ({ flex: 1, minHeight: wide ? 64 : 112, borderRadius: 22, paddingVertical: 8, backgroundColor: on ? p.go : p.panel, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.96 : 1 }] })}>
                <Ionicons name={w.icon} size={wide ? 26 : 46} color={on ? p.goInk : p.ink} />
                <T cap={1.15} color={on ? p.goInk : p.ink} numberOfLines={1} style={{ fontFamily: BIG.fontFamily, fontSize: width < 350 ? 18 : 22, lineHeight: 28 }}>{w.title}</T>
              </Pressable>
            ); })}
          </View>
        )}
        <Pressable onPress={home} disabled={locked} accessibilityRole="button" accessibilityLabel="Take me home" accessibilityHint="Opens directions to where you set off" accessibilityState={{ disabled: locked }}
          style={({ pressed }) => ({ minHeight: 58, flex: wide ? 1 : undefined, maxWidth: wide ? 360 : undefined, borderRadius: 18, paddingVertical: 8, paddingHorizontal: 16, backgroundColor: p.panel, flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1 })}>
          <Ionicons name="home" size={22} color={p.ink} />
          <T cap={1.4} color={p.ink} style={{ fontFamily: BIG.fontFamily, fontSize: locked ? 17 : 19, lineHeight: 25, flexShrink: 1 }}>{locked ? 'Take me home, once you’ve stopped' : 'Take me home'}</T>
        </Pressable>
      </View>
    </View>
  );
}
