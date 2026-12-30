import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, PanResponder, Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TripMap, TripMapHandle, useReduceMotion } from '../../components/TripMap';
import { TripStopCard } from '../../components/TripStopCard';
import { Button, IconButton, Row, T } from '../../components/ui';
import {
  Chapter, Item, MODE_INFO, Play, SPEEDS, START, Speed, TRAVEL_LABEL, Timeline, advance, buildTimeline, centreFor, chapterFrom, ended, followZoom, frameAt, goTo, itemAt, openStop, resume, seek, travelOf, viewOf,
} from '../../core/tripStory';
import { clockAt, dayAt, dayLabel, zoneLabel } from '../../core/tripTime';
import { useStory } from '../../services/tripStories';
import { useApp } from '../../state/store';
import { cardShadow, deviceLocale, fmtDuration, radius, useTheme } from '../../theme';

/** What is on screen when nothing was recorded, said plainly. */
function gapWords(i: Extract<Item, { kind: 'gap' }>): { title: string; text: string } {
  const long = i.ms != null && i.ms >= 60_000 ? fmtDuration(i.ms) : null;
  if (i.why === 'hand') return { title: `${i.leg.title || MODE_INFO[i.leg.mode].label}`, text: `${MODE_INFO[i.leg.mode].label}, entered by hand${long ? ` · ${long}` : ''}. No route was recorded, so none is drawn.` };
  if (i.why === 'paused') return { title: 'Recording was paused', text: long ? `For ${long}. It carries on where recording started again.` : 'It carries on where recording started again.' };
  if (i.why === 'between') return { title: 'Not recorded', text: `Nothing was recorded between these two journeys${long ? ` (${long})` : ''}.` };
  return { title: 'Nothing recorded here', text: long ? `The phone has no record of ${long}. The line starts again where it picked up.` : 'The line starts again where the phone picked it up.' };
}

/** Watch a trip again: the miniature travels the recorded lines and waits at each stop for you. Made for a phone, or a phone's screen on a TV. */
export default function PlayTrip() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { story, ready } = useStory(id);
  const t = useTheme();
  const tl = useMemo(() => (story ? buildTimeline(story.legs, story.stops) : null), [story]);
  // Never beside a journey being recorded: no map, no photos, no movement
  const recording = useApp((s) => !!s.recording);
  if (!ready) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  if (recording) return <Quiet icon="radio-button-on" title="Your story will wait" text="A journey is being recorded. Watch the story after you finish it." />;
  if (!story || !tl) return <Quiet icon="film-outline" title="This trip is no longer here" text="It may have been deleted on this phone. Your journeys are still in Journeys." />;
  if (!tl.items.length && !tl.stops.length) return <Quiet icon="film-outline" title="Nothing to play yet" text="Add a journey you recorded, or a flight you’ve taken, and it can be played here." />;
  return <Player tl={tl} name={story.board.name} demo={!!story.demo} />;
}

function Quiet({ icon, title, text }: { icon: any; title: string; text: string }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: t.bg, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 12 }}>
      <Ionicons name={icon} size={44} color={t.primary} />
      <T variant="display" center>{title}</T>
      <T center>{text}</T>
      <Button title="Back" kind="secondary" icon="arrow-back" onPress={() => router.back()} />
    </View>
  );
}

function Player({ tl, name, demo }: { tl: Timeline; name: string; demo: boolean }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const wide = width > height, nav = useNavigation(), still = useReduceMotion();
  const [s, setS] = useState<Play>(START);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<Speed>(10);
  const [full, setFull] = useState(false);
  const [bare, setBare] = useState(false); // full screen, playing, controls away until the screen is touched
  const [list, setList] = useState(false);
  const [follow, setFollow] = useState(true);
  const [panelH, setPanelH] = useState(200), [topW, setTopW] = useState(0);
  const map = useRef<TripMapHandle>(null);
  const over = ended(tl, s), index = tl.items.length ? itemAt(tl, s.pos) : 0, item = tl.items[index] as Item | undefined, f = frameAt(tl, s.pos);

  // ——— the clock
  const on = playing && s.stop == null && !list;
  useEffect(() => {
    if (!on) return;
    let last = Date.now();
    const id = setInterval(() => { const now = Date.now(), ms = Math.min(1500, now - last); last = now; setS((x) => advance(tl, x, ms, speed)); }, still ? 1000 : 50);
    return () => clearInterval(id);
  }, [on, speed, tl, still]);
  useEffect(() => { if (over) setPlaying(false); }, [over]);
  useEffect(() => { const sub = AppState.addEventListener('change', (x) => { if (x !== 'active') setPlaying(false); }); return () => sub.remove(); }, []);

  // ——— where to look
  const side = wide ? topW + 12 : 0; // sideways, the words sit on the left and the trip plays beside them
  const size = { width: width - side, height: Math.max(160, height - (bare ? 40 : panelH) - insets.top - (wide ? 0 : bare ? 50 : 110)) };
  const aim = useCallback((soft: boolean) => {
    if (!item || !follow) return;
    const jump = still || !soft, up = ((bare ? 0 : panelH) - insets.top - (wide ? 0 : bare ? 50 : 110)) / 2;
    const look = (c: [number, number], z: number, ms: number) => map.current?.look(centreFor(c, z, up, side / 2), z, ms, jump);
    // the whole part first when it has no one place: a flight, or both ends of a gap
    const both = item.kind === 'flight' ? item.line : item.kind === 'gap' ? [item.from, item.to].filter((x) => !!x) : null;
    if (both) { const v = viewOf(both as [number, number][], size, 70, 13); if (v) look(v.center, v.zoom, 1200); return; }
    if (f?.p) look(f.p, followZoom(item, speed), 600);
  }, [item, follow, still, speed, f?.p?.[0], f?.p?.[1], size.width, size.height, panelH, bare, side]);
  const aimRef = useRef(aim); aimRef.current = aim;
  useEffect(() => { const id = setTimeout(() => aimRef.current(false), 300); return () => clearTimeout(id); }, [index, follow, speed, wide, panelH, bare, side]);
  useEffect(() => { if (!on || item?.kind !== 'move') return; const id = setInterval(() => aimRef.current(true), still ? 3000 : 500); return () => clearInterval(id); }, [on, index, still]);
  const jumpTo = (n: Play) => { setS(n); setTimeout(() => aimRef.current(false), 60); };

  // ——— full screen: sideways where the phone allows it, and nothing but the trip
  useEffect(() => { nav.setOptions({ orientation: Platform.OS === 'android' ? (full ? 'landscape' : 'default') : undefined, navigationBarHidden: full, statusBarHidden: full } as object); }, [full, nav]);
  useEffect(() => { if (!full || !on || bare) { if (!full || !on) setBare(false); return; }
    let live = true;
    // controls never disappear under a screen reader
    const id = setTimeout(() => AccessibilityInfo.isScreenReaderEnabled().then((sr) => { if (live && !sr) setBare(true); }, () => {}), 3500);
    return () => { live = false; clearTimeout(id); };
  }, [full, on, bare]);

  const play = () => { if (over) { jumpTo(START); setPlaying(true); } else setPlaying((x) => !x); };
  const go = (c: Chapter | null) => { if (c) jumpTo(goTo(tl, c)); };
  const carryOn = () => { setS(resume); setPlaying(true); };
  const stop = s.stop != null ? tl.stops[s.stop] : null;
  const dayNow = [...tl.chapters].reverse().find((c) => c.kind === 'day' && c.at <= s.pos + 1);
  const leg = item?.leg, info = leg ? MODE_INFO[leg.mode] : null;
  const when = f?.t != null ? `${dayNow?.label ?? ''} · ${dayLabel(dayAt(f.t, f.tz), deviceLocale())} · ${clockAt(f.t, f.tz)}` : dayNow ? `${dayNow.label} · ${dayLabel(dayNow.day!, deviceLocale())}` : '';
  const zone = f?.t != null ? zoneLabel(f.tz, f.t) : '';
  const note = item?.kind === 'gap' ? gapWords(item) : item?.kind === 'flight' ? { title: `${item.leg.flightNo ? `${item.leg.flightNo} · ` : ''}${item.leg.from?.name} to ${item.leg.to?.name}`, text: 'Illustration only: the curve joins the two airports. The flight itself wasn’t tracked.' }
    : item?.leg.source === 'restored' ? { title: 'From a backup', text: 'The route came back without its times, so the pace shown is even, not real.' } : null;
  const big = fontScale > 1.3;

  const controls = (
    <Row gap={wide ? 10 : 12} style={{ justifyContent: 'center' }}>
      <IconButton icon="play-skip-back" label="Back a stop or day" size={56} bg={t.cardAlt} onPress={() => go(chapterFrom(tl, s, -1) ?? { kind: 'day', at: 0, label: '' })} />
      <Pressable onPress={play} accessibilityRole="button" accessibilityLabel={over ? 'Play again' : playing ? 'Pause' : 'Play'} style={({ pressed }) => ({ width: 76, height: 76, borderRadius: 38, backgroundColor: t.cta, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1 })}>
        <Ionicons name={over ? 'refresh' : playing ? 'pause' : 'play'} size={38} color={t.ctaText} style={!over && !playing ? { marginLeft: 4 } : undefined} />
      </Pressable>
      <IconButton icon="play-skip-forward" label="On to the next stop or day" size={56} bg={t.cardAlt} onPress={() => go(chapterFrom(tl, s, 1))} />
    </Row>
  );
  const speeds = (
    <Row gap={6} style={{ justifyContent: 'center' }}>
      {SPEEDS.map((x) => (
        <Pressable key={x} onPress={() => setSpeed(x)} accessibilityRole="radio" accessibilityLabel={`${x} times real speed`} accessibilityState={{ checked: speed === x }}
          style={{ minWidth: 58, minHeight: 48, borderRadius: 24, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: speed === x ? t.primary : t.cardAlt }}>
          <T cap={1.3} style={{ fontWeight: '800', fontSize: 17 }} color={speed === x ? t.primaryText : t.text}>{`${x}×`}</T>
        </Pressable>
      ))}
    </Row>
  );
  const extras = (
    <Row gap={8} style={{ justifyContent: 'center' }}>
      <IconButton icon="list" label="Days and stops" size={52} bg={t.cardAlt} onPress={() => setList(true)} />
      <IconButton icon={full ? 'contract' : 'expand'} label={full ? 'Leave full screen' : 'Full screen'} size={52} bg={t.cardAlt} onPress={() => setFull((x) => !x)} />
    </Row>
  );
  const caption = (
    <Row gap={10} style={{ alignItems: 'center' }}>
      {info ? <Ionicons name={info.icon as any} size={22} color={t.primary} /> : null}
      <View style={{ flex: 1 }}>
        <T cap={wide ? 1.2 : 1.5} style={{ fontWeight: '800' }} numberOfLines={2}>{note && !wide ? note.title : leg?.title || info?.label || name}</T>
        {wide && leg?.title && leg.title.length > 16 ? null : <T variant="small" cap={wide ? 1.2 : 1.5} color={note && !wide ? t.text : undefined}>{note && !wide ? note.text : leg && info ? `${info.label} · ${TRAVEL_LABEL[travelOf(leg.mode, leg.role)]}` : ''}</T>}
      </View>
    </Row>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <TripMap ref={map} tl={tl} index={index} pos={s.pos} here={f?.p ? { p: f.p, heading: f.heading, moving: f.moving && on } : null} mode={leg?.mode ?? 'car'} still={still} stopNow={s.stop} bottom={bare ? 0 : wide ? panelH + 8 : panelH}
        onTouched={() => { if (follow) setFollow(false); }} onTap={() => { if (bare) setBare(false); }} />

      {/* top: where and when */}
      <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + 8, left: insets.left + 12, right: insets.right + 12, gap: 8 }}>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start', alignSelf: 'flex-start', maxWidth: wide ? 330 : '100%' }} onLayout={(e) => setTopW(Math.round(e.nativeEvent.layout.width))}>
          {bare ? null : <IconButton icon="arrow-back" label="Back" size={52} onPress={() => router.back()} />}
          <View accessible style={[{ flexShrink: 1, backgroundColor: t.overlay, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8, minHeight: 52, justifyContent: 'center' }, cardShadow(t)]}>
            {bare || (big && demo) ? null : <T cap={1.4} style={{ fontWeight: '800' }} numberOfLines={big ? 1 : 2}>{name}</T>}
            <T variant="small" cap={1.5} color={t.text}>{when || 'Time not recorded'}</T>
            {zone && !bare ? <T variant="small" cap={1.5}>{zone}</T> : null}
            {demo ? <T variant="small" cap={1.5} color={t.accentText} style={{ fontWeight: '800' }}>Made up for testing. Not a real trip.</T> : null}
          </View>
        </View>
        {note && (wide || bare) && s.stop == null && !over ? (
          <View accessibilityLiveRegion="polite" style={[{ alignSelf: 'flex-start', maxWidth: wide ? 320 : 460, backgroundColor: t.overlay, borderRadius: 18, padding: 14, gap: 2 }, cardShadow(t)]}>
            <T cap={1.3} style={{ fontWeight: '800' }}>{note.title}</T>
            <T variant="small" cap={1.3} color={t.text}>{note.text}</T>
          </View>
        ) : null}
        {!follow ? <Button title="Follow the trip" icon="navigate" size="sm" kind="secondary" onPress={() => setFollow(true)} style={{ alignSelf: 'flex-start' }} /> : null}
      </View>

      {/* bottom: large, few, and always in the same place */}
      {bare ? null : (
        <View onLayout={(e) => setPanelH(Math.round(e.nativeEvent.layout.height))}
          style={[{ position: 'absolute', left: wide ? insets.left + 12 : 0, right: wide ? insets.right + 12 : 0, bottom: wide ? 8 : 0, backgroundColor: t.card, borderRadius: radius.lg, borderBottomLeftRadius: wide ? radius.lg : 0, borderBottomRightRadius: wide ? radius.lg : 0, paddingHorizontal: 16, paddingTop: 10, paddingBottom: wide ? 10 : insets.bottom + 12, gap: wide ? 4 : 8 }, cardShadow(t)]}>
          {wide ? (
            <>
              <Scrub tl={tl} pos={s.pos} onSeek={(p) => jumpTo(seek(tl, p))} />
              <Row gap={14}>
                <View style={{ flex: 1, minWidth: 0 }}>{caption}</View>
                {controls}
                {speeds}{extras}
              </Row>
            </>
          ) : (
            <>
              {caption}
              <Scrub tl={tl} pos={s.pos} onSeek={(p) => jumpTo(seek(tl, p))} />
              {controls}
              <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>{speeds}{extras}</Row>
            </>
          )}
        </View>
      )}

      {stop ? <TripStopCard stop={stop.stop} n={s.stop! + 1} of={tl.stops.length} wide={wide} width={width} height={height - (wide ? 0 : insets.top)} onCarryOn={carryOn} last={s.stop === tl.stops.length - 1 && s.pos >= tl.total} /> : null}

      {list ? (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: t.bg, paddingTop: insets.top + 8 }} accessibilityViewIsModal>
          <Row style={{ paddingHorizontal: 16, justifyContent: 'space-between' }}>
            <T variant="display">Days and stops</T>
            <IconButton icon="close" label="Close" size={52} bg={t.cardAlt} onPress={() => setList(false)} />
          </Row>
          <ScrollView contentContainerStyle={{ padding: 16, gap: 8, paddingBottom: insets.bottom + 24 }}>
            {tl.chapters.map((c, i) => (
              <Pressable key={i} onPress={() => { setList(false); jumpTo(c.kind === 'stop' ? openStop(tl, c.stopIndex!) : seek(tl, c.at)); }} accessibilityRole="button"
                style={({ pressed }) => ({ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8, marginLeft: c.kind === 'stop' ? 24 : 0, borderRadius: radius.md, backgroundColor: c.kind === 'day' ? t.cardAlt : t.card, borderWidth: 1, borderColor: t.border, opacity: pressed ? 0.8 : 1 })}>
                <Ionicons name={c.kind === 'day' ? 'sunny-outline' : 'location-outline'} size={22} color={t.primary} />
                <View style={{ flex: 1 }}><T style={{ fontWeight: '800' }}>{c.label}</T>
                  {c.kind === 'day' ? <T variant="small">{dayLabel(c.day!, deviceLocale())}</T> : c.stopIndex != null && tl.stops[c.stopIndex].stop.media.length ? <T variant="small">{`${tl.stops[c.stopIndex].stop.media.length} photo${tl.stops[c.stopIndex].stop.media.length === 1 ? '' : 's'}`}</T> : null}</View>
              </Pressable>
            ))}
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
      {tl.chapters.map((c, i) => <View key={i} pointerEvents="none" style={[{ position: 'absolute', left: pc(c.at) }, c.kind === 'day' ? { width: 3, height: 22, marginLeft: -1, borderRadius: 2, backgroundColor: t.muted } : { width: 14, height: 14, marginLeft: -7, borderRadius: 7, borderWidth: 2, borderColor: t.card, backgroundColor: t.cta }]} />)}
      <View pointerEvents="none" style={{ position: 'absolute', left: pc(pos), width: 26, height: 26, marginLeft: -13, borderRadius: 13, backgroundColor: t.primary, borderWidth: 3, borderColor: t.card }} />
    </View>
  );
}
