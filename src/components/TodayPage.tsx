import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Image, PanResponder, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { SHOW } from '../config/release';
import { LonLat } from '../core/geo';
import { PERIODS, Period, countsInTotals, periodRange } from '../core/lifeMapped';
import { ALL_TIME, periodMapRange } from '../core/mapRange';
import { PURPOSE_KEYS } from '../core/purpose';
import { LifeLine, LifeRow, dayBefore, factsOf, howFar, inTheOrder, lifeLines, lifeTitle, offsetOf, photoPins, quietWords, recordedIn, seen, within } from '../core/today';
import { centreFor, viewOf } from '../core/tripStory';
import { WALK_COLOR } from '../core/walk';
import { LifeDay, LifeRoute, countPhotos, loadLifeDay, loadLifeRoutes, loadLifeRows, loadNewRoads } from '../services/today';
import { openLiveMap } from '../services/placeActions';
import { store, useApp } from '../state/store';
import { deviceLocale, fmtDuration, useTheme } from '../theme';
import { DRIVE_COLOR, LifeMap } from './LifeMap';
import { useReduceMotion } from './TripMap';
import { DayThumb, Patch } from './art';
import { IconButton, Row, T } from './ui';

const NAMES: Record<Period, string> = { day: 'Day', week: 'Week', month: 'Month', year: 'Year', all: 'All' };
const ICON: Record<LifeLine['key'], { icon: any; color?: string }> = {
  grew: { icon: 'trending-up' }, walk: { icon: 'walk', color: WALK_COLOR }, drive: { icon: 'car-sport', color: DRIVE_COLOR }, out: { icon: 'time' }, stops: { icon: 'location' }, places: { icon: 'location' }, photos: { icon: 'image' },
};
interface Got { key: string; day: LifeDay | null; fresh: LonLat[][] | null; photos: number }

/**
 * Today: what you did, as a picture. The map of the day, a few plain lines, and Play. Swipe for other days;
 * the same picture for a week, month or year shows how the map grew. Private: nothing here can be shared.
 */
export function TodayPage() {
  const t = useTheme(), insets = useSafeAreaInsets(), { width, height } = useWindowDimensions(), still = useReduceMotion();
  const q = useLocalSearchParams<{ period?: string; at?: string }>();
  const first = (PERIODS as string[]).includes(q.period ?? '') ? (q.period as Period) : 'day';
  const [period, setPeriod] = useState<Period>(first);
  const [offset, setOffset] = useState(() => (Number(q.at) > 0 ? offsetOf(first, Number(q.at)) : 0));
  const [work, setWork] = useState(false);
  const [rows, setRows] = useState<LifeRow[] | null>(null);
  const [routes, setRoutes] = useState<LifeRoute[] | null>(null);
  const [got, setGot] = useState<Got | null>(null);
  const version = useApp((s) => s.dataVersion), me = useApp((s) => s.me.id), recording = useApp((s) => !!s.recording);
  const [now, setNow] = useState(() => Date.now()); // read again whenever the page is opened, so "today" is today

  useFocusEffect(useCallback(() => {
    let on = true;
    setNow(Date.now());
    loadLifeRows().then((r) => on && setRows(r), () => on && setRows([]));
    loadLifeRoutes().then((r) => on && setRoutes(r), () => on && setRoutes([]));
    return () => { on = false; };
  }, [me, version]));

  const range = useMemo(() => periodRange(period, now, offset), [period, now, offset]), isDay = period === 'day';
  const mine = useMemo(() => seen(rows ?? [], work), [rows, work]);
  const here = useMemo(() => within(mine, range).filter(countsInTotals), [mine, range]);
  const hidden = useMemo(() => within(rows ?? [], range).filter((j) => countsInTotals(j) && j.purpose === 'work').length, [rows, range]);
  const lines = useMemo(() => (routes ?? []).filter((r) => work || !r.work), [routes, work]);
  const key = `${me}:${version}:${range.start}:${range.end}:${work}`;
  useEffect(() => {
    if (!rows) return;
    let on = true;
    Promise.all([
      isDay ? loadLifeDay(range.start, range.end, work) : null, period === 'all' ? null : loadNewRoads(range.start, range.end, work), isDay ? 0 : countPhotos(here),
    ]).then(([day, fresh, photos]) => on && setGot({ key, day, fresh, photos: day ? day.photos.length : photos }), () => on && setGot({ key, day: null, fresh: null, photos: 0 }));
    return () => { on = false; };
  }, [key, rows]);
  const g = got?.key === key ? got : null;

  const facts = useMemo(() => factsOf(mine, range, g?.day?.stops, g?.photos), [mine, range, g]);
  const says = useMemo(() => lifeLines(facts, period, fmtDuration), [facts, period]);
  const { title, sub } = lifeTitle(period, offset, now, deviceLocale());
  const earliest = useMemo(() => mine.reduce((m, j) => Math.min(m, j.started_at), now), [mine, now]);
  const canBack = period !== 'all' && range.start > earliest, canOn = period !== 'all' && offset < 0;
  const empty = rows != null && !here.length;

  // ── where the map looks: this stretch, or when it is empty, where the last line was drawn
  const none = rows != null && !rows.length, small = width < 360, heroH = Math.round(Math.max(small ? 400 : 380, Math.min(height * 0.62, 640))), topPad = insets.top + 176, foot = 64;
  const view = useMemo(() => {
    if (!routes || (isDay && !g)) return null;
    let pts = isDay ? g!.day?.tracks.flatMap((x) => x.lines.flat()) ?? [] : lines.filter((r) => r.at >= range.start && r.at < range.end).flatMap((r) => r.lines.flat());
    if (!pts.length) pts = (lines.filter((r) => r.at < range.start).pop() ?? lines[lines.length - 1])?.lines.flat() ?? [];
    const top = topPad + (isDay && g!.photos ? 56 : 0), free = heroH - top - foot, v = viewOf(pts, { width, height: Math.max(110, free) }, 34, 17);
    return v ? { zoom: v.zoom, center: centreFor(v.center, v.zoom, heroH / 2 - (top + free / 2)) } : null;
  }, [routes, lines, g, isDay, range, width, heroH, topPad]);
  const last = useRef(view);
  if (view) last.current = view;
  const eye = view ?? last.current;
  const pins = useMemo(() => (isDay && g?.day && eye ? photoPins(g.day.photos.map((p) => ({ id: p.id, uri: p.uri, missing: p.missing, takenAt: p.takenAt, assumed: p.takenZoneAssumed, at: p.at })), g.day.tracks.map((x) => x.pts), (72 * 40_075_000 * Math.cos((eye.center[1] * Math.PI) / 180)) / (512 * 2 ** eye.zoom)) : []), [isDay, g, eye]);

  // ── moving between days
  const slide = useRef(new Animated.Value(0)).current;
  const go = (p: Period, o: number, dir: number) => {
    setPeriod(p); setOffset(o);
    const n = lifeTitle(p, o, now, deviceLocale());
    AccessibilityInfo.announceForAccessibility(`${n.title}. ${n.sub}`);
    if (still || !dir) return;
    slide.setValue(dir);
    Animated.timing(slide, { toValue: 0, duration: 240, useNativeDriver: true }).start();
  };
  const step = (by: 1 | -1) => { if (by < 0 ? canBack : canOn) go(period, offset + by, by); };
  const stepping = useRef(step); stepping.current = step;
  const swipe = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, m) => Math.abs(m.dx) > 14 && Math.abs(m.dx) > Math.abs(m.dy) * 1.6,
    onPanResponderTerminationRequest: () => false,
    onPanResponderRelease: (_, m) => { if (Math.abs(m.dx) > 48 || Math.abs(m.vx) > 0.4) stepping.current(m.dx > 0 ? -1 : 1); },
  })).current;
  const moving = { opacity: slide.interpolate({ inputRange: [-1, 0, 1], outputRange: [0, 1, 0] }), transform: [{ translateX: slide.interpolate({ inputRange: [-1, 0, 1], outputRange: [-56, 0, 56] }) }] };

  const quiet = empty ? quietWords(period, offset, !!rows!.length, hidden > 0 && !work) : null;
  const before = empty && isDay ? dayBefore(mine, range.start) : null;
  const playable = SHOW.trips && isDay && !recording && !!g?.day?.tracks.some((x) => x.lines.length);
  const flat = isDay && g?.day && here.length > 0 && !g.day.tracks.some((x) => x.lines.length); // recorded, but too few points for a line
  const chips = useMemo(() => (isDay ? [] : recordedIn(mine, range)), [isDay, mine, range]);
  const order = useMemo(() => (isDay ? inTheOrder([...here], facts.stops) : []), [isDay, here, facts]);
  const time = (x: number) => new Date(x).toLocaleTimeString(deviceLocale(), { hour: 'numeric', minute: '2-digit' });
  const ink = t.headerText;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 36 }}>
        <View {...swipe.panHandlers} style={{ height: heroH, backgroundColor: t.header, overflow: 'hidden' }}>
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} accessible accessibilityRole="image"
            accessibilityLabel={empty ? `Map. ${quiet!.title}` : `Map of ${title}, ${sub}. ${says.map((x) => `${x.big} ${x.words}`).join(', ')}`}>
            {/* no second map beside a recording: a plain drawing until it's finished */}
            {recording ? <View style={{ position: 'absolute', left: 0, right: 0, top: topPad - 30, bottom: 0 }}><DayThumb trips={lines.filter((r) => r.at >= range.start && r.at < range.end).map((r) => ({ segs: r.lines, color: r.walk ? WALK_COLOR : DRIVE_COLOR }))} width={width} height={heroH - topPad + 30} style={{ borderRadius: 0 }} /></View>
              : eye ? <LifeMap routes={lines} day={g?.day ?? null} fresh={g?.fresh ?? null} start={range.start} end={range.end} isDay={isDay} still={still} view={eye} pins={pins} /> : none ? <View style={{ alignItems: 'center', paddingTop: topPad + 24 }}><Patch motif="trailhead" palette="forest" size={Math.min(220, heroH - topPad - 80)} /></View> : null}
          </View>
          <Svg pointerEvents="none" width={width} height={topPad + 50} style={{ position: 'absolute', left: 0, top: 0 }}>
            <Defs><LinearGradient id="life-sky" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={t.header} /><Stop offset="0.6" stopColor={t.header} /><Stop offset="1" stopColor={t.header} stopOpacity="0" /></LinearGradient></Defs>
            <Rect width={width} height={topPad + 50} fill="url(#life-sky)" />
          </Svg>
          <Row gap={2} style={{ paddingTop: insets.top + 6, paddingLeft: 6, paddingRight: 10 }}>
            <IconButton icon="chevron-back" label="Back" bg="transparent" color={ink} onPress={() => (router.canGoBack() ? router.back() : router.dismissTo('/'))} />
            <View accessibilityRole="tablist" style={{ flex: 1, flexDirection: 'row', justifyContent: 'flex-end' }}>
              {PERIODS.map((p) => (
                <Pressable key={p} onPress={() => go(p, p === 'all' || period === 'all' ? 0 : offsetOf(p, Math.min(range.end - 1, now), now), 0)} accessibilityRole="tab" accessibilityState={{ selected: p === period }} accessibilityLabel={p === 'all' ? 'Everything' : NAMES[p]}
                  style={{ minWidth: small ? 40 : 48, minHeight: 48, flexShrink: 1, paddingHorizontal: small ? 4 : 6, alignItems: 'center', justifyContent: 'center' }}>
                  <T cap={small ? 1 : 1.15} numberOfLines={1} style={{ fontSize: small ? 15 : 16, lineHeight: 20, fontWeight: p === period ? '800' : '600', opacity: p === period ? 1 : 0.78 }} color={ink}>{NAMES[p]}</T>
                  <View style={{ height: 4, width: 22, borderRadius: 2, marginTop: 3, backgroundColor: p === period ? t.cta : 'transparent' }} />
                </Pressable>
              ))}
            </View>
          </Row>
          <Animated.View style={[{ paddingHorizontal: 20, paddingTop: 6 }, moving]}>
            <T cap={1.1} numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: 'Barlow_700Bold', fontSize: 56, lineHeight: 68, letterSpacing: -1.6, marginTop: -4, marginBottom: -4 }} color={ink}>{title}</T>
            <T cap={1.2} numberOfLines={1} style={{ fontSize: 18, lineHeight: 23, fontWeight: '700' }} color={ink}>{sub}</T>
          </Animated.View>
          <View style={{ position: 'absolute', left: 16, right: 16, bottom: 42, flexDirection: 'row', justifyContent: 'space-between' }}>
            {canBack ? <IconButton icon="chevron-back" size={52} label={`Earlier: ${lifeTitle(period, offset - 1, now, deviceLocale()).title}, ${lifeTitle(period, offset - 1, now, deviceLocale()).sub}`} onPress={() => step(-1)} /> : <View />}
            {canOn ? <IconButton icon="chevron-forward" size={52} label={`Later: ${lifeTitle(period, offset + 1, now, deviceLocale()).title}, ${lifeTitle(period, offset + 1, now, deviceLocale()).sub}`} onPress={() => step(1)} /> : null}
          </View>
        </View>

        <View {...swipe.panHandlers} style={{ marginTop: -28, borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: t.bg, paddingHorizontal: 20, paddingTop: 20 }}>
          {recording ? (
            <Row gap={10} style={{ marginBottom: 16 }}><Ionicons name="radio-button-on" size={20} color={t.record} /><T style={{ flex: 1, fontWeight: '700' }}>Recording now. It joins your day when you finish.</T></Row>
          ) : null}
          {playable ? (
            <Pressable onPress={() => router.push({ pathname: '/trip/play', params: { id: `day:${range.start}` } })} accessibilityRole="button" accessibilityLabel={`Play ${title}`}
              style={({ pressed }) => ({ minHeight: 64, borderRadius: 20, backgroundColor: t.cta, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, marginBottom: 18, opacity: pressed ? 0.85 : 1 })}>
              <Ionicons name="play" size={26} color={t.ctaText} /><T cap={1.3} style={{ fontFamily: 'Barlow_700Bold', fontSize: 23, lineHeight: 28 }} color={t.ctaText}>{offset === 0 ? 'Play my day' : 'Play this day'}</T>
            </Pressable>
          ) : null}
          <Animated.View style={[{ gap: 14 }, moving]}>
            {quiet ? (
              <View style={{ gap: 6, paddingTop: 4 }}>
                <T style={{ fontFamily: 'Barlow_700Bold', fontSize: 28, lineHeight: 32 }}>{quiet.title}</T>
                <T style={{ fontSize: 17, lineHeight: 24 }}>{quiet.text}</T>
              </View>
            ) : says.map((x) => <Line key={x.key} x={x} />)}
            {flat ? <T variant="small">The phone recorded too few places to draw a line.</T> : null}
          </Animated.View>
        </View>

        <View style={{ paddingHorizontal: 20, gap: 14, paddingTop: 16 }}>
          {isDay && g?.day?.photos.some((p) => p.uri && !p.missing) ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}>
              {g.day.photos.filter((p) => p.uri && !p.missing).map((p, i) => <Image key={p.id} source={{ uri: p.uri! }} accessibilityLabel={p.caption || `Your photo ${i + 1}`} style={{ width: 132, height: 132, borderRadius: 18, backgroundColor: t.cardAlt }} />)}
            </ScrollView>
          ) : null}
          {chips.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}>
              {chips.map((c) => {
                const d = new Date(c.start), say = c.period === 'day' ? d.toLocaleDateString(deviceLocale(), { weekday: 'short', day: 'numeric' }) : c.period === 'month' ? d.toLocaleDateString(deviceLocale(), { month: 'long' }) : String(d.getFullYear());
                return (
                  <Pressable key={c.start} onPress={() => go(c.period, offsetOf(c.period, c.start, now), 1)} accessibilityRole="button" accessibilityLabel={`Open ${c.period === 'day' ? d.toLocaleDateString(deviceLocale(), { weekday: 'long', day: 'numeric', month: 'long' }) : say}`}
                    style={({ pressed }) => ({ minHeight: 48, borderRadius: 16, paddingHorizontal: 16, justifyContent: 'center', backgroundColor: t.cardAlt, opacity: pressed ? 0.7 : 1 })}>
                    <T style={{ fontWeight: '800' }}>{say}</T>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}
          {before != null ? <Link icon="arrow-back" title={`See ${new Date(before).toLocaleDateString(deviceLocale(), { weekday: 'long', day: 'numeric', month: 'long' })}`} onPress={() => go('day', offsetOf('day', before, now), -1)} /> : null}
          {empty && !recording && offset === 0 ? <Link icon="play" title="Start recording" onPress={() => router.dismissTo('/')} /> : null}
          {hidden && !(quiet && work) ? <Link icon="briefcase-outline" title={work ? 'Leave work out' : hidden === 1 ? '1 work journey is left out. Show it' : `${hidden} work journeys are left out. Show them`} onPress={() => setWork(!work)} /> : null}

          {order.length > 1 ? (
            <View style={{ marginTop: 8 }}>
              <T style={{ fontFamily: 'Barlow_700Bold', fontSize: 26, lineHeight: 31, marginBottom: 6 }}>How it went</T>
              {order.map((m, i) => {
                const j = m.journey, walk = j?.activity === 'walk';
                const name = j ? j.title ?? (walk ? 'Walk' : j.role === 'passenger' ? 'Passenger trip' : 'Drive') : m.stop!.name ?? 'A stop';
                const stay = m.stop?.end != null ? m.stop.end - m.stop.at : 0;
                const small = j ? (j.distance_m >= 10 ? howFar(j.distance_m) : 'Too small to measure') : stay >= 60_000 ? `Stopped for ${fmtDuration(stay)}` : 'Stopped here';
                const body = (
                  <>
                    <View style={{ width: 20, alignSelf: 'stretch', alignItems: 'center' }}>
                      <View style={{ width: 4, height: 22, backgroundColor: i ? t.border : 'transparent' }} />
                      <View style={{ width: j ? 18 : 12, height: j ? 18 : 12, borderRadius: 9, backgroundColor: j ? (walk ? WALK_COLOR : DRIVE_COLOR) : t.muted }} />
                      <View style={{ width: 4, flex: 1, backgroundColor: i < order.length - 1 ? t.border : 'transparent' }} />
                    </View>
                    <View style={{ flex: 1, paddingVertical: 12 }}>
                      <T style={{ fontWeight: '800', fontSize: 17, lineHeight: 22 }} numberOfLines={2}>{name}</T>
                      <T variant="small">{time(m.at)} · {small}</T>
                    </View>
                    {j ? <Ionicons name="chevron-forward" size={18} color={t.muted} /> : null}
                  </>
                );
                const box = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 14, minHeight: 60 };
                return j ? <Pressable key={j.id} onPress={() => router.push(`/journey/${j.id}`)} accessibilityRole="button" accessibilityLabel={`${time(m.at)}, ${name}, ${small}`} style={({ pressed }) => [box, pressed && { opacity: 0.6 }]}>{body}</Pressable>
                  : <View key={`s${m.at}-${i}`} accessible accessibilityLabel={`${time(m.at)}, ${name}, ${small}`} style={box}>{body}</View>;
              })}
            </View>
          ) : order.length === 1 && order[0].journey ? <Link icon="map-outline" title="See the journey" onPress={() => router.push(`/journey/${order[0].journey!.id}`)} /> : null}

          {rows?.length ? <Link icon="expand" title="Open on the live map" onPress={() => { store.set({ mapRange: period === 'all' ? ALL_TIME : periodMapRange(period, offset, now), viewMode: { kind: 'purpose', show: [...PURPOSE_KEYS].filter((k) => work || k !== 'work') } }); openLiveMap(); }} /> : null}
          <T variant="small" style={{ marginTop: 4 }}>
            {here.length && !isDay ? `Bright lines are ${period === 'all' ? 'everywhere you’ve recorded' : `this ${period}`}.${period === 'all' ? '' : ' Faint lines came before.'}${g?.fresh?.length ? ' The glow is road that was new to you.' : ''} ` : ''}
            Only what the phone recorded, and only for you. Map © OpenStreetMap contributors, OpenMapTiles, OpenFreeMap.
          </T>
        </View>
      </ScrollView>
    </View>
  );
}

function Line({ x }: { x: LifeLine }) {
  const t = useTheme(), i = ICON[x.key];
  return (
    <View accessible accessibilityLabel={`${x.big} ${x.words}${x.small ? `. ${x.small}` : ''}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      <View style={{ width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: i.color ?? t.primary }}><Ionicons name={i.icon} size={24} color={i.color ? '#fff' : t.primaryText} /></View>
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 7 }}>
          <T cap={1.4} style={{ fontFamily: 'Barlow_700Bold', fontSize: 27, lineHeight: 32, letterSpacing: -0.4 }}>{x.big}</T>
          {x.words ? <T cap={1.4} style={{ fontFamily: 'Barlow_700Bold', fontSize: 19, lineHeight: 26 }}>{x.words}</T> : null}
        </View>
        {x.small ? <T style={{ fontSize: 15, lineHeight: 20 }} color={t.muted}>{x.small}</T> : null}
      </View>
    </View>
  );
}

function Link({ icon, title, onPress }: { icon: any; title: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title} style={({ pressed }) => ({ minHeight: 52, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: t.cardAlt, opacity: pressed ? 0.7 : 1 })}>
      <Ionicons name={icon} size={20} color={t.primary} /><T style={{ flex: 1, fontWeight: '700' }}>{title}</T>
    </Pressable>
  );
}
