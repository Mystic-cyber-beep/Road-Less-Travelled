import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Animated, AppState, Easing, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStatusBar } from '../../components/brand';
import { Gold } from '../../components/Gold';
import { Quiet } from '../../components/PosterPage';
import { NIGHT, UnlitScene } from '../../components/UnlitScene';
import { BigTitle, IconButton, T } from '../../components/ui';
import type { Scene } from '../../core/unlit';
import { useDriverLocked } from '../../hooks/useDriverLocked';
import { useReduceMotion } from '../../services/reduceMotion';
import { TripLight, hasPostcard, lightSeen, streetsRound, tripLight } from '../../services/tripLight';
import { SHOW } from '../../config/release';
import { useApp } from '../../state/store';

/** A trip lighting up: the way they went, lamp by lamp, then their footprints or their car at the end of its line, and morning.
 * Until its roads have been worked out it waits and says so. Drawn on this phone for its owner alone: nothing here can be shared. */
export default function Lit() { const { id, outing } = useLocalSearchParams<{ id: string; outing?: string }>(); return <Page key={`${id} ${outing ?? ''}`} id={id} outing={outing === '1'} />; }
function Page({ id, outing }: { id: string; outing: boolean }) {
  const insets = useSafeAreaInsets(), { width, height } = useWindowDimensions(), still = useReduceMotion(), locked = useDriverLocked(), recording = useApp((s) => !!s.recording), version = useApp((s) => s.dataVersion);
  const [trip, setTrip] = useState<TripLight | null | undefined>(), [scene, setScene] = useState<Scene | null>(null), [show, setShow] = useState<'now' | 'day' | null>(null), [words, setWords] = useState(0), [tall, setTall] = useState(0);
  const front = useIsFocused(), [awake, setAwake] = useState(AppState.currentState !== 'background');
  useEffect(() => { const s = AppState.addEventListener('change', (x) => setAwake(x === 'active')); return () => s.remove(); }, []);
  useEffect(() => {
    let on = true;
    (async () => {
      const t = await tripLight(id, outing);
      if (!on) return;
      setTrip(t);
      if (!t || t.wait) { setScene(t?.scene ?? null); return; }
      // the streets round about, if they come quickly; it never waits long for them
      const near = await Promise.race([streetsRound(t).catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), 1200))]);
      if (on) setScene(near ?? t.scene);
    })().catch(() => { if (on) setTrip(null); });
    return () => { on = false; };
  // until it has been worked out, look again whenever something has been saved; after that it stays as it is
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, trip && !trip.wait ? 0 : version]);
  // the one next thing: its postcard, if there is one
  const [next, setNext] = useState<'card' | 'trip' | null>(null);
  useEffect(() => { if (show !== 'day' || !trip || next) return; (SHOW.postcards ? hasPostcard(trip) : Promise.resolve(false)).catch(() => false).then((x) => setNext(x ? 'card' : 'trip')); }, [show, trip, next]);
  // most trips are ready in a moment: only a longer wait says they needn't stay
  const [slow, setSlow] = useState(false);
  useEffect(() => { const x = setTimeout(() => setSlow(true), 5000); return () => clearTimeout(x); }, []);
  // played by itself once, and only while they are looking and not on another trip
  const seen = front && awake && !locked && !recording, ready = !!trip && !trip.wait && !!scene, come = useRef(new Animated.Value(1)).current;
  const light = () => { setDawn(false); setShow('now'); if (still) return; come.setValue(0); Animated.timing(come, { toValue: 1, duration: 1100, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(); };
  useEffect(() => { if (ready && seen && !show && trip) { lightSeen(trip).catch(() => {}); light(); } }, [ready, seen, show]);
  const done = () => { setShow('day'); AccessibilityInfo.announceForAccessibility(`${outing ? 'Your outing' : walk ? 'Your walk' : 'Your drive'} is lit. ${trip?.says ?? ''}`); };
  const [dawn, setDawn] = useState(false), day = show === 'day', ink = day || (show === 'now' && dawn) ? '#0B2F34' : NIGHT.ink;
  useStatusBar(day ? 'dark' : 'light');
  const close = <IconButton icon="close" label="Close" testID="lit-close" size={52} bg={NIGHT.panel} color={NIGHT.ink} onPress={() => (router.canGoBack() ? router.back() : router.dismissTo('/'))} style={{ position: 'absolute', left: insets.left + 14, top: insets.top + 10 }} />;
  const top = insets.top + 116; // clear of what pops up at the top once it has been worked through: new road, a new achievement
  if (locked || trip === null) return (
    <View style={{ flex: 1, backgroundColor: NIGHT.land }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24, paddingTop: top, gap: 14 }}>
        <BigTitle width={Math.min(width, 640) - 48} max={56} color={NIGHT.ink}>{locked ? 'Eyes on the road.' : 'Nothing to light up.'}</BigTitle>
        <T color={NIGHT.ink} style={{ fontSize: 18, lineHeight: 26, fontWeight: '600' }}>{locked ? 'This will be here when you’ve parked.' : 'There isn’t enough of a line for this trip. It’s still in your trips.'}</T>
      </ScrollView>
      {close}
    </View>
  );
  const walk = trip?.scene.mode === 'walk', horizon = Math.round(Math.max(height * 0.32, top + words + 6)), base = horizon + Math.max(220, height * 0.4);
  return (
    <View style={{ flex: 1, backgroundColor: day ? '#F3E2BD' : NIGHT.land }}>
      <ScrollView onContentSizeChange={(_, h) => setTall(Math.round(h))} contentContainerStyle={{ flexGrow: 1, justifyContent: 'space-between', paddingTop: top, paddingBottom: insets.bottom + 14 }}>
        {scene ? <Animated.View style={{ position: 'absolute', left: 0, top: 0, opacity: come.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, 1, 1] }), transform: [{ scale: come.interpolate({ inputRange: [0, 1], outputRange: [0.84, 1] }) }] }}><UnlitScene pick={scene} width={width} height={Math.max(height, tall)} horizon={horizon} base={base} lit={show === 'now' ? 'now' : day} still={still} figure={64}
          onLit={done} onDawn={() => setDawn(true)} /></Animated.View> : null}
        <View onLayout={(e) => { const h = Math.round(e.nativeEvent.layout.height); setWords((w) => Math.max(w, h)); }} style={{ paddingHorizontal: 20, maxWidth: 640, gap: 4, marginBottom: Math.max(0, base + 24 - top - words) }}>
          <T cap={1.3} color={ink} style={{ fontWeight: '800', fontSize: 17, lineHeight: 22 }}>{day ? (trip?.name ?? ' ') : 'Saved'}</T>
          <BigTitle width={Math.min(width, 640) - 40} max={64} lines={2} color={ink}>{walk ? 'You walked this.' : trip ? 'You went this way.' : ' '}</BigTitle>
          <T cap={1.4} color={ink} style={{ fontWeight: '700', fontSize: 18, lineHeight: 25 }}>{trip?.wait === 'reception' ? 'It lights up once the road map gets here. That needs reception.' : trip?.wait ? 'Working out the way you went…' : day && trip ? trip.says : ' '}</T>
        </View>
        {trip === undefined ? <ActivityIndicator color={NIGHT.gold} /> : null}
        <View style={{ paddingHorizontal: 16, gap: 8, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
          {trip?.wait === 'reception' || (trip?.wait && slow) ? <T cap={1.4} center color={ink} style={{ fontSize: 17, lineHeight: 24 }}>You can close this. It’ll light up another time you’re here.</T> : null}
          {day && next ? <><Gold red title={next === 'card' ? 'See your postcard' : 'See the trip'} onPress={() => (SHOW.postcards && next === 'card' ? router.replace({ pathname: '/postcard', params: { journey: trip!.card! } }) : router.replace(`/journey/${trip!.main}`))} />{still ? null : <View style={{ alignSelf: 'center' }}><Quiet title="Light it again" ink="#0B2F34" onPress={light} /></View>}
            {trip?.more ? <View style={{ alignSelf: 'center' }}><Quiet title="See the whole outing" ink="#0B2F34" onPress={() => router.replace({ pathname: '/lit/[id]', params: { id, outing: '1' } })} /></View> : null}</> : null}
          <T cap={1.2} center color={ink} style={{ fontSize: 12, lineHeight: 16 }}>{scene?.dim.length || scene?.lit.length ? 'Roads © OpenStreetMap contributors' : ' '}</T>
        </View>
      </ScrollView>
      {show === 'now' ? <Pressable testID="lit-skip" onPress={done} accessibilityRole="button" accessibilityLabel="Skip to the end" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} /> : null}
      {close}
    </View>
  );
}
