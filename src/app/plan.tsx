import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, router } from 'expo-router';
import React, { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Switch, View, useWindowDimensions } from 'react-native';
import Svg from 'react-native-svg';
import { BigButton } from '../components/BigButton';
import { PictureTile, useFour } from '../components/FigureChooser';
import { usePoster } from '../components/LittleScene';
import { Postcard } from '../components/Postcard';
import { CardScene } from '../components/PostcardArt';
import { Segmented } from '../components/brand';
import { WandererGate } from '../components/WandererGate';
import { BigTitle, Button, Card, Chip, Row, T } from '../components/ui';
import { BUDGET_SHORTCUTS, VISIBLE_INTERESTS, isThemedDay, DEFAULT_PREFS, DIETS, Diet, EFFORTS, Effort, INTERESTS, Interest, Outing, OutingPrefs, OutingResult, budgetMinutes, budgetShape, fmtBudget, fmtDuration, normalizePrefs, withBudget } from '../core/outings';
import { DurationScale } from '../components/DurationScale';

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
import { heroOf, usePlaceGallery } from '../services/placeGallery';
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
  const t = useTheme(), c = usePoster(), four = useFour();
  const [surprise, setSurprise] = useState(false), [more, setMore] = useState(false);
  const [prefs, setPrefsState] = useState<OutingPrefs>(DEFAULT_PREFS);
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<(Pick<OutingResult, 'outings' | 'widen' | 'searched' | 'budgetMin' | 'alternative' | 'direct'> & { measuredFrom: string | null; offline: boolean }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [when, setWhen] = useState<When>('today');
  const saved = useSavedOutings();
  const again = useRef(0);
  const scroll = useRef<any>(null);
  const resultsY = useRef(0); // where the results start: they open at the first one, not the last
  const { theme } = useLocalSearchParams<{ theme?: string }>();
  // where it starts and ends (kept between visits): your location and back, unless you choose
  const [ends, setEndsState] = useState<PlanEnds>({});
  const [here, setHere] = useState<LonLat | null>(null);
  React.useEffect(() => { loadPlanEnds().then((e) => setEndsState(e ?? {})).catch(() => {}); getHere({ ask: false }).then((p) => p && setHere(p)).catch(() => {}); }, []);
  const setEnds = (e: PlanEnds) => { setEndsState(e); savePlanEnds(e).catch(() => {}); setResult(null); };
  React.useEffect(() => {
    kvGet<Partial<OutingPrefs> | null>('outings:prefs', null).then((p) => {
      // older saved choices (short / half / day) become a time budget; nothing else changes
      const base = { ...normalizePrefs(p), surprise: false };
      // opened from a themed-day card: start with just that theme (and a weekend day for markets)
      if (theme === 'thrift' || theme === 'cafes' || theme === 'markets') {
        setPrefsState({ ...base, interests: [theme] }); setSurprise(false);
        if (theme === 'markets') setWhen('sat');
      } else { if (p) setPrefsState(base); setSurprise(!base.interests.length); }
    });
  }, [theme]);
  const setPrefs = (p: OutingPrefs) => { setPrefsState(p); kvSet('outings:prefs', p).catch(() => {}); };

  const run = async (opts: { shuffle?: boolean; minutes?: number } = {}) => {
    if (opts.shuffle || (surprise && result)) again.current++;
    setBusy('Starting…'); setError(null);
    try {
      const use = opts.minutes ? withBudget(prefs, opts.minutes) : prefs;
      if (opts.minutes) setPrefs(use);
      const r = await planOutings({ ...use, surprise: surprise || !!opts.shuffle, day: dayFor(when) }, setBusy, again.current, ends);
      rememberPlans(r.from, r.outings);
      setResult(r);
      setTimeout(() => scroll.current?.scrollTo({ y: Math.max(0, resultsY.current - 12), animated: true }), 250);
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
  const go = <BigButton testID="plan-go" title={result ? 'Plan again' : 'Plan my adventure'} icon="map" busy={!!busy} onPress={() => run()} />;
  // what is set behind More, said in one line so nothing hidden is ever a surprise
  const set = [
    ends.start ? `from ${ends.start.name}` : null, ends.finish ? `finishing at ${ends.finish.name}` : null,
    BUDGET_SHORTCUTS.some((x) => x.minutes === minutes) ? null : fmtBudget(minutes),
    !picked ? (prefs.interests.length ? prefs.interests.map((i) => INTERESTS[i].label).join(', ') : null) : null,
    day ? WHEN[when] : null, prefs.diet && prefs.interests.some((i) => i === 'cafes' || i === 'food') ? DIETS[prefs.diet].label : null,
    prefs.effort !== DEFAULT_PREFS.effort ? `${EFFORTS[prefs.effort].label} on foot` : null,
    prefs.newRoads ? null : 'any roads', prefs.stepFree ? 'step-free' : null, prefs.sealedOnly ? 'everyday car' : null,
  ].filter(Boolean).join(' · ');

  return (
    <ScrollView ref={scroll} style={{ backgroundColor: c.panel }} contentContainerStyle={{ padding: 20, gap: 24, paddingBottom: 48 }}>
      <View style={{ gap: 14 }}>
        <BigTitle max={40} lines={2} color={c.ink}>How long have you got?</BigTitle>
        <View accessibilityRole="radiogroup" accessibilityLabel="How long have you got?" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {BUDGET_SHORTCUTS.map((x) => <PictureTile key={x.minutes} picture={false} wide={four} on={minutes === x.minutes} label={TIME_WORDS[x.minutes] ?? x.label} onPress={() => setPrefs(withBudget(prefs, x.minutes))} />)}
        </View>
      </View>

      <View style={{ gap: 14 }}>
        <BigTitle max={30} lines={2} color={c.ink}>What are you in the mood for?</BigTitle>
        <View accessibilityRole="radiogroup" accessibilityLabel="What are you in the mood for?" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {(Object.keys(PICKS) as Pick4[]).map((k) => (
            <PictureTile key={k} wide="46%" on={picked === k} label={PICKS[k].label} said={PICKS[k].said} onPress={() => choose(k)}>
              <View style={{ width: '100%', marginTop: -4, marginBottom: 8, aspectRatio: 1.55 }}><Svg width="100%" height="100%" viewBox={`0 0 ${PHOTO.w} ${PHOTO.h}`} preserveAspectRatio="xMidYMid slice"><CardScene id={PICKS[k].scene} /></Svg></View>
            </PictureTile>
          ))}
        </View>
      </View>

      {more ? null : go}

      <Pressable onPress={() => setMore((x) => !x)} accessibilityRole="button" accessibilityState={{ expanded: more }} accessibilityLabel={`More choices${set ? `. Set now: ${set}` : ''}`} testID="plan-more"
        style={({ pressed }) => ({ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, opacity: pressed ? 0.7 : 1 })}>
        <View style={{ flex: 1 }}>
          <T color={c.ink} style={{ fontSize: 18, lineHeight: 23, fontWeight: '800' }}>More</T>
          <T color={c.ink} style={{ fontSize: 15, lineHeight: 20 }}>{set || 'Where you start, more to see, how far you’ll walk'}</T>
        </View>
        <Ionicons name={more ? 'chevron-up' : 'chevron-down'} size={24} color={c.ink} />
      </Pressable>

      {more ? <View style={{ gap: 14 }}>
      <T variant="displaySm">Where from, and where to?</T>
      <PlanEndsPicker ends={ends} onChange={setEnds} here={here} budget={minutes} />

      <T variant="displaySm" style={{ marginTop: 10 }}>A different length of time</T>
      <DurationScale value={minutes} onChange={(m) => setPrefs(withBudget(prefs, m))} />
      <T variant="small">{budgetNote(minutes, !!ends.finish)}</T>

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
            {([undefined, 'vegan', 'vegetarian', 'gluten_free'] as (Diet | undefined)[]).map((d) => {
              const on = prefs.diet === d;
              return (
                <Pressable key={d ?? 'any'} onPress={() => setPrefs({ ...prefs, diet: d })} accessibilityRole="radio" accessibilityState={{ selected: on }} style={chip(t, on)}>
                  <T style={{ fontWeight: '700', fontSize: 14, color: on ? '#fff' : t.text }}>{d ? DIETS[d].label : 'Any café'}</T>
                </Pressable>
              );
            })}
          </View>
          {prefs.diet ? <T variant="small">Only cafés the map lists with {DIETS[prefs.diet].label.toLowerCase()} food. That’s what the map says, not a promise: check the menu, and ask about allergies.</T> : null}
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
          <BigTitle max={34} lines={3} color={c.ink}>{result.direct?.tooLong ? 'The drive alone is longer than your time'
            : result.outings.length ? `${result.direct ? 'Stops on the way' : 'Outings worth the trip'} in ${fmtBudget(result.budgetMin ?? budgetMinutes(prefs))}` : `Nothing worthwhile fits in ${fmtBudget(result.budgetMin ?? budgetMinutes(prefs))}`}</BigTitle>
          {result.offline ? <T variant="small" color={t.accent}>We couldn’t look up more places just now, so these use the ones already on your phone.</T> : null}
          {!result.outings.length ? (
            <Card style={{ gap: 8 }}>
              <T variant="small">{result.direct?.tooLong ? 'No stops have been invented to fill the gap:' : `Rather than send you somewhere ordinary, here’s what might help (${result.searched} places checked):`}</T>
              {result.widen.map((w) => <Row key={w} gap={8} style={{ alignItems: 'flex-start' }}><Ionicons name="arrow-forward-circle" size={16} color={t.primary} /><T variant="small" style={{ flex: 1 }}>{w}</T></Row>)}
              {result.alternative ? (
                <Button title={`Try ${fmtBudget(result.alternative.minutes)} instead`} icon="time-outline" kind="secondary" onPress={() => run({ minutes: result.alternative!.minutes })} />
              ) : null}
            </Card>
          ) : null}
          {result.outings.length && result.measuredFrom ? <T variant="small">Measured from {result.measuredFrom} (location not available now).</T> : null}
          {result.outings.map((o) => <OutingCard key={o.id} o={o} />)}
          {result.outings.length ? <Button title="Show me different outings" icon="shuffle" kind="secondary" onPress={() => run({ shuffle: true })} /> : null}
          <T variant="small" center>Places from OpenStreetMap and Wikimedia. Times and distances are estimates from straight-line distance, not a checked route. Check opening times, access, fees and conditions before you go. Your explored roads never leave your phone.</T>
        </View>
      ) : null}

      {active.length ? (
        <View style={{ gap: 8 }}>
          <BigTitle max={26} lines={2} color={c.ink}>Days you’ve planned</BigTitle>
          {active.map((x) => <SavedCard key={x.id} s={x} />)}
        </View>
      ) : null}

      {done.length ? (
        <View style={{ gap: 8, marginTop: 8 }}>
          <BigTitle max={26} lines={2} color={c.ink}>Days you’ve had</BigTitle>
          {done.map((s) => <SavedCard key={s.id} s={s} />)}
        </View>
      ) : null}
    </ScrollView>
  );
}

/** What the chosen time allows, in plain words. */
function budgetNote(min: number, oneWay = false): string {
  if (oneWay) return `The whole trip in ${fmtBudget(min)}: the drive to your finish, time at each stop, and a few spare minutes. Stops are chosen along the way, so there’s no doubling back. Times are estimates.`;
  const b = budgetShape(min);
  if (b.maxKm < 2) return 'That’s too short to drive somewhere and look around: the planner will suggest the shortest outing that works.';
  const stops = b.stops === 0 ? 'one place, no extra stops' : `one place worth the trip and up to ${b.stops} stop${b.stops > 1 ? 's' : ''} on the way`;
  return `Room for ${stops}. Driving there and back, time at each place and a few spare minutes all fit in ${fmtBudget(min)}. Times are estimates.`;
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
const TIME_WORDS: Record<number, string> = { 45: '45 minutes', 120: '2 hours', 240: 'Half a day', 480: 'All day' };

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
  const main = o.stops.find((s) => s.main)!, place = main.place, hero = heroOf(place, usePlaceGallery(place));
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
      <View style={{ width: width - 48 }}><BigButton title="See the plan" icon="arrow-forward" soft onPress={open} /></View>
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
