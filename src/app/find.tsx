import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, View, useWindowDimensions } from 'react-native';
import { AreaMap } from '../components/AreaMap';
import { DurationScale, ScaleBar } from '../components/DurationScale';
import { PageScroll, PlainPage } from '../components/PlainPage';
import { EndSheet, PlanEndsPicker } from '../components/PlanEndsPicker';
import { FoundPicture, FoundTogether, Num } from '../components/FoundPictures';
import { BigRow, BigTitle, Button, Chip, Row, T, ToggleRow } from '../components/ui';
import { openSpot } from '../components/discover/OnePlace';
import { PlaceRow } from '../components/discover/PlaceRow';
import { LonLat, haversine } from '../core/geo';
import { DEFAULT_BUDGET, Outing, fmtDuration } from '../core/outings';
import { placeLabel } from '../core/places';
import { FIRST_KM, KM_STEPS } from '../core/somewhere';
import { SCENIC_DRIVES } from '../data/scenicDrives';
import { useDriverLocked } from '../hooks/useDriverLocked';
import type { Spot } from '../services/discoverMap';
import { getHere, lastKnownPlace, noLocationReason } from '../services/exploreActions';
import { Answer, Found, WANTS, Wish, findSomewhere, lookedWords, nothingWords, reachOf, wayFor } from '../services/findSomewhere';
import { openDirections } from '../services/navigation';
import { rememberPlans } from '../services/outings';
import { directionsTo } from '../services/placeActions';
import { onForget } from '../state/forget';
import { mapState } from '../state/mapState';
import { fmtKm, radius, useTheme } from '../theme';

const FRESH: Wish = { minutes: DEFAULT_BUDGET, start: null, finish: null, area: null, wants: [], newOnly: true };
/** what they chose last, while the app is open. Not written down: a start from last week is no use today */
let kept = FRESH;
onForget(() => { kept = FRESH; });
const FEW = 6, AFTER = 3;

/** The one page for finding somewhere to go: how long, from where to where, whereabouts, what, and roads they haven't been on. All of it in plain sight. */
export default function Find() {
  const t = useTheme(), { width, height } = useWindowDimensions(), w = width - 40, locked = useDriverLocked();
  const [wish, setWish] = useState(kept), [here, setHere] = useState<LonLat | null>(() => mapState.userPos);
  const [busy, setBusy] = useState(false), [answer, setAnswer] = useState<Answer | null>(null), [trouble, setTrouble] = useState<string | null>(null), [from, setFrom] = useState(0), seen = useRef(0), [cut, setCut] = useState(false), [bad, setBad] = useState<string[]>([]);
  const [pointing, setPointing] = useState<'start' | 'finish' | null>(null), [searching, setSearching] = useState(false), [onMap, setOnMap] = useState(false), touched = useRef(false);
  seen.current = from;
  const page = useRef<PageScroll>(null), at = useRef({ map: 0, found: 0 }), job = useRef<AbortController | null>(null), come = useRef(false), tops = useRef<[number, number][]>([]), blocks = useRef([0, 0]);
  const rows = useMemo(() => (answer?.found ?? []).slice(from, from + FEW), [answer, from]);

  // leaving it, for one of them too, stops the looking. What was found stays
  useFocusEffect(useCallback(() => () => { if (!job.current) return; job.current.abort(); job.current = null; setBusy(false); setCut(true); setAnswer((a) => (a?.looking ? { ...a, looking: false } : a)); }, []));
  useEffect(() => {
    let live = true;
    if (!mapState.userPos) lastKnownPlace().then((p) => { if (live && p) setHere((h) => h ?? p); }).catch(() => {});
    getHere({ ask: false }).then((p) => { if (live && p) setHere((h) => (h && haversine(h, p) < 300 ? h : p)); }).catch(() => {});
    return () => { live = false; };
  }, []);

  /** Anything changed: what was found was for something else. */
  const change = (w: Partial<Wish>): Wish => { const next = { ...wish, ...w }; kept = next; setWish(next); job.current?.abort(); setBusy(false); setAnswer(null); setTrouble(null); return next; };
  const find = async (ask: Wish) => {
    job.current?.abort();
    const mine = (job.current = new AbortController());
    setBusy(true); setTrouble(null); setAnswer(null); setFrom(0); setCut(false); come.current = true;
    try {
      let from = here;
      if (!ask.start && !from) { from = await getHere().catch(() => null); if (from) setHere(from); }
      if (mine.signal.aborted) return;
      if (!ask.start && !from) { setTrouble(`${await noLocationReason()} Or choose where you start.`); return; }
      // what is known at once is held back a moment, so the page doesn't change under a finger as soon as it is there
      const wait = new Promise((ok) => setTimeout(ok, 2500)); let soon: Answer | null = null;
      wait.then(() => { if (soon && !mine.signal.aborted && job.current === mine) show(soon); });
      const a = await findSomewhere(ask, from, mine.signal, (part) => { if (soon || part.looked) { soon = null; show(part); } else soon = part; });
      if (mine.signal.aborted) return;
      soon = null;
      if (a) show(a);
    } catch { if (!mine.signal.aborted) setTrouble('That didn’t work just now. Please try again.'); }
    finally { if (job.current === mine) { job.current = null; setBusy(false); } }
  };
  /** More was found: the ones they can see stay where they are, and the new ones come after them. */
  const show = (a: Answer) => setAnswer((was) => {
    const old = (was?.found ?? []).slice(0, seen.current + FEW).map((f) => a.found.find((x) => x.spot.id === f.spot.id)).filter((x): x is Found => !!x);
    return { ...a, found: [...old, ...a.found.filter((f) => !old.includes(f))] };
  });
  const again = (w: Partial<Wish>) => find(change(w));

  const start = wish.start?.lonlat ?? here, finish = wish.finish?.lonlat ?? null;
  const reach = useMemo(() => (start ? reachOf({ minutes: wish.minutes, start, finish: finish ?? start, area: null }) : null), [start, finish, wish.minutes]);
  const tap = (p: LonLat) => {
    if (pointing) { change({ [pointing]: { lonlat: p, name: 'The point on the map', kind: 'map' } }); setPointing(null); } else change({ area: { center: p, km: wish.area?.km ?? FIRST_KM } });
  };
  const lost = useCallback((id: string) => setBad((b) => (b.includes(id) ? b : [...b, id])), []);
  if (locked) return <PlainPage title="Eyes on the road"><T style={{ fontSize: 17, lineHeight: 24 }}>Have a look once you’re parked.</T></PlainPage>;

  const openPlan = (o: Outing, a: Answer) => { rememberPlans(a.ask.start, [o]); router.push({ pathname: '/outing', params: { plan: o.id } }); };
  const open = (f: Found, a: Answer) => (f.spot.place!.route && !SCENIC_DRIVES.some((d) => d.id === f.spot.id) ? openPlan(f.outing, a) : openSpot(f.spot));
  const drawn = (l: Found[], first: number) => <View style={{ marginHorizontal: -16 }}>{l.map((f, i) => <View key={f.spot.id} onLayout={(e) => { tops.current[first + i] = [first, e.nativeEvent.layout.y]; }}><PlaceRow s={bad.includes(f.spot.id) ? { ...f.spot, photo: null } : f.spot} width={w} onFailed={lost} onOpen={() => open(f, answer!)} onGo={() => goThere(f, answer!)} picture={<FoundPicture s={f.spot} been={f.been} />} note={f.note} n={<Num n={first + i + 1} />} /></View>)}</View>;
  const none = answer && !answer.found.length ? nothingWords(answer) : null, far = !answer || answer.looking ? null : cut ? 'We stopped looking for dirt roads when you left the page. Press Find somewhere to look for the rest.' : lookedWords(answer), dirt = rows.some((f) => f.spot.place?.route?.sealed === false);
  const km = Math.max(0, KM_STEPS.indexOf(wish.area?.km ?? FIRST_KM)), said = (k: number) => fmtKm(k * 1000, 0);
  // an iPhone's page would scroll under a finger that is moving the map (Android's map says so itself). Every touch settles it anew
  const settle = (yes: boolean) => setOnMap(yes), hands = Platform.OS === 'ios' ? { onTouchStart: () => { settle(touched.current); touched.current = false; }, onTouchEnd: () => settle(false), onTouchCancel: () => settle(false) } : {};
  const jump = (i: number) => { const [b, y] = tops.current[i] ?? [0, 0]; page.current?.to(at.current.found + blocks.current[b ? 1 : 0] + y); };
  const head = (words: string) => <T header style={{ fontFamily: 'Barlow_700Bold', fontSize: 22, lineHeight: 28, marginTop: 26, marginBottom: 10 }}>{words}</T>;
  return (
    <PlainPage title="Somewhere to go" scroll={page} hold={onMap} home="/discoveries"><View {...hands}>
      <DurationScale value={wish.minutes} onChange={(minutes) => change({ minutes })} small={finish ? 'start to finish, stops included' : undefined} />

      {head('From and to')}
      <PlanEndsPicker ends={wish} onChange={(e) => change({ start: e.start ?? null, finish: e.finish ?? null })} here={here} budget={wish.minutes} onMap={(which) => { setPointing(which); page.current?.to(at.current.map); }} />

      <View onLayout={(e) => { at.current.map = e.nativeEvent.layout.y; }}>
        {head(pointing === 'start' ? 'Tap where you start' : pointing === 'finish' ? 'Tap where you finish' : 'Whereabouts?')}
        <T style={{ marginBottom: 10 }}>{pointing ? 'Move the map until you can see it.' : wish.area ? `${wish.area.name ? `Around ${wish.area.name}. ` : ''}Only inside the circle.` : 'Tap the map to pin an area, or leave it and go as far as your time allows.'}</T>
        <View style={{ borderRadius: radius.photo, overflow: 'hidden', borderWidth: pointing ? 4 : 0, borderColor: t.primary }} onTouchStart={() => { touched.current = true; }}>
          <AreaMap start={start} finish={finish} area={wish.area} reach={reach} width={w} height={Math.round(Math.min(height * 0.42, w * 0.9))} onTap={tap} />
        </View>
        {wish.area ? <View style={{ marginTop: 14 }}>
          <ScaleBar id="area" at={km} count={KM_STEPS.length} onChange={(i) => change({ area: { ...wish.area!, km: KM_STEPS[i] } })} big={said(KM_STEPS[km])} small="out from your pin" label="How far out from your pin" said={said(KM_STEPS[km])} ticks={[0, 4, 8, KM_STEPS.length - 1].map((i) => ({ at: i, text: said(KM_STEPS[i]) }))} less="Less far out" more="Further out" />
        </View> : null}
        <Row style={{ flexWrap: 'wrap', marginTop: 12 }}>
          <Button title="Search for an area" icon="search" kind="secondary" onPress={() => setSearching(true)} />
          {pointing ? <Button title="Cancel" kind="ghost" onPress={() => setPointing(null)} /> : wish.area ? <Button title="Take the pin off" icon="close" kind="ghost" onPress={() => change({ area: null })} /> : null}
        </Row>
      </View>

      {head('What do you want to find?')}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {WANTS.map((x) => { const on = wish.wants.includes(x.id); return <Chip key={x.id} big label={x.title} selected={on} onPress={() => change({ wants: on ? wish.wants.filter((y) => y !== x.id) : [...wish.wants, x.id] })} />; })}
      </View>
      <View style={{ marginTop: 14 }}><ToggleRow title="Roads I haven’t been on" value={wish.newOnly} onChange={(newOnly) => change({ newOnly })} /></View>
      <Button testID="find-go" title="Find somewhere" icon="compass" kind="cta" size="lg" loading={busy} onPress={() => find(wish)} style={{ marginTop: 14 }} />

      <View accessibilityLiveRegion="polite" onLayout={(e) => { at.current.found = e.nativeEvent.layout.y; if (come.current && (answer || trouble)) { come.current = false; page.current?.to(at.current.found); } }} style={{ marginTop: 26, minHeight: answer || trouble ? height * 0.5 : 0 }}>
        {trouble ? <T style={{ fontSize: 17, lineHeight: 24 }}>{trouble}</T> : null}
        {answer?.looking || (busy && wish.wants.includes('dirt')) ? <Row style={{ alignItems: 'center', marginBottom: 14 }}><ActivityIndicator color={t.primary} /><T style={{ flex: 1, fontSize: 17, lineHeight: 24 }}>{answer?.found.length ? 'Still looking for more dirt roads' : 'Looking for dirt roads'}</T></Row> : null}
        {none && !answer!.looking ? <View testID="find-none" style={{ gap: 14 }}>
          <T style={{ fontSize: 17, lineHeight: 24 }}>{none.line}</T>
          {far ? <T>{far}</T> : null}
          {none.go ? <Button title={none.go} icon={answer!.next ? 'add-circle-outline' : 'pin-outline'} kind="secondary" size="lg" onPress={() => { const n = answer!.next, a = wish.area; if (n) again({ minutes: n.minutes, ...(a && n.km ? { area: { ...a, km: n.km } } : {}) }); else if (a) again({ start: { lonlat: a.center, name: a.name ?? 'Your pin', kind: 'map' } }); }} /> : null}
          {answer!.been ? <Button title="Show ones I’ve been to" kind="secondary" size="lg" onPress={() => again({ newOnly: false })} /> : null}
        </View> : null}
        {answer && rows.length ? <View testID="find-list">
          <View style={{ marginBottom: 14, gap: 6 }}>
            <BigTitle max={28} lines={2}>{answer.found.length >= 60 ? 'Plenty to choose from' : answer.found.length === 1 ? 'We found one' : `We found ${answer.found.length}`}</BigTitle>
            {dirt ? <T style={{ fontSize: 16, lineHeight: 21 }}>Dirt roads change with the weather. Check conditions first, and again after rain.</T> : null}
            {far ? <T color={t.muted} style={{ fontSize: 16, lineHeight: 21 }}>{far}</T> : null}
          </View>
          {rows.length > 1 ? <FoundTogether list={rows} start={answer.ask.start} finish={finish} width={w} onPick={jump} /> : null}
          <View onLayout={(e) => { blocks.current[0] = e.nativeEvent.layout.y; }}>{drawn(rows.slice(0, AFTER), 0)}</View>
          {answer.days.length ? <View style={{ marginBottom: 30 }}>
            <T header style={{ fontFamily: 'Barlow_700Bold', fontSize: 22, lineHeight: 28, marginBottom: 4 }}>With stops on the way</T>
            {answer.days.map((o) => <BigRow key={o.id} testID="find-day" icon="trail-sign-outline" title={o.stops.map((s) => placeLabel(s.place)).join(', ')} sub={`About ${fmtDuration(o.totalMin)} in all`} onPress={() => openPlan(o, answer)} />)}
          </View> : null}
          <View onLayout={(e) => { blocks.current[1] = e.nativeEvent.layout.y; }}>{drawn(rows.slice(AFTER), AFTER)}</View>
          {answer.found.length > FEW ? <Button testID="find-others" title="Show me different ones" icon="refresh" kind="secondary" size="lg" onPress={() => { setFrom((x) => (x + FEW < answer.found.length ? x + FEW : 0)); page.current?.to(at.current.found); }} /> : null}
          <T variant="small" style={{ marginTop: 14 }}>Times are estimates from distance, not a route. Check the way in your maps app before you set off.</T>
        </View> : null}
      </View>
      <EndSheet which={searching ? 'spot' : null} title="Whereabouts?" subtitle="A town or a place to look around" near={start} onClose={() => setSearching(false)} onPick={(e) => { setSearching(false); if (e) change({ area: { center: e.lonlat, km: wish.area?.km ?? FIRST_KM, name: e.name } }); }} />
    </View></PlainPage>
  );
}

/** The way there in their maps app. */
function goThere(f: Found, a: Answer) {
  const way = wayFor(f, a);
  if (way) openDirections(way.to, way); else directionsTo(f.spot.place!);
}
