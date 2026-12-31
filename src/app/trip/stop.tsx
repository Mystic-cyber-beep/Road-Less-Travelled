import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { KeyboardScroll } from '../../components/KeyboardScroll';
import { NotReady } from '../../components/NotReady';
import { EndSheet } from '../../components/PlanEndsPicker';
import { MediaThumb } from '../../components/TripClip';
import { When, WhenInput, ZonePick, readWhen, whenOf } from '../../components/TripForms';
import { Button, Input, ListItem, Row, T } from '../../components/ui';
import { Spot, suggestStop } from '../../core/tripStory';
import { clockAt } from '../../core/tripTime';
import { mediaNoun } from '../../core/tripVideo';
import { TripStop, TripStory, addJourneyPhotos, isPhotosCard, mergeStops, movePhoto, pickPhotos, removeEvent, removePhoto, saveStop, splitStop, useStory } from '../../services/tripStories';
import { canPlayVideos } from '../../services/videoPlayer';
import { toast, useApp } from '../../state/store';
import { useTheme } from '../../theme';

/** Name a stop, choose its photos, or put it right. */
export default function StopScreen() {
  const { trip, stop: stopId, at, lon, lat } = useLocalSearchParams<{ trip: string; stop?: string; at?: string; lon?: string; lat?: string }>();
  const { story, failed, again } = useStory(trip), t = useTheme();
  const [id, setId] = useState(stopId ?? null), [first, setFirst] = useState<{ stop: TripStop | null } | null>(null);
  const stop = story?.stops.find((s) => s.id === id) ?? null;
  useEffect(() => { if (story && !first && (!stopId || stop)) setFirst({ stop }); }, [story, stop]);
  if (!first || !story) return failed ? <NotReady again={again} /> : <View style={{ flex: 1, backgroundColor: t.bg }} />;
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
  // the stop it already became, also before this page has read it back: pressed again, it is changed and not made twice
  const mine = useRef<string | null>(null), last = useRef<Promise<unknown>>(Promise.resolve());
  const keep = (): Promise<string> => {
    const run = last.current.then(async () => {
      const had = stop ?? (mine.current ? { id: mine.current, kept: true as const } : first?.kept ? null : first);
      const id = await saveStop(trip, had, { name, note, start: time(w1, first?.start, a), end: time(w2, first?.end, b), tz, lonlat: spot?.lonlat ?? null });
      mine.current = id; onKept(id); return id;
    });
    last.current = run.catch(() => {});
    return run;
  };
  const next = stop ? story.stops.filter((s) => !s.hidden && s.id !== stop.id && !isPhotosCard(s) && s.start != null && stop.start != null && s.start >= stop.start)[0] : undefined;
  const [fits, setFits] = useState<string[]>([]), videos = canPlayVideos(); // `fits`: just added, so worth saying when its own time belongs to another stop
  const add = async <X,>(f: (id: string) => Promise<X>) => { setBusy(true); try { return await f(await keep()); } finally { setBusy(false); } };
  return (
    <KeyboardScroll style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 56 }} keyboardShouldPersistTaps="handled">
      {found ? <T variant="small">{first?.parked ? 'Between two journeys: the first ended here, and this is how long until the next. Nothing was recorded in between. Name it however you like.' : 'Found in your recording: the phone stayed in one spot. Name it however you like; the app doesn’t guess where it was.'}</T> : null}
      <Input label="Name" value={name} onChangeText={setName} maxLength={60} placeholder="e.g. Lunch by the water" />
      <View style={{ gap: 8 }}>
        <T variant="label">{videos ? 'Photos and videos' : 'Photos'}</T>
        <Row style={{ flexWrap: 'wrap' }} gap={8}>
          {stop?.media.map((p) => (
            <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={p.kind === 'video' ? 'Video: take it off this stop' : 'Photo: take it off this stop'} onPress={() => Alert.alert(`Take this ${mediaNoun(p)} off this stop?`, story.outing ? 'It can wait at the end of the journey instead, or go from the story. Your original stays in your photo library.' : 'It can go back to “Photos to place” on the trip, or go from the story. Your original stays in your photo library.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Take off this stop', onPress: () => movePhoto(p.id, null) }, { text: 'Remove from the story', style: 'destructive', onPress: () => removePhoto(p.id) }])}>
              <MediaThumb media={p} size={96} />
            </Pressable>
          ))}
        </Row>
        {stop?.media.filter((p) => fits.includes(p.id)).map((p) => {
          const other = suggestStop(p.takenAt, story.stops.filter((s) => !isPhotosCard(s)));
          return other && other.id !== stop.id ? (
            <View key={p.id} style={{ backgroundColor: t.cardAlt, borderRadius: 12, padding: 12, gap: 8 }}>
              <T>{`One ${mediaNoun(p)} says it was taken at ${clockAt(p.takenAt!, other.tz)}, which fits ${other.name ? `“${other.name}”` : `the stop at ${clockAt(other.start!, other.tz)}`} better.`}</T>
              <Row gap={8} style={{ flexWrap: 'wrap' }}>
                <Button title="Move it there" size="sm" onPress={async () => movePhoto(p.id, other.kept ? other.id : await saveStop(trip, other, {}))} />
                <Button title="Keep it here" size="sm" kind="secondary" onPress={() => setFits((x) => x.filter((y) => y !== p.id))} />
              </Row>
            </View>
          ) : null;
        })}
        <Button title={busy ? 'Adding…' : videos ? 'Choose photos or videos' : 'Choose photos'} icon="images-outline" kind="secondary" loading={busy} disabled={bad || recording} onPress={async () => setFits(await add((id) => pickPhotos(trip, id, tz)))} />
        {stop?.journeyId ? <Button title="Use the photos on this journey" icon="albums-outline" kind="secondary" size="sm" disabled={bad || recording} onPress={async () => { if (!(await add((id) => addJourneyPhotos(trip, id, stop.journeyId!)))) toast('That journey has no other photos.', 'images-outline'); }} /> : null}
        <T variant="small">{videos ? 'Only what you pick is used, and it stays on this phone. A video is kept at full size, so a long one takes a lot of room.' : 'Only the photos you pick are used, and they stay on this phone.'}</T>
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
