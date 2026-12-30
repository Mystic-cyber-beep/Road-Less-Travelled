import { SHOW } from '../../config/release';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { BoardMap, PinBadge, PinPhoto, PinSourceButton, boardWhen, openPinSource, pinSourceLine } from '../../components/PinBoard';
import { openLabel, openPinLink, useAllPinLinks, usePinLinks } from '../../services/linkImports';
import { choosePinCover, removePinCover, usePinCovers } from '../../services/pinCovers';
import { APP_LABEL } from '../../core/linkImport';
import { ClosedMark, ClosedNote } from '../../components/ClosedNote';
import { useOpenAgain } from '../../services/openAgain';
import { isShut } from '../../services/closures';
import { PinThumb, Sheet } from '../../components/PinButton';
import { Segmented } from '../../components/brand';
import { EmptyCard } from '../../components/EmptyCard';
import { Button, Row, T, holdsButtons, rowWords } from '../../components/ui';
import { Board, BoardDay, Pin, centreOf, dayEstimate, itinerary, pinAsPlace, pinLabel } from '../../core/pins';
import { fmtDuration } from '../../core/outings';
import { haversine } from '../../core/geo';
import { directionsTo, showPlaceOnMap } from '../../services/placeActions';
import {
  PinsState, addDay, assignToDay, boardPins, copyPin, deleteBoard, deleteDay, moveInItinerary, movePin, renameDay, setCover, sortBoards, summarise,
  unpin, updateBoard, updatePin, usePins,
} from '../../services/pins';
import { makeTrip } from '../../services/tripStories';
import { store, toast } from '../../state/store';
import { fmtKm, radius, useTheme } from '../../theme';

type View_ = 'photos' | 'map' | 'plan';

/** One board: a photo grid of its pins, the same pins on a map, and an optional itinerary by day. */
export default function BoardScreen() {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const { id, view } = useLocalSearchParams<{ id: string; view?: View_ }>();
  const nav = useNavigation();
  const s = usePins();
  const board = s.boards.find((b) => b.id === id) ?? null;
  const pins = useMemo(() => (board ? boardPins(s, board.id) : []), [s, board]);
  const [tab, setTab] = useState<View_>(view ?? 'photos');
  const [menu, setMenu] = useState<Pin | null>(null);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    nav.setOptions({
      title: board?.name ?? '',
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
  const facts = [boardWhen(board), board.region, `${pins.length} pin${pins.length === 1 ? '' : 's'}`].filter(Boolean).join(' · ');

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 56, gap: 14 }}>
        <View style={{ gap: 2 }}>
          <T variant="eyebrow">{board.system === 'wish' ? 'Want to go' : board.region ? `Board · ${board.region}` : 'Board'}</T>
          <T variant="small">{board.system === 'wish' ? `Your Want to go list · ${pins.length} pin${pins.length === 1 ? '' : 's'}` : facts}</T>
        </View>
        {pins.length ? (
          <View style={{ gap: 8 }}>
            <Button title="Plan from this board" icon="time-outline" kind="cta" size="lg" onPress={() => router.push({ pathname: '/pins/plan', params: { id: board.id } })} />
            {pins.length >= 3 ? <Button title="Plan it as days" icon="calendar-outline" kind="secondary" size="sm" onPress={() => router.push({ pathname: '/pins/plan', params: { id: board.id, mode: s.days.some((d) => d.boardId === board.id) && s.entries.some((e) => e.boardId === board.id && e.dayId) ? 'mine' : 'days' } })} /> : null}
          </View>
        ) : null}
        {SHOW.trips && board.system !== 'wish' ? <Button title="Trip story" icon="film-outline" kind="secondary" size="sm" onPress={async () => { await makeTrip(board.id); router.push({ pathname: '/trip/[id]', params: { id: board.id } }); }} /> : null}
        <Segmented<View_> value={tab} onChange={setTab} options={[{ key: 'photos', label: 'Photos', icon: 'images-outline' }, { key: 'map', label: 'Map', icon: 'map-outline' }, { key: 'plan', label: 'Itinerary', icon: 'list-outline' }]} />
        {!pins.length ? (
          <EmptyCard icon="pin-outline" tone="dashed" title="Nothing pinned here yet"
            text={`Tap Pin on a place in Discover${SHOW.community ? ', a photo in the Feed, or a shared route,' : ''} and choose this board. Or save a post from Instagram, TikTok or Google Maps.`}
            action={<Row gap={8}>
              <Button title="Find places" icon="compass-outline" kind="secondary" size="sm" onPress={() => router.dismissTo('/(tabs)/discoveries')} />
              <Button title="Add from link" icon="link" kind="secondary" size="sm" onPress={() => router.push('/add-link')} />
            </Row>} />
        ) : tab === 'photos' ? (
          <PhotoGrid pins={pins} width={width - 32} onMenu={setMenu} />
        ) : tab === 'map' ? (
          <MapView board={board} pins={pins} width={width - 32} onMenu={setMenu} />
        ) : (
          <Itinerary s={s} board={board} pins={pins} onMenu={setMenu} />
        )}
        <T variant="small" center color={t.muted}>Private to you. Photos are credited on each picture; tap a pin to open it, long-press for more.</T>
      </ScrollView>
      <PinMenu s={s} board={board} pin={menu} onClose={() => setMenu(null)} />
      <EditBoard board={board} pins={pins} visible={editing} onClose={() => setEditing(false)} />
    </View>
  );
}

/** Two columns of photos with a gentle masonry rhythm, each with its place and where it came from. */
function PhotoGrid({ pins, width, onMenu }: { pins: Pin[]; width: number; onMenu: (p: Pin) => void }) {
  const t = useTheme();
  const links = useAllPinLinks();
  const again = useOpenAgain(pins);
  const gap = 12, col = Math.floor((width - gap) / 2);
  const rhythm = [1.3, 1.0, 1.15, 0.9, 1.2, 1.05];
  const cols: Pin[][] = [[], []];
  pins.forEach((p, i) => cols[i % 2].push(p));
  return (
    <Row gap={gap} style={{ alignItems: 'flex-start' }}>
      {cols.map((c, ci) => (
        <View key={ci} style={{ width: col, gap: 14 }}>
          {c.map((p, i) => {
            const h = Math.round(col * rhythm[(i * 2 + ci) % rhythm.length]);
            return (
              <View key={p.id} style={{ gap: 5 }}>
                <View>
                  <PinPhoto pin={p} width={col} height={h} onPress={() => (links[p.id]?.length ? onMenu(p) : openPinSource(p))} onLongPress={() => onMenu(p)} />
                  <PinBadge visited={!!p.visitedAt} />
                  <ClosedMark place={pinAsPlace(p)} again={again.has(p.id)} style={{ position: 'absolute', left: 8, top: 8, maxWidth: col - 52 }} />
                </View>
                <Pressable onPress={() => onMenu(p)} onLongPress={() => onMenu(p)} accessibilityRole="button" accessibilityLabel={`${pinLabel(p)}: more options`} style={{ flexDirection: 'row', gap: 4, paddingHorizontal: 2 }}>
                  <View style={{ flex: 1 }}>
                    <T style={{ fontWeight: '800', fontSize: 14.5, lineHeight: 19 }} numberOfLines={2}>{pinLabel(p)}</T>
                    <T variant="small" style={{ fontSize: 12 }} numberOfLines={1}>{links[p.id]?.length ? `Saved from ${APP_LABEL[links[p.id][0].app]}` : pinSourceLine(p)}</T>
                  </View>
                  <Ionicons name="ellipsis-vertical" size={16} color={t.muted} style={{ marginTop: 2 }} />
                </Pressable>
                {links[p.id]?.length ? <PinSourceButton links={links[p.id]} compact /> : null}
              </View>
            );
          })}
        </View>
      ))}
    </Row>
  );
}

function MapView({ board, pins, width, onMenu }: { board: Board; pins: Pin[]; width: number; onMenu: (p: Pin) => void }) {
  const t = useTheme();
  const [sel, setSel] = useState<string | null>(null);
  const c = centreOf(pins.map((p) => p.place.lonlat));
  const spread = c ? Math.max(...pins.map((p) => haversine(c, p.place.lonlat))) : 0;
  const openAll = () => {
    if (!c) return;
    const zoom = spread < 2000 ? 14 : spread < 10_000 ? 12 : spread < 40_000 ? 10 : spread < 150_000 ? 8.5 : 7;
    store.set({ focus: { lonlat: c, zoom, at: Date.now() } });
    router.dismissTo('/');
  };
  return (
    <View style={{ gap: 10 }}>
      <BoardMap pins={pins} width={width} start={board.start?.lonlat ?? null} selected={sel} onSelect={(p) => setSel(p.id)} />
      <Row gap={8}>
        <T variant="small" style={{ flex: 1 }}>{`Where your pins are${board.region ? ` around ${board.region}` : ''}: positions only, not roads.`}</T>
        <Button title="Open the map" icon="map" size="sm" kind="secondary" onPress={openAll} />
      </Row>
      {pins.map((p, i) => (
        <Pressable key={p.id} onPress={() => setSel(p.id)} onLongPress={() => onMenu(p)} accessibilityRole="button" {...holdsButtons}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, borderRadius: radius.md, backgroundColor: sel === p.id ? t.cardAlt : t.card, borderWidth: 1, borderColor: sel === p.id ? t.cta : t.border }}>
          <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: t.primary, alignItems: 'center', justifyContent: 'center' }}><T style={{ color: t.primaryText, fontSize: 12, fontWeight: '800' }}>{i + 1}</T></View>
          <PinThumb pin={p} size={44} />
          <View style={{ flex: 1 }} {...rowWords(`${i + 1}. ${pinLabel(p)}, ${pinSourceLine(p)}`)}>
            <T style={{ fontWeight: '800' }} numberOfLines={1}>{pinLabel(p)}</T>
            <T variant="small" numberOfLines={1}>{pinSourceLine(p)}</T>
          </View>
          <Pressable onPress={() => showPlaceOnMap(pinAsPlace(p))} accessibilityRole="button" accessibilityLabel={`Show ${pinLabel(p)} on the map`} hitSlop={8} style={{ padding: 6 }}>
            <Ionicons name="map-outline" size={21} color={t.primary} />
          </Pressable>
        </Pressable>
      ))}
    </View>
  );
}

/** Optional days: pins in order with approximate times between them; anything not on a day stays unassigned. */
function Itinerary({ s, board, pins, onMenu }: { s: PinsState; board: Board; pins: Pin[]; onMenu: (p: Pin) => void }) {
  const t = useTheme();
  const days = s.days.filter((d) => d.boardId === board.id);
  const it = itinerary(s.entries.filter((e) => e.boardId === board.id), days);
  const [moving, setMoving] = useState<Pin | null>(null);
  const [naming, setNaming] = useState<BoardDay | null>(null);
  const [label, setLabel] = useState('');
  const byId = (id: string) => pins.find((p) => p.id === id)!;
  const row = (pinId: string, i: number, n: number) => {
    const p = byId(pinId);
    if (!p) return null;
    return (
      <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 8, borderRadius: radius.md, backgroundColor: t.card, borderWidth: 1, borderColor: t.border }}>
        <PinThumb pin={p} size={46} />
        <Pressable style={{ flex: 1 }} onPress={() => openPinSource(p)} onLongPress={() => onMenu(p)} accessibilityRole="button">
          <T style={{ fontWeight: '800' }} numberOfLines={2}>{pinLabel(p)}</T>
          <T variant="small" numberOfLines={1}>{pinSourceLine(p)}</T>
        </Pressable>
        <Small icon="arrow-up" label="Earlier" disabled={i === 0} onPress={() => moveInItinerary(board.id, p.id, -1)} />
        <Small icon="arrow-down" label="Later" disabled={i === n - 1} onPress={() => moveInItinerary(board.id, p.id, 1)} />
        <Small icon="calendar-outline" label="Move to a day" onPress={() => setMoving(p)} />
      </View>
    );
  };
  return (
    <View style={{ gap: 14 }}>
      <T variant="small">Optional: group pins into days if it helps. Nothing has to be scheduled, and the board stays as it is.</T>
      {board.start ? <Row gap={6}><Ionicons name="home-outline" size={15} color={t.muted} /><T variant="small">{`Days start and end at ${board.start.name}`}</T></Row> : null}
      {it.days.map((g) => {
        const stops = g.entries.map((e) => byId(e.pinId)).filter(Boolean);
        const est = dayEstimate(stops.map((p) => ({ lonlat: p.place.lonlat, kind: p.place.kind })), board.start?.lonlat ?? null);
        return (
          <View key={g.day!.id} style={{ gap: 8 }}>
            <Row>
              <Pressable onPress={() => { setNaming(g.day); setLabel(g.day!.label); }} accessibilityRole="button" accessibilityLabel={`${g.day!.label}: rename or remove`} style={{ flex: 1 }}>
                <T style={{ fontFamily: 'BarlowCondensed_700Bold', fontSize: 22, letterSpacing: 0.4, textTransform: 'uppercase' }}>{g.day!.label}</T>
              </Pressable>
              {stops.length > 1 || (stops.length && board.start) ? (
                <T variant="small">{`≈ ${fmtDuration(est.driveMin)} between stops · ${fmtKm(est.km * 1000, 0)}`}</T>
              ) : null}
            </Row>
            {g.entries.length ? g.entries.map((e, i) => row(e.pinId, i, g.entries.length)) : <T variant="small" color={t.muted}>No pins on this day yet: use the calendar button on a pin.</T>}
          </View>
        );
      })}
      <Button title={days.length ? 'Add another day' : 'Add a day'} icon="add" kind="secondary" size="sm" onPress={() => addDay(board.id)} />
      <View style={{ gap: 8 }}>
        <T variant="eyebrow">{days.length ? 'Not on a day' : 'Your pins'}</T>
        {it.unassigned.length ? it.unassigned.map((e, i) => row(e.pinId, i, it.unassigned.length)) : <T variant="small" color={t.muted}>Every pin is on a day.</T>}
      </View>
      <T variant="small" color={t.muted}>Times between stops are rough estimates from straight-line distance (about 1.3× for roads), not a checked route: mountain and island roads are often slower. Check before you go.</T>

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
            style={{ fontSize: 17, color: t.text, padding: 10, borderRadius: radius.sm, backgroundColor: t.card, borderWidth: 1, borderColor: t.border }} />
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
      style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: t.cardAlt, opacity: disabled ? 0.35 : 1 }}>
      <Ionicons name={icon} size={18} color={t.primary} />
    </Pressable>
  );
}

/** Long-press menu: open, map, directions, cover, visited, move, copy, remove. */
function PinMenu({ s, board, pin, onClose }: { s: PinsState; board: Board; pin: Pin | null; onClose: () => void }) {
  const t = useTheme();
  const [step, setStep] = useState<'menu' | 'move' | 'copy'>('menu');
  useEffect(() => { setStep('menu'); }, [pin?.id]);
  const links = usePinLinks(pin?.id ?? '');
  const covers = usePinCovers();
  if (!pin) return null;
  const others = sortBoards(s).filter((b) => b.id !== board.id).map((b) => summarise(s, b));
  const close = () => { setStep('menu'); onClose(); };
  // a menu of plain rows (icon, words), like the rest of the app's sheets, rather than a stack of buttons
  const Item = ({ icon, title, onPress, danger }: { icon: any; title: string; onPress: () => void; danger?: boolean }) => (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 50, paddingHorizontal: 12, borderRadius: radius.md, backgroundColor: pressed ? t.cardAlt : t.card, borderWidth: 1, borderColor: t.border }]}>
      <View style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: (danger ? t.danger : t.primary) + '1A' }}>
        <Ionicons name={icon} size={18} color={danger ? t.danger : t.primary} />
      </View>
      <T style={{ flex: 1, fontWeight: '700', color: danger ? t.danger : t.text }} numberOfLines={1}>{title}</T>
    </Pressable>
  );
  return (
    <Sheet visible onClose={close} title={pinLabel(pin)} subtitle={pinSourceLine(pin)}>
      <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 8, gap: 8 }}>
        {step === 'menu' ? (
          <>
            {links.filter((l) => l.url).map((l, i) => (
              <Item key={`${l.url}${i}`} icon="open-outline" title={i === 0 ? openLabel(l) : `${openLabel(l)} (${i + 1})`}
                onPress={async () => { close(); if (!(await openPinLink(l))) toast('Couldn’t open that link. The post may have been removed or made private.', 'alert-circle-outline'); }} />
            ))}
            {!links.length ? <Item icon="open-outline" title={pin.origin === 'route' ? 'Open the route' : pin.postId && !pin.withdrawn ? 'Open the post' : 'Show on the map'} onPress={() => { close(); openPinSource(pin); }} /> : null}
            {links.length || pin.origin === 'route' || (pin.postId && !pin.withdrawn) ? <Item icon="map-outline" title="Show on the map" onPress={() => { close(); showPlaceOnMap(pinAsPlace(pin)); }} /> : null}
            <ClosedNote place={pinAsPlace(pin)} noSave onLeave={close} />
            {isShut(pinAsPlace(pin)) ? null : <Item icon="navigate-outline" title="Directions" onPress={() => { close(); directionsTo(pinAsPlace(pin)); }} />}
            <Item icon="image-outline" title="Use as board cover" onPress={async () => { await setCover(board.id, pin.id); close(); toast('Cover updated', 'image-outline'); }} />
            <Item icon="camera-outline" title={covers[pin.id] ? 'Choose a different photo of mine' : 'Use my own photo for this pin'} onPress={async () => { close(); if (await choosePinCover(pin.id)) toast('Your photo is this pin’s cover (private)', 'image-outline'); }} />
            {covers[pin.id] ? <Item icon="close-circle-outline" title="Stop using my photo" onPress={async () => { await removePinCover(pin.id); close(); }} /> : null}
            <Item icon={pin.visitedAt ? 'checkmark-circle' : 'checkmark-circle-outline'} title={pin.visitedAt ? 'Visited (tap to undo)' : 'Mark as visited'} onPress={async () => { await updatePin(pin.id, { visitedAt: pin.visitedAt ? null : Date.now() }); close(); }} />
            {others.length ? <Item icon="arrow-forward-outline" title="Move to another board" onPress={() => setStep('move')} /> : null}
            {others.length ? <Item icon="copy-outline" title="Also pin to another board" onPress={() => setStep('copy')} /> : null}
            <Item icon="trash-outline" danger title="Remove from this board" onPress={async () => { await unpin(board.id, pin.id); close(); toast(`Removed from ${board.name}`, 'pin-outline'); }} />
          </>
        ) : (
          others.map(({ board: b, count, cover }) => (
            <Pressable key={b.id} accessibilityRole="button" onPress={async () => {
              if (step === 'move') await movePin(pin.id, board.id, b.id); else await (copyPin(pin.id, b.id));
              close(); toast(step === 'move' ? `Moved to ${b.name}` : `Also on ${b.name}`, 'pin');
            }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 6 }}>
              <PinThumb pin={cover} size={48} />
              <View style={{ flex: 1 }}><T style={{ fontWeight: '800' }}>{b.name}</T><T variant="small">{count} pin{count === 1 ? '' : 's'}</T></View>
            </Pressable>
          ))
        )}
      </ScrollView>
    </Sheet>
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
  const input = { fontSize: 16, color: t.text, paddingVertical: 9, paddingHorizontal: 12, borderRadius: radius.sm, backgroundColor: t.card, borderWidth: 1, borderColor: t.border };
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
