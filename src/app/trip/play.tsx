import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, BackHandler, PanResponder, Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { newClips, useScreenReader } from '../../components/TripClip';
import { PosterTripMap } from '../../components/PosterTripMap';
import { TripMap, TripMapHandle, useReduceMotion } from '../../components/TripMap';
import { TripStopCard } from '../../components/TripStopCard';
import { TV_EDGE, TvControls, TvTitle } from '../../components/TripTv';
import { useStatusBar } from '../../components/brand';
import { useMapNight } from '../../services/mapStyle';
import { Button, IconButton, Row, T } from '../../components/ui';
import {
  Chapter, Item, MODE_INFO, Play, SPEEDS, START, Speed, Timeline, advance, buildTimeline, centreFor, chapterFrom, ended, firstSpeed, followZoom, frameAt, goTo, howWords, itemAt, openStop, resume, seek, viewOf,
} from '../../core/tripStory';
import { TICK, captionOf, walkedThrough } from '../../core/chase';
import { clockAt, dayAt, dayLabel, zoneLabel } from '../../core/tripTime';
import { mediaWords } from '../../core/tripVideo';
import { holdAwake } from '../../services/keepAwake';
import { canMakeFilm } from '../../services/tripFilm';
import { usePoster } from '../../services/posterMap';
import { isPhotosCard, journeyStory, useStory } from '../../services/tripStories';
import { useApp } from '../../state/store';
import { cardShadow, deviceLocale, fmtDuration, fmtKm, radius, useTheme } from '../../theme';

/** What is on screen when nothing was recorded, said plainly. */
function gapWords(i: Extract<Item, { kind: 'gap' }>, workLeftOut: boolean): { title: string; text: string } {
  const long = i.ms != null && i.ms >= 60_000 ? fmtDuration(i.ms) : null;
  if (i.why === 'hand') return { title: `${i.leg.title || MODE_INFO[i.leg.mode].label}`, text: `${MODE_INFO[i.leg.mode].label}, entered by hand${long ? ` · ${long}` : ''}. No route was recorded, so none is drawn.` };
  if (i.why === 'thin' && i.leg.mode === 'walk') return { title: i.leg.title || 'A small walk', text: `${long ? `${long}, close` : 'Close'} in. Open it in Journeys to see it close up.` };
  if (i.why === 'thin') return { title: 'Too little to draw', text: `The phone recorded too few places to draw “${i.leg.title || MODE_INFO[i.leg.mode].label}”${i.leg.meters >= 50 ? ` (${fmtKm(i.leg.meters)})` : ''}. It is still in Journeys.` };
  if (i.why === 'between' && workLeftOut) return { title: 'On to the next one', text: `Nothing is shown between these two journeys${long ? ` (${long})` : ''}. Work is left out.` };
  if (i.why === 'paused') return { title: 'Recording was paused', text: long ? `For ${long}. It carries on where recording started again.` : 'It carries on where recording started again.' };
  if (i.why === 'between') return { title: 'Not recorded', text: `Nothing was recorded between these two journeys${long ? ` (${long})` : ''}.` };
  return { title: 'Nothing recorded here', text: long ? `The phone has no record of ${long}. The line starts again where it picked up.` : 'The line starts again where the phone picked it up.' };
}

/** Watch a trip again: the miniature travels the recorded lines and waits at each stop for you. Made for a phone, or a phone's screen on a TV. */
export default function PlayTrip() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [work, setWork] = useState(false);
  const { story, ready } = useStory(id, work);
  const t = useTheme();
  const fine = !!usePoster(); // the chase view plays a short walk step by step, and doesn't mistake laps of a garden for a stop
  const tl = useMemo(() => (story ? buildTimeline(story.legs, fine ? story.stops.filter((s) => !walkedThrough(s, story.legs)) : story.stops, { legs: !!story.outing, fine }) : null), [story, fine]);
  // Never beside a journey being recorded: no map, no photos, no movement
  const recording = useApp((s) => !!s.recording);
  if (!ready) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  if (recording) return <Quiet icon="radio-button-on" title="Your story will wait" text="A journey is being recorded. Watch the story after you finish it." />;
  if (!story || !tl) return <Quiet icon="film-outline" title={/^(journey|day):/.test(id) ? 'Nothing here to play' : 'This trip is no longer here'} text={/^(journey|day):/.test(id) ? 'It may have been deleted on this phone.' : 'It may have been deleted on this phone. Your journeys are still in Journeys.'} />;
  if (story.work && !story.legs.length) return <Quiet icon="briefcase-outline" title="Only work that day" text="Work is left out unless you ask for it." action={{ title: 'Include work', icon: 'briefcase-outline', on: () => setWork(true) }} />;
  if (story.outing && !tl.stops.length && !tl.items.some((i) => i.kind === 'move')) return <Quiet icon="film-outline" title="Too little to draw" text={`The phone recorded too few places to draw ${story.outing === 'day' ? 'that day' : 'this journey'}. It is still in Journeys, exactly as it was.`} />;
  if (!tl.items.length && !tl.stops.length) return <Quiet icon="film-outline" title="Nothing to play yet" text="Add a journey you recorded, or a flight you’ve taken, and it can be played here." />;
  return <Player id={id} tl={tl} name={story.board.name} demo={!!story.demo} outing={story.outing} work={story.work} onWork={setWork} />;
}

function Quiet({ icon, title, text, action }: { icon: any; title: string; text: string; action?: { title: string; icon: any; on: () => void } }) {
  const t = useTheme();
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
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const wide = width > height, nav = useNavigation(), still = useReduceMotion(), poster = usePoster();
  const [s, setS] = useState<Play>(START);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<Speed>(() => firstSpeed(tl));
  const [full, setFull] = useState(false);
  const [bare, setBare] = useState(false); // full screen, playing, controls away until the screen is touched
  const [tv, setTv] = useState(false), [fresh, setFresh] = useState(true), [tvH, setTvH] = useState(0); // TV view: big words, no buttons while it plays
  const clips = useRef(newClips()).current, reader = useScreenReader(), alone = full || tv;
  const [list, setList] = useState(false);
  const overMap = useMapNight() ? 'light' : 'dark', theme = t.dark ? 'light' : 'dark';
  const black = tv && s.stop != null; // a stop in TV view is a picture on black
  useStatusBar(black ? 'light' : list ? theme : overMap, black ? 'light' : !list && (bare || tv || width > height) ? overMap : theme);
  const [follow, setFollow] = useState(true);
  const [panelH, setPanelH] = useState(200), [topW, setTopW] = useState(0);
  const map = useRef<TripMapHandle>(null);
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
  const on = playing && s.stop == null && !list;
  useEffect(() => {
    if (!on) return;
    let last = Date.now();
    const id = setInterval(() => { const now = Date.now(), ms = Math.min(1500, now - last); last = now; setS((x) => advance(tl, x, ms, speed)); }, still ? 1000 : poster ? TICK : 50); // the poster map glides between by itself
    return () => clearInterval(id);
  }, [on, speed, tl, still, !poster]);
  useEffect(() => { if (over) setPlaying(false); }, [over]);
  useEffect(() => { const sub = AppState.addEventListener('change', (x) => { if (x !== 'active') setPlaying(false); }); return () => sub.remove(); }, []);

  // ——— where to look
  const side = wide && !tv ? topW + 12 : 0; // sideways, the words sit on the left and the trip plays beside them
  const covered = tv ? 150 : insets.top + (wide ? 0 : bare ? 50 : 110), under = tv ? 0 : bare ? 0 : panelH; // what the words and the buttons cover
  const size = { width: width - side, height: Math.max(160, height - (bare ? 40 : panelH) - insets.top - (wide ? 0 : bare ? 50 : 110)) };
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
  useEffect(() => { if (!alone || !on || bare) { if (!alone || !on) setBare(false); return; }
    let live = true;
    // controls never disappear under a screen reader
    const id = setTimeout(() => AccessibilityInfo.isScreenReaderEnabled().then((sr) => { if (live && !sr) setBare(true); }, () => {}), 3500);
    return () => { live = false; clearTimeout(id); };
  }, [alone, on, bare]);
  // the phone's own Back leaves TV view first, not the whole player
  useEffect(() => { if (!tv) return; const sub = BackHandler.addEventListener('hardwareBackPress', () => { setTv(false); return true; }); return () => sub.remove(); }, [tv]);
  // the screen stays on only in TV view and only while it plays: five minutes at a stop, then the phone's own timeout is back
  const lit = tv && playing && !over && !list;
  useEffect(() => (lit ? holdAwake(s.stop != null ? 5 * 60_000 : undefined) : undefined), [lit, s.stop]);
  useEffect(() => { if (on) setFresh(false); }, [on]);

  const play = () => { if (over) { jumpTo(START); setPlaying(true); } else setPlaying((x) => !x); };
  const go = (c: Chapter | null) => { if (c) jumpTo(goTo(tl, c)); };
  const legOf = (c: Chapter) => tl.items.find((i) => i.leg.id === c.legId)?.leg;
  const carryOn = () => { setS(resume); setPlaying(true); };
  const stop = s.stop != null ? tl.stops[s.stop] : null;
  const dayNow = [...tl.chapters].reverse().find((c) => c.kind === 'day' && c.at <= s.pos + 1);
  const leg = item?.leg, info = leg ? MODE_INFO[leg.mode] : null;
  const days = tl.chapters.filter((c) => c.kind === 'day').length, dayName = outing && days < 2 ? '' : `${dayNow?.label ?? ''} · `;
  const oneDay = outing === 'day' && days < 2; // the day is already the title
  const when = f?.t != null ? `${dayName}${oneDay ? '' : `${dayLabel(dayAt(f.t, f.tz), deviceLocale())} · `}${clockAt(f.t, f.tz)}` : oneDay ? ' ' : dayNow ? `${dayName}${dayLabel(dayNow.day!, deviceLocale())}` : '';
  const zone = f?.t != null ? zoneLabel(f.tz, f.t) : '';
  const note = item?.kind === 'gap' ? gapWords(item, !!work && !work.shown) : item?.kind === 'flight' ? { title: `${item.leg.flightNo ? `${item.leg.flightNo} · ` : ''}${item.leg.from?.name} to ${item.leg.to?.name}`, text: 'Illustration only: the curve joins the two airports. The flight itself wasn’t tracked.' }
    : item?.leg.source === 'restored' ? { title: 'From a backup', text: 'The route came back without its times, so the pace shown is even, not real.' } : null;
  const big = fontScale > 1.3;
  const sky = insets.top + (wide ? 62 : bare ? 74 : big ? 150 : 118), least = useRef(0); // the map keeps its size when a note makes the panel taller: changing it is dear
  if (!wide && panelH > 60) least.current = least.current ? Math.min(least.current, panelH) : panelH;
  const words = poster ? (note && s.stop == null ? '' /* the panel says it, with what isn't known */ : captionOf(tl, s, item, speed, dayNow ?? null, days, info?.label ?? name)) : '', inSky = poster ? poster.look.skyText : undefined;
  // something the person adds goes to the trip, or else to the journey it happened on
  const edit = (p: Record<string, string>, journeyId = leg?.journeyId, pathname: '/trip/stop' | '/trip/part' = '/trip/stop') => { const to = outing ? (journeyId ? journeyStory(journeyId) : null) : id; if (!to) return; setPlaying(false); router.push({ pathname, params: { trip: to, ...p } }); };
  const hereIs = !demo && !bare && !on && !over && s.stop == null && s.pos > 0 && item?.kind === 'move' && f?.t != null && !!f.p && !!leg?.journeyId;

  const back = () => go(chapterFrom(tl, s, -1) ?? { kind: 'day', at: 0, label: '' }), next = () => go(chapterFrom(tl, s, 1)), slim = width < 350;
  const toTv = <IconButton icon="tv-outline" label="TV view" size={slim ? 48 : 52} bg={wide ? undefined : t.cardAlt} onPress={() => { setFull(false); setFresh(true); setFollow(true); setPlaying(false); setTv(true); }} />;
  const toList = <IconButton icon="list" label={outing ? 'Journeys and stops' : 'Days and stops'} size={slim ? 48 : 52} bg={t.cardAlt} onPress={() => setList(true)} />;
  const toFull = <IconButton icon={full ? 'contract' : 'expand'} label={full ? 'Leave full screen' : 'Full screen'} size={52} bg={t.cardAlt} onPress={() => setFull((x) => !x)} />;
  const controls = (
    <Row gap={slim ? 6 : wide ? 10 : 12} style={{ justifyContent: 'center' }}>
      <IconButton icon="play-skip-back" label="Back a stop or day" size={slim ? 48 : 56} bg={t.cardAlt} onPress={back} />
      <Pressable onPress={play} accessibilityRole="button" accessibilityLabel={over ? 'Play again' : playing ? 'Pause' : 'Play'} style={({ pressed }) => ({ width: 76, height: 76, borderRadius: 38, backgroundColor: t.cta, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1 })}>
        <Ionicons name={over ? 'refresh' : playing ? 'pause' : 'play'} size={38} color={t.ctaText} style={!over && !playing ? { marginLeft: 4 } : undefined} />
      </Pressable>
      <IconButton icon="play-skip-forward" label="On to the next stop or day" size={slim ? 48 : 56} bg={t.cardAlt} onPress={next} />
    </Row>
  );
  const speeds = (
    <Row gap={6} style={{ justifyContent: 'center' }}>
      {SPEEDS.map((x) => (
        <Pressable key={x} onPress={() => setSpeed(x)} accessibilityRole="radio" accessibilityLabel={`${x} times real speed`} accessibilityState={{ checked: speed === x }}
          style={{ minWidth: width < 350 ? 50 : 58, minHeight: 48, borderRadius: 24, paddingHorizontal: width < 350 ? 4 : 10, alignItems: 'center', justifyContent: 'center', backgroundColor: speed === x ? t.primary : t.cardAlt }}>
          <T cap={1.3} style={{ fontWeight: '800', fontSize: 17 }} color={speed === x ? t.primaryText : t.text}>{`${x}×`}</T>
        </Pressable>
      ))}
    </Row>
  );
  const caption = (
    <Row gap={10} style={{ alignItems: 'center' }}>
      {info ? <Ionicons name={info.icon as any} size={22} color={t.primary} /> : null}
      <View style={{ flex: 1 }}>
        <T cap={wide ? 1.2 : 1.5} style={{ fontWeight: '800' }} numberOfLines={2}>{note && !wide ? note.title : leg?.title || info?.label || name}</T>
        {wide && leg?.title && leg.title.length > 16 ? null : <T variant="small" cap={wide ? 1.2 : 1.5} color={note && !wide ? t.text : undefined}>{note && !wide ? note.text : leg && info ? [howWords(leg.mode, leg.role), leg.work ? 'Work' : ''].filter((x) => x && x !== leg.title).join(' · ') : ''}</T>}
      </View>
    </Row>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {poster ? <PosterTripMap poster={poster} tl={tl} index={index} play={s} speed={speed} mode={leg?.mode ?? 'car'} on={on} still={still} follow={follow} caption={tv ? '' : wide && !bare ? '' : over ? name : words} sky={sky} bottom={tv || bare ? 0 : wide ? panelH + 14 : (least.current || panelH) - 18} under={tv ? (bare ? insets.bottom : tvH + 8) : bare ? insets.bottom : wide ? 0 : 18 + Math.max(0, panelH - (least.current || panelH))} inset={insets.left + 18}
        onTouched={() => { if (follow) setFollow(false); }} onTap={() => { if (bare) setBare(false); }} />
      : <TripMap ref={map} tl={tl} index={index} pos={s.pos} here={f?.p ? { p: f.p, heading: f.heading, moving: f.moving && on } : null} mode={leg?.mode ?? 'car'} still={still} stopNow={s.stop} bottom={tv ? (bare ? 0 : tvH + 8) : bare ? 0 : wide ? panelH + 8 : panelH}
        onTouched={() => { if (follow) setFollow(false); }} onTap={() => { if (bare) setBare(false); }} />}

      {tv && !stop ? (
        <TvTitle title={note ? note.title : leg?.title || info?.label || name} when={when.trim() || (note ? '' : 'Time not recorded')} note={note?.text} demo={demo} top={Math.max(16, insets.top + 8)} left={Math.max(TV_EDGE, insets.left + 8)} maxWidth={wide ? Math.round(width * 0.62) : width - 2 * TV_EDGE} />
      ) : null}
      {tv && !stop && !bare ? <TvControls playing={playing} over={over} fresh={fresh && !playing} bottom={Math.max(16, insets.bottom + 8)} onPlay={play} onBack={back} onNext={next} onLeave={() => setTv(false)} onHeight={setTvH} /> : null}

      {/* top: where and when */}
      {tv ? null : <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + 8, left: insets.left + 12, right: insets.right + 12, gap: 8 }}>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start', alignSelf: 'flex-start', maxWidth: poster ? (wide ? '70%' : '82%') : wide ? 330 : '100%' }} onLayout={(e) => setTopW(Math.round(e.nativeEvent.layout.width))}>
          {bare ? null : <IconButton icon="arrow-back" label="Back" size={52} onPress={() => router.back()} />}
          <View accessible style={[{ flexShrink: 1, backgroundColor: poster ? undefined : t.overlay, borderRadius: 18, paddingHorizontal: poster ? 4 : 14, paddingVertical: poster ? 2 : 8, minHeight: 52, justifyContent: 'center' }, poster ? null : cardShadow(t)]}>
            {bare || (big && demo) || (note && wide) ? null : <T cap={1.4} color={inSky} style={{ fontWeight: '800' }} numberOfLines={big || (poster && wide) ? 1 : 2}>{name}</T>}
            <T variant="small" cap={1.5} color={inSky ?? t.text}>{when.trim() ? when : when ? 'No time for this part' : 'Time not recorded'}</T>
            {zone && !bare && !(note && wide) && !(poster && wide) ? <T variant="small" cap={1.5} color={inSky}>{zone}</T> : null}
            {note && (wide || bare) && s.stop == null && !over ? <T variant="small" cap={1.3} color={inSky ?? t.text}><T variant="small" cap={1.3} color={inSky ?? t.text} style={{ fontWeight: '800' }}>{`${note.title}. `}</T>{note.text}</T> : null}
            {demo ? <T variant="small" cap={wide ? 1.1 : 1.5} color={inSky ?? t.accentText} style={{ fontWeight: '800' }}>Made up for testing. Not a real trip.</T> : null}
          </View>
        </View>
        {work && !bare && s.stop == null && !on ? <Button title={work.shown ? 'Leave work out' : `Include work (${work.count})`} icon="briefcase-outline" size="sm" kind="secondary" onPress={() => onWork(!work.shown)} style={{ alignSelf: 'flex-start' }} /> : null}
        {over && !bare && s.stop == null && canMakeFilm() ? <Button title="Save as a video" icon="film-outline" size="sm" kind="secondary" onPress={() => router.push({ pathname: '/trip/film', params: { id } })} style={{ alignSelf: 'flex-start' }} /> : null}
        {hereIs ? <Button title="Add a stop here" icon="add" size="sm" kind="secondary" onPress={() => edit({ at: String(Math.round(f!.t!)), lon: String(f!.p![0]), lat: String(f!.p![1]) })} style={{ alignSelf: 'flex-start' }} /> : null}
        {hereIs ? <Button title="Bus, train or ferry here" icon="bus-outline" size="sm" kind="secondary" onPress={() => edit({ journey: leg!.journeyId!, at: String(Math.round(f!.t!)) }, leg!.journeyId, '/trip/part')} style={{ alignSelf: 'flex-start' }} /> : null}
        {!follow ? <Button title={outing ? 'Follow along' : 'Follow the trip'} icon="navigate" size="sm" kind="secondary" onPress={() => setFollow(true)} style={{ alignSelf: 'flex-start' }} /> : null}
      </View>}
      {wide && !tv && !bare && !stop ? <View style={{ position: 'absolute', top: insets.top + 8, right: insets.right + 12 }}>{toTv}</View> : null}

      {/* bottom: large, few, and always in the same place */}
      {bare || tv ? null : (
        <View onLayout={(e) => setPanelH(Math.round(e.nativeEvent.layout.height))}
          style={[{ position: 'absolute', left: wide ? insets.left + 12 : 0, right: wide ? insets.right + 12 : 0, bottom: wide ? 8 : 0, backgroundColor: t.card, borderRadius: radius.lg, borderBottomLeftRadius: wide ? radius.lg : 0, borderBottomRightRadius: wide ? radius.lg : 0, paddingHorizontal: 16, paddingTop: 10, paddingBottom: wide ? 10 : insets.bottom + 12, gap: wide ? 4 : 8 }, cardShadow(t)]}>
          {wide ? (
            <>
              <Scrub tl={tl} pos={s.pos} onSeek={(p) => jumpTo(seek(tl, p))} />
              <Row gap={14}>
                <View style={{ flex: 1, minWidth: 0 }}>{caption}</View>
                {controls}
                {speeds}<Row gap={8}>{toList}{toFull}</Row>
              </Row>
            </>
          ) : (
            <>
              {poster && !note ? null : caption}
              <Scrub tl={tl} pos={s.pos} onSeek={(p) => jumpTo(seek(tl, p))} />
              <Row style={{ justifyContent: 'space-between' }} gap={4}>{toList}{controls}{toTv}</Row>
              <Row style={{ justifyContent: 'space-between' }}>{speeds}{toFull}</Row>
            </>
          )}
        </View>
      )}

      {stop ? <TripStopCard stop={stop.stop} n={tl.stops.slice(0, s.stop! + 1).filter((x) => !isPhotosCard(x.stop)).length} of={tl.stops.filter((x) => !isPhotosCard(x.stop)).length} wide={wide} width={width} height={height - (wide ? 0 : insets.top)} onCarryOn={carryOn} onEdit={demo || isPhotosCard(stop.stop) ? undefined : () => edit({ stop: stop.stop.id }, stop.stop.journeyId)} last={s.stop === tl.stops.length - 1 && s.pos >= tl.total} clips={clips} quiet={still || reader} tv={tv} onLeaveTv={() => setTv(false)} /> : null}

      {list ? (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: t.bg, paddingTop: insets.top + 8 }} accessibilityViewIsModal>
          <Row style={{ paddingHorizontal: 16, justifyContent: 'space-between' }}>
            <T variant="display" style={{ flex: 1 }}>{outing ? 'What’s in it' : 'Days and stops'}</T>
            <IconButton icon="close" label="Close" size={52} bg={t.cardAlt} onPress={() => setList(false)} />
          </Row>
          <ScrollView contentContainerStyle={{ padding: 16, gap: 8, paddingBottom: insets.bottom + 24 }}>
            {tl.chapters.filter((c) => !(oneDay && c.kind === 'day')).map((c, i) => {
              const l = c.kind === 'leg' ? legOf(c) : null, pics = c.kind === 'stop' && c.stopIndex != null ? mediaWords(tl.stops[c.stopIndex].stop.media) : '';
              const title = c.kind === 'day' && !dayName ? dayLabel(c.day!, deviceLocale()) : c.label;
              const more = c.kind === 'leg' ? [l?.start != null ? clockAt(l.start, l.startTz) : '', l?.meters ? fmtKm(l.meters) : '', l?.work ? 'Work' : ''].filter(Boolean).join(' · ')
                : c.kind === 'day' ? (dayName ? dayLabel(c.day!, deviceLocale()) : '') : pics;
              return (
                // its own words for a screen reader: an iPhone would read the icon's symbol out too
                <Pressable key={i} onPress={() => { setList(false); jumpTo(c.kind === 'stop' ? openStop(tl, c.stopIndex!) : seek(tl, c.at)); }} accessibilityRole="button" accessibilityLabel={[title, more].filter(Boolean).join(', ')}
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
  const t = useTheme();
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
      <View pointerEvents="none" style={{ height: 8, borderRadius: 4, backgroundColor: t.border, overflow: 'hidden' }}><View style={{ width: pc(pos), height: 8, backgroundColor: t.primary }} /></View>
      {tl.chapters.map((c, i) => <View key={i} pointerEvents="none" style={[{ position: 'absolute', left: pc(c.at) }, c.kind !== 'stop' ? { width: 3, height: 22, marginLeft: -1, borderRadius: 2, backgroundColor: t.muted } : { width: 14, height: 14, marginLeft: -7, borderRadius: 7, borderWidth: 2, borderColor: t.card, backgroundColor: t.cta }]} />)}
      <View pointerEvents="none" style={{ position: 'absolute', left: pc(pos), width: 26, height: 26, marginLeft: -13, borderRadius: 13, backgroundColor: t.primary, borderWidth: 3, borderColor: t.card }} />
    </View>
  );
}
