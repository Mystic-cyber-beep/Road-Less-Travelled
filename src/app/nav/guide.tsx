import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, BackHandler, Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GuideMap, Sky, useGuidePoster } from '../../components/GuideMap';
import { ASK_SIZE, AskButton } from '../../components/Ask';
import { FinishTrip, Finishing, useFinish } from '../../components/FinishTrip';
import { useStatusBar } from '../../components/brand';
import { Button, IconButton, Row, T } from '../../components/ui';
import { ASK, LETS_GO } from '../../config/release';
import { LonLat, bearing, compassWord } from '../../core/geo';
import { LINE, wordsSize } from '../../core/fitWords';
import { viaLeft } from '../../core/joinRoutes';
import { PLACE_KINDS } from '../../core/places';
import { contrast } from '../../core/posterMap';
import { Turn, awayWords, noticeWords, turnWords } from '../../core/navigation';
import { holdAwake } from '../../services/keepAwake';
import { Guidance, Offer, askAgain, canAsk, clock, endGuidance, imHere, offerAt, onPhone, thereWords, useGuidance } from '../../services/guidance';
import { NAV_NAME } from '../../core/navApps';
import { mapsAppsFor, openIn } from '../../services/navigation';
import { heroOf, placeParam, usePlaceGallery } from '../../services/placeGallery';
import { CHARACTERS } from '../../config/characters';
import { hasVoice, hush, say, setMuted, useMuted } from '../../services/voice';
import { fmtDuration, fmtKm, useTheme } from '../../theme';

const ICON: Record<Turn, React.ComponentProps<typeof Ionicons>['name']> = {
  start: 'arrow-up', straight: 'arrow-up', 'slight-left': 'arrow-up', left: 'arrow-back', 'sharp-left': 'arrow-back', 'slight-right': 'arrow-up', right: 'arrow-forward', 'sharp-right': 'arrow-forward',
  'u-turn': 'return-down-back', merge: 'git-merge', 'exit-left': 'arrow-back', 'exit-right': 'arrow-forward', roundabout: 'sync', ferry: 'boat', stop: 'location', arrive: 'flag',
};
const LEAN: Partial<Record<Turn, string>> = { 'slight-left': '-35deg', 'slight-right': '35deg', 'exit-left': '45deg', 'exit-right': '-45deg' };

/**
 * Your vehicle from behind on a leaning map, one huge instruction in the sky, and a small line with what's
 * left. It is spoken too. While the car moves there are only two things to press, always in the same place: End, and the voice
 * on or off. (End used to go too, and between walls a parked car's readings never looked still: Kara had no way out, 2 January.) The
 * other maps apps come back when it stops. Only when somebody said before leaving that a passenger has the phone do they stay: another maps app is
 * then one tap away the whole time. (Test builds only.)
 */
export default function Guide() {
  const t = useTheme(), insets = useSafeAreaInsets(), { width, height, fontScale } = useWindowDimensions(), muted = useMuted();
  const g = useGuidance(), v = g?.view, done = v?.phase === 'arrived', going = !!g && !done, poster = useGuidePoster(), bar = done || poster.look.night ? 'light' : 'dark';
  // the map's own room, as measured: a phone's bars aren't always in the height it gives
  const [room, setRoom] = useState(0);
  useStatusBar(bar, bar);
  useEffect(() => () => { endGuidance(); hush(); }, []);
  useEffect(() => (going ? holdAwake() : undefined), [going]);
  const fin = useFinish(() => { endGuidance(); hush(); }), recording = fin.what, [ended, setEnded] = useState<'trip' | 'walk' | null>(null), [sure, setSure] = useState(false);
  // a trip still being recorded is never left behind unsaid: that is the next thing on this page
  const end = () => { const was = recording; endGuidance(); hush(); setSure(false); if (was) setEnded(was); else router.back(); };
  // the phone's own Back ends the directions; on the move, where it is easily brushed, the second time it is pressed
  const rough = !!g && g.moving && !g.trip.helper;
  const back = useRef<() => boolean>(() => false); back.current = () => { if (fin.is === 'saving' && !fin.slow) return true; if (!g) return false; if (going && rough && !sure) setSure(true); else end(); return true; };
  useEffect(() => { const sub = BackHandler.addEventListener('hardwareBackPress', () => back.current()); return () => sub.remove(); }, []);
  useEffect(() => { if (!sure) return; const id = setTimeout(() => setSure(false), 6000); return () => clearTimeout(id); }, [sure]);
  // spoken once each, in time to act on; by the screen reader instead when somebody uses one
  useEffect(() => {
    const line = g?.line;
    if (!line) return;
    AccessibilityInfo.isScreenReaderEnabled().catch(() => false).then((on) => { if (on) AccessibilityInfo.announceForAccessibility(line); else say(line); });
  }, [g?.lines]);
  useEffect(() => (CHARACTERS ? (require('../../services/characters') as typeof import('../../services/characters')).startTalking() : undefined), []);
  if (!g && ended) return (
    <View style={{ flex: 1, backgroundColor: t.bg, justifyContent: 'center', padding: 24, gap: 18 }}>
      <T variant="hero" center>Directions are off</T>
      <T center>{recording ? fin.paused ? `Your ${recording} is paused, and not finished yet.` : `Your ${recording} is still being recorded.` : `Your ${ended} isn’t being recorded any more. It’s in Journeys.`}</T>
      {recording ? <FinishTrip f={fin} color={t.text} /> : <Button title="Back to the map" size="xl" onPress={() => router.dismissTo('/')} />}
    </View>
  );
  if (!g || !v) return (
    <View style={{ flex: 1, backgroundColor: t.bg, justifyContent: 'center', padding: 28, gap: 16 }}>
      <T center>Directions aren’t running.</T>
      <Button title="Back to the map" onPress={() => router.dismissTo('/')} />
    </View>
  );
  if (done) return <MadeIt g={g} fin={fin} />;
  const left = viaLeft(g.plan.route.stops, g.nav.along, g.fix?.lonlat ?? g.plan.route.line[0], g.trip.to);
  const pressable = !g.moving || !!g.trip.helper; // see above: a passenger, or stopped
  const { look } = poster, ink = look.skyText, turning = v.phase === 'following' && !!v.next;
  const words = v.phase === 'off' ? (g.again === 'asking' ? 'Finding a new way' : 'Off the route')
    : v.next ? turnWords(v.next) : v.phase === 'waiting' ? 'Head to the marked route' : 'Follow the marked route';
  const doubt = g.problem ?? (v.gps === 'none' ? 'Waiting for GPS' : v.gps === 'poor' ? 'Weak GPS: this may be out of date'
    : v.gps === 'stale' ? `No GPS for ${v.age != null && v.age < 120 ? `${v.age} seconds` : 'some time'}: this is where you last were` : null);
  const note = v.phase === 'off' && g.again !== 'asking' ? (g.again === 'failed' ? (g.offline ? `${onPhone() ? 'The road map for here isn’t on the phone' : 'No reception'}. Your old route is still on the map.` : 'No new route found. Your old one is still on the map.') : 'Your route is still on the map.') : null;
  const extra = doubt ?? note ?? (v.ahead[0] ? noticeWords(v.ahead[0], clock()) : v.then && turning ? `Then: ${turnWords(v.then)}` : null);
  const sky = Math.round(insets.top + Math.min(height * 0.46, 236 * Math.min(1.5, Math.max(1, fontScale))));
  // as big as the words fit beside the arrow and under the distance, with the phone's own text size counted in
  const grown = Math.min(1.4, fontScale), away = turning && v.toNext != null ? 76 * Math.min(1.3, fontScale) : 0;
  const size = wordsSize(words, (width - 40 - (turning ? 96 : 0)) / grown, (sky - insets.top - 20 - away) / grown);
  const chip = { backgroundColor: CREAM, borderRadius: 22, paddingHorizontal: 16, paddingVertical: 8, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 6 } as const;
  return (
    <View style={{ flex: 1, backgroundColor: look.land }}>
      <Sky poster={poster} height={sky}>
        <View accessible style={{ paddingTop: insets.top + 12, paddingHorizontal: 20, flexDirection: 'row', gap: 14 }}>
          {turning ? <Ionicons name={ICON[v.next!.turn]} size={88} color={ink} style={[{ marginLeft: -6, marginTop: 2 }, LEAN[v.next!.turn] ? { transform: [{ rotate: LEAN[v.next!.turn]! }] } : null]} /> : null}
          <View style={{ flex: 1 }}>
            {turning && v.toNext != null ? <T cap={1.3} variant="displayLg" color={ink} numberOfLines={1} fit style={{ fontSize: 68, lineHeight: 76 }}>{awayWords(v.toNext)}</T> : null}
            <T cap={1.4} variant="hero" color={ink} style={{ fontSize: size, lineHeight: Math.ceil(size * LINE), letterSpacing: -size * 0.02 }}>{words}</T>
          </View>
        </View>
      </Sky>
      <View style={{ flex: 1 }} onLayout={(e) => setRoom(Math.round(e.nativeEvent.layout.height))}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none">
          <GuideMap poster={poster} plan={g.plan} to={g.trip.to} walk={!!g.trip.walk} live={{ nav: g.nav, view: v, fix: g.fix }} height={room || height - sky} under={insets.bottom + 148 + (g.beside ? 74 : pressable ? 70 + (canAsk(g) ? 60 : 0) : 0)} />
        </View>
        <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 14, right: 14, bottom: insets.bottom + 14, justifyContent: 'space-between' }}>
          {extra ? <View accessible style={[chip, { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8 }]}>{doubt ? <Ionicons name="warning" size={20} color={DARK} /> : null}<T color={DARK} style={{ flexShrink: 1, fontWeight: '800' }}>{extra}</T></View> : <View />}
          <View style={{ gap: 10 }} pointerEvents="box-none">
            <Row gap={10} style={{ alignItems: 'flex-end', ...(ASK ? { minHeight: ASK_SIZE } : {}) }}>
              <View accessible style={[chip, { flexShrink: 1 }]}><T variant="h2" color={DARK}>{fmtDuration(v.leftSec * 1000)} · {fmtKm(v.left)}</T></View>
              {/* in the empty corner beside it, and there on the move too: one press, nothing to read */}
              {ASK ? <View pointerEvents="box-none" style={{ position: 'absolute', right: 0, left: 0, bottom: 0, alignItems: 'flex-end' }}><AskButton quiet={g.moving} /></View> : null}
            </Row>
            {/* close by and standing still, but it can't be sure: asked, never in the way */}
            {g.beside ? <View style={[chip, { flexDirection: 'row', alignItems: 'center', gap: 10 }]}><T color={DARK} style={{ flex: 1, fontWeight: '800' }}>Are you there?</T><Button title="Yes, I’m here" kind="cta" onPress={() => imHere()} /></View> : null}
            {/* (not while it asks: the car has to be seen) */ pressable && !g.beside ? <>
              {canAsk(g) ? <Button title="Find a new way from here" icon="refresh" onPress={() => askAgain()} /> : null}
              {canAsk(g) && !onPhone() ? <View style={chip}><T variant="small" color={DARK}>This tells {g.plan.route.by} where you are now.</T></View> : null}
              {/* one tap: the other app takes over with the place filled in, and this one stops talking. A trip being recorded carries on */}
              <Row gap={8}>{mapsAppsFor(g.trip.to, g.trip.walk, left).map((a) => <View key={a} style={{ flex: 1 }}><Button title={NAV_NAME[a].replace(' Maps', '')} kind="paper" size="lg" style={{ paddingHorizontal: 6 }} onPress={async () => { if (await openIn(a, g.trip.to, { walk: g.trip.walk, name: g.trip.name, via: left })) { endGuidance(); hush(); router.back(); } }} /></View>)}</Row>
            </> : null}
            {sure ? <View accessible accessibilityLiveRegion="assertive" style={[chip, { alignSelf: 'flex-end' }]}><T color={DARK} style={{ fontWeight: '800' }}>Back again to end the directions</T></View> : null}
            {/* always, moving or not, and always here: the last row of the page */}
            <Row gap={8} style={{ justifyContent: 'space-between' }}>
              {hasVoice() ? <IconButton icon={muted ? 'volume-mute' : 'volume-high'} label={muted ? 'Voice is off. Turn it on' : 'Voice is on. Turn it off'} size={64} bg={CREAM} color={DARK} onPress={() => setMuted(!muted)} /> : <View />}
              <Button testID="nav-end" title="End" icon="close" kind="paper" size="lg" style={{ minWidth: 150, height: 64 }} onPress={end} />
            </Row>
          </View>
        </View>
      </View>
    </View>
  );
}
const CREAM = '#FFF3DE', DARK = '#3A0E05';

/** The end of the way: the place's own photo when it has one, or its spot on the map; and one thing worth doing there. */
function MadeIt({ g, fin }: { g: Guidance; fin: Finishing }) {
  const insets = useSafeAreaInsets(), { height } = useWindowDimensions(), poster = useGuidePoster(), list = usePlaceGallery(g.trip.place), photo = g.trip.place ? heroOf(g.trip.place, list) : null;
  const [failed, setFailed] = useState(false), show = !!photo && !failed, { look } = poster, sky = Math.round(insets.top + height * 0.3), ink = show ? '#FFFFFF' : look.skyText;
  const recording = fin.what, still = !g.moving || !!g.trip.helper;
  const { trip } = g, short = g.nav.short, end = short ? thereWords(g) : trip.arrival ? `${trip.name}: ${trip.arrival}` : trip.name, offer = offerAt(g, LETS_GO);
  // whichever the ground is, the offer is what stands out and Done is what doesn't
  const dark = !show && contrast(look.land, CREAM) > 3;
  const words = <>
    <T variant="displayLg" color={ink} cap={1.3} style={{ fontSize: show ? 60 : 56, lineHeight: show ? 64 : 62 }}>You made it.</T>
    <Row gap={12} style={{ alignItems: 'center' }}>{short && g.fix ? <Toward from={g.fix.lonlat} to={trip.to} color={ink} /> : null}<T variant="h2" color={ink} cap={1.4} style={{ flex: 1 }}>{end}</T></Row>
  </>;
  const leave = (then: () => void) => { endGuidance(); then(); };
  const go = {
    walk: () => leave(() => router.replace({ pathname: '/nav/preview', params: { lat: String(trip.to[1]), lon: String(trip.to[0]), name: trip.name, walk: '1', now: '1', ...(trip.person ? { person: '1' } : {}), ...(trip.arrival ? { arrival: trip.arrival } : {}), ...(trip.place ? { place: placeParam(trip.place) } : {}) } })),
    postcard: () => leave(() => router.replace({ pathname: '/lets-go', params: { p: placeParam(trip.place!) } })),
    photo: () => leave(() => { const [lon, lat] = trip.place?.lonlat ?? trip.to; router.replace({ pathname: '/discovery/[id]', params: { id: 'new', lat: String(lat), lon: String(lon), title: trip.name, ...(trip.place ? { category: PLACE_KINDS[trip.place.kind].discovery } : {}) } }); }),
  };
  return (
    <View style={{ flex: 1, backgroundColor: show ? '#0B1512' : look.land }}>
      {show ? <>
        <Image source={photo.asset ?? { uri: photo.uri }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" cachePolicy="disk" onError={() => setFailed(true)} accessibilityLabel={`Photo of ${trip.name}`} />
        <LinearGradient pointerEvents="none" colors={['#00000066', '#00000000', '#000000D9']} locations={[0, 0.35, 1]} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
      </> : <>
        <Sky poster={poster} height={sky}><View style={{ paddingTop: insets.top + 16, paddingHorizontal: 22, gap: 4 }}>{words}</View></Sky>
        <View pointerEvents="none"><GuideMap poster={poster} plan={g.plan} to={trip.to} walk={!!trip.walk} live={{ nav: g.nav, view: g.view, fix: g.fix }} height={height - sky} under={insets.bottom + (recording ? 170 : offer ? 160 : 90)} /></View>
      </>}
      <View style={{ position: 'absolute', left: 22, right: 22, bottom: insets.bottom + 14, gap: 8 }}>
        {show ? words : null}
        {/* always a way out, moving or not. A trip being recorded: one press finishes both */}
        {recording ? <FinishTrip f={fin} color={ink} beside={offer && still ? <Button title={OFFER[offer].title} icon={OFFER[offer].icon} size="lg" kind="paper" style={{ flex: 1, paddingHorizontal: 6 }} onPress={go[offer]} /> : undefined} /> : <>
        {offer && still ? <Button title={OFFER[offer].title} icon={OFFER[offer].icon} size="lg" kind={dark ? 'paper' : 'primary'} onPress={go[offer]} style={{ marginTop: 6 }} /> : null}
        {offer && still ? (
          <Pressable onPress={() => leave(() => router.back())} accessibilityRole="button" accessibilityLabel="Done" style={{ alignSelf: 'center', minHeight: 48, minWidth: 120, justifyContent: 'center', borderRadius: 24, paddingHorizontal: 20, ...(show ? {} : { backgroundColor: dark ? '#00000080' : `${CREAM}E6` }) }}>
            <T center color={show || dark ? '#FFFFFF' : DARK} style={{ fontWeight: '800', fontSize: 17 }}>Done</T>
          </Pressable>
        ) : <Button title="Done" size="lg" kind="paper" onPress={() => leave(() => router.back())} />}
        </>}
        {show ? <T variant="small" color={ink}>{photo.credit}</T> : null}
      </View>
    </View>
  );
}
const OFFER: Record<Offer, { title: string; icon: React.ComponentProps<typeof Ionicons>['name'] }> = {
  walk: { title: 'Walk from here', icon: 'walk' }, postcard: { title: 'Send a postcard', icon: 'mail' }, photo: { title: 'Add a photo', icon: 'image' },
};
/** Which way it is from where they stand, turning with the phone's compass. Without one, north is up as on the map, and the words say so. */
function Toward({ from, to, color }: { from: LonLat; to: LonLat; color: string }) {
  const [facing, setFacing] = useState<number | null>(null);
  useEffect(() => {
    let sub: { remove(): void } | null = null, over = false;
    (async () => { try { const x = await (require('expo-location') as typeof import('expo-location')).watchHeadingAsync((h) => { const d = h.trueHeading >= 0 ? h.trueHeading : h.magHeading; if (!over && h.accuracy > 0 && d >= 0) setFacing(Math.round(d / 5) * 5); }); if (over) x.remove(); else sub = x; } catch { /* no compass: north is up */ } })();
    return () => { over = true; sub?.remove(); };
  }, []);
  const b = bearing(from, to), way = compassWord(b);
  return (
    <View accessible accessibilityLabel={`It’s to the ${way}`} style={{ alignItems: 'center' }}>
      <Ionicons name="arrow-up" size={52} color={color} style={{ transform: [{ rotate: `${Math.round(b - (facing ?? 0))}deg` }] }} />
      {facing == null ? <T variant="small" color={color} style={{ fontWeight: '800' }}>{way}</T> : null}
    </View>
  );
}
