import { SHOW } from '../../config/release';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { EmptyCard } from '../../components/EmptyCard';
import { boardWhen } from '../../components/PinBoard';
import { PinThumb, Sheet } from '../../components/PinButton';
import { PrintStack } from '../../components/PrintStack';
import { PinSheet } from '../../components/PinSheet';
import { Credit, PinWall } from '../../components/PinWall';
import { PinsMap } from '../../components/PinsMap';
import { Segmented } from '../../components/brand';
import { BigRow, BigTitle, Button, Row, SquareButton, T } from '../../components/ui';
import { haversine } from '../../core/geo';
import { fmtDuration } from '../../core/outings';
import { Board, BoardDay, Pin, centreOf, dayEstimate, itinerary, pinLabel } from '../../core/pins';
import { PinsState, addDay, assignToDay, boardPins, deleteBoard, deleteDay, moveInItinerary, renameDay, summarise, updateBoard, usePins, withEnd } from '../../services/pins';
import { makeTrip } from '../../services/tripStories';
import { useWallScroll } from '../../services/wallScroll';
import { mapState } from '../../state/mapState';
import { store, toast } from '../../state/store';
import { fmtKm, radius, useTheme } from '../../theme';
import { useWords } from '../../components/CloseWithPage';

type View_ = 'photos' | 'map' | 'plan';

/** One board: its places as a wall, on a map, or by day. */
export default function BoardScreen() {
  const t = useTheme();
  const { width, height: winH } = useWindowDimensions();
  const { id, view } = useLocalSearchParams<{ id: string; view?: View_ }>();
  const nav = useNavigation();
  const s = usePins();
  const board = s.boards.find((b) => b.id === id) ?? null;
  const pins = useMemo(() => (board ? boardPins(s, board.id) : []), [s, board]);
  const [tab, setTab] = useState<View_>(view ?? 'photos');
  const [menu, setMenu] = useState<Pin | null>(null), scroll = useWallScroll();
  const [editing, setEditing] = useState(false);
  const [more, setMore] = useState(false);
  useEffect(() => {
    nav.setOptions({
      title: '', // the board's name is the first thing on the page
      headerRight: board ? () => (
        <Pressable onPress={() => setEditing(true)} accessibilityRole="button" accessibilityLabel="Edit board" hitSlop={10} style={{ padding: 6 }}>
          <Ionicons name="create-outline" size={23} color={t.text} />
        </Pressable>
      ) : undefined,
    });
  }, [board?.name, nav, t.text]);

  if (!board) {
    return s.ready ? (
      <View style={{ flex: 1, backgroundColor: t.bg, padding: 16 }}>
        <EmptyCard icon="albums-outline" title="This board is no longer here" text="It may have been deleted on this phone. Your other boards are in My Pins."
          action={<Button title="My Pins" icon="grid-outline" onPress={() => router.dismissTo('/boards')} />} />
      </View>
    ) : <View style={{ flex: 1, backgroundColor: t.bg }} />;
  }
  const facts = [`${pins.length} place${pins.length === 1 ? '' : 's'}`, board.region && !board.name.toLowerCase().includes(board.region.toLowerCase()) ? board.region : null, board.startsAt ? boardWhen(board) : null].filter(Boolean).join(', ');
  const cover = summarise(s, board).cover;
  const plan = () => router.push({ pathname: '/pins/plan', params: { id: board.id } });
  const planDays = () => router.push({ pathname: '/pins/plan', params: { id: board.id, mode: s.days.some((d) => d.boardId === board.id) && s.entries.some((e) => e.boardId === board.id && e.dayId) ? 'mine' : 'days' } });
  const story = async () => { await makeTrip(board.id); router.push({ pathname: '/trip/[id]', params: { id: board.id } }); };
  const away = (f: () => void) => { setMore(false); setTimeout(f, 350); };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView onLayout={scroll.onLayout} onScroll={scroll.onScroll} scrollEventThrottle={100} contentContainerStyle={{ paddingBottom: 56 }}>
        {pins.length ? <View style={{ alignItems: 'center', paddingTop: 18 }}><PrintStack pins={pins} cover={cover} width={Math.min(width * 0.78, 420)} height={Math.round(Math.min(width * 0.56, 300))} /></View> : null}
        <View onLayout={scroll.onBox} style={{ padding: 16, gap: 16 }}>
          <View style={{ paddingHorizontal: 4 }}>
            <BigTitle width={width - 40} max={48}>{board.name}</BigTitle>
            <T style={{ fontWeight: '700' }}>{facts}</T>
          </View>
          {pins.length ? (
            <Row gap={10}>
              <Button title="Plan a day out" kind="cta" size="lg" style={{ flex: 1 }} onPress={plan} />
              <SquareButton icon="ellipsis-horizontal" label="More for this board" onPress={() => setMore(true)} />
            </Row>
          ) : null}
          {pins.length ? <Segmented<View_> value={tab} onChange={setTab} options={[{ key: 'photos', label: 'Places' }, { key: 'map', label: 'Map' }, { key: 'plan', label: 'Days' }]} /> : null}
          {!pins.length ? (
            <EmptyCard icon="bookmark" title="Nothing here yet"
              text={`Press Save on a place in Discover${SHOW.community ? ' or the Feed' : ''} and choose this board.`}
              action={<View style={{ alignSelf: 'stretch', gap: 10 }}>
                <Button title="Find places" kind="cta" size="lg" onPress={() => router.dismissTo('/(tabs)/discoveries')} />
                <Button title="Paste a link" kind="secondary" onPress={() => router.push('/add-link')} />
              </View>} />
          ) : tab === 'photos' ? (
            <><PinWall scroll={scroll} pins={pins} width={width - 32} here={mapState.userPos} onOpen={setMenu} /><Credit /></>
          ) : tab === 'map' ? (
            <PinsMap pins={pins} width={width - 32} height={Math.max(320, winH * 0.52)} onOpen={setMenu} />
          ) : (
            <Itinerary s={s} board={board} pins={pins} onMenu={setMenu} />
          )}
        </View>
      </ScrollView>
      <PinSheet board={board} pin={menu} here={mapState.userPos} onClose={() => setMenu(null)} />
      <Sheet visible={more} onClose={() => setMore(false)} title={board.name}>
        <View style={{ paddingHorizontal: 20 }}>
          {pins.length >= 3 ? <BigRow icon="calendar-outline" title="Plan it as days" sub="We suggest which places go together" onPress={() => away(planDays)} /> : null}
          {SHOW.trips && board.system !== 'wish' ? <BigRow icon="film-outline" title="Trip story" sub="This trip, played on a map" onPress={() => away(story)} /> : null}
          <BigRow icon="map-outline" title="See them on my map" onPress={() => away(openAll)} />
          <BigRow icon="create-outline" title="Change the board" sub="Name, dates, where outings start, or delete it" onPress={() => away(() => setEditing(true))} />
        </View>
      </Sheet>
      <EditBoard board={board} pins={pins} visible={editing} onClose={() => setEditing(false)} />
    </View>
  );

  function openAll() {
    const c = centreOf(pins.map((p) => p.place.lonlat));
    if (!c) return;
    const spread = Math.max(...pins.map((p) => haversine(c, p.place.lonlat)));
    store.set({ focus: { lonlat: c, zoom: spread < 2000 ? 14 : spread < 10_000 ? 12 : spread < 40_000 ? 10 : spread < 150_000 ? 8.5 : 7, at: Date.now() } });
    router.dismissTo('/');
  }
}

/** Optional days: pins in order with approximate times between them; anything not on a day stays unassigned. */
function Itinerary({ s, board, pins, onMenu }: { s: PinsState; board: Board; pins: Pin[]; onMenu: (p: Pin) => void }) {
  const t = useTheme();
  const days = s.days.filter((d) => d.boardId === board.id);
  const it = itinerary(s.entries.filter((e) => e.boardId === board.id), days);
  const [moving, setMoving] = useState<Pin | null>(null);
  const [naming, setNaming] = useState<BoardDay | null>(null);
  const [label, setLabel] = useState('');
  useWords(!!naming && label !== naming.label);
  const byId = (id: string) => pins.find((p) => p.id === id)!;
  const row = (pinId: string, i: number, n: number) => {
    const p = byId(pinId);
    if (!p) return null;
    return (
      <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 }}>
        <PinThumb pin={p} size={60} radius={14} />
        <Pressable style={{ flex: 1 }} onPress={() => onMenu(p)} accessibilityRole="button">
          <T style={{ fontWeight: '800', fontSize: 16 }} numberOfLines={2}>{pinLabel(p)}</T>
        </Pressable>
        <Small icon="arrow-up" label="Earlier" disabled={i === 0} onPress={() => moveInItinerary(board.id, p.id, -1)} />
        <Small icon="arrow-down" label="Later" disabled={i === n - 1} onPress={() => moveInItinerary(board.id, p.id, 1)} />
        <Small icon="calendar-outline" label="Move to a day" onPress={() => setMoving(p)} />
      </View>
    );
  };
  return (
    <View style={{ gap: 14 }}>
      <T variant="small">Put places into days if it helps. You don’t have to.</T>
      {board.start ? <Row gap={6}><Ionicons name="home-outline" size={15} color={t.muted} /><T variant="small">{`Days start and end at ${board.start.name}`}</T></Row> : null}
      {it.days.map((g) => {
        const stops = g.entries.map((e) => byId(e.pinId)).filter(Boolean);
        const est = dayEstimate(stops.map((p) => ({ lonlat: withEnd(p).arrival ?? p.place.lonlat, kind: p.place.kind })), board.start?.lonlat ?? null);
        return (
          <View key={g.day!.id} style={{ gap: 8 }}>
            <Row>
              <Pressable onPress={() => { setNaming(g.day); setLabel(g.day!.label); }} accessibilityRole="button" accessibilityLabel={`${g.day!.label}: rename or remove`} style={{ flex: 1 }}>
                <T variant="display">{g.day!.label}</T>
              </Pressable>
              {stops.length > 1 || (stops.length && board.start) ? (
                <T variant="small">{`About ${fmtDuration(est.driveMin)} of driving, ${fmtKm(est.km * 1000, 0)}`}</T>
              ) : null}
            </Row>
            {g.entries.length ? g.entries.map((e, i) => row(e.pinId, i, g.entries.length)) : <T variant="small" color={t.muted}>Nothing on this day yet. Press the calendar beside a place.</T>}
          </View>
        );
      })}
      <Button title={days.length ? 'Add another day' : 'Add a day'} icon="add" kind="secondary" onPress={() => addDay(board.id)} />
      <View style={{ gap: 8 }}>
        <T variant="displaySm">{days.length ? 'Not on a day' : 'Your places'}</T>
        {it.unassigned.length ? it.unassigned.map((e, i) => row(e.pinId, i, it.unassigned.length)) : <T variant="small" color={t.muted}>Every place is on a day.</T>}
      </View>
      <T variant="small" color={t.muted}>Driving times are a rough guess from the distance. Mountain and island roads are often slower, so check before you go.</T>

      <Sheet visible={!!moving} onClose={() => setMoving(null)} title="Move to a day" subtitle={moving ? pinLabel(moving) : undefined}>
        <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ padding: 16, gap: 8 }}>
          {days.sort((a, b) => a.ord - b.ord).map((d) => (
            <Button key={d.id} title={d.label} kind="secondary" onPress={async () => { await assignToDay(board.id, moving!.id, d.id); setMoving(null); }} />
          ))}
          <Button title="New day" icon="add" kind="secondary" onPress={async () => { const d = await addDay(board.id); await assignToDay(board.id, moving!.id, d.id); setMoving(null); }} />
          <Button title="Not on a day" kind="ghost" onPress={async () => { await assignToDay(board.id, moving!.id, null); setMoving(null); }} />
        </ScrollView>
      </Sheet>
      <Sheet visible={!!naming} onClose={() => setNaming(null)} title="Rename day">
        <View style={{ padding: 16, gap: 10 }}>
          <TextInput value={label} onChangeText={setLabel} maxLength={40} accessibilityLabel="Day name" placeholder="e.g. Day 1 · Ubud" placeholderTextColor={t.muted}
            style={{ fontSize: 17, color: t.text, padding: 10, borderRadius: 14, backgroundColor: t.cardAlt }} />
          <Row gap={8}>
            <Button title="Remove day" kind="ghost" style={{ flex: 1 }} onPress={async () => { await deleteDay(naming!.id); setNaming(null); toast('Day removed. Its pins are still on the board.', 'calendar-outline'); }} />
            <Button title="Save" kind="primary" style={{ flex: 1 }} onPress={async () => { await renameDay(naming!.id, label); setNaming(null); }} />
          </Row>
        </View>
      </Sheet>
    </View>
  );
}

function Small({ icon, label, onPress, disabled }: { icon: any; label: string; onPress: () => void; disabled?: boolean }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} hitSlop={4}
      style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: t.cardAlt, opacity: disabled ? 0.35 : 1 }}>
      <Ionicons name={icon} size={20} color={t.text} />
    </Pressable>
  );
}

/** Title, destination, dates (or someday), where outings start, and delete. */
function EditBoard({ board, pins, visible, onClose }: { board: Board; pins: Pin[]; visible: boolean; onClose: () => void }) {
  const t = useTheme();
  const [name, setName] = useState(board.name);
  const [region, setRegion] = useState(board.region ?? '');
  const iso = (ms?: number | null) => (ms ? new Date(ms).toISOString().slice(0, 10) : '');
  const [from, setFrom] = useState(iso(board.startsAt));
  const [to, setTo] = useState(iso(board.endsAt));
  const [startPin, setStartPin] = useState<string | null>(board.start?.pinId ?? null);
  useEffect(() => { if (visible) { setName(board.name); setRegion(board.region ?? ''); setFrom(iso(board.startsAt)); setTo(iso(board.endsAt)); setStartPin(board.start?.pinId ?? null); } }, [visible]);
  useWords(visible && (name !== board.name || region !== (board.region ?? '') || from !== iso(board.startsAt) || to !== iso(board.endsAt) || startPin !== (board.start?.pinId ?? null)));
  const parse = (v: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v.trim()); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null; };
  const bad = (from && parse(from) == null) || (to && parse(to) == null) || (parse(from) && parse(to) && parse(to)! < parse(from)!);
  const save = async () => {
    const sp = pins.find((p) => p.id === startPin);
    await updateBoard(board.id, {
      name, region: region.trim() || null, startsAt: parse(from), endsAt: parse(to), someday: !parse(from) && !parse(to),
      start: sp ? { name: sp.place.name, lonlat: sp.place.lonlat, pinId: sp.id } : null,
    });
    onClose();
  };
  const input = { fontSize: 16, color: t.text, paddingVertical: 9, paddingHorizontal: 12, borderRadius: 14, backgroundColor: t.cardAlt };
  return (
    <Sheet visible={visible} onClose={onClose} title="Edit board">
      <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 6, gap: 10 }} keyboardShouldPersistTaps="handled">
        <T variant="label">Name</T>
        <TextInput value={name} onChangeText={setName} maxLength={60} style={input} accessibilityLabel="Board name" />
        <T variant="label">Destination (optional)</T>
        <TextInput value={region} onChangeText={setRegion} maxLength={60} placeholder="e.g. Ubud, Bali" placeholderTextColor={t.muted} style={input} accessibilityLabel="Destination" />
        <T variant="label">Dates (optional: leave empty for someday)</T>
        <Row gap={8}>
          <TextInput value={from} onChangeText={setFrom} placeholder="From YYYY-MM-DD" placeholderTextColor={t.muted} style={[input, { flex: 1 }]} accessibilityLabel="From date" />
          <TextInput value={to} onChangeText={setTo} placeholder="To YYYY-MM-DD" placeholderTextColor={t.muted} style={[input, { flex: 1 }]} accessibilityLabel="To date" />
        </Row>
        {bad ? <T variant="small" color={t.danger}>Use dates like 2027-07-01, with the end after the start.</T> : null}
        {pins.length ? (
          <>
            <T variant="label">Outings start from (optional)</T>
            <T variant="small">For a trip, choose the pin nearest where you’ll stay. Otherwise your location is used when you’re nearby. Private to you.</T>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              <Pressable onPress={() => setStartPin(null)} style={{ paddingHorizontal: 12, height: 40, borderRadius: radius.pill, justifyContent: 'center', borderWidth: 1.5, borderColor: !startPin ? t.cta : t.border, backgroundColor: t.card }}>
                <T style={{ fontWeight: '700' }}>Automatic</T>
              </Pressable>
              {pins.filter((p) => p.origin !== 'route').map((p) => (
                <Pressable key={p.id} onPress={() => setStartPin(p.id)} style={{ paddingHorizontal: 12, height: 40, borderRadius: radius.pill, justifyContent: 'center', borderWidth: 1.5, borderColor: startPin === p.id ? t.cta : t.border, backgroundColor: t.card }}>
                  <T style={{ fontWeight: '700' }} numberOfLines={1}>{p.place.name}</T>
                </Pressable>
              ))}
            </ScrollView>
          </>
        ) : null}
        <Row gap={8} style={{ marginTop: 6 }}>
          <Button title="Cancel" kind="ghost" style={{ flex: 1 }} onPress={onClose} />
          <Button title="Save" kind="primary" style={{ flex: 1 }} disabled={!name.trim() || !!bad} onPress={save} />
        </Row>
        <Button title="Delete this board" icon="trash-outline" kind="ghost" size="sm" onPress={() => Alert.alert(`Delete “${board.name}”?`, board.system === 'wish'
          ? 'Its pins that are on no other board go too. Your Want to go places stay in Discoveries.'
          : SHOW.trips ? 'Its pins that are on no other board go too, and its trip story if it has one. Your journeys and saved outings stay.' : 'Its pins that are on no other board go too. Outings you saved from it stay.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Delete', style: 'destructive', onPress: async () => { onClose(); await deleteBoard(board.id); router.back(); } },
        ])} />
      </ScrollView>
    </Sheet>
  );
}
