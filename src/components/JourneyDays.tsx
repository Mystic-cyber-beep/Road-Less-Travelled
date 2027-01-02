import { setMapRange } from '../services/mapRange';
import { newMetres, newRoadWords } from '../core/newRoad';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import React, { memo, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SHOW } from '../config/release';
import { LonLat } from '../core/geo';
import { Day, DayFacts, JourneyRow, dayFacts, dayStatus, dayTitle, farWords, keptLine, kmWords, nameOf } from '../core/journeyDays';
import { farOf, isMixed, outingsOf } from '../core/oneOuting';
import { dayRange } from '../core/mapRange';
import { PURPOSES, effectivePurpose } from '../core/purpose';
import { softArea } from '../core/smallWalks';
import { photoCount, worthACard } from '../core/tripCard';
import { WALK_COLOR } from '../core/walk';
import { WAY, tripLines, useRouteMap } from '../services/placeMaps';
import { firstCard } from '../services/tripCard';
import { showOnMap } from '../services/placeActions';
import { dateWords, deviceLocale, fmtDuration, fmtKm, radius, useTheme } from '../theme';
import { DayThumb } from './art';
import { PurposePill } from './brand';
import { Sheet } from './PinButton';
import { DayLit } from './DayLit';
import { FirstTimeCard, TripPicture } from './SmallSteps';
import { OutingStops } from './TripStops';
import { BigRow, Button, Row, SquareButton, T, holdsButtons, rowWords } from './ui';
import { fmtCount } from '../core/units';

/** Your own photo of the day, or else where you went, drawn on the map of the very place. */
function DayPicture({ f, day, width, height }: { f: DayFacts; day: Day; width: number; height: number }) {
  const soft = useMemo(() => closeIn(f, day), [f, day]), map = useDayMap(f, day), [lines, setLines] = useState<LonLat[][]>([]);
  // no map picture (still being drawn, or no reception): the line alone, a moment later so a picture already kept comes first
  useEffect(() => {
    if (f.photo || map || soft || !f.segs.length) return;
    let live = true;
    const id = setTimeout(() => { linesOf(day).then((l) => { if (live) setLines(l); }).catch(() => {}); }, 1200);
    return () => { live = false; clearTimeout(id); };
  }, [f, map, soft, day]);
  const trips = useMemo(() => [{ segs: lines, color: WAY.dark.line }], [lines]);
  if (soft && !f.photo) return <TripPicture line={soft} walk width={width} height={height} />;
  if (f.photo || map) return <Image source={{ uri: (f.photo ?? map) as string }} style={{ width, height }} contentFit="cover" transition={200} />;
  return <DayThumb trips={trips} width={width} height={height} night seed={day.start % 97} style={{ borderRadius: 0 }} />;
}
const linesOf = (day: Day) => tripLines(day.items, (id) => keptLine(day.items.find((j) => j.id === id)!));
/** A day of only small walks, such as a few laps of a garden: shown as roughly where, never a scribble that looks like a path. */
const closeIn = (f: DayFacts, day: Day): LonLat[] | null => { const p = f.segs.flat(); return p.length && day.items.every((j) => j.activity === 'walk') && softArea(p) ? p : null; };
const useDayMap = (f: DayFacts, day: Day) => useRouteMap(f.photo || closeIn(f, day) ? null : f.pic, () => linesOf(day), 'dark'); // at night, like the big ones, whatever the app's colours

/** The two newest days: where you went, lit up at night. The newest is `big`. Pressing it opens the day. */
export const DayFeature = memo(function DayFeature({ day, width, big, late, steps, onOpen, name: as }: { /** what it is called, when that isn't its date: "Day 2" */ name?: string; day: Day; width: number; big?: boolean; /** of the whole day, in words; none when it isn't known */ steps?: string; /** trips whose start was missed */ late: ReadonlySet<string>; onOpen: (day: Day) => void }) {
  const f = useMemo(() => dayFacts(day), [day]), { height, fontScale } = useWindowDimensions(), inset = useSafeAreaInsets(), t = useTheme(), play = SHOW.trips && f.done && !!big;
  const status = dayStatus(day), title = as ?? dayTitle(day.start), name = nameOf(f, late.has(day.items[0].id)), missed = day.items.some((j) => late.has(j.id)) ? 'The start wasn’t recorded' : '';
  // the newest is as tall as leaves "Watch it again" clear of the bar: everything else down to there is 514 high, and more with bigger words
  // on a small phone the words above stand closer (app/(tabs)/journeys.tsx), and the map may be a low one
  const small = height < 700, room = height - inset.top - inset.bottom - (small ? 430 : 514) - Math.max(0, fontScale - 1) * 260;
  const h = Math.round(big ? Math.max(small ? (fontScale > 1.15 ? 150 : 96) : 200, Math.min(width * 0.94, room)) : width * 0.46), soft = useMemo(() => closeIn(f, day), [f, day]);
  return (
    <View style={{ gap: small && big ? 8 : 12 }}>
      <Pressable testID="day-open" onPress={() => onOpen(day)} accessibilityRole="button" accessibilityLabel={[title, name, status || farWords(f), status ? '' : steps, missed].filter(Boolean).join(', ')} style={({ pressed }) => [{ gap: 10 }, pressed && { opacity: 0.85 }]}>
        <View style={{ width, height: h, borderRadius: radius.photo, overflow: 'hidden' }}>
          {soft ? <TripPicture line={soft} walk width={width} height={h} /> : <DayLit day={day} width={width} height={h} big={big && h > 160} />}
        </View>
        <View>
          <T variant={big ? 'display' : 'displaySm'}>{title}</T>
          <T numberOfLines={2}>{name}</T>
          <T variant="small" color={status === 'Recording now' ? t.record : undefined}>{[status || [farWords(f), steps].filter(Boolean).join(', '), missed].filter(Boolean).join('. ')}</T>
        </View>
      </Pressable>
      {play ? <Button testID="day-play" title="Watch it again" icon="play" kind="secondary" size="lg" onPress={() => playDay(day.start)} /> : null}
    </View>
  );
});

/** Any other day: a small picture of where you went, the day and how far. */
export const DayRow = memo(function DayRow({ day, late, steps, onOpen }: { day: Day; late?: boolean; steps?: string; onOpen: (day: Day) => void }) {
  const t = useTheme();
  const f = useMemo(() => dayFacts(day), [day]);
  const title = f.today ? 'Today' : dateWords(day.start, { weekday: 'long', day: 'numeric' });
  const status = dayStatus(day), name = nameOf(f, !!late);
  return (
    <Pressable testID="day-open" onPress={() => onOpen(day)} accessibilityRole="button" accessibilityLabel={[title, name, farWords(f), steps, status].filter(Boolean).join(', ')}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 84, paddingVertical: 4 }, pressed && { opacity: 0.65 }]}>
      <View style={{ width: 100, height: 76, borderRadius: radius.photo, overflow: 'hidden', backgroundColor: t.cardAlt }}><DayPicture f={f} day={day} width={100} height={76} /></View>
      <View style={{ flex: 1 }}>
        <T variant="displaySm">{title}</T>
        <T numberOfLines={2}>{name}</T>
        <T variant="small" color={status === 'Recording now' ? t.record : undefined}>{status || [farWords(f) || (f.walks ? `${f.walks} ${f.walks === 1 ? 'walk' : 'walks'}` : ''), steps].filter(Boolean).join(', ')}</T>
      </View>
    </Pressable>
  );
});

const playDay = (start: number) => router.push({ pathname: '/trip/play', params: { id: `day:${start}` } });
const mapDay = (start: number, first: LonLat) => { setMapRange(dayRange(start)); showOnMap({ at: first, zoom: 12.5 }); };

/** The one thing to do with a day: watch it again (where trips can be played), or see it on the map. */
export function DayButtons({ day, before }: { day: Day; before?: () => void }) {
  const f = useMemo(() => dayFacts(day), [day]), first = f.segs[0]?.[0], play = SHOW.trips && f.done;
  const map = () => { before?.(); mapDay(day.start, first); };
  if (!play && !first) return null;
  return (
    <Row gap={10}>
      {play ? <Button testID="day-play" title="Watch it again" icon="play" kind="cta" size="lg" style={{ flex: 1 }} onPress={() => { before?.(); playDay(day.start); }} />
        : <Button title="See it on the map" icon="map" kind="cta" size="lg" style={{ flex: 1 }} onPress={map} />}
      {play && first ? <SquareButton icon="map-outline" label="See this day on the map" tall onPress={map} /> : null}
    </Row>
  );
}

/** A day opened up: its picture, every trip in it, and the words you wrote. */
export function DaySheet({ day, onClose, onTag }: { day: Day | null; onClose: () => void; onTag: (j: JourneyRow) => void }) {
  const f = useMemo(() => (day ? dayFacts(day) : null), [day]);
  const t = useTheme(), { width, height } = useWindowDimensions(), w = Math.min(width, 640) - 40, ph = Math.round(Math.min(w * 0.6, height * 0.26));
  // of the trips with something to put on one, the one with the most new road
  const [cardId, setCardId] = useState<string | null>(null);
  useEffect(() => {
    setCardId(null);
    if (!SHOW.postcards || !day) return;
    let on = true;
    firstCard([...day.items].filter((j) => worthACard(j, photoCount(j.photos))).sort((a, b) => newMetres(b) - newMetres(a)).map((j) => j.id)).then((x) => { if (on) setCardId(x); });
    return () => { on = false; };
  }, [day]);
  if (!day || !f) return null;
  const go = (id: string) => { onClose(); router.push(`/journey/${id}`); };
  const outs = outingsOf(day.items), one = outs.length === 1 && isMixed(outs[0]);
  const facts = [one ? 'One outing' : `${day.items.length} ${day.items.length === 1 ? 'trip' : 'trips'}`, farWords(f), f.driving >= 60_000 ? `${fmtDuration(f.driving)} driving` : ''].filter(Boolean).join(', ');
  const last = day.items.filter((j) => j.status === 'complete').pop();
  const card = day.items.find((j) => j.id === cardId);
  return (
    <Sheet visible onClose={onClose} title={f.today ? 'Today' : f.when} subtitle={facts}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 12, gap: 14 }}>
        {f.segs.length || f.photo ? <View style={{ borderRadius: radius.photo, overflow: 'hidden' }}>{f.photo || closeIn(f, day) ? <DayPicture f={f} day={day} width={w} height={ph} /> : <DayLit day={day} width={w} height={ph} />}</View> : null}
        <DayButtons day={day} before={onClose} />
        {card ? <BigRow testID="day-postcard" icon="mail-open-outline" title="See your postcard" sub={day.items.length > 1 ? card.title ?? undefined : undefined} onPress={() => { onClose(); SHOW.postcards && router.push({ pathname: '/postcard', params: { journey: card.id } }); }} /> : null}
        {SHOW.today ? <BigRow icon="map-outline" title="See the whole day" onPress={() => { onClose(); router.push({ pathname: '/life', params: { period: 'day', at: String(day.start) } }); }} /> : null}
        {f.note ? <T style={{ fontStyle: 'italic', fontSize: 18, lineHeight: 25 }}>{f.note}</T> : null}
        {/* in the order it happened; a drive with a walk in it is one outing */}
        <View style={{ gap: 6 }}>{outs.map((o) => {
          const rows = o.map((j) => <TripRow key={j.id} j={j} onTag={() => { onClose(); setTimeout(() => onTag(j), 350); }} onOpen={() => go(j.id)} />);
          return isMixed(o) && !one ? <View key={o[0].id} style={{ borderRadius: 18, borderWidth: 1.5, borderColor: t.border, paddingHorizontal: 12, paddingTop: 12, paddingBottom: 4 }}><OutingHead trips={o} />{rows}</View> : rows;
        })}</View>
        <OutingStops id={`day:${day.start}`} before={onClose} />
        {f.places.length ? <T variant="small">You passed {f.places.slice(0, 8).join(', ')}{f.places.length > 8 ? ` and ${f.places.length - 8} more` : ''}.</T> : null}
        {last && !f.note ? <BigRow icon="create-outline" title="Add a note or a photo" onPress={() => go(last.id)} /> : null}
        <FirstTimeCard day={day.start} width={w} onGo={onClose} />
      </ScrollView>
    </Sheet>
  );
}

/** "One outing": when it was, how far on wheels and how far on foot. */
function OutingHead({ trips }: { trips: JourneyRow[] }) {
  const at = (x: number) => new Date(x).toLocaleTimeString(deviceLocale(), { hour: 'numeric', minute: '2-digit' }), far = farOf(trips), end = trips[trips.length - 1].ended_at;
  const words = [end ? `${at(trips[0].started_at)} to ${at(end)}` : `From ${at(trips[0].started_at)}`, far.driven >= 50 ? `${kmWords(far.driven)} driven` : '', far.walked >= 50 ? `${kmWords(far.walked)} walked` : ''].filter(Boolean).join(', ');
  return <View accessible accessibilityLabel={`One outing. ${words}`} style={{ marginBottom: 4 }}><T variant="displaySm">One outing</T><T variant="small">{words}</T></View>;
}

export function TripRow({ j, onTag, onOpen }: { j: JourneyRow; onTag: () => void; onOpen: () => void }) {
  const t = useTheme();
  const { purpose, guessed } = effectivePurpose(j);
  const walk = j.activity === 'walk';
  const d = new Date(j.started_at);
  const time = d.toLocaleTimeString(deviceLocale(), { hour: 'numeric', minute: '2-digit' });
  const status =
    j.status === 'recording' || j.status === 'paused' ? { label: 'Recording now', color: t.record, icon: 'radio-button-on' } :
    j.status === 'pending' ? { label: 'Waiting to colour in roads', color: t.accent, icon: 'cloud-offline' } :
    j.status === 'processing' ? { label: 'Colouring in roads…', color: t.accent, icon: 'time' } : null;
  const name = j.title ?? (walk ? 'Walk' : j.role === 'passenger' ? 'Passenger trip' : 'Drive');
  const steps = walk && j.steps != null ? `${fmtCount(j.steps)} steps` : '';
  const far = walk && j.distance_m < 50 ? '' : fmtKm(j.distance_m); // “0 m” is a poor thing to say about a walk
  return (
    <Pressable onPress={onOpen} accessibilityLabel={`${name}, ${time}`} {...holdsButtons}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, paddingVertical: 8 }, pressed && { backgroundColor: t.cardAlt }]}>
      <View style={{ width: 4, alignSelf: 'stretch', borderRadius: 2, backgroundColor: walk ? WALK_COLOR : PURPOSES[purpose].color }} />
      <View style={{ flex: 1, minWidth: 0 }} {...rowWords(`${name}, ${time}, ${status ? status.label : far || steps}`)}>
        <T style={{ fontWeight: '800', fontSize: 17, lineHeight: 22 }} numberOfLines={2}>{name}</T>
        {status ? (
          <Row gap={6}><Ionicons name={status.icon as any} size={13} color={status.color} /><T variant="small" color={status.color} numberOfLines={1} style={{ flex: 1 }}>{status.label}</T></Row>
        ) : (
          <T variant="small" numberOfLines={3}>
            {time}{j.moving_ms != null ? `, ${fmtDuration(j.moving_ms)}${walk ? '' : ' driving'}` : j.ended_at ? `, ${fmtDuration(j.ended_at - j.started_at)}` : ''}{far ? `, ${far}` : ''}{steps ? `, ${steps}` : ''}
            {!walk && j.new_m >= 50 ? <T variant="small" color={t.primary} style={{ fontWeight: '700' }}>{`, ${newRoadWords(newMetres(j))} new`}</T> : null}
          </T>
        )}
      </View>
      {!status && !walk ? <PurposePill purpose={purpose} guessed={guessed} onPress={onTag} small /> : null}
      <Ionicons name="chevron-forward" size={16} color={t.muted} />
    </Pressable>
  );
}

