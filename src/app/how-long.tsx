import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { OpeningMap } from '../components/OpeningMap';
import { DurationScale, ScaleBar } from '../components/DurationScale';
import { AddFirstPhoto, PictureBehind, PlaceArt, Shown, WordShade, useBehind } from '../components/PlacePicture';
import { spotAbove } from '../core/placePoster';
import { BigRow, BigTitle, Button, T } from '../components/ui';
import { budgetShape, fmtBudget } from '../core/outings';
import { QUARTER, backByCount, firstBackBy, minutesLeft, roughly } from '../core/headBack';
import { clock } from '../core/live';
import { useDriverLocked } from '../hooks/useDriverLocked';
import { getHere, noLocationReason } from '../services/exploreActions';
import { EARLY, Fits, Reach, fitsIn, forgetReminder, headBack, reachNear, remindMe, useHeadBack } from '../services/howLong';
import { openDirections } from '../services/navigation';
import { directionsTo } from '../services/placeActions';
import { toast } from '../state/store';
import { useTheme } from '../theme';
import { placeParam } from '../services/placeGallery';

const MIN = 60_000;
/** Opening hours and daylight move on, so what's in reach is worked out again after this long. */
const FRESH = 10 * MIN;
const SHORT = 6;
const NONE: Fits[] = [];

/**
 * One place, right now, and home in time. Everything in reach is worked out once, when the page opens; dragging the bar only
 * chooses from it, so the places change as the thumb moves. A day with stops is the planner's job (plan.tsx).
 */
export default function HowLong() {
  const t = useTheme(), insets = useSafeAreaInsets(), { width, height } = useWindowDimensions();
  const locked = useDriverLocked(), reminder = useHeadBack();
  const [mode, setMode] = useState<'for' | 'by'>('for'), [picked, setPicked] = useState(60);
  const [now, setNow] = useState(Date.now), [deadline, setDeadline] = useState(() => now + 60 * MIN);
  const [reach, setReach] = useState<Reach | null>(null), [problem, setProblem] = useState<string | null>(null), [busy, setBusy] = useState(true);
  const [open, setOpen] = useState<string | null>(null), [all, setAll] = useState(false);
  const { idea = 'a' } = useLocalSearchParams<{ idea?: string }>(), [picked1, setPicked1] = useState<string | null>(null);
  const asked = useRef(0), last = useRef<Reach | null>(null);

  /** `ask`: only when they press for it. Opening the page never brings up the phone's question. */
  const look = useCallback(async (ask: boolean, quietly = false) => {
    const mine = ++asked.current;
    if (!quietly) { setBusy(true); setProblem(null); }
    try {
      const here = await getHere({ ask }), r = here ? await reachNear(here) : null;
      if (mine !== asked.current) return;
      if (r) { last.current = r; setReach(r); setProblem(null); } else if (!quietly) setProblem(ask ? `${await noLocationReason()} We need it to work out what’s in reach.` : 'We need to know where you are to work out what’s in reach.');
    } catch { if (mine === asked.current && !quietly) setProblem('Something went wrong looking for places. Please try again.'); }
    if (mine === asked.current) setBusy(false);
  }, []);
  useEffect(() => { look(false); return () => { asked.current++; }; }, [look]);
  useEffect(() => {
    const id = setInterval(() => {
      const at = Date.now();
      setNow(at);
      if (last.current && at - last.current.at > FRESH) { last.current = { ...last.current, at }; look(false, true); }
    }, 20_000);
    return () => clearInterval(id);
  }, [look]);
  // left open until the time ran out: start again from now, with the length they had chosen
  useEffect(() => { if (deadline - now < 5 * MIN) { setMode('for'); setDeadline(now + picked * MIN); } }, [now, deadline, picked]);

  const forMinutes = useCallback((m: number) => { const at = Date.now(); setNow(at); setPicked(m); setDeadline(at + m * MIN); setMode('for'); }, []);
  const left = minutesLeft(deadline, now), shown = Math.ceil((deadline - now) / MIN); // said as they said it; the fitting uses whole minutes, rounded down
  const [bad, setBad] = useState<string[]>([]), lost = useCallback((f: Fits) => setBad((b) => (f.photo && !b.includes(f.photo.key) ? [...b, f.photo.key] : b)), []); // a photo that wouldn't load
  const seen = useMemo(() => reach && (bad.length ? { ...reach, all: reach.all.map((f) => (f.photo && bad.includes(f.photo.key) ? { ...f, photo: null } : f)) } : reach), [reach, bad]);
  const answer = useMemo(() => (seen ? fitsIn(seen, left) : null), [seen, left]);
  const first = firstBackBy(now), count = backByCount(now), at = Math.max(0, Math.min(count - 1, Math.round((deadline - first) / QUARTER)));
  const switchTo = (m: 'for' | 'by') => {
    if (m === mode) return;
    if (m === 'for') forMinutes(shown);
    else { const n = Date.now(), f = firstBackBy(n); setNow(n); setMode('by'); setDeadline(Math.max(f, Math.min(f + (backByCount(n) - 1) * QUARTER, Math.round(deadline / QUARTER) * QUARTER))); }
  };

  if (locked) return <View style={{ flex: 1, backgroundColor: t.bg, padding: 20, gap: 8 }}><BigTitle max={34}>Eyes on the road</BigTitle><T style={{ fontSize: 17, lineHeight: 24 }}>Have a look once you’re parked.</T></View>;

  const list = answer?.list ?? [], next = answer?.next ?? null, rows = next ? next.list.slice(0, 3) : all ? list : list.slice(0, SHORT);
  const card = (f: Fits) => (
    <View key={f.gem.place.id} style={{ gap: 8 }}>
      <FitRow f={f} needs={!!next} open={open === f.gem.place.id} onPress={setOpen} />
      {open === f.gem.place.id && !next ? <FitCard f={f} deadline={deadline} width={width - 40} tall={Math.round(Math.min(480, Math.max(340, height * 0.56)))}
        on={reminder?.id === f.gem.place.id && reminder.at === headBack(f, deadline)} onRemind={async (on) => {
          if (!on) { await forgetReminder(); return; }
          const when = headBack(f, deadline);
          if (await remindMe({ id: f.gem.place.id, name: f.gem.place.name ?? 'here', at: when })) toast(`We’ll remind you at ${clock(when - EARLY)}`, 'alarm');
          else toast('Your phone won’t allow reminders from this app. You can change that in its settings.', 'alert-circle');
        }} /> : null}
    </View>
  );
  const bar = (
    <View style={{ gap: 2 }}>
        {mode === 'for' ? <DurationScale value={shown} onChange={forMinutes} small={`home again by ${clock(deadline)}`} />
          : <ScaleBar at={at} count={count} onChange={(i) => { setNow(Date.now()); setDeadline(first + i * QUARTER); }} big={clock(deadline)} small={`${fmtBudget(shown)} from now`} label="Be back by" said={`${clock(deadline)}, ${fmtBudget(shown)} from now`}
              ticks={[0, Math.round((count - 1) / 3), Math.round(((count - 1) * 2) / 3), count - 1].map((i) => ({ at: i, text: clock(first + i * QUARTER) }))} less="Earlier" more="Later" />}
      <Pressable onPress={() => switchTo(mode === 'for' ? 'by' : 'for')} accessibilityRole="button" style={{ minHeight: 48, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={mode === 'for' ? 'alarm-outline' : 'hourglass-outline'} size={19} color={t.primary} /><T style={{ color: t.primary, fontWeight: '800' }}>{mode === 'for' ? 'Need to be back by a time?' : 'Pick how long instead'}</T></Pressable>
    </View>
  );
  const best = list.find((f) => f.gem.place.id === picked1) ?? list[0] ?? null, pick = (f: Fits) => setPicked1(f.gem.place.id);
  const km = Math.max(budgetShape(Math.max(15, shown)).maxKm, ...list.map((f) => f.gem.km), 0.4), far = list.length ? Math.max(...list.map((f) => f.gem.km)) : 0;
  const mood = !list.length ? 'Just out the door' : far < 6 ? 'Just round the corner' : far < 18 ? 'The other side of town' : far < 45 ? 'Out of the everyday' : far < 80 ? 'A proper drive' : 'Far enough to feel away';
  const back = <Pressable onPress={() => (router.canGoBack() ? router.back() : router.dismissTo('/'))} accessibilityRole="button" accessibilityLabel="Back" style={{ position: 'absolute', left: 16, top: insets.top + 14, width: 48, height: 48, borderRadius: 24, backgroundColor: t.card, alignItems: 'center', justifyContent: 'center', elevation: 4 }}><Ionicons name="chevron-back" size={24} color={t.text} /></Pressable>;
  const question = <T style={{ fontFamily: 'Barlow_700Bold', fontSize: 22, lineHeight: 28 }}>How long have you got?</T>;
  const nothing = next ? (
    <View style={{ gap: 10 }}>
      <T style={{ fontSize: 16, lineHeight: 23 }}>{`${fmtBudget(next.minutes)} gets you to ${next.list[0].gem.place.name}. ${fmtBudget(shown)} isn’t quite enough for anywhere we’ve checked.`}</T>
      <Button testID="time-next" title={`Make it ${fmtBudget(next.minutes)}`} icon="time-outline" kind="cta" size="lg" onPress={() => forMinutes(next.minutes)} />
    </View>
  ) : null;

  if (idea === 'b' && reach) {
    const f = best ?? next?.list[0] ?? null;
    return (
      <View testID="how-long" style={{ flex: 1, backgroundColor: t.bg }}>
        <View style={{ flex: 1 }}>
          {f?.photo ? <Image source={f.photo.asset ?? { uri: f.photo.uri }} style={{ flex: 1 }} contentFit="cover" transition={260} /> : f ? <PlaceArt place={f.gem.place} width={width} height={height * 0.5} bare /> : null}
          <View style={{ position: 'absolute', right: 16, top: insets.top + 14, width: 118, height: 118, borderRadius: 59, overflow: 'hidden', borderWidth: 4, borderColor: '#fff' }}><OpeningMap here={reach.here} km={km} list={NONE} width={110} height={110} top={0} bottom={-40} onPick={pick} onLost={lost} /></View>
        </View>
        <View style={{ backgroundColor: t.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, marginTop: -28, padding: 20, paddingBottom: insets.bottom + 20, gap: 14 }}>
          <View style={{ height: 124, gap: 10 }}>
            <View><T numberOfLines={1} cap={1.2} style={{ fontFamily: 'Barlow_700Bold', fontSize: 24, lineHeight: 30 }}>{list.length ? f?.gem.place.name : `Nearly: ${f?.gem.place.name}`}</T><T cap={1.2} numberOfLines={1} style={{ color: t.primary, fontWeight: '800' }}>{f ? `${list.length ? 'About' : 'Needs about'} ${roughly(f.gem.fit.totalMin)} in all` : ''}</T></View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>{(list.length ? list : next?.list ?? []).filter((x) => x.photo).slice(0, 10).map((x) => <Pressable key={x.gem.place.id} onPress={() => pick(x)} accessibilityRole="button" accessibilityLabel={x.gem.place.name ?? ''}><Image source={x.photo!.asset ?? { uri: x.photo!.uri }} style={{ width: 60, height: 60, borderRadius: 12, borderWidth: 3, borderColor: x === f ? t.cta : t.card }} contentFit="cover" onError={() => lost(x)} /></Pressable>)}</ScrollView>
          </View>
          {bar}
          {next ? <Button testID="time-next" title={`Make it ${fmtBudget(next.minutes)}`} icon="time-outline" kind="cta" size="lg" onPress={() => forMinutes(next.minutes)} /> : <Button title="Take me there" icon="navigate" kind="cta" size="lg" disabled={!f} onPress={() => f && openDirections(f.gem.place.lonlat)} />}
          <T cap={1.2} numberOfLines={1} style={{ fontSize: 11, lineHeight: 14, color: t.muted }}>{`${f?.photo?.credit ?? ''}. Map © OpenStreetMap, OpenFreeMap`}</T>
        </View>
        {back}
      </View>
    );
  }
  const top = Math.round(height * 0.44), wide = Math.round(width * 0.74);
  return (
    <ScrollView testID="how-long" style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}>
      {reach ? <OpeningMap here={reach.here} km={km} list={next ? next.list.slice(0, 1) : list} picked={best?.gem.place.id} width={width} height={top} top={insets.top} bottom={28} onPick={pick} onLost={lost} /> : <View style={{ height: insets.top + 80 }} />}
      {back}
      <View style={{ marginTop: -28, borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: t.bg, paddingHorizontal: 20, paddingTop: 18, gap: 16 }}>
      {question}
      {bar}
      {reminder ? (
        <Pressable onPress={() => { forgetReminder(); toast('Reminder off', 'alarm-outline'); }} accessibilityRole="button" accessibilityLabel={`Head back from ${reminder.name} by ${clock(reminder.at)}. Reminder on. Turn it off`}
          style={{ minHeight: 52, borderRadius: 18, backgroundColor: t.cardAlt, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16 }}>
          <Ionicons name="alarm" size={20} color={t.primary} /><T cap={1.4} style={{ flex: 1, fontWeight: '800' }}>{`Head back by ${clock(reminder.at)}`}</T><Ionicons name="close" size={20} color={t.muted} />
        </Pressable>
      ) : null}

      {problem ? (
        <View style={{ gap: 14 }}>
          <BigTitle max={28}>Where are you?</BigTitle><T style={{ fontSize: 17, lineHeight: 24 }}>{problem}</T>
          <Button title="Show me what’s close" icon="locate" kind="cta" size="lg" loading={busy} onPress={() => look(true)} />
        </View>
      ) : !answer ? <View style={{ minHeight: 120, alignItems: 'center', justifyContent: 'center', gap: 10 }}><ActivityIndicator color={t.primary} /><T>Looking close by</T></View> : (
        <>
          <View accessibilityLiveRegion="polite"><BigTitle max={26} lines={2}>{mood}</BigTitle>
            {list.length ? <T style={{ fontSize: 16, lineHeight: 23 }}>{`${list.length} ${list.length === 1 ? 'place' : 'places'}, up to ${Math.round(far)} km away`}</T> : null}
            {answer.dark ? <T style={{ fontSize: 16, lineHeight: 23 }}>It will be dark, so we’ve left out walks, parks and gardens.</T> : null}
          </View>
          {nothing}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={wide + 14} decelerationRate="fast" style={{ marginHorizontal: -20 }} contentContainerStyle={{ gap: 14, paddingHorizontal: 20, paddingVertical: 8 }}>
            {(next ? next.list.slice(0, 1) : best ? [best, ...list.filter((f) => f !== best)].slice(0, 12) : []).map((f, i) => (
              <Pressable key={f.gem.place.id} disabled={!!next} onPress={() => { pick(f); setOpen(open === f.gem.place.id ? null : f.gem.place.id); }} accessibilityRole="button" accessibilityLabel={`${f.gem.place.name}. About ${roughly(f.gem.fit.totalMin)} in all. ${f.line}`}
                style={{ width: wide, backgroundColor: '#FFFDF8', padding: 10, borderRadius: 6, transform: [{ rotate: i % 2 ? '1.2deg' : '-1.2deg' }], elevation: 4, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 6, shadowOffset: { width: 0, height: 3 } }}>
                <View style={{ height: Math.round(wide * 0.78), backgroundColor: '#eee', overflow: 'hidden' }}>{f.photo ? <Image source={f.photo.asset ?? { uri: f.photo.uri }} style={{ flex: 1 }} contentFit="cover" cachePolicy="disk" onError={() => lost(f)} /> : <PlaceArt place={f.gem.place} width={wide - 20} height={Math.round(wide * 0.78)} bare />}</View>
                <T cap={1.4} style={{ fontFamily: 'Barlow_700Bold', fontSize: 21, lineHeight: 26, color: '#2A1410', marginTop: 10 }}>{f.gem.place.name}</T>
                <T cap={1.3} style={{ fontFamily: 'Caveat_700Bold', fontSize: 22, lineHeight: 28, color: '#2A1410' }}>{`${roughly(f.gem.fit.totalMin)} all up`}</T>
              </Pressable>
            ))}
          </ScrollView>
          {open && !next && list.some((f) => f.gem.place.id === open) ? card(list.find((f) => f.gem.place.id === open)!) : null}
          {!next && !all && list.length > SHORT ? <Button title={`Show all ${list.length}`} kind="secondary" size="lg" onPress={() => setAll(true)} /> : null}
          <View>
            <BigRow icon="footsteps-outline" title="A street you’ve never been down" sub="Always close, whatever time you’ve got" onPress={() => router.push('/new-street')} />
            <BigRow icon="flag-outline" title="Plan a day out instead" sub="A few stops, today or another day" onPress={() => router.push({ pathname: '/plan', params: { minutes: String(Math.max(15, shown)) } })} />
            <BigRow icon="map-outline" title="Another area, or a 4WD" onPress={() => router.push('/gem-nearby')} />
          </View>
          {rows.length ? <T variant="small">Tap a place for its photo credit, what to know and the way there. Times are worked out from distance, with some added, not from a route. Traffic, roadworks and how long you linger can change them, so check the drive home in your maps app before you set off, and check opening times, weather and tides.</T> : null}
        </>
      )}
      </View>
    </ScrollView>
  );
}

/** One place in the list: small enough that several can be seen changing while the bar is dragged. */
const FitRow = memo(function FitRow({ f, open, needs, onPress }: { f: Fits; open: boolean; /** it needs more time than there is */ needs: boolean; onPress: (id: string | null) => void }) {
  const t = useTheme(), { fontScale } = useWindowDimensions(), [broken, setBroken] = useState(false), { gem, photo } = f, name = gem.place.name ?? '';
  const size = fontScale > 1.3 ? 88 : 108, time = `${needs ? 'Needs about' : 'About'} ${roughly(gem.fit.totalMin)} in all${f.dark ? ', in the dark' : ''}`;
  return (
    <Pressable disabled={needs} onPress={() => onPress(open ? null : gem.place.id)} accessibilityRole={needs ? 'text' : 'button'} accessibilityState={needs ? undefined : { expanded: open }} accessibilityLabel={`${name}. ${time}. ${f.line}`}
      style={({ pressed }) => ({ flexDirection: 'row', minHeight: size, borderRadius: 20, overflow: 'hidden', backgroundColor: t.card, borderWidth: 2, borderColor: open ? t.primary : 'transparent', opacity: pressed ? 0.85 : 1 })}>
      <View pointerEvents="none" style={{ width: size, minHeight: size, backgroundColor: t.cardAlt }}>
        {photo && !broken ? <Image source={photo.asset ?? { uri: photo.uri }} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} contentFit="cover" cachePolicy="disk" recyclingKey={photo.key} onError={() => setBroken(true)} />
          : <PlaceArt place={gem.place} width={size} height={size} bare />}
      </View>
      <View style={{ flex: 1, paddingHorizontal: 14, paddingVertical: 10, gap: 3, justifyContent: 'center' }}>
        <T cap={1.5} style={{ fontFamily: 'Barlow_700Bold', fontSize: 20, lineHeight: 24 }}>{name}</T>
        <T cap={1.6} style={{ color: t.primary, fontWeight: '800', fontSize: 15, lineHeight: 20 }}>{time}</T>
        <T cap={1.5} numberOfLines={2} style={{ fontSize: 14, lineHeight: 19, color: t.muted }}>{f.line}</T>
      </View>
      {needs ? null : <View style={{ justifyContent: 'center', paddingRight: 12 }}><Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={t.muted} /></View>}
    </Pressable>
  );
});

function FitCard({ f, deadline, width, tall, on, onRemind }: { f: Fits; deadline: number; width: number; tall: number; on: boolean; onRemind: (on: boolean) => void }) {
  const t = useTheme(), [more, setMore] = useState(false), [shown, setShown] = useState<Shown>('drawn'), [broken, setBroken] = useState(false), photo = broken ? null : f.photo, [box, setBox] = useState(tall), [words, setWords] = useState(tall * 0.45), b = useBehind(photo, photo ? 'photo' : shown);
  const { gem } = f, name = gem.place.name ?? '', p = gem.fit.parts, at = clock(headBack(f, deadline));
  const parts = [`${fmtBudget(p.drive)} driving${gem.place.route ? ', the road itself included' : ''}`, p.walk ? `${fmtBudget(p.walk)} walking` : '', p.stay ? `${fmtBudget(p.stay)} to look around` : ''].filter(Boolean).join(', ');
  // on a poster these are across the picture; under a photo they are on the card, because nothing is written on photos
  const told = (ink: string, strong: string) => (
    <>
      <View accessible accessibilityRole="header" accessibilityLabel={`${name}. About ${roughly(gem.fit.totalMin)} in all. ${f.line}`} style={{ gap: 6 }}>
        <T cap={1.4} style={{ color: strong, fontWeight: '800', fontSize: 17 }}>{`About ${roughly(gem.fit.totalMin)} in all${f.dark ? ', in the dark' : ''}`}</T>
        <BigTitle color={ink} max={52} width={width - 36}>{name}</BigTitle>
        <T cap={1.7} style={{ color: ink, fontSize: 16, lineHeight: 22, fontWeight: '600' }}>{f.line}</T>
      </View>
      {photo ? null : <AddFirstPhoto place={gem.place} />}
      <Pressable disabled={!b.link} onPress={() => b.link && Linking.openURL(b.link).catch(() => {})} accessibilityRole={b.link ? 'link' : 'text'} accessibilityLabel={`${b.credit}${b.linkLabel}`} style={{ minHeight: 48, justifyContent: 'center' }}>
        <T cap={1.4} style={{ color: ink, fontSize: 11.5, lineHeight: 15 }}>{b.credit}</T>
      </Pressable>
    </>
  );
  return (
    <View style={{ borderRadius: 26, overflow: 'hidden', backgroundColor: t.card }}>
      {photo ? (
        <View>
          <Image source={photo.asset ?? { uri: photo.uri }} style={{ width, height: Math.round(tall * 0.62) }} contentFit="cover" cachePolicy="disk" transition={200} onError={() => setBroken(true)}
            accessible accessibilityRole="image" accessibilityLabel={`Photo of ${name}${photo.caption ? `. ${photo.caption}` : ''}`} />
          <View style={{ paddingHorizontal: 18, paddingTop: 16, gap: 8 }}>{told(t.text, t.primary)}</View>
        </View>
      ) : (
        <View onLayout={(e) => setBox(Math.round(e.nativeEvent.layout.height))} style={{ minHeight: tall, justifyContent: 'flex-end' }}>
          <PictureBehind place={gem.place} photo={null} width={width} height={box} spot={spotAbove(box, words)} onShown={setShown} />
          <WordShade shade={b.shade} shown={shown} height={box} words={words} />
          <View onLayout={(e) => setWords(Math.round(e.nativeEvent.layout.height))} style={{ marginTop: 170, padding: 18, gap: 8 }}>{told('#fff', '#fff')}</View>
        </View>
      )}
      <View style={{ padding: 14, gap: 6 }}>
        <Pressable onPress={() => (gem.arrival && !gem.place.route ? openDirections(gem.arrival.lonlat, { names: [name], arrival: gem.arrival.label, place: placeParam(gem.place) }) : directionsTo(gem.place))} accessibilityRole="button" accessibilityLabel={`Take me there: ${name}`} accessibilityHint="Opens directions in your maps app"
          style={({ pressed }) => [{ minHeight: 60, borderRadius: 18, backgroundColor: t.cta, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 10, padding: 10 }, pressed && { opacity: 0.88 }]}>
          <Ionicons name="navigate" size={22} color={t.ctaText} /><T cap={1.3} center style={{ color: t.ctaText, fontFamily: 'Barlow_700Bold', fontSize: 20, lineHeight: 25, flexShrink: 1 }}>Take me there</T>
        </Pressable>
        <Pressable onPress={() => onRemind(!on)} accessibilityRole="switch" accessibilityState={{ checked: on }} accessibilityLabel={`Head back by ${at}. Remind me`} style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4 }}>
          <View style={{ flex: 1 }}><T style={{ fontWeight: '800', fontSize: 17 }}>{`Head back by ${at}`}</T><T variant="small">{on ? 'We’ll remind you 5 minutes before' : 'Remind me'}</T></View>
          {/* drawn, not a real switch: a control inside a control can't be reached on iPhone */}
          <View pointerEvents="none" style={{ width: 52, height: 32, borderRadius: 16, padding: 3, backgroundColor: on ? t.primary : t.muted, alignItems: on ? 'flex-end' : 'flex-start' }}><View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: t.card }} /></View>
        </Pressable>
        <Pressable onPress={() => setMore((x) => !x)} accessibilityRole="button" accessibilityState={{ expanded: more }} accessibilityLabel={`Before you go to ${name}`} style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 }}>
          <T style={{ flex: 1, fontWeight: '700', color: t.primary }}>Before you go</T><Ionicons name={more ? 'chevron-up' : 'chevron-down'} size={20} color={t.primary} />
        </Pressable>
        {more ? <View style={{ gap: 8, paddingHorizontal: 4, paddingBottom: 8 }}>
          <T>{`${parts}, and some to spare.`}</T>
          {f.dark ? <T>It will be dark while you’re there. Stay where it’s lit, and off the sand and rocks if you can’t see your way.</T> : f.sunset && f.sunset < headBack(f, deadline) ? <T>{`Sunset is about ${clock(f.sunset)}. Be back at the car before then.`}</T> : null}
          {f.notes.map((n) => <T key={n}>{n}</T>)}
          <T>{gem.arrival ? `Directions go to ${gem.arrival.label}.` : gem.place.route ? 'Directions go to the start of the road, then along it.' : 'Directions go to the place itself. We haven’t checked where to park.'}</T>
        </View> : null}
      </View>
    </View>
  );
}
