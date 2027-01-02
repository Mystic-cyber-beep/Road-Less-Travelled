import { isShut } from '../../services/closures';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { DurationScale } from '../../components/DurationScale';
import { PinThumb, Sheet } from '../../components/PinButton';
import { PageScroll, PlainPage } from '../../components/PlainPage';
import { PlanMap } from '../../components/PlanMap';
import { PlanStops, whereName } from '../../components/PlanStops';
import { Segmented } from '../../components/brand';
import { EndSheet } from '../../components/PlanEndsPicker';
import { BigRow, Button, Section, T, ToggleRow } from '../../components/ui';
import { LonLat } from '../../core/geo';
import { Outing, fmtBudget, fmtDuration } from '../../core/outings';
import { pinAsPlace, BoardPlan, chooseStart, pinLabel } from '../../core/pins';
import { getHere } from '../../services/exploreActions';
import { saveOuting } from '../../services/outings';
import { DaysMode, DaysPlan, PlannedDay } from '../../core/boardDays';
import { boardHasDays, planBoardDays, saveDaysToBoard } from '../../services/boardDays';
import { boardPins, planBoard, usePins } from '../../services/pins';
import { toast } from '../../state/store';
import { fmtKm, radius, useTheme } from '../../theme';
import { SHOW } from '../../config/release';
import { startTrip } from '../../services/trips';

type Start = { from: LonLat; name: string; pinId?: string };
/** One outing, the pins shared out into days, or the days you arranged on the board */
type Mode = 'one' | 'days' | 'mine';

/**
 * Plan from this board: how long you have, where you're starting (your location, or a pin on the
 * board when the trip is somewhere else), and which pins. The result is a real outing that fits
 * the time there and back, saved like any other (the outing screen follows it).
 */
export default function PlanFromBoard() {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const { id, minutes: m0, mode: mode0 } = useLocalSearchParams<{ id: string; minutes?: string; mode?: Mode }>();
  const s = usePins();
  const board = s.boards.find((b) => b.id === id) ?? null;
  const pins = useMemo(() => (board ? boardPins(s, board.id) : []), [s, board]);
  const [minutes, setMinutes] = useState(Number(m0) || 180);
  const [chosen, setChosen] = useState<Set<string> | null>(null);
  const [here, setHere] = useState<LonLat | null>(null);
  const [start, setStart] = useState<Start | null>(null);
  const [extra, setExtra] = useState(true);
  const [picking, setPicking] = useState(false);
  const [searching, setSearching] = useState<'start' | 'finish' | null>(null);
  const [finish, setFinish] = useState<{ lonlat: LonLat; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [plan, setPlan] = useState<(BoardPlan & { from: LonLat; startName: string }) | null>(null);
  const [mode, setMode] = useState<Mode>(mode0 === 'days' || mode0 === 'mine' ? mode0 : 'one');
  // several days are a trip, and a trip has one page (app/trip/[id].tsx). Where trips aren't shown, and for "Want to go", the days are planned here as they were
  const trips = SHOW.trips && board?.system !== 'wish', several = trips && mode !== 'one';
  useEffect(() => { if (several && board) startTrip(board.id).then(() => router.replace({ pathname: '/trip/[id]', params: { id: board.id, part: 'plan' } }), () => setMode('one')); }, [several, board?.id]);
  const [travel, setTravel] = useState<DaysMode>('base');
  const [days, setDays] = useState<(DaysPlan & { from: LonLat; startName: string }) | null>(null);
  const scroll = useRef<PageScroll>(null), at = useRef(0), due = useRef(false); // `due`: a plan was just asked for, so bring it into view once it is there
  // the days arranged on the board's Itinerary (pins on at least one day)
  const ownDays = useMemo(() => (board ? s.days.filter((d) => d.boardId === board.id && s.entries.some((e) => e.boardId === board.id && e.dayId === d.id)).length : 0), [s, board]);

  const [located, setLocated] = useState(false);
  useEffect(() => {
    // a few seconds at most: without a fix, planning starts from the board or a pin
    const t0 = setTimeout(() => setLocated(true), 6000);
    getHere({ ask: false }).then(setHere).catch(() => setHere(null)).finally(() => { clearTimeout(t0); setLocated(true); });
    return () => clearTimeout(t0);
  }, []);
  useEffect(() => { if (located && board && pins.length && !start) { const c = chooseStart(board, pins, here); if (c) setStart(c); } }, [board?.id, pins.length, here, located]);
  useEffect(() => { setPlan(null); setDays(null); }, [minutes, chosen, start, extra, finish, mode, travel]);
  if (!board || several) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  // a pin whose place is shut stays on the board, but it isn't planned unless you put it back yourself
  const shut = new Set(pins.filter((p) => isShut(pinAsPlace(p))).map((p) => p.id)), sel = chosen ?? new Set(pins.filter((p) => !shut.has(p.id)).map((p) => p.id));
  const toggle = (pid: string) => { const n = new Set(sel); if (n.has(pid)) n.delete(pid); else n.add(pid); setChosen(n); };

  const run = async () => {
    setBusy(true);
    try {
      if (mode === 'one') setPlan(await planBoard(board.id, { minutes, pinIds: [...sel], start, extra, here, finish }));
      else setDays(await planBoardDays(board.id, { minutes, pinIds: [...sel], start, here, finish, mode: mode === 'mine' ? 'mine' : travel }));
      due.current = true;
      setTimeout(() => { if (due.current && at.current) { due.current = false; scroll.current?.to(at.current); } }, 300);
    } finally { setBusy(false); }
  };
  const saveDay = async (d: PlannedDay) => {
    const saved = await saveOuting(d.from, d.outing);
    toast(`${d.label} saved. You’ll find it under “Plan a day out”.`, 'bookmark');
    router.push({ pathname: '/outing', params: { id: saved.id } });
  };
  const putOnBoard = async () => {
    if (!days) return;
    const go = async () => {
      const added = await saveDaysToBoard(board.id, days);
      toast(`${days.days.filter((d) => d.pinIds.length).length} days on the board${added ? ` (${added} new)` : ''}.`, 'calendar');
      router.replace({ pathname: '/pins/[id]', params: { id: board.id, view: 'plan' } });
    };
    if (await boardHasDays(board.id)) {
      Alert.alert('Arrange the board in these days?', 'The planned pins move to Day 1, Day 2… in driving order. Your days keep their names, and other pins stay where they are.', [
        { text: 'Cancel', style: 'cancel' }, { text: 'Arrange', onPress: () => { go().catch(() => {}); } }]);
    } else await go();
  };
  const save = async () => {
    if (!plan?.outing) return;
    const saved = await saveOuting(plan.from, plan.outing);
    toast('Saved. You’ll find it under “Plan a day out”.', 'bookmark');
    router.push({ pathname: '/outing', params: { id: saved.id } });
  };
  const col = Math.floor((width - 40 - 3 * 8) / 4);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <PlainPage scroll={scroll} title={mode === 'one' ? 'How long have you got?' : 'How long each day?'} subtitle={board.name} label="Back to the board" home="/boards">
        <View style={{ gap: 16 }}>
          <Segmented<Mode> value={mode} onChange={setMode} options={[
            { key: 'one', label: 'One day out' }, { key: 'days', label: 'A few days' }, ...(ownDays && !trips ? [{ key: 'mine' as const, label: `My days (${ownDays})` }] : []),
          ]} />
          <DurationScale value={minutes} onChange={setMinutes} />
          {mode === 'days' ? (
            <View style={{ gap: 8 }}>
              <Segmented<DaysMode> value={travel} onChange={setTravel} options={[{ key: 'base', label: 'Stay in one place' }, { key: 'roadtrip', label: 'Move on each day' }]} />
              <T variant="small">{travel === 'base'
                ? `Each day goes out from ${whereName(start?.name ?? 'your start')} and back, one area a day, inside ${fmtBudget(minutes)}.`
                : `A road trip: each day ends where you’ll spend the night (its last stop), and the last day ends at ${finish?.name ?? 'the start'}.`}</T>
            </View>
          ) : mode === 'mine' ? <T variant="small">{`Each of your days on the board, in the best driving order from ${whereName(start?.name ?? 'your start')}. Nothing is dropped from your days: a day longer than ${fmtBudget(minutes)} says so.`}</T> : null}
        </View>

        <View style={{ marginTop: 14 }}>
          <BigRow icon={start?.pinId ? 'pin-outline' : 'locate-outline'} title={start ? `Start: ${whereName(start.name)}` : 'Choose where to start'} label={`Starting from ${start?.name ?? 'not chosen'}. Change`} onPress={() => setPicking(true)} />
          {start?.pinId && here ? <T variant="small">Planned there, not from where your phone is now: for a trip somewhere else, start from the pin nearest where you’ll stay.</T> : null}
          <BigRow icon="flag-outline" title={`Finish: ${finish?.name ?? 'back at the start'}`} label={`Finishing at ${finish?.name ?? 'the start'}. Change`} onPress={() => setSearching('finish')} />
        </View>

        <Section title={`Your pins (${sel.size})`} right={
          <Pressable onPress={() => setChosen(sel.size === pins.length ? new Set() : new Set(pins.map((p) => p.id)))} accessibilityRole="button" accessibilityLabel={sel.size === pins.length ? 'Choose none of the pins' : 'Choose all the pins'} style={{ minHeight: 48, minWidth: 48, alignItems: 'flex-end', justifyContent: 'center' }}>
            <T color={t.primary} style={{ fontWeight: '800' }}>{sel.size === pins.length ? 'None' : 'All'}</T>
          </Pressable>}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {pins.map((p) => {
              const on = sel.has(p.id);
              return (
                <Pressable key={p.id} onPress={() => toggle(p.id)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={`${pinLabel(p)}${shut.has(p.id) ? '. Closed for now' : ''}`} style={{ width: col, gap: 4, opacity: on ? 1 : 0.45 }}>
                  <View>
                    <PinThumb pin={p} size={col} />
                    <View style={{ position: 'absolute', top: 4, right: 4, width: 24, height: 24, borderRadius: 12, backgroundColor: on ? t.cta : '#000000AA', alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name={on ? 'checkmark' : 'remove'} size={15} color={on ? t.ctaText : '#fff'} />
                    </View>
                  </View>
                  <T variant="small" numberOfLines={2} style={{ fontSize: 12.5, lineHeight: 16 }}>{pinLabel(p)}</T>
                  {shut.has(p.id) ? <T variant="small" color={t.accentText} style={{ fontWeight: '800' }}>Closed for now</T> : null}
                </Pressable>
              );
            })}
          </View>
          {mode === 'one' ? <ToggleRow title="Add a good place close by" subtitle="Only when it fits, and it says it isn’t from your board" value={extra} onChange={setExtra} /> : null}
        </Section>

        <Button testID="board-plan" title={mode === 'one' ? 'Plan my day' : 'Plan my days'} kind="cta" size="lg" loading={busy || !located} disabled={!start || !sel.size} onPress={run} style={{ marginTop: 16 }} />
        <View onLayout={(e) => { const y = e.nativeEvent.layout.y; at.current = y; if (due.current) { due.current = false; scroll.current?.to(y); } }}>
          {plan && mode === 'one' ? <Result plan={plan} width={width - 40} onSave={save} onMore={() => setMinutes(Math.min(720, minutes + 60))} /> : null}
          {days && mode !== 'one' ? <DaysResult plan={days} width={width - 40} mine={mode === 'mine'} onSaveDay={saveDay} onPutOnBoard={putOnBoard} onMore={() => setMinutes(Math.min(720, minutes + 60))} /> : null}
        </View>
      </PlainPage>

      <Sheet visible={picking} onClose={() => setPicking(false)} title="Start from" subtitle="Where the day starts and ends">
        <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 6, gap: 8 }}>
          {here ? (
            <StartRow icon="locate" title="Your location" sub="Where your phone is now" on={!start?.pinId && start?.name === 'Your location'} onPress={() => { setStart({ from: here, name: 'Your location' }); setPicking(false); }} />
          ) : <T variant="small">Your location isn’t available: choose a pin.</T>}
          <StartRow icon="search" title="Search a town or place…" sub="A base anywhere, even one you haven’t reached yet" on={false} onPress={() => { setPicking(false); setTimeout(() => setSearching('start'), 350); }} />
          {board.start && !board.start.pinId ? <StartRow icon="home-outline" title={board.start.name} sub="This board’s start" on={start?.name === board.start.name} onPress={() => { setStart({ from: board.start!.lonlat, name: board.start!.name }); setPicking(false); }} /> : null}
          {pins.filter((p) => p.origin !== 'route').map((p) => (
            <StartRow key={p.id} thumb={<PinThumb pin={p} size={40} />} title={p.place.name} sub="A pin on this board" on={start?.pinId === p.id}
              onPress={() => { setStart({ from: p.place.lonlat, name: p.place.name, pinId: p.id }); setPicking(false); }} />
          ))}
        </ScrollView>
      </Sheet>
      <EndSheet which={searching} near={start?.from ?? here} onClose={() => setSearching(null)}
        onPick={(e) => {
          if (searching === 'start') { if (e) setStart({ from: e.lonlat, name: e.name }); else if (here) setStart({ from: here, name: 'Your location' }); }
          else setFinish(e ? { lonlat: e.lonlat, name: e.name } : null);
          setSearching(null);
        }} />
    </View>
  );
}

function StartRow({ icon, thumb, title, sub, on, onPress }: { icon?: any; thumb?: React.ReactNode; title: string; sub: string; on: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected: on }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8, borderRadius: radius.md, backgroundColor: t.card, borderWidth: 1.5, borderColor: on ? t.cta : t.border }}>
      {thumb ?? <View style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: t.cardAlt, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={icon} size={20} color={t.primary} /></View>}
      <View style={{ flex: 1 }}><T style={{ fontWeight: '800' }} numberOfLines={1}>{title}</T><T variant="small">{sub}</T></View>
      {on ? <Ionicons name="checkmark-circle" size={22} color={t.cta} /> : null}
    </Pressable>
  );
}

const howFar = (o: Outing) => `About ${fmtDuration(o.totalMin)}, ${fmtKm(o.totalKm * 1000, 0)} ${o.finish ? 'one way' : 'there and back'}`;
const ESTIMATE = 'These are estimates from straight lines, not a checked route: real roads, traffic and how long you linger will change them.';

function Result({ plan, width, onSave, onMore }: { plan: BoardPlan & { from: LonLat; startName: string }; width: number; onSave: () => void; onMore: () => void }) {
  const o = plan.outing;
  return (
    <>
      <Section title={o ? 'Your day' : 'Nothing fits yet'}>
        {o ? (
          <>
            <PlanMap from={plan.from} to={o.finish?.lonlat} stops={o.stops} width={width} height={Math.round(width * 0.66)} />
            <T variant="displaySm" style={{ marginTop: 14 }}>{howFar(o)}</T>
            <PlanStops o={o} start={`Start from ${whereName(plan.startName)}`} />
            <Button testID="board-plan-save" title="Save it and open it" kind="cta" size="lg" onPress={onSave} style={{ marginTop: 8 }} />
            <T variant="small" style={{ marginTop: 10 }}>{`You can change the order or leave a stop out once it’s open. ${ESTIMATE}`}</T>
          </>
        ) : <><T>{plan.note ?? 'Try a little longer.'}</T><Button title="Allow an hour more" kind="secondary" onPress={onMore} style={{ marginTop: 12 }} /></>}
      </Section>
      <LeftOut list={plan.omitted} title={o ? 'Not this time' : 'Why not'} />
    </>
  );
}

function LeftOut({ list, title }: { list: { pinId: string; name: string; reason: string }[]; title: string }) {
  if (!list.length) return null;
  return <Section title={title}>{list.map((x) => <T key={x.pinId} style={{ marginBottom: 8 }}><T style={{ fontWeight: '800' }}>{x.name}</T>{`: ${x.reason}`}</T>)}</Section>;
}

/** The board as days: each day with its map and its stops, then what didn't fit. */
function DaysResult({ plan, width, mine, onSaveDay, onPutOnBoard, onMore }: { plan: DaysPlan & { from: LonLat; startName: string }; width: number; mine: boolean; onSaveDay: (d: PlannedDay) => void; onPutOnBoard: () => void; onMore: () => void }) {
  const t = useTheme(), n = plan.days.length, pinned = plan.days.reduce((m, d) => m + d.pinIds.length, 0);
  return (
    <>
      <Section title={n ? `${n} day${n === 1 ? '' : 's'}, ${pinned} place${pinned === 1 ? '' : 's'}` : 'Nothing fits yet'}>
        {n ? <T>{`About ${fmtDuration(plan.totalMin)} out in all, ${fmtKm(plan.totalKm * 1000, 0)}.`}</T> : <><T>{plan.note ?? 'Try a little longer.'}</T>{mine ? null : <Button title="Allow an hour more each day" kind="secondary" onPress={onMore} style={{ marginTop: 12 }} />}</>}
        {n && !mine ? (
          <>
            <Button testID="board-days-save" title="Put these days on the board" kind="cta" size="lg" onPress={onPutOnBoard} style={{ marginTop: 14 }} />
            <T variant="small" style={{ marginTop: 10 }}>Nothing is deleted, and you can move pins between days any time.</T>
          </>
        ) : null}
        {n ? <T variant="small" style={{ marginTop: 6 }}>{ESTIMATE}</T> : null}
      </Section>
      {plan.days.map((d) => (
        <Section key={d.label} title={d.label}>
          {d.outing.stops.length ? <PlanMap from={d.from} to={d.outing.finish?.lonlat} stops={d.outing.stops} width={width} height={Math.round(width * 0.56)} /> : null}
          <T variant="displaySm" style={{ marginTop: 14 }}>{howFar(d.outing)}</T>
          {d.long ? <T color={t.accentText} style={{ marginTop: 4, fontWeight: '700' }}>{`Longer than ${fmtBudget(plan.perDayMin)}. ${d.outing.stops.length > 1 ? 'Leave out a stop, or allow more time.' : 'One long drive: break it up with a night on the way if you can.'}`}</T> : null}
          {d.outing.stops.length ? <PlanStops o={d.outing} start={`Start from ${whereName(d.startName)}`} /> : <T style={{ marginTop: 4 }}>{`A travel day${d.outing.finish ? `, to ${d.outing.finish.name}` : `, back to ${whereName(d.startName)}`}.`}</T>}
          {d.outing.stops.length ? <Button title={`Save ${d.label} and open it`} kind="secondary" onPress={() => onSaveDay(d)} style={{ marginTop: 6 }} /> : null}
        </Section>
      ))}
      <LeftOut list={plan.omitted} title={n ? 'Not in these days' : 'Why not'} />
    </>
  );
}
