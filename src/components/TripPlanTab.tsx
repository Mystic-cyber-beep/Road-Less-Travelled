import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { MOST_DAYS, Stay, TripDay, TripExtras, TripPlan, dayDate, foldEmpty, friendOf, legsOf, nights, wholeDay } from '../core/bigTrip';
import { Board, Pin, pinLabel } from '../core/pins';
import { MODE_INFO, StoryLeg } from '../core/tripStory';
import { clockAt } from '../core/tripTime';
import { goEarlier, makeDays, putOnDay, shutPins, useWay } from '../services/trips';
import { mapState } from '../state/mapState';
import { toast } from '../state/store';
import { useSky, useTheme } from '../theme';
import { LampPicture } from './Lamp';
import { Sheet } from './PinButton';
import { PinnedPrint, TinyPrint, boardOf } from './PinUp';
import { dayWords, whenWords } from './TripParts';
import { TripWayMap } from './TripWayMap';
import { Button, T } from './ui';

const ROAD = 46;
/**
 * The trip, planned: the board of everybody's ideas, and under it the days as a road with a street light at each. A day's light is
 * on once there is something to do on it: a place, the plane, or somewhere to stay.
 */
export function TripPlanTab({ board, plan, pins, extras, width, onAdd }: { board: Board; plan: TripPlan; pins: Pin[]; extras: TripExtras; width: number; onAdd: () => void }) {
  const t = useTheme(), sky = useSky(), w = width - 40, legs = useMemo(() => legsOf(plan.days), [plan.days]), way = useWay(board.id, legs), shut = useMemo(() => shutPins(plan.pins), [plan.pins]), left = plan.pins.length - shut.length;
  const [moving, setMoving] = useState<Pin | null>(null), [busy, setBusy] = useState(false), on = plan.days.findIndex((d) => d.pins.some((p) => p.id === moving?.id));
  const pw = Math.floor((w - ROAD - 16) / 2), by = (p: Pin) => friendOf(extras, p.id), openBoard = () => router.push({ pathname: '/trip/board', params: { id: board.id } });
  const put = async (i: number | null) => { const p = moving!; setMoving(null); try { await putOnDay(board.id, p.id, i); } catch { toast('That didn’t save. Try again.', 'alert-circle-outline'); } };
  const print = (p: Pin) => <PinnedPrint key={p.id} pin={p} width={pw} tall={Math.round(pw * 0.74)} by={by(p)} hint="Chooses its day" onPress={setMoving} />;
  const share = async () => {
    setBusy(true);
    try { if (!(await makeDays(board.id, plan.days.flatMap((d) => d.legs), extras.stays, mapState.userPos))) toast('Those don’t fit together. Press one to choose its day.', 'calendar-outline'); }
    catch { toast('The days couldn’t be made. Try again.', 'alert-circle-outline'); }
    setBusy(false);
  };
  if (!pins.length && !plan.legs.length && !plan.stays.length && !plan.days.some((d) => d.legs.length || d.arrive.length)) {
    return <LinearGradient colors={boardOf(sky)} locations={[0, 0.34, 1]} style={{ borderRadius: 18, minHeight: 260, justifyContent: 'center', padding: 24, gap: 16 }}>
      <T center color={sky.skyText} style={{ fontSize: 24, lineHeight: 30, fontWeight: '800' }}>Where shall we go?</T><Button title="Pin a place" icon="add" kind="paper" size="lg" onPress={onAdd} />
    </LinearGradient>;
  }
  const few = pins.slice(0, 4), bw = Math.floor((w - 24 - (few.length - 1) * 12) / Math.max(3, few.length));
  return (
    <View style={{ gap: 24 }}>
      {pins.length ? <Pressable onPress={openBoard} accessibilityRole="button" accessibilityLabel={`The board, ${pins.length} place${pins.length === 1 ? '' : 's'}. Opens it`} style={({ pressed }) => ({ borderRadius: 18, overflow: 'hidden', opacity: pressed ? 0.85 : 1 })}>
        <LinearGradient colors={boardOf(sky)} locations={[0, 0.34, 1]} style={{ flexDirection: 'row', gap: 12, paddingHorizontal: 12, paddingTop: 18, paddingBottom: 22, justifyContent: 'center' }}>
          {few.map((p, i) => <TinyPrint key={p.id} pin={p} width={bw} head={18} by={by(p)} style={{ marginTop: i % 2 ? 14 : 0 }} />)}</LinearGradient>
      </Pressable> : null}
      {left ? <Button title={busy ? 'Making the days' : plan.pins.length === pins.length ? 'Make the days' : `Find days for ${left} more`} icon="calendar-outline" kind="secondary" size="lg" loading={busy} onPress={share} /> : null}
      {legs.length ? <Pressable onPress={() => router.push({ pathname: '/trip/way', params: { id: board.id } })} accessibilityRole="button" accessibilityLabel="See the whole way" style={({ pressed }) => ({ gap: 8, opacity: pressed ? 0.85 : 1 })}>
        <View pointerEvents="none" style={{ borderRadius: 18, overflow: 'hidden' }}><TripWayMap days={plan.days} legs={legs} way={way} width={w} height={Math.round(w * 0.62)} quiet /></View>
        <T variant="displaySm">The whole way</T>
      </Pressable> : null}
      <View>
        {foldEmpty(plan.days).map((x, k, all) => 'day' in x ? (
          <DayRow key={x.at} d={x.day} last={k === all.length - 1} title={`Day ${x.at + 1}`} called={x.day.day?.label && !/^Day \d+$/.test(x.day.day.label) ? x.day.day.label : null}>
            {x.day.legs.map((l) => <LegLine key={l.id} l={l} trip={board.id} />)}
            {x.day.arrive.map((s) => <StayLine key={s.id} s={s} trip={board.id} />)}
            {x.day.pins.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 14, paddingTop: 6 }}>{x.day.pins.map((p) => print(p))}</View> : null}
          </DayRow>
        ) : (
          <DayRow key={x.at} d={null} last={k === all.length - 1} title={`Days ${x.at + 1} to ${x.to + 1}`} sub={board.startsAt != null ? whenWords(dayDate(board, x.at), dayDate(board, x.to)) : null}>
            <T color={t.muted}>Nothing yet</T>
          </DayRow>
        ))}
      </View>
      {plan.pins.length || plan.legs.length || plan.stays.length ? <View style={{ gap: 4 }}><T header variant="displaySm">No day yet</T>{plan.pins.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 14, paddingTop: 12, paddingBottom: 6 }}>{plan.pins.map(print)}</View> : null}{shut.length ? <T color={t.muted}>{`Closed for now, so not given a day: ${shut.map((p) => pinLabel(p)).join(', ')}.`}</T> : null}{plan.legs.map((l) => <LegLine key={l.id} l={l} trip={board.id} day />)}{plan.stays.map((s) => <StayLine key={s.id} s={s} trip={board.id} />)}</View> : null}
      <Sheet visible={!!moving} onClose={() => setMoving(null)} title={moving ? pinLabel(moving) : ''}>
        <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 12, gap: 8 }}>
          {plan.days.map((d, i) => (i === on ? null : <Button key={i} title={`Move to day ${i + 1}${d.date != null ? `, ${dayWords(d.date)}` : ''}`} kind="secondary" onPress={() => put(i)} />))}
          {board.startsAt == null && plan.days.length < MOST_DAYS ? <Button title={`Move to day ${plan.days.length + 1}`} icon="add" kind="secondary" onPress={() => put(plan.days.length)} /> : null}
          {on < 0 ? null : <>
            {plan.days[on].pins[0]?.id !== moving?.id ? <Button title="Go there earlier that day" icon="arrow-up" kind="ghost" onPress={async () => { const p = moving!; setMoving(null); try { await goEarlier(board.id, p.id); } catch { toast('That didn’t save. Try again.', 'alert-circle-outline'); } }} /> : null}
            <Button title="Take it off the day" kind="ghost" onPress={() => put(null)} />
          </>}
        </ScrollView>
      </Sheet>
    </View>
  );
}
/** One day on the road: its light, its name, and what is on it. */
function DayRow({ d, title, called, sub, last, children }: { d: TripDay | null; title: string; /** what the person named it themselves */ called?: string | null; sub?: string | null; last: boolean; children: React.ReactNode }) {
  const t = useTheme(), full = !!d && (d.pins.length > 0 || d.legs.length > 0 || d.arrive.length > 0), when = [called, sub ?? (d?.date != null ? dayWords(d.date) : null)].filter(Boolean).join(', ');
  return (
    <View style={{ flexDirection: 'row' }}>
      <View style={{ width: ROAD }}>
        <View style={{ position: 'absolute', left: 13, top: 46, bottom: last ? 12 : -46, width: 5, borderRadius: 3, backgroundColor: full ? '#FFC24A' : t.border }} />
        <View style={{ marginLeft: -20, marginTop: -28 }}><LampPicture h={40} on={full ? 1 : 0} day={!t.dark} lean={1} /></View>
      </View>
      <View style={{ flex: 1, paddingBottom: 26, gap: 4 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 10, minHeight: 34 }}><T header variant="display">{title}</T>{when ? <T color={t.muted} style={{ fontWeight: '700' }}>{when}</T> : null}</View>
        {full || !d ? children : <T color={t.muted}>Nothing yet</T>}
      </View>
    </View>
  );
}
function Line({ icon, title, sub, onPress }: { icon: keyof typeof Ionicons.glyphMap; title: string; sub: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={[title, sub].filter(Boolean).join(', ')} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, opacity: pressed ? 0.7 : 1 })}>
      <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: t.cardAlt, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={icon} size={20} color={t.primary} /></View>
      <View style={{ flex: 1 }}><T style={{ fontSize: 17, lineHeight: 22, fontWeight: '800' }}>{title}</T>{sub ? <T variant="small">{sub}</T> : null}</View>
    </Pressable>
  );
}
function LegLine({ l, trip, day }: { l: StoryLeg; trip: string; day?: boolean }) {
  const at = l.start == null ? '' : clockAt(l.start, l.startTz), to = l.end == null ? '' : clockAt(l.end, l.endTz);
  return <Line icon={MODE_INFO[l.mode].icon as keyof typeof Ionicons.glyphMap} title={l.title || MODE_INFO[l.mode].label} sub={[day && l.start != null ? dayWords(wholeDay(l.start, l.startTz)) : '', at && to ? `${at} to ${to}` : at, l.flightNo ?? ''].filter(Boolean).join(', ')} onPress={() => router.push({ pathname: '/trip/leg', params: { trip, leg: l.id } })} />;
}
function StayLine({ s, trip }: { s: Stay; trip: string }) {
  const n = nights(s);
  return <Line icon="bed-outline" title={s.name} sub={n ? `${n} night${n === 1 ? '' : 's'}` : s.from == null ? '' : dayWords(s.from)} onPress={() => router.push({ pathname: '/trip/stay', params: { trip, stay: s.id } })} />;
}
