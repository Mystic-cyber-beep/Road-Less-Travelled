import { SHOW } from '../config/release';
import { deviceLocale } from '../theme';
import { WALK_COLOR } from '../core/walk';
import { Ionicons } from '@expo/vector-icons';
import { challengeProgress } from '../core/challenges';
import { useChallenges } from '../services/challenges';
import { useSavedOutings } from '../services/outings';
import { usePins } from '../services/pins';
import { PinThumb } from '../components/PinButton';
import { getDb } from '../data/db';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState, useEffect, useRef } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { Stamp, Topo } from '../components/art';
import { BigStat, ScreenHeader, FooterShield, StatusShield, StatusTag } from '../components/brand';
import { Avatar, Button, Card, Chip, Input, Progress, Row, Section, T } from '../components/ui';
import { ACHIEVEMENTS, Achievement, StatsSnapshot } from '../core/achievements';
import { daysSince, daysWords } from '../core/lifeMapped';
import { MILESTONES, level, patchOf, progressText } from '../core/passport';
import { PURPOSES, PURPOSE_ORDER, Purpose, purposesShown, effectivePurpose } from '../core/purpose';
import { purposeTotals } from '../services/journal';
import { usersForView } from '../services/roadLayer';
import { Area, areaAt, nearbyPlace, searchAreas } from '../services/geocode';
import { lookUpAreas } from '../services/placeSearch';
import { namesLike } from '../core/townNames';
import { SearchHelp } from '../components/SearchHelp';
import { getHere } from '../services/exploreActions';
import { PersonStats, areaExploration, checkAchievements, familyStats, personStats, snapshot } from '../services/stats';
import { useApp } from '../state/store';
import { fmtDate, fmtDuration, fmtKm, radius, useTheme } from '../theme';

const km = (v: number) => fmtKm(v * 1000, v < 100 ? 1 : 0);
/** whole numbers for goals ("21 of 50 km", or miles where the phone uses miles) */
const kmShort = (v: number) => fmtKm(v * 1000, 0);

export default function Stats() {
  const t = useTheme();
  const me = useApp((s) => s.me);
  const members = useApp((s) => s.members);
  const version = useApp((s) => s.dataVersion);
  const { width } = useWindowDimensions();
  const [mine, setMine] = useState<PersonStats | null>(null);
  const [snap, setSnap] = useState<StatsSnapshot | null>(null);
  const [unlockedAt, setUnlockedAt] = useState<Record<string, number>>({});
  const [mix, setMix] = useState<Record<Purpose, number> | null>(null);
  const [open, setOpen] = useState<Achievement | null>(null);
  const [allPatches, setAllPatches] = useState(false);
  const [beenCount, setBeenCount] = useState(0);
  const [onFoot, setOnFoot] = useState<{ n: number; d: number; steps: number | null } | null>(null);
  const [family, setFamily] = useState<{ people: (PersonStats & { name: string; color: string; emoji: string | null })[]; combined: { uniqueKm: number; uniqueRoads: number; sharedRoads: number } } | null>(null);

  useFocusEffect(useCallback(() => {
    (async () => {
      setMine(await personStats(me.id));
      setSnap(await snapshot());
      setUnlockedAt(await checkAchievements(false));
      setBeenCount((await (await getDb()).getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM discoveries WHERE user_id = ? AND COALESCE(wish, 0) = 0', me.id))?.n ?? 0);
      const rows = await purposeTotals(me.id);
      const m: Record<Purpose, number> = { adventure: 0, everyday: 0, work: 0 };
      for (const r of rows) m[effectivePurpose(r).purpose] += r.distance_m;
      setMix(m);
      const w = await (await getDb()).getFirstAsync<{ n: number; d: number; steps: number | null }>(
        "SELECT COUNT(*) AS n, COALESCE(SUM(distance_m), 0) AS d, SUM(steps) AS steps FROM journeys WHERE user_id = ? AND activity = 'walk' AND status = 'complete'", me.id);
      setOnFoot(w && w.n ? w : null);
      if (members.length > 1) {
        const visible = members.filter((m) => m.sharing || m.userId === me.id);
        const people = await Promise.all(visible.map(async (m) => ({
          ...(await personStats(m.userId)),
          name: m.userId === me.id ? me.name : m.name, color: m.userId === me.id ? me.color : m.color, emoji: m.userId === me.id ? me.emoji : m.emoji,
        })));
        setFamily({ people, combined: await familyStats(visible.map((m) => m.userId)) });
      } else setFamily(null);
    })().catch(() => {});
  }, [me.id, me.name, me.color, members, version]));

  const uniqueKm = mine?.uniqueKm ?? 0;
  const lv = level(uniqueKm);
  const got = Object.keys(unlockedAt).length;
  const unlockedIds = new Set(Object.keys(unlockedAt));
  const outingsDone = (useSavedOutings() ?? []).filter((o) => o.completedAt).length;
  const milestones = MILESTONES.map((id) => ACHIEVEMENTS.find((a) => a.id === id)!).filter(Boolean);
  const cols = width >= 400 ? 3 : 3;
  const cell = Math.floor((width - 32 - (cols - 1) * 10) / cols);
  const mixTotal = mix ? mix.adventure + mix.everyday + mix.work : 0;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
    <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
      <ScreenHeader eyebrow="Adventure Passport" title={me.name ? `${me.name}’s passport` : 'Your passport'} seed={5}
        right={<Pressable onPress={() => (router.canGoBack() ? router.back() : router.dismissTo('/journeys'))} accessibilityRole="button" accessibilityLabel="Back" hitSlop={10}
          style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.card, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="close" size={22} color={t.text} />
        </Pressable>}>
        <View style={{ marginTop: 16, backgroundColor: 'rgba(245,240,230,0.08)', borderWidth: 1, borderColor: 'rgba(245,240,230,0.16)', borderRadius: 20, padding: 16, gap: 12, overflow: 'hidden' }}>
          <Topo width={width - 40} height={170} seed={41} color="#ffffff" opacity={0.12} />
          <Row gap={12}>
            <Avatar mine color={me.color} size={52} />
            <View style={{ flex: 1 }}>
              <T style={{ color: t.headerText, fontFamily: 'Barlow_700Bold', fontSize: 22, lineHeight: 27 }}>Where you’ve been</T>
              <T style={{ color: t.headerMuted, fontSize: 12 }}>{lv.title} · level {lv.level}</T>
            </View>
          </Row>
          <Row gap={8} style={{ justifyContent: 'space-between' }}>
            {[
              { v: String(beenCount), l: beenCount === 1 ? 'place visited' : 'places visited' },
              { v: String(outingsDone), l: outingsDone === 1 ? 'outing done' : 'outings done' },
              { v: km(uniqueKm), l: 'new road' },
            ].map((x) => (
              <View key={x.l} style={{ flex: 1 }}>
                <T style={{ color: t.headerText, fontFamily: 'BarlowCondensed_700Bold', fontSize: 24 }}>{x.v}</T>
                <T style={{ color: t.headerMuted, fontSize: 12 }}>{x.l}</T>
              </View>
            ))}
          </Row>
        </View>
      </ScreenHeader>

      <View style={{ paddingHorizontal: 16 }}>
        <AdventuresEntry />
        <PinsEntry />
        <Card style={{ marginTop: 16, gap: 16 }}>
          {mine?.driveDays ? (
            <Row gap={12} style={{ alignItems: 'flex-start' }}>
              <BigStat value={km(mine.drivenKm)} label="driven in total" />
              <BigStat value={String(mine.driveDays)} label={mine.driveDays === 1 ? 'day of driving' : 'days of driving'} color={t.primary} />
              <BigStat value={mine.driveMs >= 60_000 ? fmtDuration(mine.driveMs) : '—'} label="behind the wheel" />
            </Row>
          ) : null}
          {mine?.since ? <T>{`Your first trip was ${fmtDate(mine.since, true)}. That’s ${daysWords(daysSince(mine.since))} of exploring so far.`}</T> : null}
          <Row gap={12} style={{ alignItems: 'flex-start' }}>
            <BigStat value={km(uniqueKm)} label="new road explored" color={t.primary} />
            <BigStat value={String(mine?.uniqueRoads ?? 0)} label="different roads" />
            <BigStat value={String(mine?.places ?? 0)} label="suburbs & towns" />
          </Row>
          <Row gap={12} style={{ alignItems: 'flex-start' }}>
            <BigStat value={String(mine?.journeys ?? 0)} label="journeys" />
            <BigStat value={km(mine?.unsealedKm ?? 0)} label="unsealed" />
          </Row>
          <T variant="small">New road counts once, however often you drive it.</T>
        </Card>

        {onFoot ? (
          <Section title="On foot">
            <Card style={{ gap: 10 }}>
              <Row gap={12} style={{ alignItems: 'flex-start' }}>
                <BigStat value={String(onFoot.n)} label={onFoot.n === 1 ? 'walk' : 'walks'} color={WALK_COLOR} />
                <BigStat value={km(onFoot.d / 1000)} label="walked" color={WALK_COLOR} />
                <BigStat value={onFoot.steps != null ? onFoot.steps.toLocaleString(deviceLocale()) : '—'} label="steps counted" />
              </Row>
              <T variant="small">Walks are kept apart from driving: they don’t colour roads or count towards driving stamps. Steps only show when your phone counted them.</T>
            </Card>
          </Section>
        ) : null}

        <Section title="Stamps" right={<T variant="small">{got} of {ACHIEVEMENTS.length}</T>}>
          {(() => {
            const earned = milestones.filter((a) => unlockedAt[a.id]);
            const next = [...ACHIEVEMENTS].filter((a) => !unlockedAt[a.id]).map((a) => ({ a, p: snap ? a.progress(snap) : 0 })).sort((x, y) => y.p - x.p)[0];
            return (
              <Card style={{ gap: 12 }}>
                {earned.length ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {earned.slice(0, 6).map((a, i) => {
                      const ps = patchOf(a.id);
                      return (
                        <Pressable key={a.id} onPress={() => setOpen(a)} accessibilityLabel={`${a.title}, collected ${fmtDate(unlockedAt[a.id])}`} style={{ width: Math.floor((width - 64 - (cols - 1) * 6) / cols), alignItems: 'center', gap: 4 }}>
                          <Stamp motif={ps.motif} palette={ps.palette} size={Math.min(64, cell - 30)} seed={i + 1} />
                          <T style={{ fontWeight: '700', fontSize: 12, lineHeight: 15, textAlign: 'center' }} numberOfLines={2}>{a.title}</T>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : <T variant="small">Stamps mark firsts: your first new road, first walk, first town. None yet.</T>}
                {next ? (
                  <Pressable onPress={() => setOpen(next.a)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: earned.length ? 10 : 0, borderTopWidth: earned.length ? 1 : 0, borderTopColor: t.border }}>
                    <Stamp motif={patchOf(next.a.id).motif} size={44} locked progress={next.p} />
                    <View style={{ flex: 1 }}>
                      <T variant="label">Next</T>
                      <T style={{ fontWeight: '700' }} numberOfLines={1}>{next.a.title}</T>
                      <T variant="small" numberOfLines={2}>{progressText(next.a, snap, kmShort) ?? next.a.description}</T>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={t.muted} />
                  </Pressable>
                ) : null}
              </Card>
            );
          })()}
        </Section>

        <Section title="Your trip mix" right={<Pressable onPress={() => router.push('/insights')} hitSlop={8}><T variant="small" color={t.primary} style={{ fontWeight: '700' }}>More insights ›</T></Pressable>}>
          <Card style={{ gap: 12 }}>
            {mix && mixTotal > 0 ? (
              <>
                <View style={{ flexDirection: 'row', height: 14, borderRadius: 7, overflow: 'hidden', backgroundColor: t.cardAlt, gap: 2 }}>
                  {PURPOSE_ORDER.map((k) => mix[k] > 0 ? <View key={k} style={{ flex: mix[k], backgroundColor: PURPOSES[k].color }} /> : null)}
                </View>
                <Row gap={8} style={{ justifyContent: 'space-between' }}>
                  {purposesShown((k) => mix[k] > 0).map((k) => (
                    <View key={k} style={{ flex: 1 }}>
                      <Row gap={6}><View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: PURPOSES[k].color }} /><T variant="small" style={{ fontWeight: '700' }}>{PURPOSES[k].label}</T></Row>
                      <T style={{ fontFamily: 'Barlow_700Bold', fontSize: 18 }}>{Math.round((mix[k] / mixTotal) * 100)}%</T>
                      <T variant="small">{km(mix[k] / 1000)}</T>
                    </View>
                  ))}
                </Row>
                <T variant="small">Untagged trips are counted by their suggested purpose. Tag trips in Journeys.</T>
              </>
            ) : <T variant="small">Once you’ve recorded a few trips, you’ll see how much of your driving is adventure and how much is everyday.</T>}
          </Card>
        </Section>

        <Section title="All stamps">
          <Button title={allPatches ? 'Hide stamps' : `See all stamps · ${got} collected`} icon={allPatches ? 'chevron-up' : 'chevron-down'} kind="ghost" size="sm" onPress={() => setAllPatches(!allPatches)} />
          {allPatches ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {[...ACHIEVEMENTS].sort((a, b) => Number(!!unlockedAt[b.id]) - Number(!!unlockedAt[a.id])).map((a) => {
              const ps = patchOf(a.id);
              const done = !!unlockedAt[a.id];
              const prog = snap ? a.progress(snap) : 0;
              return (
                <Pressable key={a.id} onPress={() => setOpen(a)} accessibilityLabel={`${a.title}. ${done ? 'Collected' : 'Not yet collected'}`}
                  style={({ pressed }) => [{ width: cell, alignItems: 'center', paddingVertical: 12, paddingHorizontal: 4, borderRadius: radius.md, backgroundColor: done ? t.card : 'transparent', gap: 6 }, pressed && { opacity: 0.7 }]}>
                  <Stamp motif={ps.motif} palette={ps.palette} size={Math.min(80, cell - 20)} locked={!done} progress={prog} seed={a.id.length} />
                  <T style={{ fontWeight: '800', fontSize: 13, lineHeight: 16, textAlign: 'center', color: done ? t.text : t.muted }} numberOfLines={2}>{a.title}</T>
                  <T variant="small" style={{ fontSize: 11, lineHeight: 14, textAlign: 'center' }} numberOfLines={1}>{done ? fmtDate(unlockedAt[a.id]) : progressText(a, snap, kmShort) ?? 'Not yet'}</T>
                </Pressable>
              );
            })}
          </View> : null}
          <T variant="small" style={{ marginTop: 6 }}>Stamps are a record of firsts, never a ranking. Everyone gets the same ones, members or not.</T>
        </Section>

      </View>

      <View style={{ paddingHorizontal: 16 }}>
      <AreaCard />

      {family ? (
        <Section title="Family">
          <Card style={{ gap: 12 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <View>
                <T variant="serifNum">{km(family.combined.uniqueKm)}</T>
                <T variant="small">explored together · {family.combined.uniqueRoads} roads</T>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <T variant="serifNum">{family.combined.sharedRoads}</T>
                <T variant="small">roads you share</T>
              </View>
            </Row>
            {family.people.sort((a, b) => b.uniqueKm - a.uniqueKm).map((p) => (
              <View key={p.userId} style={{ gap: 6 }}>
                <Row>
                  <Avatar mine={p.userId === me.id} emoji={p.emoji} name={p.name} color={p.color} size={32} />
                  <T style={{ flex: 1, fontWeight: '600' }}>{p.name}</T>
                  <T variant="small">{km(p.uniqueKm)} · {p.uniqueRoads} roads</T>
                </Row>
                <Progress value={family.combined.uniqueKm ? p.uniqueKm / family.combined.uniqueKm : 0} color={p.color} />
              </View>
            ))}
          </Card>
        </Section>
      ) : null}
      </View>
    </ScrollView>
    <StatusShield />
    <FooterShield />
    <PatchDetail a={open} snap={snap} unlockedAt={open ? unlockedAt[open.id] : undefined} onClose={() => setOpen(null)} />
    </View>
  );
}

function PatchDetail({ a, snap, unlockedAt, onClose }: { a: Achievement | null; snap: StatsSnapshot | null; unlockedAt?: number; onClose: () => void }) {
  const t = useTheme();
  if (!a) return null;
  const ps = patchOf(a.id);
  const prog = snap ? a.progress(snap) : 0;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable accessible={false} onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <Pressable accessible={false} style={{ backgroundColor: t.card, borderRadius: 28, padding: 24, alignItems: 'center', gap: 10, width: '100%', maxWidth: 380 }}>
          <Stamp motif={ps.motif} palette={ps.palette} size={170} locked={!unlockedAt} progress={prog} seed={3} />
          <T variant="eyebrow" color={unlockedAt ? t.accent : t.muted}>{unlockedAt ? `Collected ${fmtDate(unlockedAt)}` : `${Math.round(prog * 100)}% of the way`}</T>
          <T variant="display" center>{a.title}</T>
          <T center>{a.description}</T>
          {progressText(a, snap, kmShort) ? <T variant="small" center>{progressText(a, snap, kmShort)}</T> : null}
          {!unlockedAt ? <View style={{ alignSelf: 'stretch', marginTop: 4 }}><Progress value={prog} color={t.accent} /></View> : null}
          {!unlockedAt ? <T variant="small" center style={{ marginTop: 4 }}>Tip: {ps.hint}</T> : null}
          <Button title="Close" kind="secondary" onPress={onClose} style={{ alignSelf: 'stretch', marginTop: 8 }} />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** Exploration percentage for a suburb, town, council, region or state. */
function AreaCard() {
  const t = useTheme();
  const me = useApp((s) => s.me);
  const members = useApp((s) => s.members);
  const viewMode = useApp((s) => s.viewMode);
  const [area, setArea] = useState<Area | null>(null);
  const [result, setResult] = useState<{ exploredKm: number; totalKm: number | null; percent: number | null } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [options, setOptions] = useState<Area[]>([]);
  const [who, setWho] = useState<'me' | 'family'>('me');

  /** the newest thing asked for; a slower, older measurement is dropped */
  const turn = useRef(0);
  const measure = async (a: Area, w = who) => {
    const my = ++turn.current;
    looking.current?.abort();
    setArea(a);
    setOptions([]);
    setAsked(null);
    setResult(null);
    setBusy('Measuring roads in ' + a.name + '… (large areas can take a minute)');
    try {
      const ids = w === 'me' ? [me.id] : usersForView({ kind: 'family' }, me.id, members);
      const r = await areaExploration(a, ids);
      if (my === turn.current) setResult(r);
    } catch {
      if (my === turn.current) setResult(null);
    } finally {
      if (my === turn.current) setBusy(null);
    }
  };

  const [asked, setAsked] = useState<{ note: string | null; offline?: boolean; spellings: string[] } | null>(null);
  const looking = useRef<AbortController | null>(null);
  useEffect(() => () => looking.current?.abort(), []);
  /** only from the search key or a button: these areas come from a service that mustn't be asked as someone types */
  const findAreas = async (text: string) => {
    looking.current?.abort(); // an older answer never lands on a newer question
    if (text.trim().length < 2) return;
    turn.current++;
    const c = (looking.current = new AbortController());
    setBusy('Searching…'); setAsked(null); setOptions([]);
    try {
      const { list, sure, spellings } = await lookUpAreas(text, c.signal);
      if (c.signal.aborted) return;
      setOptions(list);
      setAsked({ spellings, note: !list.length ? `No area found for “${text.trim()}”. Check the spelling, or add the state or country.` : sure ? null : `Nothing called exactly “${text.trim()}”. Is it one of these?` });
    } catch {
      if (c.signal.aborted) return;
      setAsked({ note: 'Can’t reach the map search. Check your connection and try again.', offline: true, spellings: [] });
    }
    setBusy(null);
  };
  // while typing, only names already on the phone: pressing one is what asks the service
  const typed = (text: string) => { looking.current?.abort(); if (busy === 'Searching…') setBusy(null); setQ(text); setOptions([]); setAsked(text.trim().length < 2 ? null : { note: null, spellings: namesLike(text) }); };

  const quick = async (label: string, fn: () => Promise<Area | null>) => {
    const my = ++turn.current;
    looking.current?.abort();
    setBusy(`Finding ${label}…`);
    try {
      const a = await fn();
      if (my !== turn.current) return; // something else was asked for meanwhile
      if (a) await measure(a);
      else setBusy(null);
    } catch {
      if (my === turn.current) setBusy(null);
    }
  };

  return (
    <Section title="Area exploration">
      <Card style={{ gap: 12 }}>
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          <Chip label="Where I am" icon="locate" onPress={() => quick('your suburb', async () => { const h = await getHere(); return h ? areaAt(h, 14) : null; })} />
          <Chip label="My council area" icon="business" onPress={() => quick('your council area', async () => { const h = await getHere(); return h ? areaAt(h, 10) : null; })} />
          <Chip label="My state" icon="flag" onPress={() => quick('your state', async () => {
            const h = await getHere();
            const r = h ? await nearbyPlace(h) : null;
            if (!r?.state) return null;
            return (await searchAreas([r.state, r.country].filter(Boolean).join(', '), { pressed: true }))[0] ?? null;
          })} />
        </Row>
        <Input value={q} onChangeText={typed} placeholder="Search a suburb, town, region or state" accessibilityLabel="Search a suburb, town, region or state" autoCorrect={false} spellCheck={false} autoComplete="off" returnKeyType="search"
          onSubmitEditing={() => findAreas(q)} />
        <SearchHelp note={asked?.note ?? null} offline={asked?.offline} spellings={asked?.spellings ?? []} onRetry={() => findAreas(q)} onSpelling={(x) => { setQ(x); findAreas(x); }} />
        {options.map((o) => (
          <Pressable key={o.relationId} onPress={() => measure(o)} style={{ paddingVertical: 6 }}>
            <T style={{ fontWeight: '600' }}>{o.name}</T>
            <T variant="small">{o.detail}</T>
          </Pressable>
        ))}
        {members.length > 1 ? (
          <Row gap={8}>
            <Chip label="Just me" selected={who === 'me'} onPress={() => { setWho('me'); if (area) measure(area, 'me'); }} />
            <Chip label="Whole family" icon="people" selected={who === 'family'} onPress={() => { setWho('family'); if (area) measure(area, 'family'); }} />
          </Row>
        ) : null}
        {busy ? <Row><ActivityIndicator color={t.primary} /><T variant="small" style={{ flex: 1 }}>{busy}</T></Row> : null}
        {area && result ? (
          <View style={{ gap: 8 }}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
              <View style={{ flex: 1 }}>
                <T variant="h2">{area.name}</T>
                <T variant="small">{km(result.exploredKm)}{result.totalKm ? ` of ${km(result.totalKm)} of public roads` : ' explored'}</T>
              </View>
              <T variant="hero" color={t.primary}>{result.percent != null ? `${result.percent < 10 ? result.percent.toFixed(1) : Math.round(result.percent)}%` : '–'}</T>
            </Row>
            <Progress value={(result.percent ?? 0) / 100} height={10} />
            {result.totalKm == null ? <T variant="small">Total road length unavailable right now (needs reception). Try again later.</T> : null}
          </View>
        ) : null}
      </Card>
    </Section>
  );
}

function AdventuresEntry() {
  const t = useTheme();
  const list = useChallenges();
  const active = (list ?? []).filter((c) => !c.completed_at && !c.ended && !(c.ends_at && c.ends_at < Date.now()));
  const stamps = (list ?? []).filter((c) => c.completed_at).length;
  const outings = (useSavedOutings() ?? []).filter((o) => o.completedAt).length;
  const first = active.find((c) => c.kind !== 'family');
  return (
    <Pressable onPress={() => router.push('/adventures')} accessibilityRole="button" accessibilityLabel="Adventures"
      style={({ pressed }) => [{ marginTop: 16, backgroundColor: t.card, borderRadius: radius.lg, padding: 14, flexDirection: 'row', gap: 12, alignItems: 'center',
        borderWidth: 1, borderColor: t.border }, pressed && { opacity: 0.85 }]}>
      <Stamp motif={first?.spec.motif ?? 'signpost'} palette={first?.spec.palette ?? 'meadow'} size={52} seed={2} />
      <View style={{ flex: 1 }}>
        <T style={{ fontWeight: '800' }}>{first ? first.spec.title : 'Adventures'}</T>
        <T variant="small">{first ? `${Math.round(challengeProgress(first.spec, first.activity) * 100)}% done${active.length > 1 ? ` · ${active.length - 1} more going` : ''}`
          : 'Pick a starter adventure: small missions that fill in as you explore.'}{stamps ? ` · ${stamps} stamp${stamps === 1 ? '' : 's'}` : ''}{outings ? ` · ${outings} outing${outings === 1 ? '' : 's'} done` : ''}</T>
      </View>
      <Ionicons name="chevron-forward" size={20} color={t.muted} />
    </Pressable>
  );
}

/**
 * My Pins in the passport: places you want to go and how many of them you've been to since, so the
 * passport, the boards and the map read as one story (want to go → went). Opens My Pins.
 */
function PinsEntry() {
  const t = useTheme();
  const s = usePins();
  if (!s.ready) return null;
  const visited = s.pins.filter((p) => p.visitedAt).length;
  const latest = [...s.pins].sort((a, b) => b.createdAt - a.createdAt).slice(0, 3);
  return (
    <Pressable onPress={() => router.dismissTo('/boards')} accessibilityRole="button" accessibilityLabel={`My Pins: ${s.pins.length} places to go, ${visited} visited`}
      style={({ pressed }) => [{ marginTop: 12, backgroundColor: t.card, borderRadius: radius.lg, padding: 14, flexDirection: 'row', gap: 12, alignItems: 'center',
        borderWidth: 1, borderColor: t.border }, pressed && { opacity: 0.85 }]}>
      {latest.length ? (
        <View style={{ width: 52, height: 52 }}>
          {latest.map((p, i) => (
            <View key={p.id} style={{ position: 'absolute', left: i * 6, top: i * 6, borderRadius: 10, overflow: 'hidden', borderWidth: 2, borderColor: t.card }}>
              <PinThumb pin={p} size={40} />
            </View>
          ))}
        </View>
      ) : (
        <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: t.primary + '1A', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="bookmarks-outline" size={24} color={t.primary} />
        </View>
      )}
      <View style={{ flex: 1 }}>
        <T variant="eyebrow">My Pins</T>
        <T style={{ fontWeight: '800' }}>{s.pins.length ? `${s.pins.length} place${s.pins.length === 1 ? '' : 's'} to go · ${visited} visited` : 'Places you want to go'}</T>
        <T variant="small">{s.pins.length ? `On ${s.boards.length} board${s.boards.length === 1 ? '' : 's'}. Mark a pin visited when you’ve been.` : `Pin places from Discover${SHOW.community ? ', the Feed' : ''} or a link, then plan an outing from a board.`}</T>
      </View>
      <Ionicons name="chevron-forward" size={20} color={t.muted} />
    </Pressable>
  );
}
