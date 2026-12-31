import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, AppState, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStatusBar } from '../../components/brand';
import { Gold } from '../../components/Gold';
import { Quiet } from '../../components/PosterPage';
import { NIGHT, UnlitScene } from '../../components/UnlitScene';
import { BigTitle, IconButton, T } from '../../components/ui';
import { kmWords } from '../../core/journeyDays';
import type { Scene } from '../../core/unlit';
import { useDriverLocked } from '../../hooks/useDriverLocked';
import { useReduceMotion } from '../../services/reduceMotion';
import { TripLight, streetsRound, tripLight } from '../../services/tripLight';

/** A trip lighting up: the way they went, lamp by lamp, then their footprints or their car at the end of its line, and morning. */
export default function Lit() {
  const { id } = useLocalSearchParams<{ id: string }>(), insets = useSafeAreaInsets(), { width, height } = useWindowDimensions(), still = useReduceMotion(), locked = useDriverLocked();
  const [trip, setTrip] = useState<TripLight | null | undefined>(), [scene, setScene] = useState<Scene | null>(null), [show, setShow] = useState<'now' | 'day' | null>(null), [words, setWords] = useState(0), [tall, setTall] = useState(0);
  const front = useIsFocused(), [awake, setAwake] = useState(AppState.currentState !== 'background');
  useEffect(() => { const s = AppState.addEventListener('change', (x) => setAwake(x === 'active')); return () => s.remove(); }, []);
  useEffect(() => {
    let on = true;
    (async () => {
      const t = await tripLight(id);
      if (!on) return;
      setTrip(t);
      if (!t) return;
      // the streets round about, if they come quickly; it never waits long for them
      const near = await Promise.race([streetsRound(t).catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), 1200))]);
      if (on) setScene(near ?? t.scene);
    })().catch(() => { if (on) setTrip(null); });
    return () => { on = false; };
  }, [id]);
  // played once, and only while they are looking
  const seen = front && awake && !locked;
  useEffect(() => { if (scene && seen) setShow((s) => s ?? 'now'); }, [scene, seen]);
  const day = show === 'day', ink = day ? '#0B2F34' : NIGHT.ink;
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
        {scene ? <View style={{ position: 'absolute', left: 0, top: 0 }}><UnlitScene pick={scene} width={width} height={Math.max(height, tall)} horizon={horizon} base={base} lit={show === 'now' ? 'now' : day} still={still} figure={64}
          onLit={() => { setShow('day'); AccessibilityInfo.announceForAccessibility(walk ? 'Your walk is lit.' : 'Your drive is lit.'); }} /></View> : null}
        <View onLayout={(e) => { const h = Math.round(e.nativeEvent.layout.height); setWords((w) => Math.max(w, h)); }} style={{ paddingHorizontal: 20, maxWidth: 640, gap: 4, marginBottom: Math.max(0, base + 24 - top - words) }}>
          <T cap={1.3} color={ink} style={{ fontWeight: '800', fontSize: 17, lineHeight: 22 }}>{day ? (trip?.name ?? ' ') : 'Saved'}</T>
          <BigTitle width={Math.min(width, 640) - 40} max={64} lines={2} color={ink}>{walk ? 'You walked this.' : trip ? 'You went this way.' : ' '}</BigTitle>
          <T cap={1.4} color={ink} style={{ fontWeight: '700', fontSize: 18, lineHeight: 25 }}>{day && trip ? kmWords(trip.meters) : ' '}</T>
        </View>
        {trip === undefined ? <ActivityIndicator color={NIGHT.gold} /> : null}
        <View style={{ paddingHorizontal: 16, gap: 8, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
          {day ? <><Gold red title="See the trip" onPress={() => router.replace(`/journey/${id}`)} />{still ? null : <View style={{ alignSelf: 'center' }}><Quiet title="Light it again" ink="#0B2F34" onPress={() => setShow('now')} /></View>}</> : null}
          <T cap={1.2} center color={ink} style={{ fontSize: 12, lineHeight: 16 }}>{scene?.dim.length || scene?.lit.length ? 'Roads © OpenStreetMap contributors' : ' '}</T>
        </View>
      </ScrollView>
      {close}
    </View>
  );
}
