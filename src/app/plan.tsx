import { Image } from 'expo-image';
import { PageScroll, PlainPage } from '../components/PlainPage';
import { Fits, Reach, fitsIn, reachNear } from '../services/howLong';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, router } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Switch, View, useWindowDimensions } from 'react-native';
import Svg from 'react-native-svg';
import { PictureTile } from '../components/FigureChooser';
import { Postcard } from '../components/Postcard';
import { CardScene } from '../components/PostcardArt';
import { Segmented } from '../components/brand';
import { WandererGate } from '../components/WandererGate';
import { BigRow, BigTitle, Button, Card, Chip, Row, T } from '../components/ui';
import { VISIBLE_INTERESTS, isThemedDay, snapBudget, DEFAULT_PREFS, EFFORTS, Effort, INTERESTS, Interest, Outing, OutingPrefs, OutingResult, budgetMinutes, budgetShape, fmtBudget, fmtDuration, normalizePrefs, ownDiets, withBudget } from '../core/outings';
import { useFoodNeeds } from '../components/FoodNeeds';
import { DIETS, DIET_IDS, NUTS, dietWords, mapNeeds } from '../core/eat';
import { DurationScale } from '../components/DurationScale';
import { PlaceCard } from '../components/PlaceCard';
import { roughly } from '../core/headBack';

type When = 'today' | 'tomorrow' | 'sat' | 'sun';
const WHEN: Record<When, string> = { today: 'Today', tomorrow: 'Tomorrow', sat: 'Saturday', sun: 'Sunday' };
/** Mid-morning on the chosen day (the next Saturday or Sunday, or today if it is one). */
function dayFor(w: When): number {
  const d = new Date();
  d.setHours(10, 0, 0, 0);
  if (w === 'tomorrow') d.setDate(d.getDate() + 1);
  if (w === 'sat') d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7));
  if (w === 'sun') d.setDate(d.getDate() + ((7 - d.getDay()) % 7));
  return d.getTime();
}
import { PHOTO, SceneId } from '../core/postcard';
import { PLACE_KINDS } from '../core/places';
import { isShut } from '../services/closures';
import { goodPhotos } from '../services/placeGallery';
import { publicSpot } from '../services/stamp';
import { kvGet, kvSet } from '../data/db';
import { PlanEnds, SavedOuting, loadPlanEnds, planOutings, rememberPlans, savePlanEnds, useSavedOutings } from '../services/outings';
import { PlanEndsPicker } from '../components/PlanEndsPicker';
import { getHere } from '../services/exploreActions';
import { LonLat } from '../core/geo';
import { fmtKm, radius, useTheme } from '../theme';

export default function PlanScreen() {
  return (
    <WandererGate title="A whole day out, worked out for you" text="Somewhere worth the trip, good stops on the way, and an honest idea of how long it all takes, there and back.">
      <Planner />
    </WandererGate>
  );
}

function Planner() {
  const t = useTheme();
  const [surprise, setSurprise] = useState(false), [more, setMore] = useState(false);
  const [prefs, setPrefsState] = useState<OutingPrefs>(DEFAULT_PREFS);
  // what they can eat starts the plan off, until they choose something else here: that is kept, and changes nothing of theirs
  const [needs] = useFoodNeeds(), diets = ownDiets(prefs) ?? needs;
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<(Pick<OutingResult, 'outings' | 'widen' | 'searched' | 'budgetMin' | 'alternative' | 'direct'> & { measuredFrom: string | null; offline: boolean }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [when, setWhen] = useState<When>('today');
  const saved = useSavedOutings();
  const again = useRef(0);
  const scroll = useRef<PageScroll>(null);
  const resultsY = useRef(0); // where the results start: they open at the first one, not the last
  const { theme, minutes: asked } = useLocalSearchParams<{ theme?: string; /** brought from "How long have you got?", for this visit */ minutes?: string }>();
  // where it starts and ends (kept between visits): your location and back, unless you choose
  const [ends, setEndsState] = useState<PlanEnds>({});
  const [here, setHere] = useState<LonLat | null>(null);
  React.useEffect(() => { loadPlanEnds().then((e) => setEndsState(e ?? {})).catch(() => {}); getHere({ ask: false }).then((p) => p && setHere(p)).catch(() => {}); }, []);
  const [glimpse, setGlimpse] = useState<Fits[]>([]); // nothing for a day out, but enough for a quick look close by
  const setEnds = (e: PlanEnds) => { setEndsState(e); savePlanEnds(e).catch(() => {}); setResult(null); };
  React.useEffect(() => {
    kvGet<Partial<OutingPrefs> | null>('outings:prefs', null).then((p) => {
      // older saved choices (short / half / day) become a time budget; nothing else changes
      const saved0 = { ...normalizePrefs(p), surprise: false }, base = Number(asked) ? withBudget(saved0, snapBudget(Number(asked))) : saved0;
      // opened from a themed-day card: start with just that theme (and a weekend day for markets)
      if (theme === 'thrift' || theme === 'cafes' || theme === 'markets') {
        setPrefsState({ ...base, interests: [theme] }); setSurprise(false);
        if (theme === 'markets') setWhen('sat');
      } else { if (p || asked) setPrefsState(base); setSurprise(!base.interests.length); }
    });
  }, [theme, asked]);
  const { width } = useWindowDimensions(), quick = () => router.push({ pathname: '/how-long', params: { minutes: String(minutes) } });
  const setPrefs = (p: OutingPrefs) => { setPrefsState(p); kvSet('outings:prefs', p).catch(() => {}); };

  const run = async (opts: { shuffle?: boolean; minutes?: number } = {}) => {
    if (opts.shuffle || (surprise && result)) again.current++;
    setBusy('Starting…'); setError(null);
    try {
      const use = opts.minutes ? withBudget(prefs, opts.minutes) : prefs;
      if (opts.minutes) setPrefs(use);
      const r = await planOutings({ ...use, diets, surprise: surprise || !!opts.shuffle, day: dayFor(when) }, setBusy, again.current, ends);
      rememberPlans(r.from, r.outings);
      const mins = r.budgetMin ?? budgetMinutes(use);
      setGlimpse(!r.outings.length && !r.direct && r.from && mins <= 90 ? fitsIn(await reachNear(r.from), mins).list.slice(0, 3) : []);
      setResult(r);
      setTimeout(() => scroll.current?.to(resultsY.current), 250);
    } catch (e: any) {
      setError(String(e?.message ?? e));
    } finally {
      setBusy(null);
    }
  };

  const active = (saved ?? []).filter((s) => !s.completedAt);
  const done = (saved ?? []).filter((s) => s.completedAt).slice(0, 3);
  const toggleInterest = (i: Interest) => setPrefs({ ...prefs, interests: prefs.interests.includes(i) ? prefs.interests.filter((x) => x !== i) : [...prefs.interests, i] });

  const minutes = budgetMinutes(prefs), picked = surprise ? 'surprise' : pickOf(prefs.interests), day = isThemedDay(prefs);
  const choose = (k: Pick4) => { setSurprise(k === 'surprise'); setPrefs({ ...prefs, interests: PICKS[k].interests }); };
  const go = <Button testID="plan-go" title={result ? 'Plan again' : 'Plan my adventure'} icon="map" kind="cta" size="lg" loading={!!busy} onPress={() => run()} />;
  // what is set behind More, said in one line so nothing hidden is ever a surprise
  const set = [
    ends.start ? `from ${ends.start.name}` : null, ends.finish ? `finishing at ${ends.finish.name}` : null,
    !picked ? (prefs.interests.length ? prefs.interests.map((i) => INTERESTS[i].label).join(', ') : null) : null,
    day ? WHEN[when] : null, diets.length && prefs.interests.some((i) => i === 'cafes' || i === 'food') ? dietWords(diets) : null,
    prefs.effort !== DEFAULT_PREFS.effort ? `${EFFORTS[prefs.effort].label} on foot` : null,
    prefs.newRoads ? null : 'any roads', prefs.stepFree ? 'step-free' : null, prefs.sealedOnly ? 'everyday car' : null,
  ].filter(Boolean).join(' · ');

  return (
    <PlainPage title="Plan a day out" subtitle="One place worth the trip, and good stops on the way" scroll={scroll}><View style={{ gap: 20 }}>
      <Card style={{ padding: 16, gap: 8, borderRadius: 24 }}>
        <T center style={{ fontWeight: '800', fontSize: 17, lineHeight: 22 }}>How much time, all up?</T>
        <PostcardFan minutes={minutes} />
        <DurationScale value={minutes} onChange={(m) => setPrefs(withBudget(prefs, m))} label="How much time, all up" />
        <T center style={{ fontSize: 15, lineHeight: 21, marginTop: 2 }}>{budgetNote(minutes, !!ends.finish)}</T>
      </Card>

      <View style={{ gap: 12 }}>
        <BigTitle max={26} lines={2}>What are you in the mood for?</BigTitle>
        <View accessibilityRole="radiogroup" accessibilityLabel="What are you in the mood for?" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {(Object.keys(PICKS) as Pick4[]).map((k) => (
            <PictureTile key={k} wide="46%" on={picked === k} label={PICKS[k].label} said={PICKS[k].said} onPress={() => choose(k)} colors={{ ink: t.text, soft: t.card, go: t.primary }}>
              <View style={{ width: '100%', marginTop: -4, marginBottom: 8, aspectRatio: 1.9 }}><Svg width="100%" height="100%" viewBox={`0 0 ${PHOTO.w} ${PHOTO.h}`} preserveAspectRatio="xMidYMid slice"><CardScene id={PICKS[k].scene} /></Svg></View>
            </PictureTile>
          ))}
        </View>
      </View>

      {more ? null : go}

      <Pressable onPress={() => setMore((x) => !x)} accessibilityRole="button" accessibilityState={{ expanded: more }} accessibilityLabel={`More choices${set ? `. Set now: ${set}` : ''}`} testID="plan-more"
        style={({ pressed }) => ({ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, opacity: pressed ? 0.7 : 1 })}>
        <View style={{ flex: 1 }}>
          <T style={{ fontSize: 18, lineHeight: 23, fontWeight: '800' }}>More</T>
          <T style={{ fontSize: 15, lineHeight: 20 }}>{set || 'Where you start, more to see, how far you’ll walk'}</T>
        </View>
        <Ionicons name={more ? 'chevron-up' : 'chevron-down'} size={24} />
      </Pressable>

      {more ? <View style={{ gap: 14 }}>
      <T variant="displaySm">Where from, and where to?</T>
      <PlanEndsPicker ends={ends} onChange={setEnds} here={here} budget={minutes} />

      <T variant="displaySm" style={{ marginTop: 10 }}>More to see</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Chip label="Anything good" icon="sparkles" selected={!prefs.interests.length && !surprise} onPress={() => { setSurprise(false); setPrefs({ ...prefs, interests: [] }); }} />
        {VISIBLE_INTERESTS.map((k) => <Chip key={k} label={INTERESTS[k].label} icon={INTERESTS[k].icon as any} selected={prefs.interests.includes(k)} onPress={() => { setSurprise(false); toggleInterest(k); }} />)}
      </View>

      {isThemedDay(prefs) ? (
        <View style={{ gap: 8 }}>
          <T variant="eyebrow">Which day?</T>
          <Segmented<When> value={when} onChange={setWhen} options={(Object.keys(WHEN) as When[]).map((k) => ({ key: k, label: WHEN[k] }))} />
          <T variant="small">Shops, markets and cafés the map says are closed that day are left out. Hours on the map can be out of date: each stop says what’s known.</T>
        </View>
      ) : null}
      {prefs.interests.some((i) => i === 'cafes' || i === 'food') ? (
        <View style={{ gap: 8 }}>
          <T variant="eyebrow">Cafés that suit you (optional, stays on your phone)</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {([undefined, ...DIET_IDS]).map((d) => {
              const on = d ? diets.includes(d) : !diets.length;
              return (
                <Pressable key={d ?? 'any'} onPress={() => setPrefs({ ...prefs, diet: undefined, diets: !d ? [] : on ? diets.filter((x) => x !== d) : [...diets, d] })} accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={chip(t, on)}>
                  <T style={{ fontWeight: '700', fontSize: 14, color: on ? '#fff' : t.text }}>{d ? DIETS[d].label : 'Any café'}</T>
                </Pressable>
              );
            })}
          </View>
          {mapNeeds(diets).length ? <T variant="small">Only cafés the map lists with {dietWords(mapNeeds(diets))} food. That’s what the map says, not a promise: check the menu, and ask about allergies.</T> : null}
          {diets.includes('nuts') ? <T variant="small" style={{ fontWeight: '700' }}>{NUTS}</T> : null}
        </View>
      ) : null}

      <T variant="displaySm" style={{ marginTop: 10 }}>On foot</T>
      <Segmented<Effort> value={prefs.effort} onChange={(e) => setPrefs({ ...prefs, effort: e })}
        options={(Object.keys(EFFORTS) as Effort[]).map((k) => ({ key: k, label: EFFORTS[k].label }))} />
      <T variant="small">{EFFORTS[prefs.effort].detail}. Time at each stop is planned to suit.</T>

      <Card style={{ gap: 12 }}>
        <Toggle value={prefs.newRoads} onChange={(v) => setPrefs({ ...prefs, newRoads: v })} title="Favour roads I’ve never driven" text="Worked out on your phone from your explored roads" />
        <Toggle value={prefs.stepFree} onChange={(v) => setPrefs({ ...prefs, stepFree: v })} title="Step-free access" text="Prefers places mapped as wheelchair accessible, and flags any that aren’t confirmed" />
        <Toggle value={prefs.sealedOnly} onChange={(v) => setPrefs({ ...prefs, sealedOnly: v })} title="Everyday car (2WD)" text="Leaves out campgrounds and backcountry spots. Road surfaces aren’t checked yet: each stop says so" />
      </Card>

      {go}
      </View> : null}
      {busy ? <Row><ActivityIndicator color={t.primary} /><T variant="small" style={{ flex: 1 }}>{busy}</T></Row> : null}
      {error ? <Card><T>{error}</T></Card> : null}

      {result && !busy ? (
        <View style={{ gap: 18 }} onLayout={(e) => { resultsY.current = e.nativeEvent.layout.y; }}>
          <BigTitle max={28} lines={3}>{result.direct?.tooLong ? 'The drive alone is longer than your time'
            : result.outings.length ? `${result.direct ? 'Stops on the way' : 'Outings worth the trip'} in ${fmtBudget(result.budgetMin ?? budgetMinutes(prefs)).replace(/ /g, '\u00a0')}` : glimpse.length ? 'Enough for a quick look' : `Nothing worthwhile fits in ${fmtBudget(result.budgetMin ?? budgetMinutes(prefs))}`}</BigTitle>
          {result.offline ? <T variant="small" color={t.accent}>We couldn’t look up more places just now, so these use the ones already on your phone.</T> : null}
          {glimpse.length && !result.outings.length ? <>
            <PlaceCard place={glimpse[0].gem.place} photo={glimpse[0].photo} width={width - 48} line={`About ${roughly(glimpse[0].gem.fit.totalMin)} in all`} onPress={quick} />
            <Button testID="plan-quick" title="Go now, and be home in time" icon="hourglass-outline" kind="cta" size="lg" onPress={quick} />
            {result.alternative ? <Button testID="plan-next" title={`Or make it ${fmtBudget(result.alternative.minutes)}`} icon="time-outline" kind="secondary" size="lg" onPress={() => run({ minutes: result.alternative!.minutes })} /> : null}
          </> : !result.outings.length ? (
            <Card style={{ gap: 12 }}>
              {result.widen.slice(0, result.alternative ? 1 : undefined).map((w) => <T key={w} style={{ fontSize: 16, lineHeight: 23 }}>{w}</T>)}
              {result.alternative ? <>
                <Button testID="plan-next" title={`Make it ${fmtBudget(result.alternative.minutes)}`} icon="time-outline" kind="cta" size="lg" onPress={() => run({ minutes: result.alternative!.minutes })} />
                {result.widen.slice(1).map((w) => <T key={w} variant="small">{w}</T>)}
              </> : null}
            </Card>
          ) : null}
          {result.outings.length && result.measuredFrom ? <T variant="small">Measured from {result.measuredFrom} (location not available now).</T> : null}
          {result.outings.map((o) => <OutingCard key={o.id} o={o} />)}
          {result.outings.length ? <Button title="Show me different outings" icon="shuffle" kind="secondary" onPress={() => run({ shuffle: true })} /> : null}
          <T variant="small" center>Places from OpenStreetMap and Wikimedia. Times and distances are estimates from straight-line distance, not a checked route. Check opening times, access, fees and conditions before you go. Your explored roads never leave your phone.</T>
        </View>
      ) : null}

      <BigRow icon="hourglass-outline" title="Only got a little while?" sub="One place, right now, and home in time" onPress={() => router.push('/how-long')} />

      {active.length ? (
        <View style={{ gap: 8 }}>
          <BigTitle max={26} lines={2}>Days you’ve planned</BigTitle>
          {active.map((x) => <SavedCard key={x.id} s={x} />)}
        </View>
      ) : null}

      {done.length ? (
        <View style={{ gap: 8, marginTop: 8 }}>
          <BigTitle max={26} lines={2}>Days you’ve had</BigTitle>
          {done.map((s) => <SavedCard key={s.id} s={s} />)}
        </View>
      ) : null}
    </View></PlainPage>
  );
}

/** The kind of day this much time makes, as a hand of postcards: one for a little while, more and further away as it grows. */
function PostcardFan({ minutes }: { minutes: number }) {
  const t = useTheme(), { width } = useWindowDimensions(), [reach, setReach] = useState<Reach | null>(null), [bad, setBad] = useState<string[]>([]);
  useEffect(() => { let on = true; (async () => { const here = await getHere({ ask: false }), r = here ? await reachNear(here) : null; if (on) setReach(r); })().catch(() => {}); return () => { on = false; }; }, []);
  const cards = useMemo(() => {
    if (!reach) return [];
    const a = fitsIn(reach, minutes), from = (a.next?.list ?? a.list).filter((f) => f.photo && !bad.includes(f.photo.key)), kinds = new Set<string>(), n = a.next ? 1 : Math.min(3, 1 + budgetShape(minutes).stops);
    const mixed = from.filter((f) => !kinds.has(f.gem.place.kind) && kinds.add(f.gem.place.kind));
    return [...mixed, ...from.filter((f) => !mixed.includes(f))].slice(0, n);
  }, [reach, minutes, bad]);
  if (!reach) return null;
  if (!cards.length) return <View style={{ height: 230, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="footsteps-outline" size={44} color={t.primary} /><T center style={{ marginTop: 8, color: t.muted }}>Somewhere close by</T></View>; // the same height, so the bar stays under the thumb
  const w = 158, side = Math.min(82, (width - 72 - w) / 2);
  // the best one straight on in the middle with its name; the others lean out from behind it
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={`Places this could reach: ${cards.map((c) => c.gem.place.name).join(', ')}. ${cards.map((c) => c.photo!.credit).join('. ')}`} style={{ alignItems: 'center', gap: 6 }}>
      <View style={{ height: 196, width: '100%', alignItems: 'center', justifyContent: 'center' }}>
        {cards.map((f, i) => ({ f, k: i === 0 ? 0 : i === 1 ? -1 : 1 })).reverse().map(({ f, k }) => (
          <View key={f.gem.place.id} style={{ position: 'absolute', width: w, padding: 7, paddingBottom: 6, backgroundColor: '#FFFDF8', borderRadius: 4, elevation: k ? 2 : 5, shadowColor: '#000', shadowOpacity: 0.26, shadowRadius: 5, shadowOffset: { width: 0, height: 2 }, transform: [{ translateX: k * side }, { translateY: k ? 8 : 0 }, { rotate: `${k * 7}deg` }, { scale: k ? 0.9 : 1 }] }}>
            <Image source={f.photo!.asset ?? { uri: f.photo!.uri }} style={{ width: w - 14, height: 132 }} contentFit="cover" transition={150} onError={() => setBad((b) => [...b, f.photo!.key])} />
            <T cap={1.1} center numberOfLines={1} style={{ fontFamily: 'Caveat_700Bold', fontSize: 20, lineHeight: 26, height: 26, color: '#2A1410', marginTop: 3 }}>{k ? ' ' : f.gem.place.name}</T>
          </View>
        ))}
      </View>
      <T center cap={1.2} numberOfLines={2} style={{ fontSize: 10.5, lineHeight: 14, height: 34, color: t.muted }}>{`Photos: ${[...new Set(cards.map((c) => c.photo!.short))].join(' · ')}`}</T>
    </View>
  );
}

/** What the chosen time allows, in plain words. */
function budgetNote(min: number, oneWay = false): string {
  if (oneWay) return 'The drive to your finish and any stops all fit in this. Stops are along the way, so there’s no doubling back.';
  const b = budgetShape(min);
  if (b.maxKm <= 0) return 'Enough for a quick look at somewhere close by.';
  return b.stops ? `Room for one place worth the trip and up to ${b.stops} stop${b.stops > 1 ? 's' : ''} on the way.` : 'Room for one place close by.';
}

type Pick4 = 'beach' | 'bush' | 'food' | 'surprise';
/** The first choices, each a picture. Every other interest is behind More. */
const PICKS: Record<Pick4, { label: string; said: string; scene: SceneId; interests: Interest[] }> = {
  beach: { label: 'Beach', said: 'Beach', scene: 'lake', interests: ['coast'] },
  bush: { label: 'Bush', said: 'Bush: walks among trees', scene: 'park', interests: ['bush'] },
  food: { label: 'Food', said: 'Food: cafés and markets', scene: 'coffee', interests: ['cafes', 'markets'] },
  surprise: { label: 'Surprise me', said: 'Surprise me: anywhere good', scene: 'road', interests: [] },
};
const pickOf = (xs: Interest[]) => (Object.keys(PICKS) as Pick4[]).find((k) => k !== 'surprise' && PICKS[k].interests.length === xs.length && PICKS[k].interests.every((i) => xs.includes(i))) ?? null;

const chip = (t: any, on: boolean) => ({ width: '31.5%' as const, flexGrow: 1, alignItems: 'center' as const, justifyContent: 'center' as const, gap: 6, paddingVertical: 12, paddingHorizontal: 8, borderRadius: radius.md, backgroundColor: on ? t.accent : t.card, borderWidth: 1, borderColor: on ? t.accent : t.border });

function Toggle({ value, onChange, title, text }: { value: boolean; onChange: (v: boolean) => void; title: string; text: string }) {
  const t = useTheme();
  return (
    <Row gap={10} style={{ alignItems: 'flex-start' }}>
      <View style={{ flex: 1, gap: 2 }}>
        <T style={{ fontWeight: '700' }}>{title}</T>
        <T variant="small">{text}</T>
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: t.primary, false: t.border }} thumbColor="#fff" accessibilityLabel={title} />
    </Row>
  );
}

/** A day, as a print: the photo left clean, what it costs you in time by hand, and the whole plan on the back. */
function OutingCard({ o }: { o: Outing }) {
  const { width } = useWindowDimensions();
  const main = o.stops.find((s) => s.main)!, place = main.place, hero = goodPhotos(place)[0] ?? null;
  const open = () => router.push({ pathname: '/outing', params: { plan: o.id } });
  const others = o.stops.length - 1, line = `${fmtDuration(o.totalMin)} all up${others ? `, with ${others === 1 ? 'a stop' : `${others} stops`} on the way` : ''}`;
  const name = place.name ?? o.title;
  return (
    <View style={{ gap: 10, alignItems: 'center' }}>
      <Postcard name={name} width={width - 48} ratio={0.8} photo={hero ? { src: hero.asset ?? { uri: hero.uri }, credit: hero.credit } : null} map scene={place.kind === 'beach' ? 'lake' : place.kind === 'cafe' ? 'coffee' : place.kind === 'scenic' ? 'road' : 'park'}
        spot={publicSpot(place)} line={line} town={name.toLowerCase().includes(PLACE_KINDS[place.kind].label.toLowerCase()) ? null : PLACE_KINDS[place.kind].label} onPress={open} label={`${name}. ${o.style}. ${line}. Open the plan`}
        back={{ line: o.title === name ? line : o.title, text: main.why[0] ?? null, spot: publicSpot(...o.stops.map((s) => s.place)), facts: [
          o.startName || o.finish ? `${o.startName ?? 'Your location'} to ${o.finish ? o.finish.name : 'there and back'}` : null,
          ...o.stops.map((s, i) => `${i + 1}. ${s.place.name}: ${PLACE_KINDS[s.place.kind].label.toLowerCase()}, about ${fmtDuration(s.visitMin)}`),
          `${fmtDuration(o.driveMin)} driving, ${fmtKm(o.totalKm * 1000, 0)} ${o.finish ? 'one way' : 'there and back'}`,
          o.newRoads !== 'familiar' ? (o.newRoads === 'mostly new' ? 'Mostly new roads for you' : 'Some new roads for you') : null,
          o.budgetMin && o.totalMin < o.budgetMin * 0.6 ? `Leaves plenty of your ${fmtBudget(o.budgetMin)}: nothing else checked fits nicely with it, so there’s time to linger.` : null,
        ] }} />
      <View style={{ width: width - 48 }}><Button title="See the plan" icon="arrow-forward" kind="secondary" size="lg" onPress={open} /></View>
    </View>
  );
}

function SavedCard({ s }: { s: SavedOuting }) {
  const t = useTheme();
  const n = s.outing.stops.length;
  const shut = s.completedAt ? null : s.outing.stops.find((x) => isShut(x.place));
  const v = s.outing.stops.filter((x) => s.visited[x.place.id]).length;
  return (
    <Pressable onPress={() => router.push({ pathname: '/outing', params: { id: s.id } })} accessibilityRole="button"
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: radius.md, backgroundColor: t.card, borderWidth: 1, borderColor: t.border }}>
      <Ionicons name={s.completedAt ? 'checkmark-circle' : 'flag'} size={24} color={s.completedAt ? t.primary : t.accent} />
      <View style={{ flex: 1 }}>
        <T style={{ fontWeight: '800' }} numberOfLines={2}>{s.outing.title}</T>
        <T variant="small">{s.completedAt ? 'Done' : `${v} of ${n} stops visited`} · {s.outing.style}</T>
        {shut ? <T variant="small" color={t.accentText} style={{ fontWeight: '700' }}>{shut.place.name} is closed for now</T> : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={t.muted} />
    </Pressable>
  );
}
