import { SHOW } from '../../config/release';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { NativeScrollEvent, NativeSyntheticEvent, Pressable, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { EmptyCard } from '../../components/EmptyCard';
import { boardWhen } from '../../components/PinBoard';
import { Sheet } from '../../components/PinButton';
import { PrintStack } from '../../components/PrintStack';
import { PinSheet } from '../../components/PinSheet';
import { Credit, FEW, PinWall, RoomForMore } from '../../components/PinWall';
import { PinsMap } from '../../components/PinsMap';
import { ScreenHeader, Segmented, StatusShield } from '../../components/brand';
import { useTabClearance } from '../../components/tabBar';
import { BigRow, Button, Row, SquareButton, T } from '../../components/ui';
import { LonLat } from '../../core/geo';
import { APP_LABEL } from '../../core/linkImport';
import { Pin, pinAsPlace } from '../../core/pins';
import { closest, spreadMaps } from '../../core/pinWall';
import { LookPins } from '../../components/look/LookPins';
import { feedLook } from '../../config/feedLook';
import { leads } from '../../services/leads';
import { getHere, lastKnownPlace } from '../../services/exploreActions';
import { usePendingImports } from '../../services/linkImports';
import { createBoard, refreshPins, sortBoards, summarise, usePins } from '../../services/pins';
import { mapState } from '../../state/mapState';
import { toast } from '../../state/store';
import { useWallScroll } from '../../services/wallScroll';
import { usePinCovers } from '../../services/pinCovers';
import { hasKnownPhoto } from '../../services/placeGallery';
import { useTheme } from '../../theme';
import { useWords } from '../../components/CloseWithPage';

type Look = 'places' | 'boards' | 'map';
const PAGE = 24;
const placesWord = (n: number) => `${n} place${n === 1 ? '' : 's'}`;

/**
 * My Pins: everywhere you want to go, as a wall of pictures. The newest are first, or the closest with "Near me now".
 * The same places by board, and on a map, are one press away. Private to you.
 */
export default function PinsScreen({ asTab }: { asTab?: boolean } = {}) {
  const t = useTheme();
  const clear = useTabClearance();
  const { width, height } = useWindowDimensions();
  const s = usePins();
  const covers = usePinCovers();
  const pending = usePendingImports();
  const [look, setLook] = useState<Look>('places');
  const [sheet, setSheet] = useState<'add' | 'board' | 'find' | null>(null);
  const [open, setOpen] = useState<Pin | null>(null);
  const [here, setHere] = useState<LonLat | null>(mapState.userPos);
  const [last, setLast] = useState<LonLat | null>(null);
  useEffect(() => { lastKnownPlace().then(setLast).catch(() => {}); }, []);
  const [box, setBox] = useState(0), [topY, setTopY] = useState(0), [tabsH, setTabsH] = useState(0), head = topY + tabsH;
  const [near, setNear] = useState(false);
  const [finding, setFinding] = useState(false);
  const [most, setMost] = useState(PAGE), scroll = useWallScroll();
  useFocusEffect(useCallback(() => { refreshPins().catch(() => {}); if (mapState.userPos) setHere(mapState.userPos); }, []));

  const boards = useMemo(() => sortBoards(s).map((b) => summarise(s, b)), [s.boards, s.pins, s.entries]);
  const wall = useMemo(() => {
    const photo = (p: Pin) => !!covers[p.id] || !!p.photo || hasKnownPhoto(pinAsPlace(p));
    if (near && here) return spreadMaps(closest(s.pins, here).map((x) => x.pin), photo, 2);
    const when = new Map<string, number>();
    for (const e of s.entries) when.set(e.pinId, Math.max(when.get(e.pinId) ?? 0, e.addedAt));
    const newest = [...s.pins].sort((a, b) => (when.get(b.id) ?? 0) - (when.get(a.id) ?? 0));
    // only a few: they are big, and one with a photo goes at the top
    return newest.length <= FEW ? newest.sort((a, b) => Number(photo(b)) - Number(photo(a))) : spreadMaps(newest, photo, 8);
  }, [s.pins, s.entries, near, here, covers]);
  const w = width - 32, n = s.pins.length, been = s.pins.filter((p) => p.visitedAt).length;

  const nearMe = async () => {
    if (near) { setNear(false); return; }
    setFinding(true);
    const p = await getHere().catch(() => null);
    setFinding(false);
    if (!p) { toast('Your location isn’t available right now', 'locate-outline'); return; }
    setHere(p); setMost(PAGE); setNear(true);
  };
  // a long wall is put up a screen or two at a time, as you get to it
  const more = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    scroll.onScroll(e);
    const { contentOffset: o, contentSize: c, layoutMeasurement: l } = e.nativeEvent;
    if (look === 'places' && most < wall.length && o.y + l.height * 2 > c.height) setMost((m) => m + PAGE);
  };
  const away = (f: () => void) => { setSheet(null); f(); };
  const line = !n ? 'Everywhere you want to go' : been ? `${placesWord(n)}, ${been} you’ve been to` : `${placesWord(n)} to go`;
  const add = <SquareButton icon="add" label="Add a place or a board" onPress={() => setSheet('add')} />;

  const tabs = <Segmented<Look> value={look} onChange={setLook} options={[{ key: 'places', label: 'Photos' }, { key: 'boards', label: 'Boards' }, { key: 'map', label: 'Map' }]} />;
  const feel = feedLook(), bold = feel !== 'print' && s.ready, at = here ?? last, best = useMemo(() => (bold ? leads(at, new Set(), s) : []), [bold, at, s]);
  // the fullest board is the one a day is made from
  const full = boards.filter((b) => b.count).sort((a, b) => b.count - a.count), plan = full[0] ? { id: full[0].board.id, name: full.length > 1 ? full[0].board.name : null } : null;
  const sorts = n > FEW; // with only a few there is nothing to sort
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView onLayout={(e) => { scroll.onLayout(e); setBox(Math.round(e.nativeEvent.layout.height)); }} onScroll={more} scrollEventThrottle={100} contentContainerStyle={{ paddingBottom: (asTab ? clear : 48) }}>
        {asTab && bold && !n ? null : asTab ? <ScreenHeader plain title="My Pins" subtitle={line} right={add} /> : (
          <Row style={{ paddingHorizontal: 16, paddingTop: 12, justifyContent: 'space-between' }}><T style={{ fontWeight: '700', flex: 1 }}>{line}</T><SquareButton icon="add" label="Add a place or a board" onPress={() => setSheet('add')} /></Row>
        )}
        {bold && look === 'places' ? <View onLayout={(e) => setTopY(e.nativeEvent.layout.y)} style={{ paddingTop: n ? 6 : 0 }}>{n ? <View onLayout={(e) => { const l = e.nativeEvent.layout; setTabsH(l.y + l.height); }} style={{ paddingHorizontal: 16, paddingBottom: 6 }}>{tabs}</View> : null}<LookPins plan={plan} most={most} pins={wall} here={at} width={width} all={best} onOpen={setOpen} add={add} box={box && head ? box - head : 0} clear={asTab ? clear : 48} /></View> : <View onLayout={scroll.onBox} style={{ padding: 16, paddingTop: 10, gap: 14 }}>
          {pending.length ? <BigRow icon="location" title={pending.length === 1 ? 'One saved link needs its place' : `${pending.length} saved links need their place`} sub="Show us where, and it joins your wall" onPress={() => setSheet('find')} /> : null}
          {n || boards.length ? tabs : null}

          {!s.ready ? null : look === 'places' || (!n && look === 'map') ? (
            n ? (
              <>
                {boards.length && n > FEW ? ( /* one little stack of the same two photos adds nothing; Boards is one press away */
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ paddingHorizontal: 12, gap: 6, paddingTop: 6 }}>
                    {boards.slice(0, 8).map((b) => <BoardStack key={b.board.id} b={b} width={118} />)}
                  </ScrollView>
                ) : null}
                {sorts ? (
                  <Row gap={10} style={{ alignItems: 'center', flexWrap: 'wrap' }}>
                    <T variant="displaySm" cap={1.5} style={{ flex: 1, minWidth: 130, paddingLeft: 4 }}>{near ? 'Closest first' : 'Newest first'}</T>
                    <Button title={near ? 'Newest first' : 'Near me now'} icon={near ? 'time-outline' : 'locate'} kind="secondary" size="sm" loading={finding} onPress={nearMe} />
                  </Row>
                ) : null}
                <PinWall scroll={scroll} pins={wall.slice(0, most)} width={w} here={here} onOpen={setOpen} />
                {n <= FEW ? <RoomForMore width={w} onPress={() => router.dismissTo('/(tabs)/discoveries')} /> : null}
                <Credit />
              </>
            ) : (
              <EmptyCard icon="bookmark" title="Where do you want to go?" text="Save a lookout, a beach, a dirt road. It lands here, with how far away it is."
                action={<View style={{ alignSelf: 'stretch', gap: 10 }}>
                  <Button title="Find places" kind="cta" size="lg" onPress={() => router.dismissTo('/(tabs)/discoveries')} />
                  <Button title="Paste a link" kind="secondary" onPress={() => router.push('/add-link')} />
                </View>} />
            )
          ) : look === 'boards' ? (
            <>
              <BoardWall boards={boards} width={w} />
              <Button title="New board" icon="add" kind="secondary" size="lg" onPress={() => setSheet('board')} />
              {boards.length ? <Credit /> : null}
            </>
          ) : <PinsMap pins={s.pins} width={w} height={Math.max(320, height * 0.56)} onOpen={setOpen} />}
        </View>}
      </ScrollView>

      {asTab && !(bold && !n) ? <StatusShield plain /> : null}
      <PinSheet pin={open} here={here} onClose={() => setOpen(null)} />
      <Sheet visible={sheet === 'add'} onClose={() => setSheet(null)} title="Add to My Pins">
        <View style={{ paddingHorizontal: 20 }}>
          <BigRow icon="compass-outline" title="Find places" sub="Lookouts, walks, beaches and back roads" onPress={() => away(() => router.dismissTo('/(tabs)/discoveries'))} />
          <BigRow icon="link" title="Paste a link" sub="From Instagram, TikTok or Google Maps" onPress={() => away(() => router.push('/add-link'))} />
          <BigRow icon="albums-outline" title="Make a new board" sub="A trip, or a kind of place" onPress={() => { setSheet(null); setTimeout(() => setSheet('board'), 350); }} />
          {SHOW.community ? <BigRow icon="people-outline" title="Plan with a friend" sub="Shared boards, a test on this phone only" onPress={() => away(() => router.push('/pins/shared'))} /> : null}
        </View>
      </Sheet>
      <Sheet visible={sheet === 'find'} onClose={() => setSheet(null)} title="Where are these?">
        <ScrollView contentContainerStyle={{ paddingHorizontal: 20 }}>
          {pending.map((p) => <BigRow key={p.id} icon="location-outline" title={p.link.name ?? `Saved from ${APP_LABEL[p.link.app]}`} sub={p.note ?? p.link.url ?? undefined} label={`Find the location for ${p.link.name ?? `a link from ${APP_LABEL[p.link.app]}`}`}
            onPress={() => away(() => router.push({ pathname: '/add-link', params: { pending: p.id } }))} />)}
        </ScrollView>
      </Sheet>
      <NewBoardSheet visible={sheet === 'board'} onClose={() => setSheet(null)} />
    </View>
  );
}

type Stacked = ReturnType<typeof summarise>;
/** One board: its little stack of prints, with its name underneath. */
function BoardStack({ b: { board, count, cover, pins }, width }: { b: Stacked; width: number }) {
  const small = width < 140;
  return (
    <Pressable onPress={() => router.push(`/pins/${board.id}`)} accessibilityRole="button" accessibilityLabel={`${board.name}, ${placesWord(count)}. Open the board`}
      style={({ pressed }) => [{ width }, pressed && { opacity: 0.85, transform: [{ scale: 0.985 }] }]}>
      <PrintStack pins={pins} cover={cover} width={width} height={Math.round(width * 0.84)} />
      <T variant={small ? undefined : 'displaySm'} cap={1.4} center style={[{ marginTop: 6, paddingHorizontal: 3 }, small ? { fontSize: 15, lineHeight: 19, fontWeight: '800' } : null]}>{board.name}</T>
      <T variant="small" cap={1.5} center style={{ paddingHorizontal: 3 }}>{[placesWord(count), !small && board.startsAt ? boardWhen(board) : null].filter(Boolean).join(', ')}</T>
    </Pressable>
  );
}
function BoardWall({ boards, width }: { boards: Stacked[]; width: number }) {
  const cols = width >= 640 ? 3 : 2, gap = 12, col = Math.floor((width - gap * (cols - 1)) / cols);
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: gap, rowGap: 22 }}>{boards.map((b) => <BoardStack key={b.board.id} b={b} width={col} />)}</View>;
}

function NewBoardSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const t = useTheme();
  const [name, setName] = useState('');
  const [where, setWhere] = useState('');
  useWords(visible && !!(name.trim() || where.trim()));
  const create = async () => {
    if (!name.trim()) return;
    const b = await createBoard({ name, region: where.trim() || null });
    setName(''); setWhere(''); onClose();
    router.push(`/pins/${b.id}`);
  };
  const input = { fontSize: 18, color: t.text, minHeight: 56, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 16, backgroundColor: t.cardAlt };
  return (
    <Sheet visible={visible} onClose={onClose} title="New board">
      <View style={{ paddingHorizontal: 20, gap: 12, paddingTop: 6 }}>
        <TextInput value={name} onChangeText={setName} autoFocus placeholder="Name, like Bali 2027" placeholderTextColor={t.muted} maxLength={60} style={input} accessibilityLabel="Board name" />
        <TextInput value={where} onChangeText={setWhere} placeholder="Where, if you know (optional)" placeholderTextColor={t.muted} maxLength={60} style={input} accessibilityLabel="Destination" />
        <Button title="Make the board" kind="cta" size="lg" disabled={!name.trim()} onPress={create} />
      </View>
    </Sheet>
  );
}
