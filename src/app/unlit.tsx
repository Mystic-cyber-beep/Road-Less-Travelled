import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router, useIsFocused } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Alert, AppState, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStatusBar } from '../components/brand';
import { Quiet } from '../components/PosterPage';
import { NIGHT, UnlitScene } from '../components/UnlitScene';
import { BigTitle, IconButton, T } from '../components/ui';
import { LonLat } from '../core/geo';
import { darkFor, goWords, wayPoints } from '../core/unlit';
import { useDriverLocked } from '../hooks/useDriverLocked';
import { getHere } from '../services/exploreActions';
import { openDirections } from '../services/navigation';
import { useReduceMotion } from '../services/reduceMotion';
import { askToShowRecording, startJourney, willAskToShow } from '../services/tracking';
import { keepForTomorrow, keptForTomorrow, notToday, showAgain, Unlit, useUnlit, watched } from '../services/unlit';
import { trace } from '../services/trace';
import { useApp } from '../state/store';
import { BIG_FONT } from '../theme';

/** Today's unlit road: one road near here still dark on their map, the way there and back, and the moment it lights up. */
export default function UnlitRoad() {
  const insets = useSafeAreaInsets(), { width, height } = useWindowDimensions(), still = useReduceMotion(), locked = useDriverLocked();
  const [here, setHere] = useState<LonLat | null>(null), [looked, setLooked] = useState(false), { today: now, again } = useUnlit(here), rec = useApp((s) => s.recording);
  const [busy, setBusy] = useState(false), [kept, setKept] = useState(false), [show, setShow] = useState<'now' | 'day' | null>(null), [words, setWords] = useState(0), [tall, setTall] = useState(0), [more, setMore] = useState(false);
  useStatusBar(show === 'day' ? 'dark' : 'light');
  // opening the page never asks for their location; the button does
  const find = (ask: boolean) => { setLooked(false); getHere({ ask }).then((p) => { setHere(p); setLooked(true); }).catch(() => setLooked(true)); };
  useEffect(() => find(false), []);
  useEffect(() => { keptForTomorrow().then(setKept).catch(() => {}); }, [now]);
  // the moment is played once; after that the road is simply lit, and stays on this page even when the next one is ready behind it
  const began = useRef(false), held = useRef<Extract<Unlit, { state: 'lit' }> | null>(null);
  if (now?.state === 'lit') held.current ??= now; else if (now?.state === 'dark' && now.pick.at === held.current?.pick.at) { held.current = null; began.current = false; } // its trip was deleted
  const today = held.current ?? now, lit = held.current;
  // never on a page behind another, or with the phone in a pocket: it waits until they are looking
  const front = useIsFocused(), [awake, setAwake] = useState(AppState.currentState !== 'background');
  useEffect(() => { const s = AppState.addEventListener('change', (x) => setAwake(x === 'active')); return () => s.remove(); }, []);
  const seen = front && awake;
  // walkthroughs only: what the page had to show at each moment, from the first
  const says = !today || (today.state === 'nothing' && !looked) ? 'finding' : `${today.state}${today.state === 'dark' && today.wait ? ` ${today.wait}` : ''}${lit ? ` ${show ?? ''}` : ''}`.trim();
  useEffect(() => { if (seen) trace('unlit-page', { says }); }, [says, seen]);
  useEffect(() => { if (lit && !began.current && !locked && seen) { began.current = true; setShow(lit.fresh ? 'now' : 'day'); } }, [lit, locked, seen]);
  const done = () => { setShow('day'); if (lit) watched(lit).catch(() => {}); Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); AccessibilityInfo.announceForAccessibility(`${lit?.pick.name} is lit.`); };

  const back = <IconButton icon="arrow-back" label="Back" size={52} bg={NIGHT.panel} color={NIGHT.ink} onPress={() => (router.canGoBack() ? router.back() : router.dismissTo('/'))} style={{ position: 'absolute', left: insets.left + 14, top: insets.top + 10 }} />;
  const quiet = (title: string, text: string, more?: React.ReactNode) => (
    <View style={{ flex: 1, backgroundColor: NIGHT.land }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24, paddingTop: insets.top + 80, paddingBottom: insets.bottom + 24, gap: 14 }}>
        <BigTitle width={Math.min(width, 640) - 48} max={56} color={NIGHT.ink}>{title}</BigTitle>
        <T color={NIGHT.ink} style={{ fontSize: 18, lineHeight: 26, fontWeight: '600' }}>{text}</T>
        {more}
      </ScrollView>
      {back}
    </View>
  );
  if (locked) return quiet('Eyes on the road.', 'This will be here when you’ve parked.');
  if (!today || (today.state === 'nothing' && today.why === 'where' && (!looked || !!here))) return quiet('Finding a dark road…', 'One near you that isn’t on your map yet.', <ActivityIndicator color={NIGHT.gold} style={{ alignSelf: 'flex-start' }} />);
  if (today.state === 'no') return quiet(kept ? 'See you tomorrow.' : 'No worries.', kept && today.pick ? `${today.pick.name} will be waiting in daylight.` : 'There’ll be another road tomorrow.',
    today.pick ? <View style={{ alignSelf: 'flex-start', marginLeft: -10 }}><Quiet title="Show me today’s again" ink={NIGHT.ink} onPress={() => { showAgain().catch(() => {}); }} /></View> : null);
  if (today.state === 'nothing') return today.why === 'where' ? quiet('Where are you?', 'To pick a dark road near you, we need to know roughly where you are. It’s worked out on this phone.', <Gold title="Use where I am" onPress={() => find(true)} />)
    : today.why === 'roads' ? quiet('Not just now.', 'The road map for here isn’t on this phone yet. It needs reception once, then it’s kept.', <Gold title="Try again" onPress={again} />)
      : quiet('Nothing dark today.', 'We couldn’t find a public road near here that suits and isn’t on your map already. Somewhere new will have plenty.');

  const { pick } = today, wait = today.state === 'dark' ? today.wait : undefined, day = show === 'day' && !!lit, dark = !lit && !wait && darkFor(pick, Date.now()), walk = pick.mode === 'walk', early = dark && new Date().getHours() < 12, night = walk && dark && !early, ink = day ? '#0B2F34' : NIGHT.ink;
  const go = async () => {
    setBusy(true);
    try {
      if (!rec) {
        if (await willAskToShow().catch(() => false)) await askToShowRecording().catch(() => {});
        const r = await startJourney(walk ? 'passenger' : 'driver', walk ? 'walk' : 'drive');
        if (!r.ok) { if (r.reason) Alert.alert('It hasn’t started', r.reason); return; }
      }
      const w = wayPoints(pick);
      await openDirections(w.to, { waypoints: w.via, walk });
    } catch { Alert.alert('It hasn’t started', 'Please try again.'); } finally { setBusy(false); }
  };
  // the land starts below the words, however big they are, and the buttons below where they stand
  const top = insets.top + 74, horizon = Math.round(Math.max(height * 0.36, top + words + 6)), base = horizon + Math.max(200, height * 0.31), title = lit ? (day ? 'It’s lit.' : pick.name) : pick.name;
  const pad = { paddingHorizontal: 20, maxWidth: 640 } as const;
  return (
    <View style={{ flex: 1, backgroundColor: day ? '#F3E2BD' : NIGHT.land }}>
      <ScrollView onContentSizeChange={(_, h) => setTall(Math.round(h))} contentContainerStyle={{ flexGrow: 1, justifyContent: 'space-between', paddingTop: top, paddingBottom: insets.bottom + 14 }}>
        <View style={{ position: 'absolute', left: 0, top: 0 }}><UnlitScene pick={pick} width={width} height={Math.max(height, tall)} horizon={horizon} base={base} lit={show === 'now' ? 'now' : !!lit && day} still={still} onLit={done} figure={96} /></View>
        <View onLayout={(e) => { const h = Math.round(e.nativeEvent.layout.height); setWords((w) => Math.max(w, h)); }} style={{ ...pad, gap: 4, marginBottom: Math.max(0, base + 8 - top - words) }}>
          <T cap={1.3} color={ink} style={{ fontWeight: '800', fontSize: 17, lineHeight: 22 }}>{lit ? (day ? pick.name : 'You went down it') : wait ? 'Nearly there' : 'Today’s unlit road'}</T>
          <BigTitle width={Math.min(width, 640) - 40} max={64} lines={2} color={ink}>{title}</BigTitle>
          <T cap={1.4} color={ink} style={{ fontWeight: '700', fontSize: 18, lineHeight: 25 }}>{lit ? (day ? 'You went. It’s on your map for good.' : ' ') : wait === 'roads' ? 'You went! It lights up once the road map arrives. It needs reception.' : wait ? 'Saving your trip. If it went down here, this road lights up in a moment.' : goWords(pick)}</T>
          {dark ? <T cap={1.4} color={NIGHT.gold} style={{ fontWeight: '800', fontSize: 17, lineHeight: 24 }}>{walk ? (early ? 'It’s still dark. Nicer once the sun is up.' : 'Dark before you’re back. Nicer in daylight.') : 'It’s dark out. Take it gently.'}</T> : null}
          {!lit && !dark && !wait && pick.past ? <T cap={1.4} color={ink} style={{ fontSize: 17, lineHeight: 24 }}>{`It goes close by ${pick.past}.`}</T> : null}
        </View>
        <View style={{ paddingHorizontal: 16, gap: 8, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
          {lit ? (day ? <><Gold red title="See the trip" onPress={() => router.push(walk ? `/walk/${lit.journeyId}` : `/journey/${lit.journeyId}`)} />{still ? null : <View style={{ alignSelf: 'center' }}><Quiet title="Light it again" ink="#0B2F34" onPress={() => setShow('now')} /></View>}</> : null) : wait ? <ActivityIndicator color={NIGHT.gold} accessibilityLabel={wait === 'roads' ? 'Waiting for the road map' : 'Saving your trip'} /> : (
            <>
              {night ? <Gold title="Keep it for tomorrow" onPress={() => { keepForTomorrow().catch(() => {}); }} /> : <Gold title={busy ? 'Starting…' : rec ? 'Show me the way' : 'Light it up'} under={rec ? `It lights up once your ${rec.activity === 'walk' ? 'walk' : 'trip'} is saved` : `Records your ${walk ? 'walk' : 'drive'} and opens directions`} busy={busy} onPress={go} />}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
                {night ? <Quiet title="Go now anyway" ink={NIGHT.ink} disabled={busy} onPress={go} /> : <Quiet title="Another street" label="Look for another street near you" ink={NIGHT.ink} onPress={() => router.push('/new-street')} />}
                <Quiet title="Not today" ink={NIGHT.ink} onPress={() => { notToday().catch(() => {}); if (router.canGoBack()) router.back(); }} />
              </View>
              <Pressable onPress={() => setMore(!more)} accessibilityRole="button" accessibilityState={{ expanded: more }} accessibilityHint={more ? undefined : 'Tells you more'} style={{ backgroundColor: NIGHT.panel, borderRadius: 14, minHeight: 48, paddingHorizontal: 14, paddingVertical: 10, gap: 8, justifyContent: 'center' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <T cap={1.5} color={NIGHT.ink} style={{ flex: 1, fontSize: 15, lineHeight: 21, fontWeight: '700' }}>Private sign or gate? Turn back.</T>
                  <Ionicons name={more ? 'chevron-up' : 'chevron-down'} size={20} color={NIGHT.ink} />
                </View>
                {more ? <T cap={1.5} color={NIGHT.ink} style={{ fontSize: 15, lineHeight: 22 }}>{`We leave out roads the map says are private or closed, but the map can be wrong or out of date. It can’t say where the street lights or footpaths are either. If it doesn’t look right, turn back.\n\nRecording your ${walk ? 'walk' : 'drive'} is how the road lights up. Going along most of it is enough.${walk ? '' : ' Set it up while you’re parked.'}`}</T> : null}
              </Pressable>
            </>
          )}
          <T cap={1.2} center color={ink} style={{ fontSize: 12, lineHeight: 16 }}>Roads © OpenStreetMap contributors</T>
        </View>
      </ScrollView>
      {back}
    </View>
  );
}

const Gold = ({ title, under, onPress, busy, red }: { title: string; under?: string; onPress: () => void; busy?: boolean; red?: boolean }) => (
  <Pressable onPress={onPress} disabled={busy} accessibilityRole="button" accessibilityLabel={title} accessibilityHint={under} accessibilityState={{ busy: !!busy, disabled: !!busy }}
    style={({ pressed }) => ({ minHeight: 68, borderRadius: 20, padding: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: red ? '#D43516' : NIGHT.gold, opacity: pressed ? 0.88 : 1 })}>
    <T cap={1.35} center color={red ? '#FFFFFF' : NIGHT.goldInk} style={{ fontFamily: BIG_FONT, fontSize: 24, lineHeight: 30 }}>{title}</T>
    {under ? <T cap={1.35} center color={NIGHT.goldInk} style={{ fontSize: 14, lineHeight: 19, fontWeight: '700' }}>{under}</T> : null}
  </Pressable>
);
