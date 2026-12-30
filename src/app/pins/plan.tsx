import { closureFor } from '../../services/closures';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Switch, View, useWindowDimensions } from 'react-native';
import { DurationScale } from '../../components/DurationScale';
import { OutingSummary } from '../../components/OutingSummary';
import { PinThumb, Sheet } from '../../components/PinButton';
import { RoutePreview } from '../../components/RoutePreview';
import { Segmented, StatusTag } from '../../components/brand';
import { EndSheet } from '../../components/PlanEndsPicker';
import { Button, Card, Row, T } from '../../components/ui';
import { LonLat } from '../../core/geo';
import { fmtBudget, fmtDuration } from '../../core/outings';
import { pinAsPlace, BoardPlan, chooseStart, pinLabel } from '../../core/pins';
import { PLACE_KINDS } from '../../core/places';
import { getHere } from '../../services/exploreActions';
import { saveOuting } from '../../services/outings';
import { DaysMode, DaysPlan, PlannedDay } from '../../core/boardDays';
import { boardHasDays, planBoardDays, saveDaysToBoard } from '../../services/boardDays';
import { boardPins, planBoard, usePins } from '../../services/pins';
import { toast } from '../../state/store';
import { radius, useTheme } from '../../theme';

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
  const [travel, setTravel] = useState<DaysMode>('base');
  const [days, setDays] = useState<(DaysPlan & { from: LonLat; startName: string }) | null>(null);
  const scroll = useRef<any>(null);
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
  if (!board) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  // a pin whose place is shut stays on the board, but it isn't planned unless you put it back yourself
  const shut = new Set(pins.filter((p) => closureFor(pinAsPlace(p))).map((p) => p.id)), sel = chosen ?? new Set(pins.filter((p) => !shut.has(p.id)).map((p) => p.id));
  const toggle = (pid: string) => { const n = new Set(sel); if (n.has(pid)) n.delete(pid); else n.add(pid); setChosen(n); };

  const run = async () => {
    setBusy(true);
    try {
      if (mode === 'one') setPlan(await planBoard(board.id, { minutes, pinIds: [...sel], start, extra, here, finish }));
      else setDays(await planBoardDays(board.id, { minutes, pinIds: [...sel], start, here, finish, mode: mode === 'mine' ? 'mine' : travel }));
      setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 250);
    } finally { setBusy(false); }
  };
  const saveDay = async (d: PlannedDay) => {
    const saved = await saveOuting(d.from, d.outing);
    toast(`${d.label} saved as an outing. It’s also in the Adventure Planner.`, 'bookmark');
    router.push({ pathname: '/outing', params: { id: saved.id } });
  };
  const putOnBoard = async () => {
    if (!days) return;
    const go = async () => {
      const added = await saveDaysToBoard(board.id, days);
      toast(`${days.days.filter((d) => d.pinIds.length).length} days on the board’s itinerary${added ? ` (${added} new)` : ''}.`, 'calendar');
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
    toast('Outing saved. It’s also in the Adventure Planner.', 'bookmark');
    router.push({ pathname: '/outing', params: { id: saved.id } });
  };
  const col = Math.floor((width - 32 - 3 * 8) / 4);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView ref={scroll} contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 14 }}>
        <View style={{ gap: 2 }}>
          <T variant="eyebrow">{board.name}</T>
          <T variant="display">{mode === 'one' ? 'How long have you got?' : 'How long each day?'}</T>
        </View>
        <Segmented<Mode> value={mode} onChange={setMode} options={[
          { key: 'one', label: 'One outing', icon: 'car-outline' },
          { key: 'days', label: 'Split into days', icon: 'calendar-outline' },
          ...(ownDays ? [{ key: 'mine' as const, label: `My days (${ownDays})`, icon: 'list-outline' as const }] : []),
        ]} />
        <DurationScale value={minutes} onChange={setMinutes} />
        {mode === 'days' ? (
          <View style={{ gap: 6 }}>
            <Segmented<DaysMode> value={travel} onChange={setTravel} options={[{ key: 'base', label: 'Stay in one place', icon: 'home-outline' }, { key: 'roadtrip', label: 'Move on each day', icon: 'trail-sign-outline' }]} />
            <T variant="small">{travel === 'base'
              ? `Each day goes out from ${start?.name ?? 'your start'} and back, one area a day, inside ${fmtBudget(minutes)}.`
              : `A road trip: each day ends where you'll spend the night (its last stop), and the last day ends at ${finish?.name ?? 'the start'}.`}</T>
          </View>
        ) : mode === 'mine' ? <T variant="small">{`Each of your days on the Itinerary, in the best driving order from ${start?.name ?? 'your start'}. Nothing is dropped from your days: a day longer than ${fmtBudget(minutes)} says so.`}</T> : null}

        <View style={{ gap: 6 }}>
          <T variant="displaySm">Starting from</T>
          <Pressable onPress={() => setPicking(true)} accessibilityRole="button" accessibilityLabel={`Starting from ${start?.name ?? 'not chosen'}. Change`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.md, backgroundColor: t.card, borderWidth: 1, borderColor: t.border }}>
            <Ionicons name={start?.pinId ? 'pin' : 'locate'} size={20} color={t.primary} />
            <T style={{ flex: 1, fontWeight: '800' }} numberOfLines={1}>{start?.name ?? 'Choose where to start'}</T>
            <T variant="small" color={t.primary} style={{ fontWeight: '700' }}>Change</T>
          </Pressable>
          {start?.pinId && here ? <T variant="small">Planned there, not from where your phone is now: for a trip somewhere else, start from the pin nearest where you’ll stay.</T> : null}
          <T variant="displaySm" style={{ marginTop: 4 }}>Finishing at</T>
          <Pressable onPress={() => setSearching('finish')} accessibilityRole="button" accessibilityLabel={`Finishing at ${finish?.name ?? 'the start'}. Change`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.md, backgroundColor: t.card, borderWidth: 1, borderColor: t.border }}>
            <Ionicons name="flag" size={20} color={t.primary} />
            <T style={{ flex: 1, fontWeight: '800' }} numberOfLines={1}>{finish?.name ?? 'Back to the start'}</T>
            <T variant="small" color={t.primary} style={{ fontWeight: '700' }}>Change</T>
          </Pressable>
        </View>

        <View style={{ gap: 8 }}>
          <Row>
            <T variant="displaySm" style={{ flex: 1 }}>{`Pins to choose from (${sel.size})`}</T>
            <Pressable onPress={() => setChosen(sel.size === pins.length ? new Set() : new Set(pins.map((p) => p.id)))} accessibilityRole="button" hitSlop={8}>
              <T variant="small" color={t.primary} style={{ fontWeight: '700' }}>{sel.size === pins.length ? 'None' : 'All'}</T>
            </Pressable>
          </Row>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {pins.map((p) => {
              const on = sel.has(p.id);
              return (
                <Pressable key={p.id} onPress={() => toggle(p.id)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={`${pinLabel(p)}${shut.has(p.id) ? '. Closed now' : ''}`} style={{ width: col, gap: 4, opacity: on ? 1 : 0.45 }}>
                  <View>
                    <PinThumb pin={p} size={col} />
                    <View style={{ position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: on ? t.cta : '#000000AA', alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name={on ? 'checkmark' : 'remove'} size={14} color={on ? t.ctaText : '#fff'} />
                    </View>
                  </View>
                  <T variant="small" numberOfLines={2} style={{ fontSize: 11.5, lineHeight: 14 }}>{pinLabel(p)}</T>
                  {shut.has(p.id) ? <T variant="small" color={t.accentText} style={{ fontWeight: '800' }}>Closed now</T> : null}
                </Pressable>
              );
            })}
          </View>
        </View>

        {mode === 'one' ? (
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <T style={{ fontWeight: '700' }}>Suggest one worthwhile extra nearby</T>
              <T variant="small">Only when it fits, clearly marked as not from your board. Skip it any time.</T>
            </View>
            <Switch value={extra} onValueChange={setExtra} trackColor={{ true: t.primary, false: t.border }} thumbColor="#fff" accessibilityLabel="Suggest one worthwhile extra nearby" />
          </Card>
        ) : null}

        <Button title={mode === 'one' ? `Plan ${fmtBudget(minutes)} from this board` : mode === 'mine' ? 'Plan my days' : `Plan days of ${fmtBudget(minutes)}`} icon={mode === 'one' ? 'map' : 'calendar'} kind="cta" size="lg" loading={busy || !located} disabled={!start || !sel.size} onPress={run} />

        {plan && mode === 'one' ? <Result plan={plan} width={width - 32} onSave={save} onMore={() => setMinutes(Math.min(720, minutes + 60))} /> : null}
        {days && mode !== 'one' ? <DaysResult plan={days} width={width - 32} mine={mode === 'mine'} onSaveDay={saveDay} onPutOnBoard={putOnBoard} onMore={() => setMinutes(Math.min(720, minutes + 60))} /> : null}
      </ScrollView>

      <Sheet visible={picking} onClose={() => setPicking(false)} title="Start from" subtitle="Where the outing starts and ends">
        <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 6, gap: 8 }}>
          {here ? (
            <StartRow icon="locate" title="Your location" sub="Where your phone is now" on={!start?.pinId && start?.name === 'Your location'} onPress={() => { setStart({ from: here, name: 'Your location' }); setPicking(false); }} />
          ) : <T variant="small">Your location isn’t available: choose a pin.</T>}
          <StartRow icon="search" title="Search a town or place…" sub="A base anywhere, even one you haven’t reached yet" on={false} onPress={() => { setPicking(false); setSearching('start'); }} />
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

function Result({ plan, width, onSave, onMore }: { plan: BoardPlan & { from: LonLat; startName: string }; width: number; onSave: () => void; onMore: () => void }) {
  const t = useTheme();
  const o = plan.outing;
  return (
    <View style={{ gap: 12, marginTop: 4 }}>
      {o ? (
        <Card style={{ gap: 10 }}>
          <Row gap={8}><T variant="eyebrow" color={t.accentText}>{o.style}</T></Row>
          <T style={{ fontFamily: 'Barlow_700Bold', fontSize: 22, lineHeight: 27 }}>{`${fmtBudget(plan.budgetMin)} from ${plan.startName}${o.finish ? ` to ${o.finish.name}` : ''}`}</T>
          <OutingSummary o={o} />
          <RoutePreview from={plan.from} to={o.finish?.lonlat} stops={o.stops} width={width - 32} height={150} />
          <View style={{ gap: 8 }}>
            {o.stops.map((st, i) => (
              <Row key={st.place.id} gap={8}>
                <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: st.extra ? t.cardAlt : st.main ? t.accent : PLACE_KINDS[st.place.kind].color, alignItems: 'center', justifyContent: 'center', borderWidth: st.extra ? 1.5 : 0, borderColor: t.accent, borderStyle: 'dashed' }}>
                  <T style={{ color: st.extra ? t.text : '#fff', fontSize: 11, fontWeight: '800' }}>{i + 1}</T>
                </View>
                <View style={{ flex: 1 }}>
                  <T style={{ fontWeight: st.main ? '800' : '600' }} numberOfLines={1}>{st.place.name}</T>
                  <T variant="small">{st.extra ? 'Extra nearby · not on your board' : st.main ? 'Furthest pin' : PLACE_KINDS[st.place.kind].label}{` · about ${fmtDuration(st.legMin)} to get there, ${fmtDuration(st.visitMin)} there`}</T>
                </View>
              </Row>
            ))}
          </View>
          <T variant="small">{`About ${fmtDuration(o.totalMin)} in all, ${o.finish ? `finishing at ${o.finish.name}` : `back at ${plan.startName}`}: estimated from straight-line distance, not a checked route. Real roads, traffic and lingering will change it.`}</T>
          <Button title="Save & open the outing" icon="navigate" kind="primary" onPress={onSave} />
          <T variant="small" color={t.muted}>On the outing you can skip or reorder stops, and start it in Google Maps.</T>
        </Card>
      ) : (
        <Card style={{ gap: 8 }}>
          <T style={{ fontWeight: '800' }}>{plan.note ?? 'Nothing fits'}</T>
          <Button title="Allow an hour more" icon="time-outline" kind="secondary" onPress={onMore} />
        </Card>
      )}
      {plan.omitted.length ? (
        <View style={{ gap: 6 }}>
          <T variant="eyebrow">{o ? 'Not this time' : 'Why not'}</T>
          {plan.omitted.map((x) => (
            <Row key={x.pinId} gap={8} style={{ alignItems: 'flex-start' }}>
              <Ionicons name="remove-circle-outline" size={16} color={t.muted} style={{ marginTop: 2 }} />
              <T variant="small" style={{ flex: 1 }}><T variant="small" style={{ fontWeight: '800', color: t.text }}>{x.name}</T>{`: ${x.reason}`}</T>
            </Row>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** The board as days: each day an outing (stops in driving order, the drive between), then what didn't fit. */
function DaysResult({ plan, width, mine, onSaveDay, onPutOnBoard, onMore }: { plan: DaysPlan & { from: LonLat; startName: string }; width: number; mine: boolean; onSaveDay: (d: PlannedDay) => void; onPutOnBoard: () => void; onMore: () => void }) {
  const t = useTheme();
  const pinned = plan.days.reduce((m, d) => m + d.pinIds.length, 0);
  return (
    <View style={{ gap: 12, marginTop: 4 }}>
      {plan.days.length ? (
        <View style={{ gap: 4 }}>
          <T variant="displaySm">{`${plan.days.length} day${plan.days.length === 1 ? '' : 's'} · ${pinned} pin${pinned === 1 ? '' : 's'}`}</T>
          <T variant="small">{`About ${fmtDuration(plan.totalMin)} of outings in all (${Math.round(plan.totalKm)} km), each day inside ${fmtBudget(plan.perDayMin)}${plan.days.some((d) => d.long) ? ', except where marked' : ''}. Estimated from straight-line distance, not a checked route.`}</T>
        </View>
      ) : (
        <Card style={{ gap: 8 }}>
          <T style={{ fontWeight: '800' }}>{plan.note ?? 'Nothing fits'}</T>
          {mine ? null : <Button title="Allow an hour more each day" icon="time-outline" kind="secondary" onPress={onMore} />}
        </Card>
      )}
      {plan.days.map((d) => (
        <Card key={d.label} style={{ gap: 10 }}>
          <Row gap={8}><T variant="eyebrow" color={t.accentText}>{d.label}</T>{d.long ? <T variant="small" color={t.accentText} style={{ fontWeight: '800' }}>{`Longer than ${fmtBudget(plan.perDayMin)}`}</T> : null}</Row>
          <T style={{ fontFamily: 'Barlow_700Bold', fontSize: 19, lineHeight: 24 }} numberOfLines={2}>{`${d.startName} → ${d.outing.finish ? d.outing.finish.name : `back to ${d.startName}`}`}</T>
          <OutingSummary o={d.outing} />
          {d.outing.stops.length ? <RoutePreview from={d.from} to={d.outing.finish?.lonlat} stops={d.outing.stops} width={width - 32} height={120} /> : null}
          <View style={{ gap: 8 }}>
            {d.outing.stops.map((st, i) => (
              <Row key={st.place.id} gap={8}>
                <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: st.main ? t.accent : PLACE_KINDS[st.place.kind].color, alignItems: 'center', justifyContent: 'center' }}>
                  <T style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>{i + 1}</T>
                </View>
                <View style={{ flex: 1 }}>
                  <T style={{ fontWeight: st.main ? '800' : '600' }} numberOfLines={1}>{st.place.name}</T>
                  <T variant="small">{`${PLACE_KINDS[st.place.kind].label} · about ${fmtDuration(st.legMin)} to get there, ${fmtDuration(st.visitMin)} there`}</T>
                </View>
              </Row>
            ))}
            <T variant="small">{d.outing.stops.length ? `Then about ${fmtDuration(d.outing.homeMin)} ${d.outing.finish ? (d.outing.finish.name.startsWith('Overnight') ? 'to settle in for the night' : `to ${d.outing.finish.name}`) : `back to ${d.startName}`}.` : `A travel day: about ${fmtDuration(d.outing.driveMin)} of driving.`}</T>
          </View>
          {d.long ? <T variant="small" color={t.accentText}>{d.outing.stops.length > 1 ? 'Longer than the time you have: skip a stop, or allow more time.' : 'One long drive: a travel day. Break it up with a night on the way if you can.'}</T> : null}
          {d.outing.stops.length ? <Button title={`Save ${d.label} as an outing`} icon="navigate" kind="secondary" size="sm" onPress={() => onSaveDay(d)} /> : null}
        </Card>
      ))}
      {plan.days.length && !mine ? (
        <View style={{ gap: 6 }}>
          <Button title="Put these days on the board" icon="calendar" kind="primary" onPress={onPutOnBoard} />
          <T variant="small" color={t.muted}>Adds the days to the board’s Itinerary in this order. Nothing is deleted, and you can move pins between days any time.</T>
        </View>
      ) : null}
      {plan.omitted.length ? (
        <View style={{ gap: 6 }}>
          <T variant="eyebrow">{plan.days.length ? 'Not in these days' : 'Why not'}</T>
          {plan.omitted.map((x) => (
            <Row key={x.pinId} gap={8} style={{ alignItems: 'flex-start' }}>
              <Ionicons name="remove-circle-outline" size={16} color={t.muted} style={{ marginTop: 2 }} />
              <T variant="small" style={{ flex: 1 }}><T variant="small" style={{ fontWeight: '800', color: t.text }}>{x.name}</T>{`: ${x.reason}`}</T>
            </Row>
          ))}
        </View>
      ) : null}
    </View>
  );
}
