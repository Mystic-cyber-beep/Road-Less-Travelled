import { PURPOSES, workSay } from '../../core/purpose';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, BackHandler, PanResponder, Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { BackButton } from '../../components/BackButton';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { newClips, useScreenReader } from '../../components/TripClip';
import { PosterTripMap } from '../../components/PosterTripMap';
import { StoryWords, wordsHeight } from '../../components/StoryWords';
import { TripMap, TripMapHandle, useReduceMotion } from '../../components/TripMap';
import { stopLasted } from '../../components/TripStops';
import { TripStopCard } from '../../components/TripStopCard';
import { TV_EDGE, TvControls, TvTitle } from '../../components/TripTv';
import { useStatusBar } from '../../components/brand';
import { useMapNight } from '../../services/mapStyle';
import { Sheet } from '../../components/PinButton';
import { BigRow, Button, IconButton, OnHeader, Row, SquareButton, T } from '../../components/ui';
import { PAPER } from '../../core/bigType';
import {
  Chapter, Item, MODE_INFO, Play, SPEEDS, START, Speed, Timeline, advance, arrives, centreFor, chapterFrom, ended, firstSpeed, followZoom, frameAt, goTo, howWords, itemAt, openStop, resume, seek, viewOf,
} from '../../core/tripStory';
import { facing, paceNow } from '../../core/calm';
import { ARRIVE, captionOf, pathOf, soFar, stepMs, tickOf, unsureAt, walkedThrough } from '../../core/chase';
import { clockAt, dayAt, dayLabel, zoneLabel } from '../../core/tripTime';
import { mediaWords } from '../../core/tripVideo';
import { holdAwake } from '../../services/keepAwake';
import { canMakeFilm } from '../../services/tripFilm';
import { useTimeline } from '../../services/longTrip';
import { usePoster, useTripPoster } from '../../services/posterMap';
import { MapLightChips } from '../../components/PosterPicker';
import { useTurning } from '../../services/turning';
import { luminance } from '../../core/posterMap';
import { darkAt, sunTurns } from '../../core/tripSun';
import { NOT_READY } from '../../components/NotReady';
import { controlsWait, replayOpens, useSaid } from '../../services/replayCheck';
import { TripStop, addToStop, isPhotosCard, storyFor, useStory } from '../../services/tripStories';
import { useApp } from '../../state/store';
import { usePanelTheme } from '../../components/nightPanels';
import { cardShadow, deviceLocale, fmtDuration, fmtKm, fmtShort, radius } from '../../theme';

/** What is on screen when nothing was recorded, said plainly. */
function gapWords(i: Extract<Item, { kind: 'gap' }>, workLeftOut: boolean): { title: string; text: string } {
  const long = i.ms != null && i.ms >= 60_000 ? fmtDuration(i.ms) : null;
  if (i.why === 'hand') return { title: `${i.leg.title || MODE_INFO[i.leg.mode].label}`, text: `${MODE_INFO[i.leg.mode].label}, entered by hand${long ? ` · ${long}` : ''}. No route was recorded, so none is drawn.` };
  if (i.why === 'thin' && i.leg.mode === 'walk') return { title: i.leg.title || 'A small walk', text: `${long ? `${long}, close` : 'Close'} in. Open it in Journeys to see it close up.` };
  if (i.why === 'thin') return { title: 'Too little to draw', text: `The phone recorded too few places to draw “${i.leg.title || MODE_INFO[i.leg.mode].label}”${i.leg.meters >= 50 ? ` (${fmtKm(i.leg.meters)})` : ''}. It is still in Journeys.` };
  if (i.why === 'between' && workLeftOut) return { title: 'On to the next one', text: `Nothing is shown between these two journeys${long ? ` (${long})` : ''}. ${workSay('Work is', 'Private journeys are')} left out.` };
  if (i.why === 'paused') return { title: 'Recording was paused', text: long ? `For ${long}. It carries on where recording started again.` : 'It carries on where recording started again.' };
  if (i.why === 'between') return { title: 'Not recorded', text: `Nothing was recorded between these two journeys${long ? ` (${long})` : ''}.` };
  return { title: 'Nothing recorded here', text: long ? `The phone has no record of ${long}. The line starts again where it picked up.` : 'The line starts again where the phone picked it up.' };
}

const STARTS = 1000;

/** Watch a trip again: the miniature travels the recorded lines and waits at each stop for you. Made for a phone, or a phone's screen on a TV. */
export default function PlayTrip() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [work, setWork] = useState(false);
  const { story, ready, failed, again } = useStory(id, work);
  const t = usePanelTheme();
  const fine = !!usePoster(); // the chase view plays a short walk step by step, and doesn't mistake laps of a garden for a stop
  const line = useTimeline(story, () => ({ stops: fine ? story!.stops.filter((s) => !walkedThrough(s, story!.legs)) : story!.stops, legs: !!story!.outing, fine, open: true }), [fine]), { is: tl } = line;
  // Never beside a journey being recorded: no map, no photos, no movement
  const recording = useApp((s) => !!s.recording);
  if (failed || line.failed) return <Quiet icon="refresh" title={NOT_READY.title} text={NOT_READY.text} action={{ title: 'Try again', icon: 'refresh', on: failed ? again : line.again }} />;
  if (!ready || (story && !tl)) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  if (recording) return <Quiet icon="radio-button-on" title="Your story will wait" text="A journey is being recorded. Watch the story after you finish it." />;
  if (!story || !tl) return <Quiet icon="film-outline" title={/^(journey|day):/.test(id) ? 'Nothing here to play' : 'This trip is no longer here'} text={/^(journey|day):/.test(id) ? 'It may have been deleted on this phone.' : 'It may have been deleted on this phone. Your journeys are still in Journeys.'} />;
  if (story.work && !story.legs.length) return <Quiet icon={workSay('briefcase-outline', 'lock-closed-outline')} title={workSay('Only work that day', 'Only private journeys')} text={workSay('Work is left out unless you ask for it.', 'They’re left out unless you ask for them.')} action={{ title: workSay('Include work', 'Include them'), icon: workSay('briefcase-outline', 'lock-closed-outline'), on: () => setWork(true) }} />;
  if (story.outing && !tl.stops.length && !tl.items.some((i) => i.kind === 'move')) return <Quiet icon="film-outline" title="Too little to draw" text={`The phone recorded too few places to draw ${story.outing === 'day' ? 'that day' : 'this journey'}. It is still in Journeys, exactly as it was.`} />;
  if (!tl.items.length && !tl.stops.length) return <Quiet icon="film-outline" title="Nothing to play yet" text="Add a journey you recorded, or a flight you’ve taken, and it can be played here." />;
  return <Player id={id} tl={tl} name={story.board.name} demo={!!story.demo} outing={story.outing} work={story.work} onWork={setWork} />;
}

function Quiet({ icon, title, text, action }: { icon: any; title: string; text: string; action?: { title: string; icon: any; on: () => void } }) {
  const t = usePanelTheme();
  return (
    <View style={{ flex: 1, backgroundColor: t.bg, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 12 }}>
      <Ionicons name={icon} size={44} color={t.primary} />
      <T variant="display" center>{title}</T>
      <T center>{text}</T>
      {action ? <Button title={action.title} icon={action.icon} onPress={action.on} /> : null}
      <Button title="Back" kind="secondary" icon="arrow-back" onPress={() => router.back()} />
    </View>
  );
}

function Player({ id, tl, name, demo, outing, work, onWork }: { id: string; tl: Timeline; name: string; demo: boolean; outing?: 'journey' | 'day'; work?: { count: number; shown: boolean }; onWork: (on: boolean) => void }) {
  const t = usePanelTheme();
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const wide = width > height, nav = useNavigation(), still = useReduceMotion();
  const [s, setS] = useState<Play>(START);
  // by day on the daytime map, from six in the evening on the lit one; a trip that runs into the evening turns from one to the other there
  const turns = useMemo(() => sunTurns(tl), [tl]), light = useTripPoster(darkAt(turns, s.pos)), { shown: poster, veil, veilColor } = useTurning(light.now, still), turnsTo = turns.length > 1 ? (poster === light.now ? light.other : light.now) : null;
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<Speed>(() => firstSpeed(tl));
  const [full, setFull] = useState(false);
  const [bare, setBare] = useState(false); // full screen, playing, controls away until the screen is touched
  const [tv, setTv] = useState(false), [fresh, setFresh] = useState(true), [tvH, setTvH] = useState(0); // TV view: big words, no buttons while it plays
  const clips = useRef(newClips()).current, reader = useScreenReader(), alone = full || tv;
  const [list, setList] = useState(false), [more, setMore] = useState(false);
  const [wait, setWait] = useState(false), [adding, setAdding] = useState(false); // `wait`: they came to this stop on purpose, so it doesn't go on by itself
  const [touch, setTouch] = useState(0), [finger, setFinger] = useState(false); // the last touch anywhere, so the controls never leave from under a finger or straight after one
  const everydayNight = useMapNight(), overMap = (poster ? luminance(poster.look.skyText) > 0.4 : everydayNight) ? 'light' : 'dark', theme = t.dark ? 'light' : 'dark';
  const black = tv && s.stop != null; // a stop in TV view is a picture on black
  useStatusBar(black ? 'light' : list ? theme : overMap, black ? 'light' : list ? theme : bare || tv ? overMap : 'light');
  const [follow, setFollow] = useState(true);
  const [panelH, setPanelH] = useState(200), [topW, setTopW] = useState(0);
  const map = useRef<TripMapHandle>(null);
  const practice = useSaid(); useEffect(replayOpens, []); // (practice builds only: services/replayCheck.ts)
  const over = ended(tl, s), index = tl.items.length ? itemAt(tl, s.pos) : 0, item = tl.items[index] as Item | undefined, f = frameAt(tl, s.pos);

  // the story changed under us (a stop was named, a photo added, Work brought in): stay at the same moment
  const was = useRef(tl);
  useEffect(() => {
    if (was.current === tl) return;
    const old = was.current; was.current = tl;
    setS((x) => {
      const mark = x.stop != null ? old.stops[x.stop] : null, i = mark ? tl.stops.findIndex((m) => m.stop.id === mark.stop.id || (m.stop.start != null && m.stop.start === mark.stop.start)) : -1;
      if (i >= 0) return openStop(tl, i);
      const t = old.items.length ? frameAt(old, x.pos)?.t : null, it = t == null ? null : tl.items.find((k) => k.kind === 'move' && k.start != null && k.end != null && t >= k.start && t <= k.end);
      if (it?.kind !== 'move') return seek(tl, Math.min(x.pos, tl.total));
      const n = it.pts.findIndex((q) => q.t != null && q.t >= t!);
      return { ...seek(tl, it.at + it.pts[Math.max(0, n)].o + 1) };
    });
  }, [tl]);

  // ——— the clock
  const on = playing && s.stop == null && !list && !more;
  useEffect(() => {
    if (!on) return;
    let last = Date.now();
    let wait = 0; // onto a road again after a gap: the view comes to it first
    const go = (x: Play, ms: number) => {
      if (!poster || still) return advance(tl, x, ms, speed);
      const next = advance(tl, x, (tl.items[itemAt(tl, x.pos)]?.kind === 'move' ? stepMs(ms, speed) : ms /* a gap has its own time */) * paceNow(tl, x, speed), speed), start = arrives(tl, x, next);
      if (start) wait = last + ARRIVE;
      return start ?? next;
    };
    const id = setInterval(() => { const now = Date.now(), ms = Math.min(1500, now - last); last = now; if (now >= wait) setS((x) => go(x, ms)); }, still ? 1000 : poster ? tickOf(speed) : 50); // the poster map glides between by itself
    return () => clearInterval(id);
  }, [on, speed, tl, still, !poster]);
  // it starts by itself once the map has had a moment to draw: they already pressed "Watch it again". Not where less movement is asked for
  const begun = useRef(false);
  useEffect(() => {
    let live = true;
    const id = setTimeout(() => AccessibilityInfo.isReduceMotionEnabled().then((less) => {
      if (!live || less || begun.current || !nav.isFocused() || AppState.currentState !== 'active') return;
      begun.current = true; setPlaying(true);
    }, () => {}), STARTS);
    return () => { live = false; clearTimeout(id); };
  }, []);
  useEffect(() => { if (over) setPlaying(false); }, [over]);
  useEffect(() => { const sub = AppState.addEventListener('change', (x) => { if (x !== 'active') setPlaying(false); }); return () => sub.remove(); }, []);

  // ——— where to look
  const side = wide && !tv ? topW + 12 : 0; // sideways, the words sit on the left and the trip plays beside them
  const covered = tv ? 150 : insets.top + (wide ? 0 : 96), under = tv ? 0 : bare ? 0 : panelH; // what the words and the buttons cover
  const size = { width: width - side, height: Math.max(160, height - (bare ? 40 : panelH) - insets.top - (wide ? 0 : 96)) };
  const aim = useCallback((soft: boolean) => {
    if (!item || !follow) return;
    const jump = still || !soft, up = (under - covered) / 2;
    const look = (c: [number, number], z: number, ms: number) => map.current?.look(centreFor(c, z, up, side / 2), z, ms, jump);
    // the whole part first when it has no one place: a flight, or both ends of a gap
    const both = item.kind === 'flight' ? item.line : item.kind === 'gap' ? [item.from, item.to].filter((x) => !!x) : null;
    if (both) { const v = viewOf(both as [number, number][], size, 70, 13); if (v) look(v.center, v.zoom, 1200); return; }
    if (f?.p) look(f.p, followZoom(item, speed), 600);
  }, [item, follow, still, speed, f?.p?.[0], f?.p?.[1], size.width, size.height, panelH, bare, side, tv]);
  const aimRef = useRef(aim); aimRef.current = aim;
  useEffect(() => { const id = setTimeout(() => aimRef.current(false), 300); return () => clearTimeout(id); }, [index, follow, speed, wide, panelH, bare, side, tv]);
  useEffect(() => { if (!on || item?.kind !== 'move') return; const id = setInterval(() => aimRef.current(true), still ? 3000 : 500); return () => clearInterval(id); }, [on, index, still]);
  const jumpTo = (n: Play) => { setS(n); setTimeout(() => aimRef.current(false), 60); };

  // ——— full screen: sideways where the phone allows it, and nothing but the trip
  useEffect(() => { nav.setOptions({ orientation: Platform.OS === 'android' ? (alone ? 'landscape' : 'default') : undefined, navigationBarHidden: alone, statusBarHidden: alone } as object); }, [alone, nav]);
  // a finger whose lifting was never heard of (what it was on had gone) doesn't keep the controls for ever
  useEffect(() => { if (!finger) return; const id = setTimeout(() => setFinger(false), 15_000); return () => clearTimeout(id); }, [finger]);
  // while it plays there is only the trip: the controls go after a moment, and one touch brings them back
  const away = useRef(false); // they went, and were fetched back by a touch
  useEffect(() => { if (!on) { away.current = false; setBare(false); return; } if (bare) away.current = true; if (bare || finger) return;
    let live = true;
    // controls never disappear under a screen reader
    const id = setTimeout(() => AccessibilityInfo.isScreenReaderEnabled().then((sr) => { if (live && !sr) setBare(true); }, () => {}), controlsWait(!!touch && Date.now() - touch < 2000, away.current));
    return () => { live = false; clearTimeout(id); };
  }, [alone, on, bare, touch, finger]);
  // the phone's own Back leaves TV view first, not the whole player
  useEffect(() => { if (!tv) return; const sub = BackHandler.addEventListener('hardwareBackPress', () => { setTv(false); return true; }); return () => sub.remove(); }, [tv]);
  // the screen stays on only in TV view and only while it plays: five minutes at a stop, then the phone's own timeout is back
  const lit = tv && playing && !over && !list && !more;
  useEffect(() => (lit ? holdAwake(s.stop != null ? 5 * 60_000 : undefined) : undefined), [lit, s.stop]);
  useEffect(() => { if (on) setFresh(false); }, [on]);

  const lifted = () => { setFinger(false); setTouch(Date.now()); };
  const play = () => { begun.current = true; if (over) { jumpTo(START); setPlaying(true); } else setPlaying((x) => !x); };
  const go = (c: Chapter | null) => { if (c) { setWait(c.kind === 'stop'); jumpTo(goTo(tl, c)); } };
  const legOf = (c: Chapter) => tl.items.find((i) => i.leg.id === c.legId)?.leg;
  const carryOn = () => { setWait(false); setS(resume); setPlaying(true); };
  const stop = s.stop != null ? tl.stops[s.stop] : null;
  const dayNow = [...tl.chapters].reverse().find((c) => c.kind === 'day' && c.at <= s.pos + 1);
  const leg = item?.leg, info = leg ? MODE_INFO[leg.mode] : null;
  const days = tl.chapters.filter((c) => c.kind === 'day').length, dayName = outing && days < 2 ? '' : `${dayNow?.label ?? ''} · `;
  const oneDay = outing === 'day' && days < 2; // the day is already the title
  // a name and a day. The time of day only where it says something new: a day on its own, or a trip that crosses
  // into another time zone, which then says whose time it is
  const zones = useMemo(() => new Set(tl.items.flatMap((i) => [i.leg.startTz, i.leg.endTz])).size, [tl]);
  const clock = f?.t != null && (oneDay || tv || zones > 1) ? clockAt(f.t, f.tz) : '', theDay = oneDay ? '' : f?.t != null ? dayLabel(dayAt(f.t, f.tz), deviceLocale()) : dayNow ? dayLabel(dayNow.day!, deviceLocale()) : '';
  const when = f?.t != null || oneDay || dayNow ? `${oneDay ? '' : dayName}${[theDay, clock].filter(Boolean).join(' · ')}` || ' ' : '';
  const zone = f?.t != null && f.tz !== tl.items[0]?.leg.startTz ? zoneLabel(f.tz, f.t) : '';
  const note = item?.kind === 'gap' ? gapWords(item, !!work && !work.shown) : item?.kind === 'flight' ? { title: `${item.leg.flightNo ? `${item.leg.flightNo} · ` : ''}${item.leg.from?.name} to ${item.leg.to?.name}`, text: 'Illustration only: the curve joins the two airports. The flight itself wasn’t tracked.' }
    : item?.leg.source === 'restored' ? { title: 'From a backup', text: 'The route came back without its times, so the pace shown is even, not real.' } : null;
  const big = fontScale > 1.3;
  const sky = insets.top + (wide ? 62 : big ? 140 : 104); // never changes with the controls: giving the map another size is dear
  const words = poster ? (note && s.stop == null ? '' /* the panel says it, with what isn't known */ : captionOf(tl, s, item, speed, dayNow ?? null, days, '')) : '', inSky = poster ? poster.look.skyText : undefined;
  // on the poster map the part's name and how far it has gone stand under the map, not on it
  const moving = item?.kind === 'move' && item.pts.length > 1 ? item : null, into = moving ? s.pos - moving.at : 0, walked = moving ? soFar(tl, moving, into) : null, how = leg && info ? howWords(leg.mode, leg.role) : '';
  const oneLine = wide || height < 700, title = (over ? '' : words) || leg?.title || how, strip = poster && !tv ? wordsHeight(oneLine, fontScale) : 0;
  const low = strip + (wide && !tv && !bare ? 100 : 0); // sideways there is little height: the map ends at the buttons, or whoever is travelling is behind them
  const told = poster && !note ? <StoryWords title={title === name && how ? how : title} under={how} walked={walked} whole={!!moving && into >= moving.len} unsure={moving ? unsureAt(pathOf(moving), into) : null} one={oneLine} fontScale={fontScale} color={t.headerText} /> : null;
  // something the person adds goes to the trip, or else to the journey it happened on
  const edit = (p: Record<string, string>, journeyId = leg?.journeyId, pathname: '/trip/stop' | '/trip/part' = '/trip/stop') => { const to = storyFor(id, outing, journeyId); if (!to) return; setPlaying(false); router.push({ pathname, params: { trip: to, ...p } }); };
  // photos for a stop, picked without leaving it: paused, and still at this very stop afterwards
  const own = stop && !demo && !isPhotosCard(stop.stop) ? storyFor(id, outing, stop.stop.journeyId) : null;
  const add = async () => { setPlaying(false); setAdding(true); try { await addToStop(own!, stop!.stop as TripStop); } finally { setAdding(false); } };
  const hereIs = !demo && !on && !over && s.stop == null && s.pos > 0 && item?.kind === 'move' && f?.t != null && !!f.p && !!leg?.journeyId;

  const back = () => go(chapterFrom(tl, s, -1) ?? { kind: 'day', at: 0, label: '' }), next = () => go(chapterFrom(tl, s, 1));
  const toTv = () => { setFull(false); setFresh(true); setFollow(true); setPlaying(false); setTv(true); };
  const playButton = (
    <Pressable onPress={play} accessibilityRole="button" accessibilityLabel={over ? 'Play again' : playing ? 'Pause' : 'Play'} style={({ pressed }) => ({ width: wide ? 64 : 76, height: wide ? 64 : 76, borderRadius: 38, backgroundColor: t.onBand, borderWidth: 3, borderColor: t.headerText, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1 })}>
      <Ionicons name={over ? 'refresh' : playing ? 'pause' : 'play'} size={wide ? 32 : 38} color={t.onBandText} style={!over && !playing ? { marginLeft: 4 } : undefined} />
    </Pressable>
  );
  const speedButton = (
    <Pressable onPress={() => { setTouch(Date.now()); setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]); }} accessibilityRole="button" accessibilityLabel={`Speed: ${speed} times real. Change`}
      style={({ pressed }) => ({ width: 72, minHeight: 60, borderRadius: 18, backgroundColor: PAPER.bg, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1 })}>
      <T cap={1.2} color={PAPER.ink} style={{ fontWeight: '800', fontSize: 21, lineHeight: 26 }}>{`${speed}×`}</T>
    </Pressable>
  );
  const moreButton = <SquareButton icon="ellipsis-horizontal" label="More" kind="paper" onPress={() => setMore(true)} />;
  const scrub = <Scrub tl={tl} pos={s.pos} onSeek={(p) => { setTouch(Date.now()); jumpTo(seek(tl, p)); }} />;
  /** Close "more" first, then do it. */
  const then = (f: () => void) => () => { setMore(false); f(); };
  const caption = (
    <Row gap={10} style={{ alignItems: 'center' }}>
      {info ? <Ionicons name={info.icon as any} size={22} color={t.headerText} /> : null}
      <View style={{ flex: 1 }}>
        <T cap={wide ? 1.2 : 1.5} style={{ fontWeight: '800' }} numberOfLines={2}>{note && !wide ? note.title : leg?.title || info?.label || name}</T>
        {wide && leg?.title && leg.title.length > 16 ? null : <T variant="small" cap={wide ? 1.2 : 1.5} color={t.headerText}>{note && !wide ? note.text : leg && info ? [howWords(leg.mode, leg.role), leg.work ? PURPOSES.work.label : ''].filter((x) => x && x !== leg.title).join(' · ') : ''}</T>}
      </View>
    </Row>
  );

  return (
    <View testID="replay-page" style={{ flex: 1, backgroundColor: t.bg }} onTouchStart={() => setFinger(true)} onTouchEnd={lifted} onTouchCancel={lifted}>
      {practice ? <View accessible accessibilityLabel={practice} pointerEvents="none" style={{ position: 'absolute', top: insets.top, left: 0, width: 60, height: 4, zIndex: 1 }} /> : null}
      {poster ? <PosterTripMap poster={poster} next={turnsTo} veil={veil} veilColor={veilColor} tl={tl} index={index} play={s} speed={speed} mode={leg?.mode ?? 'car'} on={on} still={still} follow={follow} sky={sky} bottom={low} under={Math.max(0, (bare && !told ? insets.bottom : tv ? tvH + 8 : panelH) - low)}
        onTouched={() => { if (follow) setFollow(false); }} onTap={() => setBare(false)} />
      : <TripMap ref={map} tl={tl} index={index} pos={s.pos} here={f?.p ? { p: f.p, heading: facing(item?.kind === 'move' && item.pts.length > 1 ? pathOf(item) : null, s.pos - (item?.at ?? 0), speed, f.heading), moving: f.moving && on } : null} mode={leg?.mode ?? 'car'} speed={speed} still={still} stopNow={s.stop} bottom={tv ? (bare ? 0 : tvH + 8) : bare ? 0 : wide ? panelH + 8 : panelH}
        onTouched={() => { if (follow) setFollow(false); }} onTap={() => setBare(false)} />}

      {tv && !stop ? (
        <TvTitle title={note ? note.title : leg?.title || info?.label || name} when={[when.trim() || (note ? '' : 'Time not recorded'), poster && walked != null && walked >= 1 ? walked < 1000 ? fmtShort(walked) : fmtKm(walked) : ''].filter(Boolean).join(' · ')} note={note?.text} demo={demo} top={Math.max(16, insets.top + 8)} left={Math.max(TV_EDGE, insets.left + 8)} maxWidth={wide ? Math.round(width * 0.62) : width - 2 * TV_EDGE} />
      ) : null}
      {tv && !stop && !bare ? <TvControls playing={playing} over={over} fresh={fresh && !playing} bottom={Math.max(16, insets.bottom + 8)} onPlay={play} onBack={back} onNext={next} onLeave={() => setTv(false)} onHeight={setTvH} /> : null}

      {/* top: where and when */}
      {tv ? null : <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + 8, left: insets.left + 12, right: insets.right + 12, gap: 8 }}>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start', alignSelf: 'flex-start', maxWidth: poster ? (wide ? '70%' : '82%') : wide ? 330 : '100%' }} onLayout={(e) => setTopW(Math.round(e.nativeEvent.layout.width))}>
          {bare && alone ? null : <View style={{ paddingVertical: 2 }}><BackButton over /></View>}
          <View accessible style={[{ flexShrink: 1, backgroundColor: poster ? undefined : t.overlay, borderRadius: 18, paddingHorizontal: poster ? 4 : 14, paddingVertical: poster ? 2 : 8, minHeight: 52, justifyContent: 'center' }, poster ? null : cardShadow(t)]}>
            {(bare && alone) || (big && demo) || (note && wide) ? null : <T cap={1.4} color={inSky} style={{ fontWeight: '800' }} numberOfLines={big || (poster && wide) ? 1 : 2}>{name}</T>}
            <T variant="small" cap={1.5} color={inSky ?? t.text}>{when.trim() ? when : when ? 'No time for this part' : 'Time not recorded'}</T>
            {zone && !(note && wide) && !(poster && wide) ? <T variant="small" cap={1.5} color={inSky}>{zone}</T> : null}
            {note && (wide || bare) && s.stop == null && !over ? <T variant="small" cap={1.3} color={inSky ?? t.text}><T variant="small" cap={1.3} color={inSky ?? t.text} style={{ fontWeight: '800' }}>{`${note.title}. `}</T>{note.text}</T> : null}
            {demo ? <T variant="small" cap={wide ? 1.1 : 1.5} color={inSky ?? t.accentText} style={{ fontWeight: '800' }}>Made up for testing. Not a real trip.</T> : null}
          </View>
        </View>
        {over && !bare && s.stop == null && canMakeFilm() ? <Button title="Save as a video" icon="film-outline" size="sm" kind="secondary" onPress={() => router.push({ pathname: '/trip/film', params: { id } })} style={{ alignSelf: 'flex-start' }} /> : null}
        {!follow ? <Button title={outing ? 'Follow along' : 'Follow the trip'} icon="navigate" size="sm" kind="secondary" onPress={() => setFollow(true)} style={{ alignSelf: 'flex-start' }} /> : null}
      </View>}
      {/* bottom: one button, the line, the speed; everything else behind "more" */}
      {(bare && !told) || tv ? null : (
        <OnHeader>
          <View onLayout={(e) => setPanelH(Math.round(e.nativeEvent.layout.height))}
            style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: t.header, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingLeft: insets.left + 20, paddingRight: insets.right + 20, paddingTop: 12, paddingBottom: insets.bottom + 12, gap: 6 }}>
            {told ?? (wide && note ? null : caption)}
            {bare ? null : wide ? <Row gap={14}>{playButton}<View style={{ flex: 1 }}>{scrub}</View>{speedButton}{moreButton}</Row>
              : <>{scrub}<Row style={{ justifyContent: 'space-between' }}>{speedButton}{playButton}<View style={{ width: 72, alignItems: 'flex-end' }}>{moreButton}</View></Row></>}
          </View>
        </OnHeader>
      )}
      <Sheet visible={more} onClose={() => setMore(false)} title={name}>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 10 }}>
          <Row gap={10} style={{ marginBottom: 6 }}>
            <Button title="Back a stop" icon="play-skip-back" kind="secondary" onPress={then(back)} style={{ flex: 1, paddingHorizontal: 8 }} />
            <Button title="Next stop" icon="play-skip-forward" kind="secondary" onPress={then(next)} style={{ flex: 1, paddingHorizontal: 8 }} />
          </Row>
          {tl.quick ? <T variant="small" style={{ marginBottom: 6 }}>Long open roads go by up to twice as fast as the speed you choose.</T> : null}
          <View style={{ paddingVertical: 8 }}><MapLightChips /></View>
          <BigRow icon="list" title={outing ? 'Journeys and stops' : 'Days and stops'} onPress={then(() => setList(true))} />
          <BigRow icon="tv-outline" title="TV view" sub="Big words, nothing else on the screen" onPress={then(toTv)} />
          <BigRow icon={full ? 'contract' : 'expand'} title={full ? 'Leave full screen' : 'Full screen'} onPress={then(() => setFull((x) => !x))} />
          {work ? <BigRow icon={workSay('briefcase-outline', 'lock-closed-outline')} title={work.shown ? workSay('Leave work out', 'Leave private journeys out') : workSay(`Include work (${work.count})`, `Include private journeys (${work.count})`)} onPress={then(() => onWork(!work.shown))} /> : null}
          {hereIs ? <BigRow icon="add" title="Add a stop here" onPress={then(() => edit({ at: String(Math.round(f!.t!)), lon: String(f!.p![0]), lat: String(f!.p![1]) }))} /> : null}
          {hereIs ? <BigRow icon="bus-outline" title="Bus, train or ferry here" onPress={then(() => edit({ journey: leg!.journeyId!, at: String(Math.round(f!.t!)) }, leg!.journeyId, '/trip/part'))} /> : null}
          {canMakeFilm() && !tv ? <BigRow icon="film-outline" title="Save as a video" onPress={then(() => { setPlaying(false); router.push({ pathname: '/trip/film', params: { id } }); })} /> : null}
        </ScrollView>
      </Sheet>

      {stop ? <TripStopCard stop={stop.stop} n={tl.stops.slice(0, s.stop! + 1).filter((x) => !isPhotosCard(x.stop)).length} of={tl.stops.filter((x) => !isPhotosCard(x.stop)).length} wide={wide} width={width} height={height - (wide ? 0 : insets.top)} onCarryOn={carryOn} auto={playing && !wait} adding={adding} onAdd={own ? add : undefined} onEdit={!own ? undefined : () => edit({ stop: stop.stop.id }, stop.stop.journeyId)} last={s.stop === tl.stops.length - 1 && s.pos >= tl.total} clips={clips} quiet={still || reader} tv={tv} onLeaveTv={() => setTv(false)} /> : null}

      {list ? (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: t.bg, paddingTop: insets.top + 8 }} accessibilityViewIsModal>
          <Row style={{ paddingHorizontal: 16, justifyContent: 'space-between' }}>
            <T variant="display" style={{ flex: 1 }}>{outing ? 'What’s in it' : 'Days and stops'}</T>
            <IconButton icon="close" label="Close" size={52} bg={t.cardAlt} onPress={() => setList(false)} />
          </Row>
          <ScrollView contentContainerStyle={{ padding: 16, gap: 8, paddingBottom: insets.bottom + 24 }}>
            {tl.chapters.filter((c) => !(oneDay && c.kind === 'day')).map((c, i) => {
              const l = c.kind === 'leg' ? legOf(c) : null, at = c.kind === 'stop' && c.stopIndex != null ? tl.stops[c.stopIndex].stop : null, pics = at ? [stopLasted(at), mediaWords(at.media)].filter(Boolean).join(' · ') : '';
              const title = c.kind === 'day' && !dayName ? dayLabel(c.day!, deviceLocale()) : c.label;
              const more = c.kind === 'leg' ? [l?.start != null ? clockAt(l.start, l.startTz) : '', l?.meters ? fmtKm(l.meters) : '', l?.work ? PURPOSES.work.label : ''].filter(Boolean).join(' · ')
                : c.kind === 'day' ? (dayName ? dayLabel(c.day!, deviceLocale()) : '') : pics;
              return (
                // its own words for a screen reader: an iPhone would read the icon's symbol out too
                <Pressable key={i} onPress={() => { setList(false); go(c); }} accessibilityRole="button" accessibilityLabel={[title, more].filter(Boolean).join(', ')}
                  style={({ pressed }) => ({ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8, marginLeft: c.kind === 'stop' ? 24 : 0, // under its day or journey
                    borderRadius: radius.md, backgroundColor: c.kind === 'stop' ? t.card : t.cardAlt, borderWidth: 1, borderColor: t.border, opacity: pressed ? 0.8 : 1 })}>
                  <Ionicons name={(c.kind === 'day' ? 'sunny-outline' : c.kind === 'leg' ? MODE_INFO[l?.mode ?? 'car'].icon : 'location-outline') as any} size={22} color={t.primary} />
                  <View style={{ flex: 1 }}><T style={{ fontWeight: '800' }}>{title}</T>{more ? <T variant="small">{more}</T> : null}</View>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

/** Drag anywhere along it. Taller marks are days, dots are stops. */
function Scrub({ tl, pos, onSeek }: { tl: Timeline; pos: number; onSeek: (p: number) => void }) {
  const t = usePanelTheme();
  const [w, setW] = useState(1);
  const live = useRef({ w, onSeek, x: 0 }); live.current.w = w; live.current.onSeek = onSeek;
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true, onMoveShouldSetPanResponder: () => true, onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => { live.current.x = e.nativeEvent.locationX; live.current.onSeek((live.current.x / live.current.w) * tlRef.current.total); },
    onPanResponderMove: (_, g) => live.current.onSeek(((live.current.x + g.dx) / live.current.w) * tlRef.current.total),
  })).current;
  const tlRef = useRef(tl); tlRef.current = tl;
  const pc = (x: number) => `${Math.max(0, Math.min(100, (x / Math.max(1, tl.total)) * 100))}%` as const;
  return (
    <View {...pan.panHandlers} onLayout={(e) => setW(Math.max(1, e.nativeEvent.layout.width))} accessible accessibilityRole="adjustable" accessibilityLabel="Place in the trip" accessibilityValue={{ min: 0, max: 100, now: Math.round((pos / Math.max(1, tl.total)) * 100) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]} onAccessibilityAction={(e) => onSeek(pos + (e.nativeEvent.actionName === 'increment' ? 0.05 : -0.05) * tl.total)} style={{ height: 44, justifyContent: 'center' }}>
      <View pointerEvents="none" style={{ height: 8, borderRadius: 4, backgroundColor: t.headerText + '40', overflow: 'hidden' }}><View style={{ width: pc(pos), height: 8, backgroundColor: t.onBand }} /></View>
      {tl.chapters.map((c, i) => <View key={i} pointerEvents="none" style={[{ position: 'absolute', left: pc(c.at) }, c.kind !== 'stop' ? { width: 3, height: 22, marginLeft: -1, borderRadius: 2, backgroundColor: t.headerText } : { width: 14, height: 14, marginLeft: -7, borderRadius: 7, borderWidth: 2, borderColor: t.header, backgroundColor: t.headerText }]} />)}
      <View pointerEvents="none" style={{ position: 'absolute', left: pc(pos), width: 26, height: 26, marginLeft: -13, borderRadius: 13, backgroundColor: t.onBand, borderWidth: 3, borderColor: t.headerText }} />
    </View>
  );
}
