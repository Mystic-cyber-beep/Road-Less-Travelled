import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import { KeyboardScroll } from '../../components/KeyboardScroll';
import { EndSheet } from '../../components/PlanEndsPicker';
import { Sheet } from '../../components/PinButton';
import { PickDays, PickLine, whenWords } from '../../components/TripParts';
import { Button, Input, T } from '../../components/ui';
import { LonLat } from '../../core/geo';
import { nights } from '../../core/bigTrip';
import { centreOf } from '../../core/pins';
import { boardPins, usePins } from '../../services/pins';
import { removeStay, saveStay, useExtras } from '../../services/trips';
import { toast } from '../../state/store';
import { useTheme } from '../../theme';

/** Somewhere to stay: its name, where it is, and which nights. Private: only ever on this trip's own page. */
export default function StayScreen() {
  const t = useTheme(), nav = useNavigation(), { trip, stay } = useLocalSearchParams<{ trip: string; stay?: string }>(), x = useExtras(trip), s = usePins(), was = x.stays.find((y) => y.id === stay) ?? null, board = s.boards.find((b) => b.id === trip) ?? null;
  const [name, setName] = useState(''), [at, setAt] = useState<{ name: string; lonlat: LonLat } | null>(null), [from, setFrom] = useState<number | null>(null), [to, setTo] = useState<number | null>(null), [open, setOpen] = useState<'where' | 'when' | null>(null), [read, setRead] = useState(false);
  useEffect(() => { nav.setOptions({ title: 'Somewhere to stay' }); }, [nav]);
  useEffect(() => { if (was && !read) { setRead(true); setName(was.name); setAt(was.lonlat ? { name: 'On the map', lonlat: was.lonlat } : null); setFrom(was.from); setTo(was.to); } }, [was]);
  const n = nights({ from, to }), near = centreOf(boardPins(s, trip).map((p) => p.place.lonlat));
  const busy = useRef(false), [saving, setSaving] = useState(false);
  /** Once at a time, and it says when it didn't work. */
  const once = async (f: () => Promise<unknown>, bad: string) => { if (busy.current) return; busy.current = true; setSaving(true); try { await f(); router.back(); } catch { toast(bad, 'alert-circle-outline'); busy.current = false; setSaving(false); } };
  const save = () => once(() => saveStay(trip, { name: name.trim() || at?.name || '', lonlat: at?.lonlat ?? null, from, to, note: was?.note ?? null }, was?.id), 'That didn’t save. Try again.');
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <KeyboardScroll contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 28, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Input value={name} onChangeText={setName} placeholder="What’s it called?" accessibilityLabel="What’s it called?" maxLength={80} style={{ fontSize: 20, minHeight: 56 }} />
        <View>
          <PickLine icon="location-outline" word="Where" value={at?.name ?? 'Not sure yet'} onPress={() => setOpen('where')} />
          <PickLine icon="moon-outline" word="Nights" value={from == null ? 'Not sure yet' : `${whenWords(from, to)}${n ? `, ${n} night${n === 1 ? '' : 's'}` : ''}`} onPress={() => setOpen('when')} />
        </View>
        <T color={t.muted}>Only you see this.</T>
        {was ? <Button title="Take it off the trip" icon="trash-outline" kind="ghost" onPress={() => Alert.alert(`Take “${was.name}” off the trip?`, undefined, [{ text: 'Cancel', style: 'cancel' }, { text: 'Take it off', style: 'destructive', onPress: () => once(() => removeStay(trip, was.id), 'It couldn’t be taken off. Try again.') }])} /> : null}
      </KeyboardScroll>
      <View style={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: 16 }}><Button title="Save" kind="cta" size="lg" disabled={(!name.trim() && !at) || (!!stay && !read)} loading={saving} onPress={save} /></View>
      <Sheet visible={open === 'when'} onClose={() => setOpen(null)} title="Which nights?">
        <View style={{ paddingHorizontal: 20, paddingBottom: 12, gap: 12 }}>
          <T>{from == null ? 'Press the day you arrive, then the day you leave.' : to == null ? `${whenWords(from)}. Now the day you leave.` : whenWords(from, to)}</T>
          <PickDays from={from} to={to} open={board?.startsAt} onChange={(a, b) => { setFrom(a); setTo(b); }} />
          <Button title="Done" onPress={() => setOpen(null)} />
        </View>
      </Sheet>
      <EndSheet which={open === 'where' ? 'spot' : null} title="Where is it?" near={near} onClose={() => setOpen(null)} onPick={(e) => { if (e) setAt({ name: e.name, lonlat: e.lonlat }); setOpen(null); }} />
    </View>
  );
}
