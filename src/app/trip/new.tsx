import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { useWords } from '../../components/CloseWithPage';
import { KeyboardScroll } from '../../components/KeyboardScroll';
import { Sheet } from '../../components/PinButton';
import { PinHead } from '../../components/PinUp';
import { asWall } from '../../components/PinWall';
import { PickDays, PickLine, TripCard, WhoKey, todayUtc, whenWords } from '../../components/TripParts';
import { Button, Input, T } from '../../components/ui';
import { Friend, MOST_FRIENDS, daysOf, newFriend } from '../../core/bigTrip';
import { uuid } from '../../data/db';
import { asPlace } from '../../services/catalogue';
import { createBoard, summarise, updateBoard, usePins } from '../../services/pins';
import { addFriend, dropFriend, ideasFor, startTrip, useExtras } from '../../services/trips';
import { toast } from '../../state/store';
import { useTheme } from '../../theme';

/** A trip begins, or its name, dates and people are changed: where, when, and who with. */
export default function NewTrip() {
  const t = useTheme(), { width } = useWindowDimensions(), { id } = useLocalSearchParams<{ id?: string }>(), s = usePins(), board = id ? s.boards.find((b) => b.id === id) ?? null : null, saved = useExtras(id);
  const [name, setName] = useState(''), [from, setFrom] = useState<number | null>(null), [to, setTo] = useState<number | null>(null), [who, setWho] = useState<Friend[]>([]), [friend, setFriend] = useState('');
  const [open, setOpen] = useState<'when' | 'who' | null>(null), [busy, setBusy] = useState(false), [read, setRead] = useState(false);
  useEffect(() => { if (board && saved.ready && !read) { setRead(true); setName(board.name); setFrom(board.startsAt ?? null); setTo(board.endsAt ?? null); setWho(saved.people); } }, [board?.id, saved.ready]);
  const ideas = useMemo(() => ideasFor(name), [name]), cover = board ? summarise(s, board).cover : null, pin = useMemo(() => cover ?? (ideas?.places[0] ? asWall(asPlace(ideas.places[0])) : null), [cover?.id, ideas]);
  const days = daysOf({ startsAt: from, endsAt: to });
  const add = () => { setWho((w) => { const f = newFriend(w, friend, uuid()); return f ? [...w, f] : w; }); setFriend(''); };
  useWords(open === 'who' && !!friend.trim());
  const save = async () => {
    setBusy(true);
    try {
      const dates = { startsAt: from, endsAt: from == null ? null : to ?? from, someday: from == null };
      const b = board ?? (await createBoard({ name, region: ideas?.region ?? null, ...dates }));
      if (board) await updateBoard(board.id, { name, ...dates });
      await startTrip(b.id);
      for (const p of saved.people) if (!who.some((x) => x.id === p.id)) await dropFriend(b.id, p.id);
      for (const p of who) if (!saved.people.some((x) => x.id === p.id)) await addFriend(b.id, p.name);
      if (board) router.back(); else router.replace({ pathname: '/trip/[id]', params: { id: b.id } });
    } catch { toast('That didn’t save. Try again.', 'alert-circle-outline'); setBusy(false); }
  };
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <KeyboardScroll contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 28, gap: 18 }} keyboardShouldPersistTaps="handled">
        {pin ? <TripCard pin={pin} title={name.trim()} sub={[days ? `${days} day${days === 1 ? '' : 's'}` : '', who.length ? `with ${who.map((p) => p.name).join(' and ')}` : ''].filter(Boolean).join(' ') || null} width={Math.min(width - 48, 420)} /> : null}
        <Input value={name} onChangeText={setName} placeholder="Where to?" accessibilityLabel="Where to?" maxLength={60} autoCorrect={false} style={{ fontSize: 20, minHeight: 56 }} />
        {name.trim() ? <View>
          <PickLine icon="calendar-outline" word="When" value={whenWords(from, to) ?? 'Some day'} onPress={() => setOpen('when')} />
          <PickLine icon="people-outline" word="With" value={who.length ? <WhoKey people={who} /> : 'Just me'} onPress={() => setOpen('who')} />
        </View> : null}
      </KeyboardScroll>
      <View style={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: 16 }}><Button title={board ? 'Save' : 'Start planning'} kind="cta" size="lg" disabled={!name.trim()} loading={busy} onPress={save} /></View>
      <Sheet visible={open === 'when'} onClose={() => setOpen(null)} title="When?">
        <View style={{ paddingHorizontal: 20, paddingBottom: 12, gap: 12 }}>
          <T>{from == null ? 'Press the first day, then the last.' : to == null ? `${whenWords(from)}. Now the last day.` : whenWords(from, to)}</T>
          <PickDays from={from} to={to} min={board ? undefined : todayUtc()} onChange={(a, b) => { setFrom(a); setTo(b); }} />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button title="Some day" kind="secondary" style={{ flex: 1 }} onPress={() => { setFrom(null); setTo(null); setOpen(null); }} />
            <Button title="Done" style={{ flex: 1 }} onPress={() => setOpen(null)} />
          </View>
        </View>
      </Sheet>
      <Sheet visible={open === 'who'} onClose={() => setOpen(null)} title="Travelling with">
        <View style={{ paddingHorizontal: 20, paddingBottom: 12, gap: 10 }}>
          <T>Just names on this phone, for now. Sharing the trip with them isn’t on yet.</T>
          {who.map((p) => (
            <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 }}>
              <PinHead color={p.color} size={28} /><T style={{ flex: 1, fontSize: 19, lineHeight: 25, fontWeight: '800' }}>{p.name}</T>
              <Pressable onPress={() => setWho((w) => w.filter((x) => x.id !== p.id))} accessibilityRole="button" accessibilityLabel={`Take ${p.name} off`} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="close" size={22} color={t.muted} /></Pressable>
            </View>
          ))}
          {who.length < MOST_FRIENDS ? <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <View style={{ flex: 1 }}><Input value={friend} onChangeText={setFriend} onSubmitEditing={add} submitBehavior="submit" placeholder="A first name" accessibilityLabel="A first name" maxLength={24} returnKeyType="done" /></View>
            <Button title="Add" kind="secondary" disabled={!friend.trim()} onPress={add} />
          </View> : null}
          <Button title="Done" onPress={() => { if (friend.trim()) add(); setOpen(null); }} />
        </View>
      </Sheet>
    </View>
  );
}
