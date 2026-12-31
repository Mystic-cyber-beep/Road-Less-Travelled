import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Stay, TripDay, TripExtras, TripPlan, dayDate, foldEmpty, friendOf, legsOf, nights } from '../core/bigTrip';
import { Board, Pin, pinLabel } from '../core/pins';
import { MODE_INFO, StoryLeg } from '../core/tripStory';
import { clockAt } from '../core/tripTime';
import { makeDays, putOnDay, useWay } from '../services/trips';
import { moveInItinerary } from '../services/pins';
import { mapState } from '../state/mapState';
import { toast } from '../state/store';
import { useTheme } from '../theme';
import { LampPicture } from './Lamp';
import { Sheet } from './PinButton';
import { Back, PinnedPrint } from './PinUp';
import { dayWords, whenWords } from './TripParts';
import { TripWayMap } from './TripWayMap';
import { Button, T } from './ui';

const ROAD = 46;
/**
 * The trip, planned: the board of everybody's ideas, and under it the days as a road with a street light at each. A day's light is
 * on once there is something to do on it: a place, the plane, or somewhere to stay.
 */
export function TripPlanTab({ board, plan, pins, extras, width, onAdd }: { board: Board; plan: TripPlan; pins: Pin[]; extras: TripExtras; width: number; onAdd: () => void }) {
  const t = useTheme(), w = width - 40, legs = useMemo(() => legsOf(plan.days), [plan.days]), way = useWay(legs, true);
  const [moving, setMoving] = useState<Pin | null>(null), [busy, setBusy] = useState(false), on = plan.days.findIndex((d) => d.pins.some((p) => p.id === moving?.id));
  const by = (p: Pin) => friendOf(extras, p.id), openBoard = () => router.push({ pathname: '/trip/board', params: { id: board.id } });
  const put = async (i: number | null) => { const p = moving!; setMoving(null); try { await putOnDay(board.id, p.id, i); } catch { toast('That didn’t save. Try again.', 'alert-circle-outline'); } };
  const share = async () => {
    setBusy(true);
    try { if (!(await makeDays(board.id, plan.days.flatMap((d) => d.legs), extras.stays, mapState.userPos))) toast('Those don’t fit together. Press one to choose its day.', 'calendar-outline'); }
    catch { toast('The days couldn’t be made. Try again.', 'alert-circle-outline'); }
    setBusy(false);
  };
  if (!pins.length && !plan.legs.length && !plan.stays.length && !plan.days.some((d) => d.legs.length || d.arrive.length)) {
    return <View style={{ borderRadius: 18, overflow: 'hidden', height: 260 }}><Back look="sea" dark={t.dark}><View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16 }}>
      <T center color={t.dark ? '#F4F7F2' : '#0C2B31'} style={{ fontSize: 24, lineHeight: 30, fontWeight: '800' }}>Where shall we go?</T><Button title="Pin a place" icon="add" kind="paper" size="lg" onPress={onAdd} /></View></Back></View>;
  }
  const pw = Math.floor((w - ROAD - 16) / 2), few = pins.slice(0, 4), bw = Math.floor((w - 24 - (few.length - 1) * 12) / Math.max(3, few.length));
  return (
    <View style={{ gap: 24 }}>
      {pins.length ? <Pressable onPress={openBoard} accessibilityRole="button" accessibilityLabel={`The board, ${pins.length} places. Opens it`} style={{ borderRadius: 18, overflow: 'hidden' }}>
        <Back look="sea" dark={t.dark}><View style={{ flexDirection: 'row', gap: 12, paddingHorizontal: 12, paddingTop: 18, paddingBottom: 18, justifyContent: 'center' }}>
          {few.map((p, i) => <View key={p.id} style={{ marginTop: i % 2 ? 14 : 0 }}><PinnedPrint pin={p} width={bw} tall={Math.round(bw * 0.86)} bare by={by(p)} /></View>)}</View></Back>
      </Pressable> : null}
      {plan.pins.length ? <Button title={busy ? 'Making the days' : plan.pins.length === pins.length ? 'Make the days' : `Find days for ${plan.pins.length} more`} icon="calendar-outline" kind="secondary" size="lg" loading={busy} onPress={share} /> : null}
      <View>
        {foldEmpty(plan.days).map((x, k, all) => 'day' in x ? (
          <DayRow key={x.at} n={x.at} d={x.day} last={k === all.length - 1} title={x.day.day?.label && !/^Day \d+$/.test(x.day.day.label) ? x.day.day.label : `Day ${x.at + 1}`}>
            {x.day.legs.map((l) => <LegLine key={l.id} l={l} trip={board.id} />)}
            {x.day.arrive.map((s) => <StayLine key={s.id} s={s} trip={board.id} />)}
            {x.day.pins.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 14, paddingTop: 6 }}>{x.day.pins.map((p) => <PinnedPrint key={p.id} pin={p} width={pw} tall={Math.round(pw * 0.74)} by={by(p)} onPress={() => setMoving(p)} />)}</View> : null}
          </DayRow>
        ) : (
          <DayRow key={x.at} n={x.at} d={null} last={k === all.length - 1} title={`Days ${x.at + 1} to ${x.to + 1}`} sub={board.startsAt != null ? whenWords(dayDate(board, x.at), dayDate(board, x.to)) : null}>
            <T color={t.muted}>Nothing yet</T>
          </DayRow>
        ))}
      </View>
      {plan.legs.length || plan.stays.length ? <View style={{ gap: 4 }}><T header variant="displaySm">No day yet</T>{plan.legs.map((l) => <LegLine key={l.id} l={l} trip={board.id} day />)}{plan.stays.map((s) => <StayLine key={s.id} s={s} trip={board.id} />)}</View> : null}
      {legs.length ? <Pressable onPress={() => router.push({ pathname: '/trip/way', params: { id: board.id } })} accessibilityRole="button" accessibilityLabel="See the whole way" style={({ pressed }) => ({ gap: 8, opacity: pressed ? 0.85 : 1 })}>
        <View style={{ borderRadius: 18, overflow: 'hidden' }}><TripWayMap days={plan.days} legs={legs} way={way} width={w} height={Math.round(w * 0.56)} quiet /></View>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}><T variant="displaySm" style={{ flex: 1 }}>The whole way</T><T cap={1.5} color={t.muted} style={{ fontSize: 12, lineHeight: 16 }}>Map © OpenStreetMap</T></View>
      </Pressable> : null}
      <Sheet visible={!!moving} onClose={() => setMoving(null)} title={moving ? pinLabel(moving) : ''}>
        <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 12, gap: 8 }}>
          {plan.days.map((d, i) => (i === on ? null : <Button key={i} title={`Move to day ${i + 1}${d.date != null ? `, ${dayWords(d.date)}` : ''}`} kind="secondary" onPress={() => put(i)} />))}
          {on < 0 ? null : <>
            {plan.days[on].pins[0]?.id !== moving?.id ? <Button title="Go there earlier that day" icon="arrow-up" kind="ghost" onPress={async () => { const p = moving!; setMoving(null); await moveInItinerary(board.id, p.id, -1); }} /> : null}
            <Button title="Take it off the day" kind="ghost" onPress={() => put(null)} />
          </>}
        </ScrollView>
      </Sheet>
    </View>
  );
}
/** One day on the road: its light, its name, and what is on it. */
function DayRow({ n, d, title, sub, last, children }: { n: number; d: TripDay | null; title: string; sub?: string | null; last: boolean; children: React.ReactNode }) {
  const t = useTheme(), full = !!d && (d.pins.length > 0 || d.legs.length > 0 || d.arrive.length > 0), when = sub ?? (d?.date != null ? dayWords(d.date) : null);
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
  return <Line icon={MODE_INFO[l.mode].icon as keyof typeof Ionicons.glyphMap} title={l.title || MODE_INFO[l.mode].label} sub={[day && l.start != null ? dayWords(l.start) : '', at && to ? `${at} to ${to}` : at, l.flightNo ?? ''].filter(Boolean).join(', ')} onPress={() => router.push({ pathname: '/trip/leg', params: { trip, leg: l.id } })} />;
}
function StayLine({ s, trip }: { s: Stay; trip: string }) {
  const n = nights(s);
  return <Line icon="bed-outline" title={s.name} sub={n ? `${n} night${n === 1 ? '' : 's'}` : s.from == null ? '' : dayWords(s.from)} onPress={() => router.push({ pathname: '/trip/stay', params: { trip, stay: s.id } })} />;
}
