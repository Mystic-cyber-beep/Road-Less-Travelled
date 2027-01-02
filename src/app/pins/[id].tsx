import { SHOW } from '../../config/release';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { EmptyCard } from '../../components/EmptyCard';
import { boardWhen } from '../../components/PinBoard';
import { PinThumb, Sheet } from '../../components/PinButton';
import { PinSheet } from '../../components/PinSheet';
import { BlankPrint, BoardNote, BoardPage, BoardTop, PaperButton, SIDES, SeaBoard } from '../../components/PinUp';
import { BigRow, Button, Row, T } from '../../components/ui';
import { fmtDuration } from '../../core/outings';
import { Board, BoardDay, Pin, dayEstimate, itinerary, pinAsPlace, pinLabel } from '../../core/pins';
import { LOOSE, loosePins } from '../../core/pinWall';
import { PinsState, addDay, assignToDay, boardPins, deleteBoard, deleteDay, moveInItinerary, renameDay, updateBoard, usePins, withEnd } from '../../services/pins';
import { useHereOrLast } from '../../services/hereOrLast';
import { listTrips, makeTrip } from '../../services/tripStories';
import { usePutUp, useWallScroll } from '../../services/wallScroll';
import { showOnMap } from '../../services/placeActions';
import { toast } from '../../state/store';
import { fmtKm, radius, useTheme } from '../../theme';
import { useWords } from '../../components/CloseWithPage';


export default function BoardRoute() { return useLocalSearchParams<{ id: string }>().id === LOOSE ? <Loose /> : <BoardScreen />; }

/** What is on no board, opened the same way as one. The pin beside "Take me there" puts one on a board. */
function Loose() {
  const { width } = useWindowDimensions(), s = usePins(), here = useHereOrLast(), pins = useMemo(() => loosePins(s), [s.pins, s.entries, s.boards]), n = pins.length;
  const [open, setOpen] = useState<Pin | null>(null), scroll = useWallScroll(), { most, onScroll } = usePutUp(scroll, n);
  return (
    <BoardPage scroll={scroll} onScroll={onScroll} foot={56} over={<PinSheet pin={open} here={here} onClose={() => setOpen(null)} />}>
      <BoardTop back title="Not on a board yet" line={!s.ready ? null : n ? `${n} place${n === 1 ? '' : 's'}` : 'Every pin is on a board now'} />
      {n ? <View onLayout={scroll.onBox} style={{ paddingTop: 22 }}><SeaBoard pins={pins.slice(0, most)} width={Math.min(width, 900) - SIDES * 2} scroll={scroll} onOpen={setOpen} /></View> : null}
      <BoardNote />
    </BoardPage>
  );
}

/** One of your boards: its places pinned up, or by day. */
function BoardScreen() {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const { id, view } = useLocalSearchParams<{ id: string; view?: string }>();
  const s = usePins(), here = useHereOrLast();
  const board = s.boards.find((b) => b.id === id) ?? null;
  const pins = useMemo(() => (board ? boardPins(s, board.id) : []), [s, board]);
  const [days, setDays] = useState(view === 'plan'), [adding, setAdding] = useState(false);
  const [menu, setMenu] = useState<Pin | null>(null), scroll = useWallScroll(), { most, onScroll } = usePutUp(scroll, pins.length);
  const [editing, setEditing] = useState(false);
  const [more, setMore] = useState(false);
  const [isTrip, setIsTrip] = useState(false);
  useFocusEffect(useCallback(() => { let on = true; if (SHOW.trips) listTrips().then((x) => { if (on) setIsTrip(x.some((r) => r.board.id === id)); }).catch(() => {}); return () => { on = false; }; }, [id]));
  if (!board) {
    return s.ready ? (
      <BoardPage foot={56}>
        <BoardTop back title="My Pins" />
        <EmptyCard style={{ marginTop: 20 }} icon="albums-outline" title="This board is no longer here" text="It may have been deleted on this phone. Your other boards are in My Pins."
          action={<Button title="My Pins" icon="grid-outline" onPress={() => router.dismissTo('/boards')} />} />
      </BoardPage>
    ) : <View style={{ flex: 1, backgroundColor: t.bg }} />;
  }
  const facts = [`${pins.length} place${pins.length === 1 ? '' : 's'}`, board.region && !board.name.toLowerCase().includes(board.region.toLowerCase()) ? board.region : null, board.startsAt ? boardWhen(board) : null].filter(Boolean).join(', ');
  const plan = () => router.push({ pathname: '/pins/plan', params: { id: board.id } });
  const planDays = () => router.push({ pathname: '/pins/plan', params: { id: board.id, mode: s.days.some((d) => d.boardId === board.id) && s.entries.some((e) => e.boardId === board.id && e.dayId) ? 'mine' : 'days' } });
  const trip = SHOW.trips && board.system !== 'wish';
  const story = async () => { await makeTrip(board.id); router.push({ pathname: '/trip/[id]', params: { id: board.id } }); };
  const away = (f: () => void) => { setMore(false); setTimeout(f, 350); };

  const w = Math.min(width, 900) - SIDES * 2, find = () => router.dismissTo('/(tabs)/discoveries');
  return (
    <BoardPage scroll={scroll} onScroll={onScroll} foot={56} over={<>
      <PinSheet board={board} pin={menu} here={here} onClose={() => setMenu(null)} />
      <Sheet visible={more} onClose={() => setMore(false)} title={board.name}>
        <View style={{ paddingHorizontal: 20 }}>
          {pins.length ? <BigRow icon="car-outline" title="Plan a day out" sub="The best way round these places" onPress={() => away(plan)} /> : null}
          {pins.length >= 3 ? <BigRow icon="calendar-outline" title="Plan it as days" sub="We suggest which places go together" onPress={() => away(planDays)} /> : null}
          {pins.length ? <BigRow icon="list-outline" title="Its days" sub="Which place on which day" onPress={() => away(() => setDays(true))} /> : null}
          <BigRow icon="map-outline" title="See them on my map" onPress={() => away(openAll)} />
          {SHOW.community ? <BigRow icon="person-add-outline" title="Add a friend" sub="Practice only, on this phone" onPress={() => away(() => router.push('/pins/shared'))} /> : null}
          <BigRow icon="create-outline" title="Change the board" sub="Name, dates, where outings start, or delete it" onPress={() => away(() => setEditing(true))} />
        </View>
      </Sheet>
      <Sheet visible={adding} onClose={() => setAdding(false)} title="Add a pin">
        <View style={{ paddingHorizontal: 20 }}>
          <BigRow icon="compass-outline" title="Find places" sub={`Press Save on one, and choose ${board.name}`} onPress={() => { setAdding(false); find(); }} />
          <BigRow icon="link" title="Paste a link" sub="From Instagram, TikTok or Google Maps" onPress={() => { setAdding(false); router.push('/add-link'); }} />
        </View>
      </Sheet>
      <EditBoard board={board} pins={pins} visible={editing} onClose={() => setEditing(false)} />
    </>}>
      <BoardTop back title={board.name} line={pins.length ? facts : null} onAdd={() => setAdding(true)} more={{ icon: 'ellipsis-horizontal', label: 'More for this board', onPress: () => setMore(true) }} />
      {!pins.length ? (
        <View style={{ alignItems: 'center', gap: 26, paddingTop: 34 }}>
          <BlankPrint width={Math.round(w * 0.74)} words="Where to first?" />
        </View>
      ) : days ? <View style={{ gap: 14, paddingTop: 14 }}><PaperButton title="Back to the board" icon="images-outline" onPress={() => setDays(false)} /><View style={{ padding: 16, borderRadius: 18, backgroundColor: t.bg }}><Itinerary s={s} board={board} pins={pins} onMenu={setMenu} /></View></View> : (
          <View onLayout={scroll.onBox} style={{ paddingTop: 22, gap: 30 }}>
            <SeaBoard pins={pins.slice(0, most)} width={w} scroll={scroll} onOpen={setMenu} />
            {trip ? <PaperButton title={isTrip ? 'Open the trip' : 'Turn this board into a trip'} icon="airplane-outline" onPress={story} /> : null}
          </View>
        )}
      <BoardNote />
    </BoardPage>
  );

  function openAll() {
    showOnMap({ title: board!.name, spots: pins.map((p) => ({ id: p.id, name: pinLabel(p), lonlat: p.place.lonlat, place: pinAsPlace(p) })) });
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
          { text: 'Delete', style: 'destructive', onPress: async () => { onClose(); try { await deleteBoard(board.id); router.back(); } catch { toast('It couldn’t be deleted. Try again.', 'alert-circle-outline'); } } },
        ])} />
      </ScrollView>
    </Sheet>
  );
}
