import { workSay } from '../core/purpose';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { AdventureMap, THEME_LABEL } from '../components/AdventureCard';
import { FilterChips } from '../components/brand';
import { Button, Card, Row, T, ToggleRow } from '../components/ui';
import { SharedAdventure, draftSteps, trackLength, trimToPlace } from '../core/adventures';
import { LonLat, lengthSteps } from '../core/geo';
import { readable } from '../core/posterMap';
import { useSteps } from '../services/longTrip';
import { PLACE_KINDS, Place, placeLabel } from '../core/places';
import { OWN, getDb } from '../data/db';
import { saveDraft } from '../services/adventures';
import { hideSecret } from '../services/hideSecret';
import { boxAround, cachedPlaces, nearestPlaces } from '../services/places';
import { endsAndPauses } from '../services/tripEnds';
import { store, toast } from '../state/store';
import { fmtKm, radius, useTheme } from '../theme';

const STEP = 250;

/**
 * Turn a finished journey into a PRIVATE route draft that could one day be shared. The draft is a
 * separate, trimmed and simplified line: never the journey itself, its times, speeds or who drove.
 * Work trips can't be used. Nothing is published in this build.
 */
export default function RouteDraftScreen() {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const { journey } = useLocalSearchParams<{ journey: string }>();
  const [track, setTrack] = useState<LonLat[] | null>(null);
  const [secret, setSecret] = useState('');
  const [pauses, setPauses] = useState<LonLat[]>([]);
  const [blocked, setBlocked] = useState<string | null>(null);
  const [trimStart, setTrimStart] = useState(500);
  const [trimEnd, setTrimEnd] = useState(500);
  /** ends moved to a public place somebody picked */
  const [picked, setPicked] = useState({ start: false, end: false });
  const [startName, setStartName] = useState('');
  const [endName, setEndName] = useState('');
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [theme, setTheme] = useState<SharedAdventure['theme']>('hills');
  const [publicEnds, setPublicEnds] = useState(false);
  const [publicRoads, setPublicRoads] = useState(false);

  useEffect(() => {
    (async () => {
      const db = await getDb();
      const j = await db.getFirstAsync<{ purpose: string | null; activity: string | null; status: string }>("SELECT purpose, activity, status FROM journeys WHERE id = ? AND user_id IN (?, 'local')", journey, store.get().me.id);
      if (!j) return setBlocked('This journey is no longer here.');
      if (j.purpose === 'work') return setBlocked(workSay('Work trips can’t be made into shareable adventures, to keep where you work private.', 'This trip is private, so it can’t be made into a shareable adventure.'));
      if (j.status !== 'complete') return setBlocked('Wait until this journey has finished processing.');
      const pts = await db.getAllAsync<{ lat: number; lon: number }>(`SELECT lat, lon FROM points WHERE journey_id = ? AND t <= COALESCE((SELECT ended_at FROM journeys WHERE id = journey_id), t) AND ${OWN} ORDER BY t`, journey);
      setSecret(await hideSecret()); setPauses((await endsAndPauses(journey)).stood);
      setTrack(pts.map((p) => [p.lon, p.lat] as LonLat));
    })().catch(() => setBlocked('Couldn’t load this journey.'));
  }, [journey]);

  // never the line of an earlier choice: until this one is ready there is none, so nothing can be shared with it
  const { is: line, now: cut, failed, again } = useSteps<LonLat[] | null>(() => (track ? draftSteps({ track, trimStartM: trimStart, trimEndM: trimEnd, startPublic: picked.start, endPublic: picked.end, secret, pauses }) : null), [track, trimStart, trimEnd, picked.start, picked.end], `${trimStart} ${trimEnd} ${picked.start} ${picked.end}`);
  const total = useSteps(() => (track ? lengthSteps(track) : null), [track]).is ?? 0;
  const suggest = (p: LonLat | undefined) => (p ? nearestPlaces(cachedPlaces(boxAround(p, 1)), p, 3).filter((x) => x.distance < 1000 && x.name) : []);
  const startSuggestions = useMemo(() => suggest(line?.[0]), [line]);
  const endSuggestions = useMemo(() => suggest(line?.[line.length - 1]), [line]);

  if (blocked) return <View style={{ flex: 1, backgroundColor: t.bg, padding: 16 }}><Card style={{ gap: 8 }}><T>{blocked}</T><Button title="Back" onPress={() => router.back()} /></Card></View>;
  if (!track) return null;

  const snap = (p: Place, end: boolean) => {
    const m = trimToPlace(track, p.lonlat, end);
    if (m == null) { Alert.alert('Not on this route', 'The journey doesn’t pass close enough to that place.'); return; }
    setPicked((x) => (end ? { ...x, end: true } : { ...x, start: true }));
    if (end) { setTrimEnd(Math.round(m)); setEndName(placeLabel(p)); } else { setTrimStart(Math.round(m)); setStartName(placeLabel(p)); }
  };
  const ready = !!line && title.trim().length >= 4 && startName.trim() && endName.trim() && publicEnds && publicRoads;
  const draft: SharedAdventure | null = line ? {
    id: `draft:${journey}`,
    title: title.trim() || 'Your adventure',
    activity: 'drive',
    theme,
    start: { name: startName.trim() || 'Start', lonlat: line[0] },
    stops: [],
    loop: false,
    summary: summary.trim() || `From ${startName.trim() || 'the start'} to ${endName.trim() || 'the finish'}.`,
    road: `Finish: ${endName.trim() || 'the end of the route'}`,
    cautions: [],
    heroPhotoId: '',
    credit: 'You',
    sample: false,
    draft: true,
    line,
  } : null;

  const Trim = ({ label, value, set }: { label: string; value: number; set: (n: number) => void }) => (
    <Row gap={8}>
      <T style={{ flex: 1 }}>{label}: <T style={{ fontWeight: '800' }}>{fmtKm(value)}</T></T>
      <Button title="Less" size="sm" kind="ghost" disabled={value <= 0} onPress={() => set(Math.max(0, value - STEP))} />
      <Button title="More" size="sm" kind="secondary" onPress={() => set(value + STEP)} />
    </Row>
  );
  const Suggest = ({ list, end }: { list: (Place & { distance: number })[]; end: boolean }) => list.length ? (
    <Row gap={6} style={{ flexWrap: 'wrap' }}>
      <T variant="small">Nearby public places:</T>
      {list.map((p) => (
        <Pressable key={p.id} onPress={() => snap(p, end)} accessibilityRole="button" accessibilityLabel={`${end ? 'Finish' : 'Start'} at ${placeLabel(p)}`}
          style={{ borderRadius: radius.pill, borderWidth: 1, borderColor: readable(PLACE_KINDS[p.kind].color, [t.card, t.bg]), paddingHorizontal: 10, paddingVertical: 4 }}>
          <T variant="small" color={readable(PLACE_KINDS[p.kind].color, [t.card, t.bg])} style={{ fontWeight: '700' }}>{placeLabel(p)}</T>
        </Pressable>
      ))}
    </Row>
  ) : null;
  const input = { fontSize: 16, color: t.text, borderWidth: 1, borderColor: t.border, borderRadius: 10, padding: 10 } as const;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
      <Card style={{ gap: 6, borderWidth: 1.5, borderColor: t.accent }}>
        <Row gap={8}><Ionicons name="lock-closed" size={16} color={t.accent} /><T style={{ fontWeight: '800', flex: 1 }}>A private draft, on this phone only</T></Row>
        <T variant="small">This makes a separate route that others could follow one day. Your journey stays as it is and stays private. Sharing routes publicly isn’t switched on in this test build.</T>
      </Card>

      <T variant="label">1. Hide where you started and finished</T>
      <T variant="small">Remove the ends of the trip so it doesn’t show your home or anyone’s address. Better still, start and finish at a public place.</T>
      <Trim label="Removed from the start" value={trimStart} set={(n) => { setTrimStart(n); setPicked((x) => ({ ...x, start: false })); }} />
      <Suggest list={startSuggestions} end={false} />
      <Trim label="Removed from the end" value={trimEnd} set={(n) => { setTrimEnd(n); setPicked((x) => ({ ...x, end: false })); }} />
      <Suggest list={endSuggestions} end />
      {failed ? <Row gap={8}><T style={{ flex: 1 }} color={t.danger}>The route couldn’t be cut just now, so nothing can be shared.</T><Button title="Try again" kind="secondary" onPress={again} /></Row> : !line && !cut ? null : !line ? <T color={t.danger}>Too little route is left to share. Remove less from the ends.</T> : <T variant="small">Sharing {fmtKm(trackLength(line))} of this {fmtKm(total)} trip.</T>}

      <T variant="label">2. Describe it</T>
      <TextInput value={title} onChangeText={setTitle} placeholder="Name it (e.g. The back road to Lobethal)" placeholderTextColor={t.muted} style={input} maxLength={60} />
      <TextInput value={summary} onChangeText={setSummary} placeholder="What makes it worth the drive?" placeholderTextColor={t.muted} style={[input, { minHeight: 70, textAlignVertical: 'top' }]} multiline maxLength={280} />
      <TextInput value={startName} onChangeText={setStartName} placeholder="Public start (e.g. Lobethal Bakery car park)" placeholderTextColor={t.muted} style={input} maxLength={60} />
      <TextInput value={endName} onChangeText={setEndName} placeholder="Public finish" placeholderTextColor={t.muted} style={input} maxLength={60} />
      <FilterChips<SharedAdventure['theme']> value={theme} onChange={setTheme} options={(Object.keys(THEME_LABEL) as SharedAdventure['theme'][]).map((k) => ({ key: k, label: THEME_LABEL[k] }))} />

      <T variant="label">3. Check it’s safe to share</T>
      <Card style={{ padding: 0 }}>
        <ToggleRow title="Start and finish are public places" subtitle="Not my home or anyone’s private address" value={publicEnds} onChange={setPublicEnds} icon="location-outline" />
        <ToggleRow title="Only public roads and tracks" subtitle="No private property, closed or unsafe roads" value={publicRoads} onChange={setPublicRoads} icon="car-outline" />
      </Card>

      <T variant="label">What others would see</T>
      {draft ? (
        <Card style={{ gap: 8 }}>
          <T style={{ fontFamily: 'Barlow_700Bold', fontSize: 20 }}>{draft.title}</T>
          <T variant="small">{THEME_LABEL[theme]} · {fmtKm(trackLength(line!))} · from {draft.start.name} to {endName.trim() || '…'}</T>
          <AdventureMap a={draft} width={width - 60} height={150} />
          <T variant="small">{draft.summary}</T>
        </Card>
      ) : null}
      <T variant="small" color={t.muted}>Never shown: the date and time, your speed, who drove, your name, the rest of the recording, or your journal notes and photos.</T>

      <Button title="Save private draft" icon="lock-closed-outline" disabled={!ready} onPress={async () => {
        await saveDraft(draft!);
        toast('Draft saved on this phone. Find it in Discoveries → Inspiration.', 'lock-closed');
        router.replace({ pathname: '/route/[id]', params: { id: draft!.id } });
      }} />
      {!ready ? <T variant="small" color={t.muted}>To save: a name, a public start and finish, and both checks.</T> : null}
    </ScrollView>
  );
}
