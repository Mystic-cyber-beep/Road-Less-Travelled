import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Redirect, router } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BigButton } from '../components/BigButton';
import { BigFigure, DUSK, LittleScene, usePoster } from '../components/LittleScene';
import { BothFigures, PictureTile, useFour } from '../components/FigureChooser';
import { NeedsPicker } from '../components/FoodNeeds';
import { LitShore } from '../components/LitShore';
import { FigureTones } from '../components/FigureTones';
import { BrandMark, useStatusBar } from '../components/brand';
import { BigTitle, IconButton, T } from '../components/ui';
import { FIRST_STEPS, FirstStep, NO_WHEELS, Wheels, stepAfter, stepBefore, wheelsLook, wheelsOf } from '../core/firstRun';
import type { Diet } from '../core/eat';
import { Figure, personId } from '../core/figure';
import { contrast } from '../core/posterMap';
import { MARKERS, MARKER_LABEL, Marker, WALKERS, onFoot } from '../core/vehicleMarkers';
import { kvSet, newStart } from '../data/db';
import { DRIVE_PHOTOS } from '../data/drivePhotos.generated';
import { saveMe } from '../services/bootstrap';
import { foodNeeds, setFoodNeeds } from '../services/foodNeeds';
import { findStart, openMapToStart, openSomewhereClose } from '../services/firstRun';
import { getPendingInvite } from '../services/invite';
import { setLook, useLook } from '../services/mapLook';
import { store, toast, useApp } from '../state/store';
import { CREDIT, ROAD_COLORS, colorName, useSky } from '../theme';

const photoOf = (file: string) => DRIVE_PHOTOS.find((p) => p.file.startsWith(file))!;
const HELLO = photoOf('Rapid Bay Coastline'), GO = photoOf('Sunset over the old jetty');
/** Words on the pale water, as on Home. */
const DEEP = '#0B2E36';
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
  const across = useFour(), { width } = useWindowDimensions();
  const [step, setStep] = useState<FirstStep>('welcome');
  const [name, setName] = useState(me.name);
  const [invited, setInvited] = useState(false);
  const [busy, setBusy] = useState(false);
  const [needs, setNeeds] = useState<Diet[]>([]);
  const leaving = useRef(false);
  useStatusBar(step === 'welcome' ? 'dark' : 'light'); // the first photo has a bright sky; every other page a deep one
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
      <PhotoPage key="welcome" photo={HELLO} title={'Where haven’t you\u00a0been?'} text="Every road you take lights up." top={(ink) => (
        <View accessible accessibilityLabel="Road Less Travelled. Life, mapped." style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 }}>
          <BrandMark size={42} color={ink} />
          <View style={{ flex: 1 }}>
            <T variant="displaySm" cap={1.3} color={ink}>Road Less Travelled</T>
            <T cap={1.3} color={ink} style={{ fontSize: 16, lineHeight: 21, fontWeight: '700' }}>Life, mapped.</T>
          </View>
        </View>
      )}>{(ink) => <>
        <BigButton testID="welcome-go" title="Let’s go" onPress={() => { newStart(); setStep(stepAfter(step)); }} />
        {signIn ? <Quiet title="I already have an account" ink={ink} onPress={() => router.push('/account')} /> : null}
      </>}</PhotoPage>
    );
  }
  if (step === 'start') {
    return (
      <PhotoPage key="start" photo={GO} title={'Start right where you\u00a0are.'} onBack={back} step={step}
        text={invited ? 'Your map is ready, and your invitation is waiting.' : 'Both ask your phone where you are, and that’s all. Nothing records until you press Start.'}>{(ink) => <>
        {invited ? <BigButton title="Open my invitation" icon="mail-open" onPress={() => { finish().catch(() => {}); }} /> : (
          <>
            <BigButton title="Show me somewhere close" icon="compass" disabled={busy} onPress={() => { finish(openSomewhereClose).catch(() => {}); }} />
            <BigButton soft title="Just start from here" icon="footsteps" busy={busy} onPress={() => { fromHere().catch(() => {}); }} />
          </>
        )}
        {invited ? null : <Quiet testID="welcome-skip" title="Skip for now" ink={ink} onPress={() => { finish().catch(() => {}); }} />}
      </>}</PhotoPage>
    );
  }

  const wheels = wheelsOf(look), dot = Math.min(48, Math.floor((width - 65) / 6)); // all twelve colours in sight, six and six
  const carry = WALKERS.find((m) => m === look.walk) ?? 'walk', you: Figure = look.figure ?? { who: 'a', skin: null, hair: null };
  const person = personId(you, carry);
  // whoever has the ring when you go on is you, touched or not
  const next = async () => { if (!look.figure) await setLook({ figure: you, walk: carry }).catch(() => {}); await saveMe({ name: name.trim() }); setStep(stepAfter(step)); };
  if (step === 'food') {
    // none is an answer too, and then nothing is written down
    const on = async () => { if (needs.length || (await foodNeeds()).length) await setFoodNeeds(needs).catch(() => toast('That couldn’t be saved. It’s in Profile too', 'alert-circle')); setStep(stepAfter(step)); };
    return (
      <ScenePage key="food" step={step} onBack={back} title="What do you eat?" marker={person} color={me.color} onNext={on} skip={!needs.length}>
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
      <T color={c.ink} style={{ fontSize: 16, fontWeight: '800', marginBottom: -6 }}>Your colour on the road</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 6, columnGap: Math.floor((width - 40 - dot * 6) / 5) }} accessibilityRole="radiogroup">
        {ROAD_COLORS.map((x) => (
          <Pressable key={x} onPress={() => { saveMe({ color: x }).catch(() => {}); }} accessibilityRole="radio" accessibilityState={{ selected: me.color === x }} accessibilityLabel={`Road colour: ${colorName(x)}`} hitSlop={4}
            style={{ width: dot, height: dot, borderRadius: dot / 2, borderWidth: 3, borderColor: me.color === x ? c.ink : 'transparent', padding: 4 }}>
            <View style={{ flex: 1, borderRadius: 20, backgroundColor: x }} />
          </Pressable>
        ))}
      </View>
    </ScenePage>
  );
}

function Quiet({ title, onPress, testID, ink, tall = 48 }: { title: string; testID?: string; ink: string; tall?: number; onPress: () => void }) {
  return (
    <Pressable testID={testID} onPress={onPress} accessibilityRole="button" accessibilityLabel={title} style={({ pressed }) => ({ minHeight: tall, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
      <T center color={ink} style={{ fontSize: 17, lineHeight: 23, fontWeight: '800' }}>{title}</T>
    </Pressable>
  );
}

const Back = ({ onBack }: { onBack: () => void }) => <IconButton icon="arrow-back" label="Back" bg="#FFFFFF" color="#0E3438" onPress={onBack} style={{ marginLeft: -4 }} />;
/** How far along you are. */
function Dots({ step, ink }: { step: FirstStep; ink: string }) {
  const at = FIRST_STEPS.indexOf(step), of = FIRST_STEPS.length - 1;
  return (
    <View accessible accessibilityLabel={`Step ${at} of ${of}`} style={{ flexDirection: 'row', gap: 6 }}>
      {FIRST_STEPS.slice(1).map((s, i) => <View key={s} style={{ width: i + 1 === at ? 24 : 8, height: 8, borderRadius: 4, backgroundColor: ink, opacity: i + 1 <= at ? 1 : 0.35 }} />)}
    </View>
  );
}

/** Your figure on its road at dusk, filling the top of the screen, and the choice in a panel below. One more street light is on with every step. */
function ScenePage({ step, onBack, title, marker, color, onNext, skip, children, stage }: { step: FirstStep; onBack: () => void; title: string; marker: Exclude<Marker, 'dot'> | null; /** instead of one figure: what stands on the road */ stage?: (width: number, height: number, feet: number) => React.ReactNode; color: string; /** nothing chosen yet, and that is fine: going on is a quiet "Skip" */ skip?: boolean; onNext: () => Promise<void>; children: React.ReactNode }) {
  const c = usePoster(), insets = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const [panel, setPanel] = useState(330);
  // what is left above the panel, but always enough for the words and the figure: then the page scrolls
  const sceneH = Math.round(Math.max(insets.top + 330 + Math.max(0, Math.min(fontScale, 1.4) - 1) * 150, height - panel + 26));
  const size = Math.min(width * 0.8, (sceneH - insets.top) * (marker && onFoot(marker) ? 0.6 : 0.66), 330), on = () => { onNext().catch(() => {}); };
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: c.panel }}>
      <ScrollView keyboardShouldPersistTaps="handled" bounces={false} contentContainerStyle={{ flexGrow: 1 }}>
        <LittleScene width={width} height={sceneH} horizon={0.48} feet={0.89} marker={marker} color={color} size={size} lamps={FIRST_STEPS.indexOf(step) + 1} />
        {stage?.(width, sceneH, 0.86)}
        <View pointerEvents="box-none" style={{ position: 'absolute', left: 20, right: 20, top: insets.top + 8, gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}><Back onBack={onBack} /><Dots step={step} ink={DUSK.onSky} /></View>
          <BigTitle max={36} lines={2} color={DUSK.onSky}>{title}</BigTitle>
        </View>
        <View onLayout={(e) => setPanel(Math.round(e.nativeEvent.layout.height))}
          style={{ marginTop: -26, borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: c.panel, padding: 20, paddingTop: 24, paddingBottom: insets.bottom + 18, gap: 16 }}>
          {children}
          {skip ? <Quiet testID="welcome-next" title="Skip" tall={60} ink={c.ink} onPress={on} /> : <BigButton testID="welcome-next" title="Next" onPress={on} />}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const mix = (a: string, b: string, k: number) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
/** Made like Home: the photo whole and bright from edge to edge with nothing on it, ending in the sea, and under it on the ocean blues what there is to say and to press. */
function PhotoPage({ photo, title, text, children, top, onBack, step }: { photo: (typeof DRIVE_PHOTOS)[number]; title: string; text: string; children: (ink: string) => React.ReactNode; top?: (ink: string) => React.ReactNode; onBack?: () => void; step?: FirstStep }) {
  const scene = useSky(), insets = useSafeAreaInsets(), { width, height } = useWindowDimensions(), aside = width > height;
  const shore = scene.sky[1], ink = contrast(DEEP, shore) >= 4.5 ? DEEP : '#FFFFFF', low = contrast(ink, scene.sea) >= 4.5 ? ink : '#FFFFFF';
  return (
    <View style={{ flex: 1, backgroundColor: scene.sea }}>
      <ScrollView bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1, flexDirection: aside ? 'row' : 'column' }}>
        {/* whatever the words leave, and never so little that it isn't a picture */}
        <View style={aside ? { width: '48%', minHeight: height } : { flexGrow: 1, flexShrink: 0, minHeight: Math.round(Math.max(190, height * 0.34)) }}>
          <Image source={photo.image} contentFit="cover" transition={250} accessibilityLabel={photo.caption} style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }} />
          {aside ? null : <LitShore width={width} ground={shore} />}
          {onBack ? <View style={{ position: 'absolute', left: 20, top: insets.top + 8 }}><Back onBack={onBack} /></View> : null}
        </View>
        <LinearGradient colors={[shore, shore, mix(shore, scene.sea, 0.45), scene.sea]} locations={[0, 0.35, 0.6, 1]} style={{ flex: aside ? 1 : undefined, justifyContent: 'center', paddingHorizontal: 20, paddingTop: aside ? insets.top + 16 : 10, paddingBottom: insets.bottom + 10 }}>
          {step ? <View style={{ marginBottom: 14 }}><Dots step={step} ink={ink} /></View> : null}
          {top?.(ink)}
          <BigTitle max={34} lines={2} color={ink}>{title}</BigTitle>
          <T color={ink} cap={1.4} style={{ fontSize: 17, lineHeight: 24, fontWeight: '600', marginTop: 6, marginBottom: 20 }}>{text}</T>
          <View style={{ gap: 10 }}>{children(low)}</View>
          <T color={low} cap={1.4} center style={{ ...CREDIT.photo, opacity: 0.85, marginTop: 4 }}>{`Photo: ${photo.author}, ${photo.licence}`}</T>
        </LinearGradient>
      </ScrollView>
    </View>
  );
}
