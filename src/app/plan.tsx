import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, router } from 'expo-router';
import React, { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Switch, View, useWindowDimensions } from 'react-native';
import { PlacePhoto } from '../components/PlacePhoto';
import { OutingSummary } from '../components/OutingSummary';
import { Segmented, StatusTag } from '../components/brand';
import { WandererGate } from '../components/WandererGate';
import { Button, Card, Row, T } from '../components/ui';
import { VISIBLE_INTERESTS, isThemedDay, DEFAULT_PREFS, DIETS, Diet, EFFORTS, Effort, INTERESTS, Interest, Outing, OutingPrefs, OutingResult, budgetMinutes, budgetShape, fmtBudget, fmtDuration, normalizePrefs, withBudget } from '../core/outings';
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
import { PLACE_KINDS } from '../core/places';
import { kvGet, kvSet } from '../data/db';
import { PlanEnds, SavedOuting, loadPlanEnds, planOutings, rememberPlans, savePlanEnds, useSavedOutings } from '../services/outings';
import { PlanEndsPicker } from '../components/PlanEndsPicker';
import { useThemeStatusBar } from '../components/brand';
import { getHere } from '../services/exploreActions';
import { LonLat } from '../core/geo';
import { fmtKm, radius, useTheme } from '../theme';

export default function PlanScreen() {
  return (
    <WandererGate title="Adventure Planner" text="Plan a whole outing: somewhere genuinely worth the trip, good stops on the way, and an honest idea of how long it all takes, there and back.">
      <Planner />
    </WandererGate>
  );
}

function Planner() {
  const t = useTheme();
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
  useThemeStatusBar();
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
        setPrefsState({ ...base, interests: [theme] });
        if (theme === 'markets') setWhen('sat');
      } else if (p) setPrefsState(base);
    });
  }, [theme]);
  const setPrefs = (p: OutingPrefs) => { setPrefsState(p); kvSet('outings:prefs', p).catch(() => {}); };

  const run = async (opts: { shuffle?: boolean; surprise?: boolean; minutes?: number } = {}) => {
    if (opts.shuffle || opts.surprise) again.current++;
    setBusy('Starting…'); setError(null);
    try {
      const use = opts.minutes ? withBudget(prefs, opts.minutes) : prefs;
      if (opts.minutes) setPrefs(use);
      const r = await planOutings({ ...use, surprise: !!opts.surprise, day: dayFor(when) }, setBusy, again.current, ends);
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

  return (
    <ScrollView ref={scroll} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}>
      <View style={{ gap: 4 }}>
        <T variant="eyebrow">Wanderer · Adventure Planner</T>
        <T variant="display">Plan an outing</T>
        <T variant="small">One place that’s worth the trip, good stops on the way, and how long it all takes, there and back.</T>
      </View>

      {active.length ? (
        <View style={{ gap: 8 }}>
          <T variant="eyebrow">Your outings</T>
          {active.map((s) => <SavedCard key={s.id} s={s} />)}
        </View>
      ) : null}

      <T variant="displaySm" style={{ marginTop: 4 }}>Where from, and where to?</T>
      <PlanEndsPicker ends={ends} onChange={setEnds} here={here} budget={budgetMinutes(prefs)} />

      <T variant="displaySm" style={{ marginTop: 4 }}>How long have you got, in all?</T>
      <DurationScale value={budgetMinutes(prefs)} onChange={(m) => setPrefs(withBudget(prefs, m))} />
      <T variant="small">{budgetNote(budgetMinutes(prefs), !!ends.finish)}</T>

      <T variant="displaySm" style={{ marginTop: 6 }}>What do you love?</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Pressable onPress={() => setPrefs({ ...prefs, interests: [] })} accessibilityRole="checkbox" accessibilityState={{ checked: !prefs.interests.length }}
          style={chip(t, !prefs.interests.length)}>
          <Ionicons name="sparkles" size={20} color={!prefs.interests.length ? '#fff' : t.accent} />
          <T style={{ fontWeight: '700', fontSize: 14, color: !prefs.interests.length ? '#fff' : t.text }}>Anything good</T>
        </Pressable>
        {VISIBLE_INTERESTS.map((k) => {
          const m = INTERESTS[k]; const on = prefs.interests.includes(k);
          return (
            <Pressable key={k} onPress={() => toggleInterest(k)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={chip(t, on)}>
              <Ionicons name={m.icon as any} size={20} color={on ? '#fff' : t.accent} />
              <T style={{ fontWeight: '700', fontSize: 14, textAlign: 'center', color: on ? '#fff' : t.text }} numberOfLines={2}>{m.label}</T>
            </Pressable>
          );
        })}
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

      <T variant="eyebrow" style={{ marginTop: 6 }}>On foot</T>
      <Segmented<Effort> value={prefs.effort} onChange={(e) => setPrefs({ ...prefs, effort: e })}
        options={(Object.keys(EFFORTS) as Effort[]).map((k) => ({ key: k, label: EFFORTS[k].label }))} />
      <T variant="small">{EFFORTS[prefs.effort].detail}. Time at each stop is planned to suit.</T>

      <Card style={{ gap: 12 }}>
        <Toggle value={prefs.newRoads} onChange={(v) => setPrefs({ ...prefs, newRoads: v })} title="Favour roads I’ve never driven" text="Worked out on your phone from your explored roads" />
        <Toggle value={prefs.stepFree} onChange={(v) => setPrefs({ ...prefs, stepFree: v })} title="Step-free access" text="Prefers places mapped as wheelchair accessible, and flags any that aren’t confirmed" />
        <Toggle value={prefs.sealedOnly} onChange={(v) => setPrefs({ ...prefs, sealedOnly: v })} title="Everyday car (2WD)" text="Leaves out campgrounds and backcountry spots. Road surfaces aren’t checked yet: each stop says so" />
      </Card>

      <Row gap={8}>
        <Button title={result ? 'Plan again' : 'Plan my adventure'} icon="map" kind="cta" size="lg" loading={!!busy} style={{ flex: 1.4 }} onPress={() => run()} />
        <Button title="Surprise me" icon="shuffle" size="lg" kind="secondary" disabled={!!busy} style={{ flex: 1 }} onPress={() => run({ surprise: true })} />
      </Row>
      {busy ? <Row><ActivityIndicator color={t.primary} /><T variant="small" style={{ flex: 1 }}>{busy}</T></Row> : null}
      {error ? <Card><T>{error}</T></Card> : null}

      {result && !busy ? (
        <View style={{ gap: 14, marginTop: 6 }} onLayout={(e) => { resultsY.current = e.nativeEvent.layout.y; }}>
          <T variant="displaySm">{result.direct?.tooLong ? 'The drive alone is longer than your time'
            : result.outings.length ? `${result.direct ? 'Stops on the way' : 'Outings worth the trip'} in ${fmtBudget(result.budgetMin ?? budgetMinutes(prefs))}` : `Nothing worthwhile fits in ${fmtBudget(result.budgetMin ?? budgetMinutes(prefs))}`}</T>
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
          {result.outings.map((o) => <OutingCard key={o.id} o={o} measuredFrom={result.measuredFrom} />)}
          {result.outings.length ? <Button title="Show me different outings" icon="shuffle" kind="secondary" onPress={() => run({ shuffle: true })} /> : null}
          <T variant="small" center>Places from OpenStreetMap and Wikimedia. Times and distances are estimates from straight-line distance, not a checked route. Check opening times, access, fees and conditions before you go. Your explored roads never leave your phone.</T>
        </View>
      ) : null}

      {done.length ? (
        <View style={{ gap: 8, marginTop: 8 }}>
          <T variant="eyebrow">Outings you’ve done</T>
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

function OutingCard({ o, measuredFrom }: { o: Outing; measuredFrom: string | null }) {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const main = o.stops.find((s) => s.main)!;
  return (
    <Pressable onPress={() => router.push({ pathname: '/outing', params: { plan: o.id } })} accessibilityRole="button" accessibilityLabel={`${o.style}: ${o.title}. Open the plan`}
      style={{ borderRadius: radius.lg, overflow: 'hidden', backgroundColor: t.card, borderWidth: t.dark ? 1 : 0, borderColor: t.border, shadowColor: t.shadow, shadowOpacity: t.dark ? 0 : 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: t.dark ? 0 : 3 }}>
      <PlacePhoto place={main.place} width={width - 32} height={160} onPress={() => router.push({ pathname: '/outing', params: { plan: o.id } })} />
      <View style={{ padding: 14, gap: 8 }}>
        <T variant="eyebrow" color={t.accent}>{o.style}</T>
        <T style={{ fontFamily: 'Barlow_700Bold', fontSize: 22, lineHeight: 27 }}>{o.title}</T>
        {o.startName || o.finish ? <T variant="small" style={{ fontWeight: '700' }} numberOfLines={2}>{o.startName ?? 'Your location'} → {o.finish ? o.finish.name : 'back again'}</T> : null}
        <OutingSummary o={o} />
        {o.budgetMin && o.totalMin < o.budgetMin * 0.6 ? <T variant="small" color={t.muted}>{`Uses about ${fmtDuration(o.totalMin)} of your ${fmtBudget(o.budgetMin)}: nothing else checked fits nicely with it, so there’s time to linger.`}</T> : null}
        <View style={{ gap: 6, marginTop: 2 }}>
          {o.stops.map((s, i) => (
            <Row key={s.place.id} gap={8}>
              <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: s.main ? t.accent : PLACE_KINDS[s.place.kind].color, alignItems: 'center', justifyContent: 'center' }}>
                <T style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>{i + 1}</T>
              </View>
              <T style={{ flex: 1, fontWeight: s.main ? '800' : '600' }} numberOfLines={1}>{s.place.name}</T>
              <T variant="small">{PLACE_KINDS[s.place.kind].label}</T>
            </Row>
          ))}
        </View>
        {measuredFrom ? <T variant="small" color={t.muted}>Measured from {measuredFrom} (location not available now).</T> : null}
        <Button title="See the plan" icon="chevron-forward" size="sm" onPress={() => router.push({ pathname: '/outing', params: { plan: o.id } })} />
      </View>
    </Pressable>
  );
}

function SavedCard({ s }: { s: SavedOuting }) {
  const t = useTheme();
  const n = s.outing.stops.length;
  const v = s.outing.stops.filter((x) => s.visited[x.place.id]).length;
  return (
    <Pressable onPress={() => router.push({ pathname: '/outing', params: { id: s.id } })} accessibilityRole="button"
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: radius.md, backgroundColor: t.card, borderWidth: 1, borderColor: t.border }}>
      <Ionicons name={s.completedAt ? 'checkmark-circle' : 'flag'} size={24} color={s.completedAt ? t.primary : t.accent} />
      <View style={{ flex: 1 }}>
        <T style={{ fontWeight: '800' }} numberOfLines={1}>{s.outing.title}</T>
        <T variant="small">{s.completedAt ? 'Done' : `${v} of ${n} stops visited`} · {s.outing.style}</T>
      </View>
      <Ionicons name="chevron-forward" size={18} color={t.muted} />
    </Pressable>
  );
}
