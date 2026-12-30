import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { KeyboardScroll } from '../../components/KeyboardScroll';
import { EndSheet } from '../../components/PlanEndsPicker';
import { When, WhenInput, ZonePick, readWhen, whenOf } from '../../components/TripForms';
import { Button, Input, ListItem, Row, T } from '../../components/ui';
import { Spot } from '../../core/tripStory';
import { clockAt } from '../../core/tripTime';
import { TripStop, TripStory, addJourneyPhotos, isPhotosCard, mergeStops, movePhoto, pickPhotos, removeEvent, removePhoto, saveStop, splitStop, useStory } from '../../services/tripStories';
import { toast, useApp } from '../../state/store';
import { useTheme } from '../../theme';

/** Name a stop, choose its photos, or put it right. */
export default function StopScreen() {
  const { trip, stop: stopId, at, lon, lat } = useLocalSearchParams<{ trip: string; stop?: string; at?: string; lon?: string; lat?: string }>();
  const { story } = useStory(trip), t = useTheme();
  const [id, setId] = useState(stopId ?? null), [first, setFirst] = useState<{ stop: TripStop | null } | null>(null);
  const stop = story?.stops.find((s) => s.id === id) ?? null;
  useEffect(() => { if (story && !first && (!stopId || stop)) setFirst({ stop }); }, [story, stop]);
  if (!first || !story) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  // "Add a stop here" in the player: that moment and place of the recording, for the person to name
  const here: TripStop | null = !stopId && at && lon && lat ? { id: '', ord: 0, start: Number(at), end: Number(at), tz: story.info.tz, lonlat: [Number(lon), Number(lat)], name: null, source: 'manual', media: [], kept: false } : null;
  return <Form trip={trip} story={story} first={first.stop ?? here} stop={stop} onKept={setId} />;
}

function Form({ trip, story, first, stop, onKept }: { trip: string; story: TripStory; first: TripStop | null; stop: TripStop | null; onKept: (id: string) => void }) {
  const t = useTheme(), recording = useApp((s) => !!s.recording);
  const [name, setName] = useState(first?.name ?? ''), [note, setNote] = useState(first?.note ?? ''), [tz, setTz] = useState(first?.tz ?? story.info.tz);
  const [w1, setW1] = useState<When>(whenOf(first?.start, tz)), [w2, setW2] = useState<When>(whenOf(first?.end, tz)), [spot, setSpot] = useState<Spot | null>(first?.lonlat ? { name: 'Where the phone was', lonlat: first.lonlat } : null);
  const [ask, setAsk] = useState(false), [cut, setCut] = useState(''), [busy, setBusy] = useState(false);
  const a = readWhen(w1, tz), b = readWhen(w2, tz), backwards = a != null && b != null && b < a, bad = a === undefined || b === undefined || backwards;
  const found = first?.source === 'found';
  // a found stop keeps its exact recorded times unless they are really edited
  const time = (w: When, was: number | null | undefined, now: number | null | undefined) => (was != null && whenOf(was, tz).day === w.day && whenOf(was, tz).clock === w.clock ? was : now ?? null);
  const keep = async () => { const id = await saveStop(trip, stop, { name, note, start: time(w1, first?.start, a), end: time(w2, first?.end, b), tz, lonlat: spot?.lonlat ?? null }); onKept(id); return id; };
  const next = stop ? story.stops.filter((s) => !s.hidden && s.id !== stop.id && !isPhotosCard(s) && s.start != null && stop.start != null && s.start >= stop.start)[0] : undefined;
  const add = async (f: (id: string) => Promise<number>) => { setBusy(true); try { return await f(await keep()); } finally { setBusy(false); } };
  return (
    <KeyboardScroll style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 56 }} keyboardShouldPersistTaps="handled">
      {found ? <T variant="small">Found in your recording: the phone stayed in one spot. Name it however you like; the app doesn’t guess where it was.</T> : null}
      <Input label="Name" value={name} onChangeText={setName} maxLength={60} placeholder="e.g. Lunch by the water" />
      <View style={{ gap: 8 }}>
        <T variant="label">Photos</T>
        <Row style={{ flexWrap: 'wrap' }} gap={8}>
          {stop?.media.map((p) => (
            <Pressable key={p.id} accessibilityRole="button" accessibilityLabel="Photo: take it off this stop" onPress={() => Alert.alert('Take this photo off this stop?', story.outing ? 'It can wait at the end of the journey instead, or go from the story. Your original stays in your photo library.' : 'It can go back to “Photos to place” on the trip, or go from the story. Your original stays in your photo library.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Take off this stop', onPress: () => movePhoto(p.id, null) }, { text: 'Remove from the story', style: 'destructive', onPress: () => removePhoto(p.id) }])}>
              {p.missing ? <View style={{ width: 96, height: 96, borderRadius: 12, backgroundColor: t.cardAlt, alignItems: 'center', justifyContent: 'center', padding: 6 }}><Ionicons name="image-outline" size={24} color={t.muted} /><T variant="small" center cap={1.2}>Not on this phone</T></View>
                : <Image source={{ uri: p.uri as string }} style={{ width: 96, height: 96, borderRadius: 12 }} contentFit="cover" />}
            </Pressable>
          ))}
        </Row>
        <Button title={busy ? 'Adding…' : 'Choose photos'} icon="images-outline" kind="secondary" loading={busy} disabled={bad || recording} onPress={() => add((id) => pickPhotos(trip, id, tz))} />
        {stop?.journeyId ? <Button title="Use the photos on this journey" icon="albums-outline" kind="secondary" size="sm" disabled={bad || recording} onPress={async () => { if (!(await add((id) => addJourneyPhotos(trip, id, stop.journeyId!)))) toast('That journey has no other photos.', 'images-outline'); }} /> : null}
        <T variant="small">Only the photos you pick are used, and they stay on this phone.</T>
      </View>
      <WhenInput label={found ? 'Arrived' : 'Arrived (optional)'} value={w1} onChange={setW1} bad={a === undefined} />
      <WhenInput label={found ? 'Left' : 'Left (optional)'} value={w2} onChange={setW2} bad={b === undefined} />
      {backwards ? <T variant="small" color={t.danger}>It ends before it starts.</T> : null}
      <ZonePick tz={tz} onChange={setTz} />
      <ListItem icon="location-outline" title={spot?.name ?? 'Where was it?'} subtitle={spot ? 'Tap to change' : 'Optional'} onPress={() => setAsk(true)} />
      <Input label="A few words (optional)" value={note} onChangeText={setNote} maxLength={280} multiline />
      <Button title="Save" size="lg" disabled={bad || (!stop && !name.trim())} onPress={async () => { await keep(); router.back(); }} />
      {stop && next ? <Button title={`Join with the next stop${next.name ? ` (${next.name})` : ''}`} icon="git-merge-outline" kind="secondary" size="sm" onPress={async () => { await mergeStops(trip, stop, next); router.back(); }} /> : null}
      {stop?.start != null && stop.end != null && stop.end - stop.start >= 2 * 60_000 ? (
        <View style={{ gap: 8 }}>
          <Input label={`Split it in two at (between ${clockAt(stop.start, tz)} and ${clockAt(stop.end, tz)})`} value={cut} onChangeText={setCut} placeholder="17:20" />
          <Button title="Split this stop" kind="secondary" size="sm" disabled={!cut} onPress={async () => {
            const when = readWhen({ day: whenOf(stop.start, tz).day, clock: cut }, tz) ?? 0, late = readWhen({ day: whenOf(stop.end, tz).day, clock: cut }, tz) ?? 0; // it may run past midnight
            if ((await splitStop(trip, stop, when)) || (when !== late && (await splitStop(trip, stop, late)))) router.back(); else toast('Choose a time inside the stop.', 'time-outline');
          }} />
        </View>
      ) : null}
      {stop ? <Button title={found ? 'Leave this stop out' : 'Delete this stop'} icon="remove-circle-outline" kind="ghost" onPress={async () => { if (found) await saveStop(trip, stop, { hidden: true }); else await removeEvent(stop.id); router.back(); }} /> : null}
      <EndSheet which={ask ? 'spot' : null} title="Where was it?" near={spot?.lonlat ?? null} onClose={() => setAsk(false)} onPick={(e) => { if (e) setSpot({ name: e.name, lonlat: e.lonlat }); setAsk(false); }} />
    </KeyboardScroll>
  );
}
