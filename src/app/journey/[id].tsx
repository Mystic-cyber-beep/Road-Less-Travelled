import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Animated, Pressable, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton } from '../../components/BackButton';
import { DayLit } from '../../components/DayLit';
import { PageBar } from '../../components/PageBar';
import { PurposeSheet } from '../../components/PurposeSheet';
import { WalkMap } from '../../components/SmallSteps';
import { TripBigMap } from '../../components/TripBigMap';
import { TripPhotos } from '../../components/TripPhotos';
import { OutingStops } from '../../components/TripStops';
import { BigStats, useStatusBar } from '../../components/brand';
import { MOVE, Press } from '../../components/motion';
import { BigTitle, Button, IconButton, IconName, Row, T } from '../../components/ui';
import { SHOW } from '../../config/release';
import { Leg, driveTimeSteps, legsSteps } from '../../core/driveTime';
import { JourneyRow, dayFacts, dayTitle, nameOf } from '../../core/journeyDays';
import { newMetres, newRoadWords } from '../../core/newRoad';
import { PURPOSES, effectivePurpose, isPurpose } from '../../core/purpose';
import { SPOT_LOOKS } from '../../core/spotMap';
import { photoCount, worthACard } from '../../core/tripCard';
import { fmtCount } from '../../core/units';
import { OWN, getDb, kvGet } from '../../data/db';
import { START_GAP, START_STEPS } from '../../services/autoTrack';
import { shareJourneyGpx } from '../../services/dataExport';
import { litDay } from '../../services/dayLit';
import { myJourney, setJourneyNote, setPurpose } from '../../services/journal';
import { wasLeftRight } from '../../services/leftRight';
import { inSteps } from '../../services/pauses';
import { deleteJourney, processJourney } from '../../services/processing';
import { CloseUp, closeUp, isSmall } from '../../services/smallSteps';
import { firstCard } from '../../services/tripCard';
import { bumpData, toast, useApp } from '../../state/store';
import { BIG_FONT, deviceLocale, fmtDuration, fmtKm, useTheme } from '../../theme';

/** The page comes up over the bottom of the map by this much. */
const LIP = 28;
const goBack = () => (router.canGoBack() ? router.back() : router.dismissTo('/'));

/**
 * One trip, as something to be proud of: the same lit street as on its card in Journeys, its name, how far and how long, and watching
 * it again. Under that what only they can add (photos, a note), and last what is done with it, in plain rows. What takes reading (every
 * position of hours of driving, which roads were new) is read after the page is there, or when it is asked for.
 */
export default function JourneyDetail() {
  const { id, purpose: ask } = useLocalSearchParams<{ id: string; /** opened to say what it was for (app/account.tsx) */ purpose?: string }>();
  const t = useTheme();
  const me = useApp((s) => s.me);
  const version = useApp((s) => s.dataVersion);
  const [j, setJ] = useState<any>(null); // null: not read yet; undefined: not a trip of yours
  const [parts, setParts] = useState<Leg[]>([]);
  const [pausedMs, setPausedMs] = useState(0), [read, setRead] = useState(false);
  const [gap, setGap] = useState(0), [before, setBefore] = useState(0);
  const [close, setClose] = useState<CloseUp | null>(null), [hasCard, setHasCard] = useState<boolean | null>(null); // null: not looked at yet
  const [shape, setShape] = useState(false);
  // close to home, a trip's map is left off its card: then there is one to make, with a photo, and not one to see
  useEffect(() => { let on = true; firstCard([id]).then((x) => { if (on) setHasCard(!!x); }); return () => { on = false; }; }, [id, version, j?.status]);
  useEffect(() => { wasLeftRight(id).then(setShape).catch(() => {}); }, [id]);
  const { width, height } = useWindowDimensions(), insets = useSafeAreaInsets(), [roam, setRoam] = useState(false);
  // once the map has gone up off the page, a bar with the trip's name stands behind the way back
  const [past, setPast] = useState(false), bar = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.timing(bar, { toValue: past ? 1 : 0, duration: MOVE.say, useNativeDriver: true }).start(); }, [past]);
  useStatusBar(past && !t.dark ? 'dark' : 'light');
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [tagging, setTagging] = useState(false), [naming, setNaming] = useState(false), asked = !!ask && !!j;
  useEffect(() => { if (!asked) return; const h = setTimeout(() => setTagging(true), 500); return () => clearTimeout(h); }, [asked]); // once the page is in

  useEffect(() => {
    let on = true;
    (async () => {
      const db = await getDb();
      const row = await myJourney(id);
      if (!on) return; // it has been read again since, here and after every wait
      setJ(row ?? undefined);
      if (!row) return;
      const late = await kvGet<number>(`${START_GAP}${id}`, 0).catch(() => 0), early = row.activity === 'walk' && row.steps != null ? await kvGet<number>(`${START_STEPS}${id}`, 0).catch(() => 0) : 0;
      if (!on) return;
      setGap(late); setBefore(early);
      setTitle(row.title ?? '');
      setNote(row.note ?? '');
      const small = row.activity === 'walk' ? await closeUp(id).then((w) => (w && isSmall(w) ? w : null)).catch(() => null) : null;
      if (!on) return;
      setClose(small); setRead(true);
      // hours of positions are only for the times further down: the lit street comes first
      await new Promise((r) => setTimeout(r, 500));
      if (!on) return;
      const fixes = await db.getAllAsync<any>(`SELECT t, lat, lon, seg FROM points WHERE journey_id = ? AND t <= ? AND ${OWN} ORDER BY t`, id, row.ended_at ?? Date.now());
      const legs = row.activity === 'walk' ? [] : await inSteps('measuring a trip', legsSteps(fixes), () => !on);
      if (on && legs) setParts(legs);
      const time = await inSteps('measuring a trip', driveTimeSteps(fixes), () => !on);
      if (!on || !time) return;
      setPausedMs(time.pausedMs);
    })();
    return () => { on = false; };
  }, [id, version, me.id]);

  // the same trip is the same picture, however often the page reads it again
  const day = useMemo(() => (j ? { key: id, start: j.started_at, items: [j as JourneyRow] } : null), [j, id]), facts = useMemo(() => (day ? dayFacts(day) : null), [day]);
  const aside = width > height, side = aside ? Math.round(width * 0.46) : width, tall = aside ? height : Math.round(Math.max(insets.top + 210, Math.min(insets.top + 380, height * 0.5)));
  const over = useMemo(() => ({ top: insets.top + 30, bottom: aside ? 0 : LIP }), [insets.top, aside]);
  const [way, setWay] = useState(false); // is there a way to look at, big
  useEffect(() => { let on = true; if (day) litDay(day, side, tall, true, over).then((x) => { if (on) setWay(!!x); }, () => {}); return () => { on = false; }; }, [day, side, tall, over]);
  const back = <View style={{ position: 'absolute', left: insets.left + 16, top: insets.top + 8 }}><BackButton over={!past} onPress={goBack} /></View>; // white on the map, and a shade of the paper once the page has gone over it
  if (j === undefined) return <View style={{ flex: 1, backgroundColor: t.bg }}><PageBar title="This journey isn’t here." onBack={goBack} /></View>;
  const ground = SPOT_LOOKS.dark.land, sheet = { backgroundColor: t.bg, borderTopLeftRadius: aside ? 0 : LIP, borderTopRightRadius: aside ? 0 : LIP } as const;
  if (!j || !facts) return <View style={{ flex: 1, backgroundColor: ground }}><View style={{ flex: 1, ...sheet, marginTop: aside ? 0 : tall - LIP, marginLeft: aside ? side : 0 }} />{back}</View>;
  const dur = j.ended_at ? j.ended_at - j.started_at : 0, done = !!j.ended_at && j.status !== 'recording' && j.status !== 'paused';
  const purpose = effectivePurpose(j), walk = j.activity === 'walk', name = nameOf(facts, gap > 0), places = facts.places;
  const fresh = newMetres(j), play = !close && SHOW.trips && done, at = (x: number) => new Date(x).toLocaleTimeString(deviceLocale(), { hour: 'numeric', minute: '2-digit' });
  const when = [dayTitle(j.started_at), at(j.started_at), j.role === 'passenger' && !walk ? 'as a passenger' : ''].filter(Boolean).join(', ');
  const status = j.status === 'recording' || j.status === 'paused' ? 'Recording now' : j.status === 'processing' ? 'Working out your roads' : '';

  const saveTitle = async () => {
    const db = await getDb();
    await db.runAsync('UPDATE journeys SET title = ?, synced = 0, updated_at = ? WHERE id = ?', title.trim() || null, Date.now(), id);
    bumpData();
  };
  const gpx = () => Alert.alert('This file shows everything', 'It has the whole trip, with where it started and ended, which may be home, and the times. Share it only with someone you’d tell.', [
    { text: 'Cancel', style: 'cancel' }, { text: 'Export', onPress: () => { shareJourneyGpx(id, title || 'journey').catch(() => {}); } }]);
  const drop = () => Alert.alert('Delete this journey?', walk ? 'The walk and its photos will be deleted. This can’t be undone.' : 'Roads explored only on this drive will be un-coloured, and the trip’s photos deleted. This can’t be undone.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: async () => { await deleteJourney(id); goBack(); } },
  ]);
  const roams = !close && way && done, room = Math.min(640, aside ? width - side : width) - 40 - (aside ? insets.right : 0);
  const map = (
    <View style={{ width: side, height: tall, backgroundColor: ground }}>
      <Pressable testID="trip-map" disabled={!roams} onPress={() => setRoam(true)} accessibilityRole={roams ? 'button' : 'image'} accessibilityLabel={roams ? `${name}, lit up on the map. Opens it big` : name}>
        {close ? <WalkMap pts={close.pts} area={close.area} k={1} walking={false} width={side} height={tall} top={over.top} bottom={over.bottom} />
          : walk && !read ? null : <DayLit day={day!} width={side} height={tall} big over={over} />}
      </Pressable>
      {roams ? <IconButton icon="expand" label="Move about on the map" bg="#FFFFFF" color="#16262B" onPress={() => setRoam(true)} style={{ position: 'absolute', right: 16, top: insets.top + 8 }} /> : null}
    </View>
  );
  const light = () => router.push(`/lit/${id}`);
  const page = (
    <View style={{ ...sheet, marginTop: aside ? insets.top : -LIP, paddingTop: 24, paddingHorizontal: 20, paddingBottom: insets.bottom + 28 }}>
      <View style={{ width: '100%', maxWidth: 600, alignSelf: 'center', gap: 28 }}>
        <View>
          {naming ? (
            <TextInput autoFocus value={title} onChangeText={setTitle} onEndEditing={() => { saveTitle(); setNaming(false); }} placeholder={walk ? 'Name this walk' : 'Name this drive'} accessibilityLabel="Its name"
              multiline scrollEnabled={false} submitBehavior="blurAndSubmit" returnKeyType="done" placeholderTextColor={t.muted}
              style={{ minHeight: 56, fontSize: 28, fontFamily: BIG_FONT, color: t.text, backgroundColor: t.cardAlt, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 8 }} />
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
              <View style={{ flex: 1, paddingTop: 4 }}><BigTitle width={room - 56} max={32} min={24} lines={3}>{name}</BigTitle></View>
              <Press testID="trip-rename" onPress={() => setNaming(true)} accessibilityRole="button" accessibilityLabel="Change its name" style={{ width: 48, height: 48, marginRight: -12, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="pencil" size={20} color={t.muted} /></Press>
            </View>
          )}
          <T color={t.muted} style={{ fontSize: 15, lineHeight: 21, marginTop: 2 }}>{when}</T>
          {status ? <T color={j.status === 'processing' ? t.muted : t.record} style={{ fontSize: 15, lineHeight: 21, fontWeight: '700' }}>{status}</T> : null}
          <View style={{ marginTop: 18 }}><BigStats max={27} items={walk ? [
            { value: j.distance_m >= 50 ? fmtKm(j.distance_m) : 'Close in', label: j.distance_m >= 50 ? 'walked' : 'too near to measure' },
            ...(j.steps ? [{ value: fmtCount(Number(j.steps)), label: 'steps' }] : []),
            ...(dur ? [{ value: fmtDuration(dur), label: 'time' }] : []),
          ] : [
            { value: fmtKm(j.distance_m), label: 'driven' },
            ...(j.moving_ms || dur ? [{ value: fmtDuration(j.moving_ms || dur), label: j.moving_ms ? 'driving' : 'time' }] : []),
            ...(fresh >= 50 ? [{ value: newRoadWords(newMetres(j)), label: 'new road', color: t.primary }] : []),
          ]} /></View>
          {close ? <T variant="small" style={{ marginTop: 12 }}>{close.area ? 'About where you walked. A phone can’t place steps this close together.' : 'About the way you walked.'}</T> : null}
        </View>
        {done ? (
          <View style={{ gap: 4 }}>
            {close ? <Button title="Walk it again" icon="play" kind="cta" size="lg" onPress={() => router.push(`/walk/${id}`)} /> : SHOW.trips && play ? <Button testID="trip-play" title="Watch it again" icon="play" kind="cta" size="lg" onPress={() => router.push({ pathname: '/trip/play', params: { id: `journey:${id}` } })} /> : null}
            {close ? null : play ? <Words icon="bulb-outline" title="Watch it light up" onPress={light} /> : <Button title="Watch it light up" icon="bulb-outline" kind="cta" size="lg" onPress={light} />}
          </View>
        ) : null}
        {j.status === 'pending' ? (
          <View style={{ gap: 10 }}>
            <T>Its roads aren’t lit yet: no reception, or the road map was busy. They light up by themselves a little later.</T>
            <Button title="Try now" icon="refresh" kind="secondary" onPress={() => processJourney(id).catch(() => Alert.alert('Not yet', 'Your trip is safe on your phone. Its roads light up by themselves a little later.'))} />
          </View>
        ) : null}
        <View style={{ gap: 16 }}>
          <TripPhotos journeyId={id} width={Math.min(room, 600)} />
          <Row gap={10} style={{ alignItems: 'flex-start' }}>
          {note ? null : <Ionicons name="create-outline" size={22} color={t.muted} style={{ marginTop: 9 }} />}
          <TextInput value={note} onChangeText={setNote} onEndEditing={() => setJourneyNote(id, note)} multiline scrollEnabled={false} accessibilityLabel="Journal note"
            placeholder="What did you find?" placeholderTextColor={t.muted}
            style={{ flex: 1, fontSize: 19, lineHeight: 27, color: t.text, minHeight: 44, padding: 0, paddingVertical: 8, textAlignVertical: 'top', fontStyle: note ? 'italic' : 'normal' }} />
          </Row>
          <T variant="small">Only you see your note and photos.</T>
        </View>
        {places.length ? (
          <View>
            <T variant="displaySm" header style={{ marginBottom: 8 }}>The way you went</T>
            {places.map((p, i) => <Stop key={i} first={!i} last={i === places.length - 1} big={!i || i === places.length - 1}><T style={{ fontWeight: !i || i === places.length - 1 ? '700' : '400' }}>{p}</T></Stop>)}
          </View>
        ) : null}
        {j.ended_at && !close ? <OutingStops id={`journey:${id}`} /> : null}
        {parts.length > 1 ? (
          <View>
            <T variant="displaySm" header style={{ marginBottom: 8 }}>Drives and stops</T>
            {parts.map((l, i) => (
              <View key={l.from} accessible accessibilityLabel={`Drive ${i + 1}: ${fmtDuration(l.to - l.from)}, ${fmtKm(l.meters)}${l.stopMs ? `, then stopped for ${fmtDuration(l.stopMs)}` : ''}${(l.pausedMs ?? 0) >= 60_000 ? `, then recording paused for ${fmtDuration(l.pausedMs!)}` : ''}`}>
                <Stop first={!i} last={i === parts.length - 1 && !l.stopMs && (l.pausedMs ?? 0) < 60_000} big><Fact say={`${fmtDuration(l.to - l.from)}, ${fmtKm(l.meters)}`} is={at(l.from)} strong /></Stop>
                {l.stopMs ? <Stop last={i === parts.length - 1 && (l.pausedMs ?? 0) < 60_000}><T variant="small">Stopped for {fmtDuration(l.stopMs)}</T></Stop> : null}
                {(l.pausedMs ?? 0) >= 60_000 ? <Stop last={i === parts.length - 1}><T variant="small">Recording paused for {fmtDuration(l.pausedMs!)}</T></Stop> : null}
              </View>
            ))}
          </View>
        ) : null}
        <Times j={j} walk={walk} dur={dur} pausedMs={pausedMs} gap={gap} before={before} />
        <View style={{ borderTopWidth: 1, borderColor: t.border }}>
          {SHOW.postcards && !close && hasCard != null && worthACard(j, photoCount(j.photos)) ? <Line title={hasCard ? 'See your postcard' : 'Make a postcard'} icon="mail-open-outline" onPress={() => router.push({ pathname: '/postcard', params: { journey: id } })} /> : null}
          {shape ? <Line title="The shape you made" icon="shuffle" onPress={() => router.push(`/left-right/${id}`)} /> : null}
          {SHOW.drives && !walk && j.status === 'complete' && purpose.purpose !== 'work' ? <Line testID="share-this-drive" title="Share this drive" icon="share-social-outline" onPress={() => router.push({ pathname: '/share-drive', params: { journey: id } })} /> : null}
          {j.status === 'complete' ? <Line title={PURPOSES[purpose.purpose].label} sub={purpose.guessed ? 'Our guess. What kind of trip was it?' : 'What kind of trip it was'} icon={PURPOSES[purpose.purpose].icon as IconName}
            label={`Purpose: ${PURPOSES[purpose.purpose].label}${purpose.guessed ? ' (suggested)' : ''}. Tap to change`} onPress={() => setTagging(true)} /> : null}
          <Line title="Export GPX" icon="document-outline" onPress={gpx} />
        </View>
        <Press onPress={drop} accessibilityRole="button" style={{ marginTop: 4, minHeight: 48, alignSelf: 'center', paddingHorizontal: 24, justifyContent: 'center' }}>
          <T color={t.danger} style={{ fontWeight: '700' }}>{walk ? 'Delete this walk' : 'Delete this drive'}</T>
        </Press>
      </View>
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: t.bg, flexDirection: aside ? 'row' : 'column' }}>
      {aside ? map : null}
      <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets showsVerticalScrollIndicator={false} scrollEventThrottle={32}
        onScroll={(e) => { const now = !aside && e.nativeEvent.contentOffset.y > tall - LIP - insets.top - 64; if (now !== past) setPast(now); }}>
        {aside ? null : <><View style={{ position: 'absolute', left: 0, right: 0, top: -700, height: 701, backgroundColor: ground }} />{map}</>}
        {page}
      </ScrollView>
      <Animated.View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ position: 'absolute', left: 0, right: 0, top: 0, height: insets.top + 64, paddingTop: insets.top, paddingLeft: 78, paddingRight: 20, justifyContent: 'center', backgroundColor: t.bg, borderBottomWidth: 1, borderColor: t.border, opacity: bar }}>
        <T variant="h2" numberOfLines={1}>{name}</T>
      </Animated.View>
      {back}
      {roam ? <TripBigMap walk={walk} trip={j} name={name} color={me.color} onClose={() => setRoam(false)} /> : null}
      <PurposeSheet visible={tagging} current={isPurpose(j.purpose) ? j.purpose : null} onClose={() => setTagging(false)}
        onPick={async (p) => {
          // shown once it is saved, never before
          try { await setPurpose(id, p); setJ((now: any) => now && { ...now, purpose: p }); } catch { toast('That didn’t save. Please try again.', 'alert-circle'); }
          setTagging(false);
        }} />
    </View>
  );
}

/** Something to press that stays quiet: words and a small picture, in the middle. */
function Words({ title, icon, onPress }: { title: string; icon: IconName; onPress: () => void }) {
  const t = useTheme();
  return (
    <Press onPress={onPress} accessibilityRole="button" accessibilityLabel={title} style={{ minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
      <Ionicons name={icon} size={20} color={t.text} /><T style={{ fontSize: 17, lineHeight: 23, fontWeight: '700', flexShrink: 1 }}>{title}</T>
    </Press>
  );
}
/** One thing that can be done with the trip: a plain row. */
function Line({ title, sub, icon, label, testID, onPress }: { title: string; sub?: string; icon: IconName; label?: string; testID?: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Press dim={0.6} testID={testID} onPress={onPress} accessibilityRole="button" accessibilityLabel={label ?? title}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 60, paddingVertical: 8, borderBottomWidth: 1, borderColor: t.border }}>
      <Ionicons name={icon} size={22} color={t.muted} style={{ width: 24 }} />
      <View style={{ flex: 1 }}><T style={{ fontSize: 17, lineHeight: 23, fontWeight: '700' }}>{title}</T>{sub ? <T variant="small">{sub}</T> : null}</View>
      <Ionicons name="chevron-forward" size={18} color={t.muted} />
    </Press>
  );
}
/** One stop on a line down the page. */
function Stop({ first, last, big, children }: { first?: boolean; last?: boolean; big?: boolean; children: ReactNode }) {
  const t = useTheme(), line = (on: boolean) => <View style={{ width: 2, flex: 1, backgroundColor: on ? t.border : 'transparent' }} />, d = big ? 12 : 8;
  return (
    <Row gap={14} style={{ alignItems: 'stretch', minHeight: 36 }}>
      <View style={{ width: 14, alignItems: 'center' }}>{line(!first)}<View style={{ width: d, height: d, borderRadius: d / 2, backgroundColor: big ? '#FFC24A' : t.border }} />{line(!last)}</View>
      <View style={{ flex: 1, justifyContent: 'center', paddingVertical: 6 }}>{children}</View>
    </Row>
  );
}
const Fact = ({ say, is, strong }: { say: string; is: string; strong?: boolean }) => (
  <Row gap={12} style={{ justifyContent: 'space-between' }}><T style={{ flex: 1, fontWeight: strong ? '700' : '400' }}>{say}</T><T style={strong ? { fontSize: 14, lineHeight: 19 } : { fontWeight: '700' }}>{is}</T></Row>
);
/** The rest of what is known about how long it took, and anything the recording missed: only what there is to say. */
function Times({ j, walk, dur, pausedMs, gap, before }: { j: any; walk: boolean; dur: number; pausedMs: number; gap: number; before: number }) {
  const facts = [
    walk && j.moving_ms && Math.abs(dur - j.moving_ms) >= 60_000 ? ['On foot', fmtDuration(j.moving_ms)] : null,
    j.stopped_ms ? ['Stopped', fmtDuration(j.stopped_ms)] : null,
    !walk && j.moving_ms && dur ? ['Start to finish', fmtDuration(dur)] : null,
    !walk && j.repeat_m >= 50 ? ['Roads you knew', fmtKm(j.repeat_m)] : null,
  ].filter((x): x is string[] => !!x);
  const notes = [
    gap ? (walk ? `The first part wasn’t seen: about ${fmtKm(gap)}, in a straight line, from where you set off. It isn’t drawn or in your distance.${before ? ` The ${before.toLocaleString(deviceLocale())} steps you took on the way are counted.` : ''}`
      : `The start wasn’t recorded: about ${fmtKm(gap)}, in a straight line, from where the app last saw you parked. It isn’t in your distance.`) : '',
    j.est_ms ? `Includes ${fmtDuration(j.est_ms)}${j.est_m ? ` and ${fmtKm(j.est_m)}` : ''} estimated where the GPS was missing.` : '',
    pausedMs >= 60_000 ? `Recording was paused for ${fmtDuration(pausedMs)}. That isn’t counted as ${walk ? 'walking' : 'driving'} or stopped time.` : '',
  ].filter(Boolean);
  if (!facts.length && !notes.length) return null;
  return <View style={{ gap: 10 }}>{facts.map(([say, is]) => <View key={say} accessible accessibilityLabel={`${say} ${is}`}><Fact say={say} is={is} /></View>)}{notes.map((n) => <T key={n} variant="small">{n}</T>)}</View>;
}
