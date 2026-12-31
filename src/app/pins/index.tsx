import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { Sheet } from '../../components/PinButton';
import { PinSheet } from '../../components/PinSheet';
import { BlankPrint, BoardLabels, BoardNote, BoardPage, BoardTop, PaperButton, SeaBoard, useBoardInk } from '../../components/PinUp';
import { asWall } from '../../components/PinWall';
import { PinsMap } from '../../components/PinsMap';
import { useTabClearance } from '../../components/tabBar';
import { BigRow, Button, T } from '../../components/ui';
import { APP_LABEL } from '../../core/linkImport';
import { Pin } from '../../core/pins';
import { quickPin } from '../../services/feedMix';
import { useHereOrLast } from '../../services/hereOrLast';
import { useIdeas } from '../../services/leads';
import { usePendingImports } from '../../services/linkImports';
import { createBoard, refreshPins, sortBoards, summarise, usePins } from '../../services/pins';
import { usePutUp, useWallScroll } from '../../services/wallScroll';
import { toast } from '../../state/store';
import { useTheme } from '../../theme';
import { useWords } from '../../components/CloseWithPage';

const IDEAS = 6;
const find = () => router.dismissTo('/(tabs)/discoveries');

/**
 * My Pins: a pin board. Everywhere you want to go is pinned up on it, the newest at the top, and pressing one takes it off to see how far
 * it is and go. Your other boards are the labels along the top. Private to you.
 */
export default function PinsScreen({ asTab }: { asTab?: boolean } = {}) {
  const clear = useTabClearance(), { width, height } = useWindowDimensions(), w = Math.min(width, 900) - 36, s = usePins(), pending = usePendingImports(), ink = useBoardInk();
  const [map, setMap] = useState(false), [sheet, setSheet] = useState<'add' | 'board' | 'find' | null>(null), [open, setOpen] = useState<Pin | null>(null), here = useHereOrLast();
  const scroll = useWallScroll(), n = s.pins.length, bare = s.ready && !n;
  useFocusEffect(useCallback(() => { refreshPins().catch(() => {}); }, []));

  const boards = useMemo(() => sortBoards(s).map((b) => summarise(s, b)).map((b) => ({ id: b.board.id, name: b.board.name, count: b.count })), [s.boards, s.pins, s.entries]);
  const up = useMemo(() => {
    const when = new Map<string, number>();
    for (const e of s.entries) when.set(e.pinId, Math.max(when.get(e.pinId) ?? 0, e.addedAt));
    return [...s.pins].sort((a, b) => (when.get(b.id) ?? 0) - (when.get(a.id) ?? 0));
  }, [s.pins, s.entries]);
  // a bare board has a few good places lying on it, to pin up with one press
  const best = useIdeas(bare, here, s), ideas = useMemo(() => new Map(best.slice(0, IDEAS).map((x) => { const p = asWall((x.pin as { place: Parameters<typeof asWall>[0] }).place); return [p.id, { p, src: x.pin }]; })), [best]), busy = useRef(false);
  const pinUp = async (p: Pin) => {
    const src = ideas.get(p.id)?.src;
    if (!src || busy.current) return;
    busy.current = true;
    try { toast(`Pinned to ${(await quickPin(src)).name}`); } catch { toast('That didn’t save. Try again.'); } finally { busy.current = false; }
  };
  const { most, onScroll } = usePutUp(scroll, up.length);
  const away = (f: () => void) => { setSheet(null); f(); };

  return (
    <BoardPage scroll={scroll} onScroll={onScroll} foot={asTab ? clear + 12 : 48} over={<>
      <PinSheet pin={open} here={here} onClose={() => setOpen(null)} />
      <Sheet visible={sheet === 'add'} onClose={() => setSheet(null)} title="Add to My Pins">
        <View style={{ paddingHorizontal: 20 }}>
          <BigRow icon="compass-outline" title="Find places" sub="Lookouts, walks, beaches and back roads" onPress={() => away(() => router.dismissTo('/(tabs)/discoveries'))} />
          <BigRow icon="link" title="Paste a link" sub="From Instagram, TikTok or Google Maps" onPress={() => away(() => router.push('/add-link'))} />
          <BigRow icon="albums-outline" title="Make a new board" sub="A trip, or a kind of place" onPress={() => { setSheet(null); setTimeout(() => setSheet('board'), 350); }} />
        </View>
      </Sheet>
      <Sheet visible={sheet === 'find'} onClose={() => setSheet(null)} title="Where are these?">
        <ScrollView contentContainerStyle={{ paddingHorizontal: 20 }}>
          {pending.map((p) => <BigRow key={p.id} icon="location-outline" title={p.link.name ?? `Saved from ${APP_LABEL[p.link.app]}`} sub={p.note ?? p.link.url ?? undefined} label={`Find the location for ${p.link.name ?? `a link from ${APP_LABEL[p.link.app]}`}`}
            onPress={() => away(() => router.push({ pathname: '/add-link', params: { pending: p.id } }))} />)}
        </ScrollView>
      </Sheet>
      <NewBoardSheet visible={sheet === 'board'} onClose={() => setSheet(null)} />
    </>}>
      <BoardTop title="My Pins" back={!asTab} acts={[
        ...(n ? [map ? { icon: 'images-outline' as const, label: 'Back to the photos', onPress: () => setMap(false) } : { icon: 'map-outline' as const, label: 'See them on the map', onPress: () => setMap(true) }] : []),
        { icon: 'add', label: 'Add a place or a board', onPress: () => setSheet('add') },
      ]} />
      {boards.length ? <BoardLabels list={boards} onPress={(id) => router.push(`/pins/${id}`)} /> : null}
      {pending.length ? <View style={{ paddingTop: 10 }}><PaperButton icon="location" title={pending.length === 1 ? 'One saved link needs its place' : `${pending.length} saved links need their place`} onPress={() => setSheet('find')} /></View> : null}
      {!s.ready ? null : bare ? (
        <View style={{ paddingTop: 6, gap: 18 }}>
          <T cap={1.5} color={ink.top} style={{ fontSize: 18, lineHeight: 25, fontWeight: '700' }}>Nothing pinned yet. Where do you want to go?</T>
          {ideas.size ? <SeaBoard loose pins={[...ideas.values()].map((x) => x.p)} width={w} onOpen={pinUp} hint="Pins it to your board" /> : <View style={{ alignItems: 'center' }}><BlankPrint width={Math.round(w * 0.7)} words="Where to first?" onPress={find} /></View>}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12, paddingTop: 8 }}><PaperButton title="Find more places" icon="compass-outline" onPress={find} /><PaperButton title="Paste a link" icon="link" onPress={() => router.push('/add-link')} /></View>
        </View>
      ) : map ? <View style={{ paddingTop: 12 }}><PinsMap pins={s.pins} width={w} height={Math.max(320, height * 0.62)} onOpen={setOpen} /></View> : (
        <View onLayout={scroll.onBox} style={{ paddingTop: 14 }}><SeaBoard pins={up.slice(0, most)} width={w} scroll={scroll} onOpen={setOpen} more={n < 4 ? (x) => <BlankPrint width={x} words="Where to next?" onPress={find} /> : undefined} /></View>
      )}
      {s.ready ? <BoardNote /> : null}
    </BoardPage>
  );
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
