import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, TextInput, View } from 'react-native';
import { placesFirst } from '../components/PlanEndsPicker';
import { useThemeStatusBar } from '../components/brand';
import { Button, Card, Row, T } from '../components/ui';
import { LonLat } from '../core/geo';
import { APP_LABEL, SharedLink, parseShared, searchTextFor } from '../core/linkImport';
import { Place as Found, searchPlaces } from '../services/geocode';
import { foundAsPlace, linkPlace, pendingImports, saveImported, savePending } from '../services/linkImports';
import { createBoard, sortBoards, usePins } from '../services/pins';
import { toast } from '../state/store';
import { radius, useTheme } from '../theme';

type Choice = { kind: 'link'; name: string; at: LonLat } | { kind: 'found'; r: Found } | null;

/**
 * Save to Road Less Travelled: from the share sheet (a Google Maps place, an Instagram reel, a
 * blog) or pasted. Confirm the exact place on our worldwide map search, choose a board, save.
 * No location in the post? Keep it as "Find location" and confirm it later. Nothing is fetched
 * from the link and nothing is shared: it's a private pin.
 */
export default function AddLink() {
  const t = useTheme();
  useThemeStatusBar();
  const params = useLocalSearchParams<{ text?: string; pending?: string; board?: string }>();
  const pins = usePins();
  const [raw, setRaw] = useState(String(params.text ?? ''));
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [shared, setShared] = useState<SharedLink | null>(params.text ? parseShared(String(params.text)) : null);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Found[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [choice, setChoice] = useState<Choice>(null);
  const [boardId, setBoardId] = useState<string | null>(params.board ? String(params.board) : null);
  const [newBoard, setNewBoard] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);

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

  // worldwide search, no location bias (a Bali reel shared from Adelaide finds Bali)
  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) { setResults([]); return; }
    const my = ++seq.current;
    const h = setTimeout(async () => {
      setSearching(true); setSearchError(null);
      try { const r = placesFirst(await searchPlaces(query)).slice(0, 8); if (my === seq.current) setResults(r); }
      catch { if (my === seq.current) setSearchError('Search needs a connection. You can save it to find later.'); }
      finally { if (my === seq.current) setSearching(false); }
    }, 450);
    return () => clearTimeout(h);
  }, [q]);

  const boards = useMemo(() => sortBoards(pins), [pins]);
  useEffect(() => { if (!boardId && boards.length) setBoardId((boards.find((b) => b.system !== 'wish') ?? boards[0]).id); }, [boards.length]);

  const target = async (): Promise<string[]> => {
    if (newBoard.trim()) return [(await createBoard({ name: newBoard.trim() })).id];
    return boardId ? [boardId] : [];
  };
  const save = async () => {
    if (!shared || !choice) return;
    setBusy(true);
    try {
      const place = choice.kind === 'link' ? linkPlace(choice.name, choice.at) : foundAsPlace(choice.r);
      const ids = await target();
      await saveImported(place, ids, shared, note, pendingId ?? undefined);
      toast(`Saved ${place.name} to your board`, 'bookmark');
      router.replace(ids[0] ? `/pins/${ids[0]}` : '/boards');
    } finally { setBusy(false); }
  };
  const later = async () => {
    if (!shared) return;
    setBusy(true);
    try {
      const ids = await target();
      await savePending(shared, note, ids[0]);
      toast('Kept in My Pins under “Find location”', 'bookmark');
      router.replace('/boards');
    } finally { setBusy(false); }
  };

  const input = { fontSize: 16, color: t.text, paddingVertical: 10, paddingHorizontal: 12, borderRadius: radius.sm, backgroundColor: t.card, borderWidth: 1, borderColor: t.border };

  if (!shared) {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
        <T variant="eyebrow">Add from a link</T>
        <T variant="display">Save a place you saw somewhere else</T>
        <T variant="small">Paste a Google Maps or Apple Maps link, a post or reel link, a blog, or just the place’s name. Tip: in other apps, tap Share → Road Less Travelled.</T>
        <TextInput value={raw} onChangeText={setRaw} placeholder="Paste a link or type a place" placeholderTextColor={t.muted} multiline autoFocus autoCapitalize="none" autoCorrect={false}
          accessibilityLabel="Link or place to add" style={[input, { minHeight: 90, textAlignVertical: 'top' }]} />
        <Button title="Continue" icon="arrow-forward" kind="cta" disabled={!raw.trim()} onPress={() => setShared(parseShared(raw))} />
      </ScrollView>
    );
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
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
          accessibilityLabel="Search for the place" style={input} />
        {searching ? <Row gap={8}><ActivityIndicator color={t.primary} /><T variant="small">Searching…</T></Row> : null}
        {searchError ? <T variant="small" color={t.accentText}>{searchError}</T> : null}
        {results.map((r) => {
          const on = choice?.kind === 'found' && choice.r.id === r.id;
          return (
            <Pressable key={r.id} onPress={() => setChoice({ kind: 'found', r })} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={`Choose ${r.name}, ${r.detail}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.md, backgroundColor: t.card, borderWidth: 1.5, borderColor: on ? t.cta : t.border }}>
              <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={20} color={on ? t.cta : t.muted} />
              <View style={{ flex: 1 }}><T style={{ fontWeight: '700' }} numberOfLines={1}>{r.name}</T><T variant="small" numberOfLines={1}>{r.detail}</T></View>
            </Pressable>
          );
        })}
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
        <TextInput value={newBoard} onChangeText={setNewBoard} placeholder="Or a new board, e.g. Bali 2027" placeholderTextColor={t.muted} maxLength={60} accessibilityLabel="New board name" style={input} />
      </View>

      <TextInput value={note} onChangeText={setNote} placeholder="Your note (optional)" placeholderTextColor={t.muted} multiline maxLength={500} accessibilityLabel="Your note" style={[input, { minHeight: 60, textAlignVertical: 'top' }]} />
      <Button title={choice ? `Save ${choice.kind === 'link' ? choice.name : choice.r.name}` : 'Choose the place first'} icon="bookmark" kind="cta" disabled={!choice || busy || (!boardId && !newBoard.trim())} onPress={save} />
      {!choice ? <Button title="Keep it to find the location later" icon="time-outline" kind="secondary" disabled={busy} onPress={later} /> : null}
      <T variant="small" color={t.muted}>Private to you. We keep the link so you can open it again; we don’t copy the post’s photos or words, and nothing is shared.</T>
    </ScrollView>
  );
}
