import { newRoadWords } from '../core/newRoad';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { StreetPicture } from '../components/StreetPicture';
import { useLightStatusBar } from '../components/brand';
import { BigTitle, Button, IconName, Row, T } from '../components/ui';
import { nameSize } from '../core/closer';
import { StreetMode, loopStops, shareWords } from '../core/newStreet';
import { fmtShort } from '../core/units';
import { useDriverLocked } from '../hooks/useDriverLocked';
import { openDirections } from '../services/navigation';
import { Around, StreetAnswer, newStreetsNear } from '../services/newStreets';
import { openLiveMap } from '../services/placeActions';
import { usePanelTheme } from '../components/nightPanels';
import { fmtKm } from '../theme';
import { NIGHT, UnlitScene } from '../components/UnlitScene';
import type { LonLat } from '../core/geo';
import type { Scene } from '../core/unlit';
import { openSomewhereClose } from '../services/firstRun';

/** Made-up streets to stand on when there is no map to show: metres east and north, turned into a place nowhere. */
const at = (x: number, y: number): LonLat => [x / 111_320, y / 111_320];
const lane = (...p: [number, number][]): [LonLat, LonLat][] => p.slice(1).map((q, i) => [at(...p[i]), at(...q)]);
const AROUND = [[-160, 38, 160, 44], [-200, 96, 200, 88], [-240, 170, 240, 182], [-70, -20, -62, 100, -84, 260], [74, -20, 66, 96, 92, 270], [150, 0, 158, 240], [-150, 0, -166, 240]];
const ON_FOOT: Scene = { mode: 'walk', here: [0, 0], road: lane([0, 0], [6, 44], [-4, 92], [26, 150], [70, 206]), dim: AROUND, lit: [] }, BY_CAR: Scene = { ...ON_FOOT, mode: 'drive' };

/** "New street": the nearest street that isn't on their map, and a loop to try from here when the roads allow one. */
export default function NewStreet() {
  const t = usePanelTheme(), insets = useSafeAreaInsets(), { width, height, fontScale } = useWindowDimensions();
  useLightStatusBar();
  const locked = useDriverLocked();
  const [mode, setMode] = useState<StreetMode>('walk');
  const [answer, setAnswer] = useState<StreetAnswer | null>(null);
  const [busy, setBusy] = useState('Looking at the streets near you…');
  const [n, setN] = useState(0);
  const [tall, setTall] = useState(0), [long, setLong] = useState(0); // the words, and the whole page, as they turn out
  const asked = useRef(0);
  const load = useCallback(async () => {
    const mine = ++asked.current, old = () => mine !== asked.current;
    setAnswer(null); setN(0);
    const a = await newStreetsNear(mode, (m) => { if (!old()) setBusy(m); }, old)
      .catch((): StreetAnswer => ({ ok: false, why: 'offline', text: 'The streets around here couldn’t be read just now. Please try again.' }));
    if (!old() && a) setAnswer(a);
  }, [mode]);
  useEffect(() => { load(); return () => { asked.current++; }; }, [load]);

  const mapH = Math.round(Math.max(240, height * (fontScale > 1.4 ? 0.4 : 0.52)));
  const good = answer?.ok ? answer : null, loop = good?.loops[n % Math.max(1, good.loops.length)] ?? null;
  const street = loop?.fresh[0] ?? good?.streets[0] ?? null;
  const title = locked ? 'Eyes on the road' : !answer ? 'Looking close by' : !answer.ok ? (answer.why === 'nowhere' ? 'Where are you?' : answer.why === 'offline' ? 'Not just now' : 'No streets here')
    : street ? street.name : answer.partial ? 'We can’t be sure' : answer.around?.doneM ? 'You know them all' : 'No streets to suggest';
  const size = nameSize(title, width - 40, fontScale, 60);
  const go = () => {
    if (!street) return;
    if (loop) { const s = loopStops(loop.line); openDirections(s.to, { waypoints: s.via, walk: mode === 'walk' }); }
    else openDirections(street.at, { walk: mode === 'walk' });
  };
  const others = (good?.streets ?? []).filter((s) => s.name !== street?.name).slice(0, 2);
  const words = { color: t.headerText, fontSize: 17, lineHeight: 24 } as const;

  const bar = (clear?: boolean) => (
    <Row style={{ position: 'absolute', left: 0, right: 0, top: 0, paddingTop: insets.top + 8, paddingBottom: 8, paddingHorizontal: 16, backgroundColor: clear ? 'transparent' : t.header, justifyContent: 'space-between' }} gap={8}>
      <Pressable onPress={() => (router.canGoBack() ? router.back() : router.dismissTo('/'))} accessibilityRole="button" accessibilityLabel="Back" style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: t.card, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="chevron-back" size={24} color={t.text} />
      </Pressable>
      {locked ? null : (
        <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', borderRadius: 26, backgroundColor: t.card, padding: 2 }}>
          {([['walk', 'Walk'], ['drive', 'Short drive']] as const).map(([k, label]) => (
            <Pressable key={k} onPress={() => setMode(k)} accessibilityRole="radio" accessibilityState={{ selected: mode === k }} accessibilityLabel={label}
              style={{ minHeight: 48, minWidth: 72, paddingHorizontal: 16, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: mode === k ? t.primary : 'transparent' }}>
              <T cap={1.3} style={{ fontWeight: '800', color: mode === k ? t.primaryText : t.text }}>{label}</T>
            </Pressable>
          ))}
        </View>
      )}
    </Row>
  );
  // nothing to draw a map of: a street of its own to stand on, still dark by night, so the page is never bare
  const bare = !good || locked;
  if (bare) {
    const day = !t.dark, ink = day ? '#0B2F34' : NIGHT.ink, top = insets.top + 76, horizon = Math.round(Math.max(height * 0.4, top + tall + 14)), low = answer && !locked;
    return (
      <View style={{ flex: 1, backgroundColor: day ? '#F3E2BD' : NIGHT.land }}>
        <ScrollView onContentSizeChange={(_, h) => setLong(Math.round(h))} contentContainerStyle={{ flexGrow: 1, justifyContent: 'space-between', paddingTop: top, paddingBottom: insets.bottom + 16 }}>
          <View style={{ position: 'absolute', left: 0, top: 0 }}><UnlitScene pick={mode === 'walk' ? ON_FOOT : BY_CAR} width={width} height={Math.max(height, long)} horizon={horizon} base={horizon + Math.max(190, height * 0.3)} lit={day} still figure={96} /></View>
          <View onLayout={(e) => { const h = Math.round(e.nativeEvent.layout.height); setTall((x) => Math.max(x, h)); }} style={{ paddingHorizontal: 20, gap: 8, maxWidth: 640, marginBottom: Math.max(210, height * 0.33) }}>
            <BigTitle width={Math.min(width, 640) - 40} max={56} lines={2} color={ink}>{title}</BigTitle>
            <T cap={1.4} color={ink} style={{ fontWeight: '700', fontSize: 17, lineHeight: 24 }}>{locked ? 'Find a new street once you’re parked.' : !answer ? busy : answer.ok ? '' : answer.text}</T>
            {!answer && !locked ? <ActivityIndicator color={ink} style={{ alignSelf: 'flex-start' }} /> : null}
          </View>
          {low ? (
            <View style={{ paddingHorizontal: 16, gap: 10, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
              {!answer.ok && answer.why !== 'none' ? <Button title="Try again" icon="refresh" kind="cta" size="lg" onPress={load} /> : null}
              <Button title="Find somewhere close" icon="compass" kind={!answer.ok && answer.why !== 'none' ? 'secondary' : 'cta'} size="lg" onPress={openSomewhereClose} />
              <Pressable onPress={openLiveMap} accessibilityRole="button" accessibilityLabel="Open the map" style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center' }}><T color={ink} style={{ fontWeight: '800', textDecorationLine: 'underline' }}>Open the map</T></Pressable>
            </View>
          ) : null}
        </ScrollView>
        {bar(true)}
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: t.header }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom + 24 }}>
          <StreetPicture net={good.net} here={good.here} done={good.done} loop={loop?.line ?? null} spot={street?.at ?? null} width={width} height={mapH} top={insets.top + 68}
            label={`The streets around you. ${loop ? `A loop is drawn along ${loop.names.slice(0, 4).join(', ')}` : street ? `${street.name} is marked` : 'Nothing is marked'}. North is up.`} />
        <View style={{ paddingHorizontal: 20, gap: 12, paddingTop: 8 }}>
          {good && !locked ? (
            <Row gap={16} style={{ flexWrap: 'wrap', rowGap: 4 }}>
              {loop ? <Key width={8} color={t.onBand} text="The loop" /> : null}
              {good.around?.doneM ? <Key width={4} color={t.headerText} text="On your map" /> : null}
              <Key width={2} color={t.headerText} faint text="New to you" />
            </Row>
          ) : null}
          {!answer && !locked ? <ActivityIndicator color={t.headerText} style={{ alignSelf: 'flex-start' }} /> : null}
          <T cap={1.25} style={{ color: t.headerText, fontFamily: 'Barlow_700Bold', fontSize: size, lineHeight: Math.round(size * 1), letterSpacing: -size / 40 }}>{title}</T>
          {locked ? <T style={words}>Find a new street once you’re parked.</T>
            : !answer ? <T style={words}>{busy}</T>
              : !answer.ok ? <T style={words}>{answer.text}</T>
                : !street ? <T style={words}>{answer.partial ? 'Part of the road map couldn’t be checked, so we won’t guess. Try again when you have reception.' : answer.around?.doneM ? `Every open street close to here that we’d send you ${mode === 'walk' ? 'to on foot' : 'to by car'} is on your map.` : `The map doesn’t show a street close to here that’s plainly open to ${mode === 'walk' ? 'walkers' : 'everyone'}, so we won’t send you to one.`}</T>
                  : loop ? <T style={{ ...words, fontWeight: '700' }}>{`Not on your map yet, and ${street.away < 60 ? 'right beside you' : `about ${near(street.away)} away`}. A loop of about ${fmtKm(loop.meters)}, roughly ${Math.max(5, Math.ceil(loop.minutes / 5) * 5)} minutes ${mode === 'walk' ? 'on foot' : 'by car'}. ${loop.newM > loop.meters * 0.95 ? 'Nearly all of it is new to you' : `About ${newRoadWords(loop.newM)} is new to you`}.`}</T>
                    : <T style={{ ...words, fontWeight: '700' }}>{`Not on your map yet, and ${street.away < 60 ? 'right beside you' : `about ${near(street.away)} away`}. We couldn’t find a good loop from here, so it’s there and back.`}</T>}
          {street && !locked ? (
            <Pressable onPress={go} accessibilityRole="button" accessibilityLabel={`Take me there: ${street.name}`} accessibilityHint={`Opens ${mode === 'walk' ? 'walking' : 'driving'} directions in your maps app`}
              style={({ pressed }) => [{ minHeight: 60, borderRadius: 18, backgroundColor: t.onBand, borderWidth: 2, borderColor: t.headerText, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 10, padding: 10, marginTop: 4 }, pressed && { opacity: 0.88 }]}>
              <Ionicons name="navigate" size={22} color={t.onBandText} />
              <T cap={1.3} center style={{ color: t.onBandText, fontFamily: 'Barlow_700Bold', fontSize: 20, lineHeight: 25, flexShrink: 1 }}>Take me there</T>
            </Pressable>
          ) : null}
          {answer && !street && !locked && (!answer.ok ? answer.why !== 'none' : answer.partial) ? <Button title="Try again" icon="refresh" kind="paper" size="lg" onPress={load} /> : null}
          {(good?.loops.length ?? 0) > 1 && !locked ? <Plain icon="shuffle" title="Try another loop" onPress={() => setN((x) => x + 1)} /> : null}
          {street && !locked ? (
            <View style={{ gap: 8 }}>
              {loop && loop.names.length > 1 ? <T style={{ color: t.headerText }}>{`The way round: ${loop.names.join(', ')}.`}</T> : null}
              {!loop && others.length ? <T style={{ color: t.headerText }}>{`Also new to you: ${others.map((s) => s.name).join(' and ')}.`}</T> : null}
              <T style={{ color: t.headerText }}>{`Check conditions before you go: weather, light, roadworks and ${mode === 'walk' ? 'footpaths' : 'closures'}. We leave out private roads${mode === 'walk' ? ' and roads marked as not for walkers' : ''}, but the map can be wrong. If a sign or a gate says no, turn back.`}</T>
              {loop ? <T style={{ color: t.headerText }}>Your maps app is given a few points on the loop and may join them its own way.</T> : null}
            </View>
          ) : null}
          {good?.around && !locked ? <Patch a={good.around} /> : null}
          {!locked ? <Plain icon="map-outline" title="Open the map" onPress={openLiveMap} /> : null}
        </View>
      </ScrollView>
      {bar()}
    </View>
  );
}

/** "1 km", not "1.0 km". */
const patchOf = () => fmtKm(1000).replace(/[.,]0(?= )/, '');
const near = (m: number) => (m < 950 ? fmtShort(Math.round(m / 50) * 50) : fmtKm(m));

const Key = ({ width, color, text, faint }: { width: number; color: string; text: string; faint?: boolean }) => {
  const t = usePanelTheme();
  return <Row gap={7}><View style={{ width: 22, height: width, borderRadius: 4, backgroundColor: color, opacity: faint ? 0.45 : 1 }} /><T cap={1.4} style={{ color: t.headerText, fontSize: 14, fontWeight: '700' }}>{text}</T></Row>;
};
const Plain = ({ title, icon, onPress }: { title: string; icon: IconName; onPress: () => void }) => {
  const t = usePanelTheme();
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title} style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 }}><Ionicons name={icon} size={18} color={t.headerText} /><T style={{ color: t.headerText, fontWeight: '800' }}>{title}</T></Pressable>;
};

/** How much of the streets around here is on their map: a ring that starts empty and only ever grows. */
export function Patch({ a }: { a: Around }) {
  const t = usePanelTheme(), w = shareWords(a), R = 27, C = 2 * Math.PI * R;
  const where = a.name ? `around ${a.name}` : 'around here';
  const count = a.doneStreets ? `${a.doneStreets} of about ${a.streets} streets started` : `About ${a.streets} streets`;
  return (
    <Pressable onPress={() => router.push('/stats')} accessibilityRole="button" accessibilityLabel={`Streets ${where} on your map: ${w.title}. ${w.text} ${count}, within about ${patchOf()} of you.`} accessibilityHint="Opens your exploration, where you can measure a whole suburb"
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 16, padding: 16, borderRadius: 22, backgroundColor: t.card, marginTop: 8 }, pressed && { opacity: 0.88 }]}>
      <View style={{ width: 66, height: 66 }}>
        <Svg width={66} height={66}>
          <Circle cx={33} cy={33} r={R} stroke={t.cardAlt} strokeWidth={9} fill="none" />
          {w.share ? <Circle cx={33} cy={33} r={R} stroke={t.accent} strokeWidth={9} strokeLinecap="round" strokeDasharray={`${Math.max(5, C * w.share)} ${C}`} transform="rotate(-90 33 33)" fill="none" /> : null}
        </Svg>
        <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="footsteps" size={22} color={t.primary} /></View>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <T variant="small">{`Your streets ${where}`}</T>
        <T style={{ fontFamily: 'Barlow_700Bold', fontSize: 22, lineHeight: 27 }}>{w.title}</T>
        <T>{w.text}</T>
        <T variant="small">{`${count}, within about ${patchOf()} of you`}</T>
      </View>
    </Pressable>
  );
}
