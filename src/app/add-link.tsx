import { Ionicons } from '@expo/vector-icons';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Linking, Pressable, ScrollView, TextInput, View } from 'react-native';
import { placesFirst } from '../components/PlanEndsPicker';
import { Button, Card, Row, T } from '../components/ui';
import { LonLat, haversine } from '../core/geo';
import { APP_LABEL, SharedLink, parseShared, searchTextFor } from '../core/linkImport';
import { SearchSays } from '../components/SearchHelp';
import { usePlaceSearch } from '../hooks/usePlaceSearch';
import { driveHref } from '../services/driveLinks';
import { asPlace, catalogueEntryFor } from '../services/catalogue';
import { FoundPlace, whereIs } from '../services/placeSearch';
import { foldName } from '../core/placeMatch';
import { KnownMatch, foundAsPlace, knownMatches, linkPlace, pendingImports, saveImported, savePending } from '../services/linkImports';
import { KeyboardScroll, KeyboardScrollHandle, revealOnFocus } from '../components/KeyboardScroll';
import { centreOf } from '../core/pins';
import { createBoard, sortBoards, usePins } from '../services/pins';
import { toast } from '../state/store';
import { radius, useTheme } from '../theme';

type Choice = { kind: 'link'; name: string; at: LonLat } | { kind: 'found'; r: FoundPlace } | { kind: 'known'; k: KnownMatch } | null;

/** One of our own places keeps its own record (photos, kind); a map result becomes a new one. */
const savedAs = (r: FoundPlace) => { const e = r.ours ? catalogueEntryFor(r) : null; return e ? asPlace(e) : foundAsPlace(r); };

/**
 * Save to Road Less Travelled: from the share sheet (a Google Maps place, an Instagram reel, a
 * blog) or pasted. Confirm the exact place on our worldwide map search, choose a board, save.
 * No location in the post? Keep it as "Find location" and confirm it later. Nothing is fetched
 * from the link and nothing is shared: it's a private pin.
 */
export default function AddLink() {
  const { text } = useLocalSearchParams<{ text?: string }>(), drive = useMemo(() => (text ? driveHref(String(text)) : null), [text]); // a drive shared into the app isn't a place to pin
  return drive ? <Redirect href={drive as never} /> : <SaveLink />;
}
function SaveLink() {
  const t = useTheme();
  const params = useLocalSearchParams<{ text?: string; pending?: string; board?: string }>();
  const pins = usePins();
  const [raw, setRaw] = useState(String(params.text ?? ''));
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [shared, setShared] = useState<SharedLink | null>(params.text ? parseShared(String(params.text)) : null);
  const [q, setQ] = useState('');
  const [choice, setChoice] = useState<Choice>(null);
  const [boardId, setBoardId] = useState<string | null>(params.board ? String(params.board) : null);
  const [newBoard, setNewBoard] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const scrollRef = useRef<KeyboardScrollHandle>(null);
  const focus = revealOnFocus(scrollRef);
  // search anywhere (default), or around the board's own places when you choose to
  const [near, setNear] = useState<'anywhere' | 'board'>('anywhere');
  const [known, setKnown] = useState<KnownMatch[]>([]);

  // shared again while this screen is open: show the new link (never the previous one)
  const lastText = useRef(params.text);
  useEffect(() => {
    if (!params.text || params.text === lastText.current) return;
    lastText.current = params.text;
    setRaw(String(params.text)); setShared(parseShared(String(params.text))); setPendingId(null); setNote(''); setChoice(null); setKnown([]);
  }, [params.text]);

  // reopening a "Find location" pin
  useEffect(() => {
    if (!params.pending) return;
    pendingImports().then((list) => {
      const p = list.find((x) => x.id === params.pending);
      if (!p) return;
      setPendingId(p.id); setShared(p.link); setNote(p.note ?? ''); if (p.boardId) setBoardId(p.boardId);
    }).catch(() => {});
  }, [params.pending]);

  useEffect(() => {
    if (!shared) return;
    setQ(searchTextFor(shared));
    setChoice(shared.lonlat ? { kind: 'link', name: shared.name ?? 'Place from the link', at: shared.lonlat } : null);
  }, [shared]);

  const boards = useMemo(() => sortBoards(pins), [pins]);
  const boardName = boards.find((b) => b.id === boardId)?.name;
  const boardCentre = useMemo(() => {
    const ids = new Set(pins.entries.filter((e) => e.boardId === boardId).map((e) => e.pinId));
    return centreOf(pins.pins.filter((p) => ids.has(p.id)).map((p) => p.place.lonlat));
  }, [pins, boardId]);
  // worldwide search, no location bias (a Bali reel shared from Adelaide finds Bali)
  useEffect(() => {
    const h = setTimeout(() => setKnown(q.trim().length < 2 ? [] : knownMatches(q)), 120);
    return () => clearTimeout(h);
  }, [q]);
  const s = usePlaceSearch(q, { near: near === 'board' ? boardCentre : null, tidy: placesFirst, known: known.length > 0 });
  const results = s.found.list.filter((x) => !(known.length && x.close)
    // a place we already know is shown once, from our own reviewed record
    && !known.some((m) => m.place.id === x.id || (Math.abs(m.place.lonlat[0] - x.lonlat[0]) < 0.003 && Math.abs(m.place.lonlat[1] - x.lonlat[1]) < 0.003)
      || (foldName(m.place.name) === foldName(x.name) && haversine(m.place.lonlat, x.lonlat) < 3000))).slice(0, 8);
  useEffect(() => { if (!boardId && boards.length) setBoardId((boards.find((b) => b.system !== 'wish') ?? boards[0]).id); }, [boards.length]);

  const target = async (): Promise<string[]> => {
    if (newBoard.trim()) return [(await createBoard({ name: newBoard.trim() })).id];
    return boardId ? [boardId] : [];
  };
  const save = async () => {
    if (!shared || !choice) return;
    setBusy(true);
    try {
      const place = choice.kind === 'link' ? linkPlace(choice.name, choice.at) : choice.kind === 'known' ? choice.k.place : savedAs(choice.r);
      const ids = await target();
      await saveImported(place, ids, shared, note, pendingId ?? undefined);
      toast(`Saved ${place.name} to your board`, 'pin');
      if (ids[0]) router.replace(`/pins/${ids[0]}`); else router.dismissTo('/boards');
    } catch { toast('That didn’t save. Try again.'); } finally { setBusy(false); }
  };
  const later = async () => {
    if (!shared) return;
    setBusy(true);
    try {
      const ids = await target();
      await savePending(shared, note, ids[0]);
      toast('Kept in My Pins under “Find location”', 'pin');
      router.dismissTo('/boards');
    } catch { toast('That didn’t save. Try again.'); } finally { setBusy(false); }
  };

  const input = { fontSize: 16, color: t.text, paddingVertical: 10, paddingHorizontal: 12, borderRadius: radius.sm, backgroundColor: t.card, borderWidth: 1, borderColor: t.border };

  if (!shared) {
    return (
      <KeyboardScroll style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, gap: 12 }}>
        <T variant="eyebrow">Add from a link</T>
        <T variant="display">Save a place you saw somewhere else</T>
        <T variant="small">Paste a Google Maps or Apple Maps link, a post or reel link, a blog, or just the place’s name. Tip: in other apps, tap Share → Road Less Travelled.</T>
        <TextInput value={raw} onChangeText={setRaw} placeholder="Paste a link or type a place" placeholderTextColor={t.muted} multiline autoFocus autoCapitalize="none" autoCorrect={false}
          accessibilityLabel="Link or place to add" style={[input, { minHeight: 90, textAlignVertical: 'top' }]} />
        <Button title="Continue" icon="arrow-forward" kind="cta" disabled={!raw.trim()} onPress={() => { Keyboard.dismiss(); setShared(parseShared(raw)); }} />
      </KeyboardScroll>
    );
  }

  return (
    <KeyboardScroll ref={scrollRef} style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 48 }}>
      <View style={{ gap: 4 }}>
        <T variant="eyebrow">Save to Road Less Travelled</T>
        <T variant="displaySm">{pendingId ? 'Find the location' : 'Where is it?'}</T>
      </View>

      <Card style={{ gap: 6 }}>
        <Row gap={8}><Ionicons name="link" size={16} color={t.muted} /><T variant="small" style={{ fontWeight: '800' }}>{`From ${APP_LABEL[shared.app]}`}</T></Row>
        {shared.url ? (
          <Pressable onPress={() => Linking.openURL(shared.url!).catch(() => {})} accessibilityRole="link" accessibilityLabel={`Open the original in ${APP_LABEL[shared.app]}`}>
            <T variant="small" color={t.primary} numberOfLines={2}>{shared.url}</T>
          </Pressable>
        ) : null}
        {shared.refused ? <T variant="small" color={t.accentText}>{`${shared.refused} Only the place will be saved.`}</T> : null}
        {!shared.lonlat && (shared.app === 'instagram' || shared.app === 'tiktok' || shared.app === 'youtube' || shared.app === 'facebook' || shared.app === 'pinterest')
          ? <T variant="small">Posts don’t tell us where they are. Search for the place below, or keep it to find later.</T> : null}
      </Card>

      {shared.lonlat ? (
        <Pressable onPress={() => setChoice({ kind: 'link', name: shared.name ?? 'Place from the link', at: shared.lonlat! })} accessibilityRole="radio"
          accessibilityState={{ selected: choice?.kind === 'link' }} accessibilityLabel={`Use the place in the link: ${shared.name ?? 'unnamed'}`}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.md, backgroundColor: t.card, borderWidth: 1.5, borderColor: choice?.kind === 'link' ? t.cta : t.border }}>
          <Ionicons name={choice?.kind === 'link' ? 'radio-button-on' : 'radio-button-off'} size={20} color={choice?.kind === 'link' ? t.cta : t.muted} />
          <View style={{ flex: 1 }}>
            <T style={{ fontWeight: '800' }}>{shared.name ?? 'The place in the link'}</T>
            <T variant="small">{`Position from the link · ${shared.lonlat[1].toFixed(4)}, ${shared.lonlat[0].toFixed(4)}`}</T>
          </View>
        </Pressable>
      ) : null}

      <View style={{ gap: 8 }}>
        <T variant="label" style={{ fontSize: 11 }}>{shared.lonlat ? 'Or search for it' : 'Search for the place'}</T>
        <TextInput value={q} onChangeText={setQ} placeholder="Place, town or landmark, anywhere" placeholderTextColor={t.muted} autoCorrect={false} spellCheck={false} autoComplete="off"
          accessibilityLabel="Search for the place" style={input} returnKeyType="search" onSubmitEditing={() => { Keyboard.dismiss(); s.press(); }} {...focus} />
        {boardCentre ? (
          <Row gap={8}>
            {([['anywhere', 'Anywhere in the world'], ['board', `Near ${boardName ?? 'this board'}`]] as const).map(([k, label]) => (
              <Pressable key={k} onPress={() => setNear(k)} accessibilityRole="radio" accessibilityState={{ selected: near === k }} accessibilityLabel={`Search ${label}`}
                style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: near === k ? t.primary : t.card, borderWidth: 1, borderColor: near === k ? t.primary : t.border }}>
                <T variant="small" style={{ fontWeight: '800', color: near === k ? t.primaryText : t.text }} numberOfLines={1}>{label}</T>
              </Pressable>
            ))}
          </Row>
        ) : null}
        {known.map((m) => {
          const on = choice?.kind === 'known' && choice.k.place.id === m.place.id;
          return (
            <Pressable key={m.place.id} onPress={() => { Keyboard.dismiss(); setChoice({ kind: 'known', k: m }); }} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={`Choose ${m.place.name}, ${m.detail}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.md, backgroundColor: t.card, borderWidth: 1.5, borderColor: on ? t.cta : t.border }}>
              <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={20} color={on ? t.cta : t.muted} />
              <View style={{ flex: 1 }}><T style={{ fontWeight: '800' }} numberOfLines={1}>{m.place.name}</T><T variant="small" numberOfLines={1}>{m.detail}</T></View>
              <Ionicons name="checkmark-circle" size={16} color={t.primary} />
            </Pressable>
          );
        })}
        <SearchSays s={s} words={(x) => (s.state === 'offline' ? `${x} You can also keep it to find later.` : x)} spell={!known.length} onSpelling={(x) => { setQ(x); s.press(); }} />
        {results.map((r) => {
          const on = choice?.kind === 'found' && choice.r.id === r.id;
          return (
            <Pressable key={r.id} onPress={() => { if (s.justChanged()) return; Keyboard.dismiss(); setChoice({ kind: 'found', r }); }} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={`Choose ${r.name}, ${whereIs(r)}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.md, backgroundColor: t.card, borderWidth: 1.5, borderColor: on ? t.cta : t.border }}>
              <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={20} color={on ? t.cta : t.muted} />
              <View style={{ flex: 1 }}><T style={{ fontWeight: '700' }} numberOfLines={3}>{r.name}</T><T variant="small" numberOfLines={3}>{whereIs(r)}</T></View>
            </Pressable>
          );
        })}
        {s.state === 'busy' ? <Row gap={8}><ActivityIndicator color={t.primary} /><T variant="small">Searching…</T></Row> : null}
        <SearchSays under s={s} words={(x) => (s.state === 'offline' ? `${x} You can also keep it to find later.` : x)} spell={!known.length} onSpelling={(x) => { setQ(x); s.press(); }} />
      </View>

      <View style={{ gap: 8 }}>
        <T variant="label" style={{ fontSize: 11 }}>Board</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {boards.map((b) => {
            const on = !newBoard.trim() && boardId === b.id;
            return (
              <Pressable key={b.id} onPress={() => { setBoardId(b.id); setNewBoard(''); }} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={`Board ${b.name}`}
                style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill, backgroundColor: on ? t.primary : t.card, borderWidth: 1, borderColor: on ? t.primary : t.border }}>
                <T style={{ fontWeight: '800', color: on ? t.primaryText : t.text }}>{b.name}</T>
              </Pressable>
            );
          })}
        </View>
        <TextInput value={newBoard} onChangeText={setNewBoard} placeholder="Or a new board, e.g. Bali 2027" placeholderTextColor={t.muted} maxLength={60} accessibilityLabel="New board name" style={input} {...focus} />
      </View>

      <TextInput value={note} onChangeText={setNote} placeholder="Your note (optional)" placeholderTextColor={t.muted} multiline maxLength={500} accessibilityLabel="Your note" style={[input, { minHeight: 60, textAlignVertical: 'top' }]} {...focus} />
      <Button title={choice ? `Save ${choice.kind === 'link' ? choice.name : choice.kind === 'known' ? choice.k.place.name : choice.r.name}` : 'Choose the place first'} icon="pin" kind="cta" disabled={!choice || busy || (!boardId && !newBoard.trim())} onPress={save} />
      {!choice ? <Button title="Keep it to find the location later" icon="time-outline" kind="secondary" disabled={busy} onPress={later} /> : null}
      <T variant="small" color={t.muted}>Private to you. We keep the link so you can open it again; we don’t copy the post’s photos or words, and nothing is shared.</T>
    </KeyboardScroll>
  );
}
