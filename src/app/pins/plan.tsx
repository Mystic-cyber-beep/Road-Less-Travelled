import { useThemeStatusBar } from '../../components/brand';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, Switch, View, useWindowDimensions } from 'react-native';
import { DurationScale } from '../../components/DurationScale';
import { OutingSummary } from '../../components/OutingSummary';
import { PinThumb, Sheet } from '../../components/PinButton';
import { RoutePreview } from '../../components/RoutePreview';
import { StatusTag } from '../../components/brand';
import { EndSheet } from '../../components/PlanEndsPicker';
import { Button, Card, Row, T } from '../../components/ui';
import { LonLat } from '../../core/geo';
import { fmtBudget, fmtDuration } from '../../core/outings';
import { BoardPlan, chooseStart, pinLabel } from '../../core/pins';
import { PLACE_KINDS } from '../../core/places';
import { getHere } from '../../services/exploreActions';
import { saveOuting } from '../../services/outings';
import { boardPins, planBoard, usePins } from '../../services/pins';
import { toast } from '../../state/store';
import { radius, useTheme } from '../../theme';

type Start = { from: LonLat; name: string; pinId?: string };

/**
 * Plan from this board: how long you have, where you're starting (your location, or a pin on the
 * board when the trip is somewhere else), and which pins. The result is a real outing that fits
 * the time there and back, saved like any other (the outing screen follows it).
 */
export default function PlanFromBoard() {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const { id, minutes: m0 } = useLocalSearchParams<{ id: string; minutes?: string }>();
  const s = usePins();
  useThemeStatusBar();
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
  const scroll = useRef<any>(null);

  const [located, setLocated] = useState(false);
  useEffect(() => {
    // a few seconds at most: without a fix, planning starts from the board or a pin
    const t0 = setTimeout(() => setLocated(true), 6000);
    getHere().then(setHere).catch(() => setHere(null)).finally(() => { clearTimeout(t0); setLocated(true); });
    return () => clearTimeout(t0);
  }, []);
  useEffect(() => { if (located && board && pins.length && !start) { const c = chooseStart(board, pins, here); if (c) setStart(c); } }, [board?.id, pins.length, here, located]);
  useEffect(() => { setPlan(null); }, [minutes, chosen, start, extra, finish]);
  if (!board) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  const sel = chosen ?? new Set(pins.map((p) => p.id));
  const toggle = (pid: string) => { const n = new Set(sel); if (n.has(pid)) n.delete(pid); else n.add(pid); setChosen(n); };

  const run = async () => {
    setBusy(true);
    try {
      const r = await planBoard(board.id, { minutes, pinIds: [...sel], start, extra, here, finish });
      setPlan(r);
      setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 250);
    } finally { setBusy(false); }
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
          <T variant="display">How long have you got?</T>
        </View>
        <DurationScale value={minutes} onChange={setMinutes} />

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
                <Pressable key={p.id} onPress={() => toggle(p.id)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={pinLabel(p)} style={{ width: col, gap: 4, opacity: on ? 1 : 0.45 }}>
                  <View>
                    <PinThumb pin={p} size={col} />
                    <View style={{ position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: on ? t.cta : '#000000AA', alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name={on ? 'checkmark' : 'remove'} size={14} color={on ? t.ctaText : '#fff'} />
                    </View>
                  </View>
                  <T variant="small" numberOfLines={2} style={{ fontSize: 11.5, lineHeight: 14 }}>{pinLabel(p)}</T>
                </Pressable>
              );
            })}
          </View>
        </View>

        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <T style={{ fontWeight: '700' }}>Suggest one worthwhile extra nearby</T>
            <T variant="small">Only when it fits, clearly marked as not from your board. Skip it any time.</T>
          </View>
          <Switch value={extra} onValueChange={setExtra} trackColor={{ true: t.primary, false: t.border }} thumbColor="#fff" accessibilityLabel="Suggest one worthwhile extra nearby" />
        </Card>

        <Button title={`Plan ${fmtBudget(minutes)} from this board`} icon="map" kind="cta" size="lg" loading={busy || !located} disabled={!start || !sel.size} onPress={run} />

        {plan ? <Result plan={plan} width={width - 32} onSave={save} onMore={() => setMinutes(Math.min(720, minutes + 60))} /> : null}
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
          <Row gap={8}><T variant="eyebrow" color={t.accentText}>{o.style}</T><StatusTag kind="preview" /></Row>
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
