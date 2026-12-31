import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AccessibilityInfo, FlatList, Linking, Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Sheet } from '../components/PinButton';
import { PAPER } from '../core/bigType';
import { spotAbove } from '../core/placePoster';
import { AddFirstPhoto, PictureBehind, Shown, WordShade, useBehind } from '../components/PlacePicture';
import { Postcard } from '../components/Postcard';
import { useReduceMotion } from '../components/TripMap';
import { BigFigure, FEET } from '../components/LittleScene';
import { useLightStatusBar } from '../components/brand';
import { BigTitle, Button, IconName, Row, T } from '../components/ui';
import { nameSize } from '../core/closer';
import { walkerOf } from '../core/vehicleMarkers';
import { useDriverLocked } from '../hooks/useDriverLocked';
import { Closer, CloserAnswer, closerPlaces, sayBeen } from '../services/closer';
import { getHere, noLocationReason } from '../services/exploreActions';
import { useLook } from '../services/mapLook';
import { directionsTo, openLiveMap } from '../services/placeActions';
import { useReports } from '../services/placeReports';
import { publicSpot } from '../services/stamp';
import { bumpData } from '../state/store';
import { usePanelTheme } from '../components/nightPanels';
import { BIG_FONT } from '../theme';

/** "Closer than you think": one real place at a time, near here and not on their map yet. Swipe for the next. */
export default function CloserThanYouThink() {
  const t = usePanelTheme(), insets = useSafeAreaInsets(), { width, height, fontScale } = useWindowDimensions();
  useLightStatusBar();
  const locked = useDriverLocked(), still = useReduceMotion(), reports = useReports();
  const [answer, setAnswer] = useState<CloserAnswer | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [i, setI] = useState(0);
  const [info, setInfo] = useState<Closer | null>(null);
  const [gone, setGone] = useState<Closer | null>(null);
  const pager = useRef<FlatList<Closer | null>>(null), asked = useRef(0);

  const load = useCallback(async () => {
    const mine = ++asked.current;
    setAnswer(null); setProblem(null); setI(0);
    try {
      const here = await getHere();
      const found = here ? await closerPlaces(here) : null;
      if (mine !== asked.current) return;
      if (found) setAnswer(found); else setProblem(await noLocationReason());
    } catch { if (mine === asked.current) setProblem('Something went wrong looking for places. Please try again.'); }
  }, []);
  useEffect(() => { load(); return () => { asked.current++; }; }, [load, reports.length]);

  const list = (answer?.list ?? []).filter((c) => c !== gone);
  const pages: (Closer | null)[] = list.length ? [...list, null] : [];
  const go = (n: number) => {
    const to = Math.max(0, Math.min(pages.length - 1, n));
    pager.current?.scrollToIndex({ index: to, animated: !still });
    setI(to);
    AccessibilityInfo.announceForAccessibility(pages[to] ? `${pages[to]!.place.name}. ${pages[to]!.when}` : 'That’s all of them');
  };
  const been = async (c: Closer) => {
    setGone(c);
    await sayBeen(c.place.id).catch(() => {});
    AccessibilityInfo.announceForAccessibility(`${c.place.name} won’t be suggested again`);
  };
  const undo = async () => { const c = gone; setGone(null); if (c) await sayBeen(c.place.id, false).catch(() => {}); };
  // the answer to "I've been" is kept for good once they move on
  const settle = () => { if (gone && answer) { const id = gone.place.id; setAnswer({ ...answer, list: answer.list.filter((x) => x.place.id !== id), been: answer.been + 1 }); setGone(null); bumpData(); } };

  if (locked) return <Quiet title="Eyes on the road" text="Have a look at these once you’re parked." />;
  if (problem) return <Quiet title="Where are you?" text={`${problem} We need it to find what’s close to you.`} action={<Button title="Try again" icon="refresh" kind="paper" size="lg" onPress={load} />} />;
  if (!answer) return <Quiet title="Looking close by" busy />;
  if (!list.length) return answer.been || gone
      ? <Quiet title="You’ve seen them all" text="Every place we’ve checked near here is on your map already. That’s something." action={<Button title="Find a new street" icon="walk" kind="paper" size="lg" onPress={() => router.replace('/new-street')} />} />
      : <Quiet title="Nothing checked here yet" text="We only show places somebody has read up on, and we don’t have one close to you yet. There may still be a street you’ve never been down." action={<Button title="Find a new street" icon="walk" kind="paper" size="lg" onPress={() => router.replace('/new-street')} />} />;

  return (
    <View style={{ flex: 1, backgroundColor: t.header }}>
      <FlatList ref={pager} data={pages} horizontal pagingEnabled showsHorizontalScrollIndicator={false} initialNumToRender={1} windowSize={3} maxToRenderPerBatch={2}
        keyExtractor={(c) => c?.place.id ?? 'end'} getItemLayout={(_, n) => ({ length: width, offset: width * n, index: n })} extraData={[i, width, height, fontScale]}
        onScroll={(e) => { const n = Math.round(e.nativeEvent.contentOffset.x / Math.max(1, width)); if (n !== i && n >= 0 && n < pages.length) setI(n); }} scrollEventThrottle={64}
        renderItem={({ item, index }) => (
          <View style={{ width, height }} accessibilityElementsHidden={index !== i} importantForAccessibility={index === i ? 'auto' : 'no-hide-descendants'}>
            {item ? <Page c={item} width={width} height={height} top={insets.top} bottom={insets.bottom} further={answer.further}
              onInfo={() => setInfo(item)} onNext={() => go(index + 1)} onBeen={() => been(item)} />
              : <End onAgain={() => go(0)} />}
          </View>
        )} />
      <Round icon="chevron-back" label="Back" onPress={() => { settle(); if (router.canGoBack()) router.back(); else router.dismissTo('/'); }} style={{ position: 'absolute', left: 16, top: insets.top + 10 }} />
      {gone ? (
        <View accessibilityLiveRegion="polite" style={{ position: 'absolute', left: 16, right: 16, top: insets.top + 70, borderRadius: 18, backgroundColor: t.card, paddingLeft: 16, paddingRight: 6, minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <T style={{ flex: 1, fontWeight: '700', paddingVertical: 8 }}>{`Lovely. We won’t suggest ${gone.place.name} again.`}</T>
          <Button title="Undo" kind="ghost" onPress={undo} />
        </View>
      ) : null}
      <Sheet visible={!!info} onClose={() => setInfo(null)} title={info?.place.name ?? ''} subtitle="Before you go">
        <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 6, gap: 12, paddingBottom: 8 }}>
          {(info?.notes ?? []).map((n) => <Note key={n} icon="information-circle-outline" text={n} />)}
          <Note icon={info?.foot ? 'walk-outline' : 'car-outline'} text="The time is worked out from the distance, not from a route, so your maps app may say something different." />
          <Note icon="flag-outline" text={info?.arrival ? `Directions go to ${info.arrival}.` : 'Directions go to the place itself. We haven’t checked where to park.'} />
          <Note icon="alert-circle-outline" text="Check opening times, weather, tides and closures on the day." />
          <Note icon="map-outline" text="“Not on your map yet” means this app has no recording or saved visit there. It can’t know about trips it didn’t see." />
          {info?.photo?.link ? <Button title="See the photo’s page and licence" icon="image-outline" kind="ghost" onPress={() => Linking.openURL(info.photo!.link!).catch(() => {})} /> : null}
        </ScrollView>
      </Sheet>
    </View>
  );
}

const Note = ({ icon, text }: { icon: IconName; text: string }) => {
  const t = usePanelTheme();
  return <Row gap={12} style={{ alignItems: 'flex-start' }}><Ionicons name={icon} size={20} color={t.primary} style={{ marginTop: 1 }} /><T style={{ flex: 1 }}>{text}</T></Row>;
};

const WHITE = '#FFFFFF', INK = '#10231D';

/**
 * A photo is a print with nothing written on it: its name is on the card and the rest is on the page below. A place
 * nobody has a photo of is a poster, and that has its words across it.
 */
function Page({ c, width, height, top, bottom, further, onInfo, onNext, onBeen }: {
  c: Closer; width: number; height: number; top: number; bottom: number; further: boolean; onInfo: () => void; onNext: () => void; onBeen: () => void;
}) {
  const t = usePanelTheme(), { fontScale } = useWindowDimensions();
  const [words, setWords] = useState(320), [shown, setShown] = useState<Shown>('drawn'), [broken, setBroken] = useState(false), b = useBehind(null, shown);
  const name = c.place.name ?? '', photo = broken ? null : c.photo, ink = photo ? t.headerText : WHITE;
  const when = `${c.when}${further ? '. The nearest we’ve checked' : ''}`;
  const facts = c.easy.join('  ·  '), said = `${name}. ${c.when}. Not on your map yet. ${c.line}${c.easy.length ? ` ${c.easy.join(', ')}` : ''}`;
  const controls = (
    <>
      <Row gap={10} style={{ alignItems: 'stretch' }}>
        <Pressable onPress={() => directionsTo(c.place, false, !!c.foot)} accessibilityRole="button" accessibilityLabel={`Take me there: ${name}`} accessibilityHint="Opens directions in your maps app"
          style={({ pressed }) => [{ flex: 1, minHeight: 60, borderRadius: 18, backgroundColor: PAPER.bg, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 10, paddingHorizontal: 12, paddingVertical: 8 }, pressed && { opacity: 0.88 }]}>
          {fontScale > 1.5 ? null : <Ionicons name={c.foot ? 'walk' : 'navigate'} size={22} color={PAPER.ink} />}
          <T cap={1.3} center style={{ color: PAPER.ink, fontFamily: BIG_FONT, fontSize: 20, lineHeight: 25, flexShrink: 1 }}>Take me there</T>
        </Pressable>
        <Square icon="information" label={`Before you go to ${name}`} onPress={onInfo} />
        <Square icon="arrow-forward" label="Next place" onPress={onNext} />
      </Row>
      <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap', marginTop: 4 }} gap={8}>
        <T cap={1.5} style={{ color: ink, fontSize: 14.5, fontWeight: '700' }}>Not on your map yet</T>
        <Pressable onPress={onBeen} accessibilityRole="button" accessibilityLabel={`I’ve been to ${name}`} accessibilityHint="It won’t be suggested again" style={{ minHeight: 48, minWidth: 48, justifyContent: 'center', paddingHorizontal: 4 }}>
          <T cap={1.5} style={{ color: ink, fontSize: 15.5, fontWeight: '800', textDecorationLine: 'underline' }}>I’ve been</T>
        </Pressable>
      </Row>
    </>
  );
  if (photo) {
    const wide = Math.min(width - 32, 520), ratio = Math.max(0.6, Math.min(1.15, (height - top - bottom - 490) / wide));
    return (
      <ScrollView style={{ flex: 1, backgroundColor: t.header }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'space-between', gap: 18, paddingHorizontal: 16, paddingTop: top + 76, paddingBottom: bottom + 14 }} showsVerticalScrollIndicator={false} bounces={false}>
        <View accessible accessibilityRole="header" accessibilityLabel={`${name}. ${c.when}. Not on your map yet. ${photo.credit}`} style={{ alignItems: 'center' }}>
          <Postcard inButton swipe={false} name={name} town={when} width={wide} ratio={ratio} spot={publicSpot(c.place)} photo={{ src: photo.asset ?? { uri: photo.uri! }, credit: photo.credit }} onPhotoFailed={() => setBroken(true)} />
        </View>
        <View style={{ paddingHorizontal: 4 }}>
          <T cap={1.7} style={{ color: ink, fontSize: 17, lineHeight: 23, fontWeight: '600', marginBottom: facts ? 8 : 16 }}>{c.line}</T>
          {facts ? <T cap={1.6} style={{ color: ink, fontSize: 15.5, lineHeight: 21, fontWeight: '800', marginBottom: 16 }}>{facts}</T> : null}
          {controls}
        </View>
      </ScrollView>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: t.header, justifyContent: 'flex-end' }}>
      <PictureBehind place={c.place} photo={null} width={width} height={height} spot={spotAbove(height, words)} onShown={setShown} />
      <WordShade shade={b.shade} shown={shown} height={height} words={words} />
      <ScrollView style={{ flexGrow: 0, maxHeight: height - top - 70 }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: bottom + 14 }} showsVerticalScrollIndicator={false} bounces={false}
        onContentSizeChange={(_, h) => setWords(h)}>
        <View accessible accessibilityRole="header" accessibilityLabel={said}>
          <T cap={1.4} style={{ color: WHITE, fontWeight: '800', fontSize: 17, lineHeight: 23 }}>{when}</T>
          <BigTitle color={WHITE} max={height < 640 ? 50 : 72} width={width - 40} style={{ marginTop: 4 }}>{name}</BigTitle>
          <T cap={1.7} style={{ color: WHITE, fontSize: 17, lineHeight: 23, fontWeight: '600', marginTop: 10, marginBottom: facts ? 8 : 16 }}>{c.line}</T>
          {facts ? <T cap={1.6} style={{ color: WHITE, fontSize: 15.5, lineHeight: 21, fontWeight: '800', marginBottom: 16 }}>{facts}</T> : null}
        </View>
        {controls}
        <AddFirstPhoto place={c.place} />
        <Pressable disabled={!b.link} onPress={() => b.link && Linking.openURL(b.link).catch(() => {})} accessibilityRole={b.link ? 'link' : 'text'} accessibilityLabel={`${b.credit}${b.linkLabel}`} style={{ minHeight: 48, justifyContent: 'center' }}>
          <T cap={1.4} style={{ color: WHITE, fontSize: 12, lineHeight: 16 }}>{b.credit}</T>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const Square = ({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) => (
  <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [{ width: 56, minHeight: 60, borderRadius: 18, backgroundColor: '#FFFFFFF2', alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.8 }]}>
    <Ionicons name={icon} size={24} color={INK} />
  </Pressable>
);
const Round = ({ icon, label, onPress, style }: { icon: IconName; label: string; onPress: () => void; style?: object }) => (
  <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [{ width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(12,26,21,0.55)', alignItems: 'center', justifyContent: 'center' }, style, pressed && { opacity: 0.8 }]}>
    <Ionicons name={icon} size={24} color={WHITE} style={Platform.OS === 'ios' ? { marginRight: 2 } : undefined} />
  </Pressable>
);

function End({ onAgain }: { onAgain: () => void }) {
  return <Quiet bare title="So close, all of them" text="That’s every place we’ve checked near you that isn’t on your map yet. Or start even closer, with a street you’ve never been down."
    action={<><Button title="Find a new street" icon="walk" kind="paper" size="lg" onPress={() => router.push('/new-street')} /><Plain title="See them again" onPress={onAgain} /></>} />;
}
const Plain = ({ title, onPress }: { title: string; onPress: () => void }) => {
  const t = usePanelTheme();
  return <Pressable onPress={onPress} accessibilityRole="button" style={{ minHeight: 48, justifyContent: 'center', alignItems: 'center' }}><T style={{ color: t.headerText, fontWeight: '800', textDecorationLine: 'underline' }}>{title}</T></Pressable>;
};

/** You, as you look everywhere else, standing where there is nothing else to show. */
function Me() {
  const me = walkerOf(useLook()), size = 210;
  return (
    <View style={{ height: size, justifyContent: 'flex-end' }}>
      <View style={{ position: 'absolute', left: size * 0.3, top: size * FEET - 11, width: size * 0.4, height: 22, borderRadius: 40, backgroundColor: '#00000033' }} />
      <BigFigure marker={me === 'dot' ? 'walk' : me} size={size} />
    </View>
  );
}
function Quiet({ title, text, action, busy, bare }: { title: string; text?: string; action?: React.ReactNode; busy?: boolean; bare?: boolean }) {
  const t = usePanelTheme(), insets = useSafeAreaInsets(), { width, fontScale } = useWindowDimensions(), size = nameSize(title, width - 48, fontScale, 56);
  return (
    <View style={{ flex: 1, backgroundColor: t.header }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end', padding: 24, paddingTop: insets.top + 80, paddingBottom: insets.bottom + 28, gap: 14 }}>
        {busy ? <ActivityIndicator color={t.headerText} style={{ alignSelf: 'flex-start' }} /> : <Me />}
        <T cap={1.25} style={{ color: t.headerText, fontFamily: 'Barlow_700Bold', fontSize: size, lineHeight: Math.round(size * 1.02), letterSpacing: -1 }}>{title}</T>
        {text ? <T style={{ color: t.headerText, fontSize: 17, lineHeight: 24 }}>{text}</T> : null}
        {action}
        {busy || bare ? null : <Plain title="Open the map" onPress={openLiveMap} />}
      </ScrollView>
      {bare ? null : <Round icon="chevron-back" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.dismissTo('/'))} style={{ position: 'absolute', left: 16, top: insets.top + 10 }} />}
    </View>
  );
}
