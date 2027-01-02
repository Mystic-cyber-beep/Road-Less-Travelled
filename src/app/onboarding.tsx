import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Redirect, router } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { BigButton } from '../components/BigButton';
import { BigFigure, LittleScene, usePoster, useStill } from '../components/LittleScene';
import { BothFigures, PictureTile, useFour } from '../components/FigureChooser';
import { NeedsPicker } from '../components/FoodNeeds';
import { FigureTones } from '../components/FigureTones';
import { BrandLockup, useStatusBar } from '../components/brand';
import { T } from '../components/ui';
import { FIRST_STEPS, FirstStep, NO_WHEELS, Wheels, stepAfter, stepBefore, wheelsLook, wheelsOf } from '../core/firstRun';
import type { Diet } from '../core/eat';
import { Figure, personId } from '../core/figure';
import { MARKERS, MARKER_LABEL, Marker, WALKERS, onFoot } from '../core/vehicleMarkers';
import { kvSet, newStart } from '../data/db';
import { DRIVE_PHOTOS } from '../data/drivePhotos.generated';
import { saveMe } from '../services/bootstrap';
import { foodNeeds, setFoodNeeds } from '../services/foodNeeds';
import { findStart, openMapToStart, openSomewhereClose } from '../services/firstRun';
import { getPendingInvite } from '../services/invite';
import { setLook, useLook } from '../services/mapLook';
import { store, toast, useApp } from '../state/store';
import { ROAD_COLORS, colorName } from '../theme';

const photoOf = (file: string) => DRIVE_PHOTOS.find((p) => p.file.startsWith(file))!;
const HELLO = photoOf('Rapid Bay Coastline'), GO = photoOf('Sunset over the old jetty');
const WHEELS: Wheels[] = [NO_WHEELS, ...MARKERS.filter((m): m is Exclude<Wheels, typeof NO_WHEELS> => m !== 'dot' && !onFoot(m))];

/**
 * The first minute: a place worth going, your little person, how you get about, and off you go. One
 * thing to do on each, no account, and the phone is asked for nothing until something needs it:
 * location when you choose where to start, the rest when you first record or turn on automatic recording.
 */
export default function Onboarding() {
  const onboarded = useApp((s) => s.onboarded);
  const signIn = useApp((s) => s.cloud.configured && !s.cloud.signedIn);
  const me = useApp((s) => s.me);
  const look = useLook();
  const c = usePoster();
  const across = useFour();
  const [step, setStep] = useState<FirstStep>('welcome');
  const [name, setName] = useState(me.name);
  const [invited, setInvited] = useState(false);
  const [busy, setBusy] = useState(false);
  const [needs, setNeeds] = useState<Diet[]>([]);
  const leaving = useRef(false);
  useStatusBar('light');
  useEffect(() => { getPendingInvite().then((i) => setInvited(!!i)).catch(() => {}); }, []);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { const b = stepBefore(step); if (b) setStep(b); return !!b; });
    return () => sub.remove();
  }, [step]);

  /** Never shown again on this phone. Then on to what was chosen, or to the family that invited you. */
  const finish = async (then?: () => void) => {
    if (leaving.current) return;
    leaving.current = true;
    const invite = await getPendingInvite().catch(() => null);
    newStart();
    await kvSet('onboarded', true);
    store.set({ onboarded: true });
    router.dismissTo('/');
    if (invite) router.push('/family');
    else then?.();
  };
  const fromHere = async () => {
    if (busy) return;
    setBusy(true);
    try { const here = await findStart(); await finish(here ? openMapToStart : undefined); } finally { setBusy(false); }
  };

  // Already set up (for example after pressing Back on the map): never show setup again.
  if (onboarded) return <Redirect href="/" />;

  const back = () => { const b = stepBefore(step); if (b) setStep(b); };
  if (step === 'welcome') {
    return (
      <PhotoPage photo={HELLO} line title={'Where haven’t you been?'} text="A lap of the block, or a road by the sea. Every one you take lights up on a map that’s only yours." top={<BrandLockup color="#FFF6E6" size={34} />}>
        <BigButton testID="welcome-go" light title="Let’s go" onPress={() => { newStart(); setStep(stepAfter(step)); }} />
        {signIn ? <Quiet title="I already have an account" onPress={() => router.push('/account')} /> : null}
      </PhotoPage>
    );
  }
  if (step === 'start') {
    return (
      <PhotoPage photo={GO} title="Start right where you are." onBack={back} step={step}
        text={invited ? 'Your map is ready, and your invitation is waiting.' : 'Both of these ask your phone where you are, and that’s all. Nothing records until you press Start.'}>
        {invited ? <BigButton light title="Open my invitation" icon="mail-open" onPress={() => { finish().catch(() => {}); }} /> : (
          <>
            <BigButton light title="Show me somewhere close" icon="compass" disabled={busy} onPress={() => { finish(openSomewhereClose).catch(() => {}); }} />
            <BigButton light title="Just start from here" icon="footsteps" busy={busy} onPress={() => { fromHere().catch(() => {}); }} />
          </>
        )}
        {invited ? null : <Quiet testID="welcome-skip" title="Skip for now" onPress={() => { finish().catch(() => {}); }} />}
      </PhotoPage>
    );
  }

  const wheels = wheelsOf(look);
  const carry = WALKERS.find((m) => m === look.walk) ?? 'walk', you: Figure = look.figure ?? { who: 'a', skin: null, hair: null };
  const person = personId(you, carry);
  // whoever has the ring when you go on is you, touched or not
  const next = async () => { if (!look.figure) await setLook({ figure: you, walk: carry }).catch(() => {}); await saveMe({ name: name.trim() }); setStep(stepAfter(step)); };
  if (step === 'food') {
    // none is an answer too, and then nothing is written down
    const on = async () => { if (needs.length || (await foodNeeds()).length) await setFoodNeeds(needs).catch(() => toast('That couldn’t be saved. It’s in Profile too', 'alert-circle')); setStep(stepAfter(step)); };
    return (
      <ScenePage key="food" step={step} onBack={back} title="What do you eat?" marker={person} color={me.color} onNext={on} nextTitle={needs.length ? 'Next' : 'Skip'}>
        <NeedsPicker needs={needs} onChange={setNeeds} />
        <T color={c.ink} style={{ fontSize: 15, lineHeight: 21 }}>Choose any. It stays on this phone.</T>
      </ScenePage>
    );
  }
  return step === 'person' ? (
    <ScenePage key="person" step={step} onBack={back} title="This is you." marker={null} color={me.color} onNext={next}
      stage={(w, h, feet) => <BothFigures width={w} height={h} feet={feet} who={you.who} id={(who) => personId({ ...you, who }, carry)} onPick={(who) => { setLook({ figure: { ...you, who }, walk: carry }).catch(() => {}); }} />}>
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {WALKERS.map((m) => (
          <PictureTile key={m} wide={across} on={carry === m} label={MARKER_LABEL[m]} onPress={() => { setLook({ walk: m, figure: you }).catch(() => {}); }}><BigFigure marker={personId(you, m)} size={76} /></PictureTile>
        ))}
      </View>
      <FigureTones figure={you} ink={c.ink} onChange={(figure) => { setLook({ figure, walk: carry }).catch(() => {}); }} />
      <TextInput testID="welcome-name" accessibilityLabel="Your name, if you like" value={name} onChangeText={setName} placeholder="e.g. Sam" placeholderTextColor={c.ink + 'B8'} autoCapitalize="words" autoComplete="given-name" returnKeyType="done" maxLength={30} maxFontSizeMultiplier={1.4}
        style={{ minHeight: 54, borderRadius: 16, paddingHorizontal: 16, fontSize: 18, fontWeight: '700', color: c.ink, backgroundColor: c.soft }} />
      <T color={c.ink} style={{ fontSize: 14, lineHeight: 19, marginTop: -6 }}>Your name, if you like. No account needed.</T>
    </ScenePage>
  ) : (
    <ScenePage key="wheels" step={step} onBack={back} title="How do you get about?" marker={wheels === NO_WHEELS || !wheels ? person : wheels} color={me.color} onNext={next}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }} accessibilityRole="radiogroup">
        {WHEELS.map((m) => (
          <PictureTile key={m} on={wheels === m} label={m === NO_WHEELS ? 'On foot' : MARKER_LABEL[m]} onPress={() => { setLook(wheelsLook(m)).catch(() => {}); }}><BigFigure marker={m === NO_WHEELS ? person : m} size={76} /></PictureTile>
        ))}
      </ScrollView>
      <T color={c.ink} style={{ fontSize: 16, fontWeight: '800', marginBottom: -6 }}>Your roads light up in</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }} accessibilityRole="radiogroup">
        {ROAD_COLORS.map((x) => (
          <Pressable key={x} onPress={() => { saveMe({ color: x }).catch(() => {}); }} accessibilityRole="radio" accessibilityState={{ selected: me.color === x }} accessibilityLabel={`Road colour: ${colorName(x)}`}
            style={{ width: 48, height: 48, borderRadius: 24, borderWidth: 3, borderColor: me.color === x ? c.ink : 'transparent', padding: 4 }}>
            <View style={{ flex: 1, borderRadius: 20, backgroundColor: x }} />
          </Pressable>
        ))}
      </ScrollView>
    </ScenePage>
  );
}

function Quiet({ title, onPress, testID }: { title: string; testID?: string; onPress: () => void }) {
  return (
    <Pressable testID={testID} onPress={onPress} accessibilityRole="button" accessibilityLabel={title} style={({ pressed }) => ({ minHeight: 48, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
      <T center color="#FFF6E6" style={{ fontSize: 17, fontWeight: '800' }}>{title}</T>
    </Pressable>
  );
}

/** Back, and how far along you are. */
function TopBar({ step, onBack }: { step: FirstStep; onBack: () => void }) {
  const at = FIRST_STEPS.indexOf(step), of = FIRST_STEPS.length - 1;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back" style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: '#00000059', marginLeft: -6 }}>
        <Ionicons name="arrow-back" size={24} color="#FFF6E6" />
      </Pressable>
      <View accessible accessibilityLabel={`Step ${at} of ${of}`} style={{ flexDirection: 'row', gap: 6 }}>
        {FIRST_STEPS.slice(1).map((s, i) => <View key={s} style={{ width: i + 1 === at ? 26 : 10, height: 10, borderRadius: 5, backgroundColor: i + 1 <= at ? '#FFF1DC' : '#FFF1DC66' }} />)}
      </View>
    </View>
  );
}

const BIG = { fontFamily: 'Barlow_700Bold', letterSpacing: -1.2, textShadowColor: '#0A1C2299', textShadowRadius: 14, textShadowOffset: { width: 0, height: 1 } } as const;

/** Your figure on its road, filling the top of the screen, and the choice in a panel below. */
function ScenePage({ step, onBack, title, marker, color, onNext, nextTitle = 'Next', children, stage }: { step: FirstStep; onBack: () => void; title: string; marker: Exclude<Marker, 'dot'> | null; /** instead of one figure: what stands on the road */ stage?: (width: number, height: number, feet: number) => React.ReactNode; color: string; /** instead of Next */ nextTitle?: string; onNext: () => Promise<void>; children: React.ReactNode }) {
  const c = usePoster(), insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [panel, setPanel] = useState(330);
  // what is left above the panel, but always enough for the words and the figure: then the page scrolls
  const sceneH = Math.round(Math.max(insets.top + 330, height - panel + 26));
  const size = Math.min(width * 0.8, (sceneH - insets.top) * (marker && onFoot(marker) ? 0.6 : 0.66), 330);
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: c.panel }}>
      <ScrollView keyboardShouldPersistTaps="handled" bounces={false} contentContainerStyle={{ flexGrow: 1 }}>
        <LittleScene width={width} height={sceneH} horizon={0.48} feet={0.89} marker={marker} color={color} size={size} />
        {stage?.(width, sceneH, 0.86)}
        <View pointerEvents="box-none" style={{ position: 'absolute', left: 20, right: 20, top: insets.top + 8, gap: 10 }}>
          <TopBar step={step} onBack={onBack} />
          <T header color={c.onSky} cap={1.2} style={{ ...BIG, textShadowColor: c.glow, fontSize: width < 350 ? 38 : 46, lineHeight: width < 350 ? 38 : 45 }}>{title}</T>
        </View>
        <View onLayout={(e) => setPanel(Math.round(e.nativeEvent.layout.height))}
          style={{ marginTop: -26, borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: c.panel, padding: 20, paddingBottom: insets.bottom + 18, gap: 16 }}>
          {children}
          <BigButton testID="welcome-next" title={nextTitle} onPress={() => { onNext().catch(() => {}); }} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const ALine = Animated.createAnimatedComponent(Path);
/** A road drawing itself across the picture, once. Not a map of anywhere. */
function DrawnRoad({ width, height }: { width: number; height: number }) {
  const still = useStill();
  const [k] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (still) { k.setValue(1); return; }
    const a = Animated.timing(k, { toValue: 1, duration: 2600, delay: 350, easing: Easing.inOut(Easing.cubic), useNativeDriver: false });
    a.start();
    return () => a.stop();
  }, [still]);
  const d = 'M22 6 L25 13 L31 19 L35 33 L42 39 L45 46 L52 48 L58 44 L64 36 L71 37 L76 45 L82 49 L86 57 L93 60';
  const off = k.interpolate({ inputRange: [0, 1], outputRange: [150, 0] });
  const one = { d, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, strokeDasharray: '150 150', strokeDashoffset: off as any };
  return (
    <Svg width={width} height={height} viewBox="0 0 100 66" preserveAspectRatio="none" style={{ position: 'absolute', left: 0, top: 0 }}>
      <ALine {...one} stroke="#10231D" strokeOpacity={0.35} strokeWidth={3.4} />
      <ALine {...one} stroke="#FFF6E6" strokeWidth={1.9} />
    </Svg>
  );
}

/** One photo edge to edge, big words, and what to press. */
/** @param line a road draws itself in the space above the words, when there is room for it */
function PhotoPage({ photo, title, text, children, top, line, onBack, step }: { photo: (typeof DRIVE_PHOTOS)[number]; title: string; text: string; children: React.ReactNode; top?: React.ReactNode; line?: boolean; onBack?: () => void; step?: FirstStep }) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [room, setRoom] = useState(0);
  const big = width < 350 ? 42 : line ? (width < 380 ? 52 : 58) : width < 380 ? 45 : 50;
  return (
    <View style={{ flex: 1, backgroundColor: '#0D1B17' }}>
      <Image source={photo.image} contentFit="cover" transition={250} accessibilityLabel={photo.caption} style={{ position: 'absolute', left: 0, top: 0, width, height }} />
      <LinearGradient pointerEvents="none" colors={['#07130FA6', '#07130F00', '#07130F33', '#07130FD9', '#07130FF2']} locations={[0, 0.2, 0.42, 0.68, 1]} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
      <ScrollView bounces={false} contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 20, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 12 }}>
        {onBack && step ? <TopBar step={step} onBack={onBack} /> : <View style={{ paddingTop: 8 }}>{top}</View>}
        <View style={{ flex: 1, minHeight: 90 }} onLayout={(e) => setRoom(Math.round(e.nativeEvent.layout.height))}>
          {line && room > 150 ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 14 }}><DrawnRoad width={width - 40} height={Math.min(room - 40, 330)} /></View> : null}
        </View>
        <T header color="#FFFFFF" cap={1.2} style={{ ...BIG, fontSize: big, lineHeight: Math.round(big * 0.95), letterSpacing: -1.6 }}>{title}</T>
        <T color="#FFF6E6" cap={1.35} style={{ fontSize: 17, lineHeight: 24, fontWeight: '600', marginTop: 12, marginBottom: 18 }}>{text}</T>
        <View style={{ gap: 10 }}>{children}</View>
        <T color="#FFF6E6" cap={1.4} center style={{ fontSize: 11.5, lineHeight: 16, marginTop: 8 }}>{`Photo: ${photo.author}, ${photo.licence}`}</T>
      </ScrollView>
    </View>
  );
}
