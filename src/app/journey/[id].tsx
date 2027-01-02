import { newMetres, newRoadWords } from '../../core/newRoad';
import { SHOW } from '../../config/release';
import { Leg, driveTimeSteps, legsSteps } from '../../core/driveTime';
import { inSteps } from '../../services/pauses';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Image, Modal, Pressable, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { WALK_COLOR } from '../../core/walk';
import { TripPhoto, addTripPhotos, removeTripPhoto, tripPhotos } from '../../services/tripPhotos';
import { photoUrl } from '../../services/sync';
import { ExploreMap, ExploreMapHandle } from '../../components/ExploreMap';
import { WalkMap } from '../../components/SmallSteps';
import { CloseUp, closeUp, isSmall } from '../../services/smallSteps';
import { wasLeftRight } from '../../services/leftRight';
import { Ionicons } from '@expo/vector-icons';
import { BigStats, PurposePill } from '../../components/brand';
import { OutingStops } from '../../components/TripStops';
import { PurposeSheet } from '../../components/PurposeSheet';
import { Button, Card, Row, T } from '../../components/ui';
import { effectivePurpose, isPurpose } from '../../core/purpose';
import { myJourney, setJourneyNote, setPurpose } from '../../services/journal';
import { mergeToLines } from '../../core/explore';
import { LonLat, decodePolyline } from '../../core/geo';
import { OWN, getDb, kvGet } from '../../data/db';
import { photoCount, worthACard } from '../../core/tripCard';
import { firstCard } from '../../services/tripCard';
import { shareJourneyGpx } from '../../services/dataExport';
import { START_GAP, START_STEPS } from '../../services/autoTrack';
import { deleteJourney, processJourney } from '../../services/processing';
import { rowToPiece } from '../../services/stats';
import { bumpData, toast, useApp } from '../../state/store';
import { BIG_FONT, deviceLocale, fmtDate, fmtDuration, fmtKm, radius, useTheme } from '../../theme';
import { fmtCount } from '../../core/units';
import { CloseWithPage } from '../../components/CloseWithPage';

export default function JourneyDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTheme();
  const me = useApp((s) => s.me);
  const version = useApp((s) => s.dataVersion);
  const mapRef = useRef<ExploreMapHandle>(null);
  const [j, setJ] = useState<any>(null); // null: not read yet; undefined: not a trip of yours
  const [route, setRoute] = useState<LonLat[][]>([]);
  const [newLines, setNewLines] = useState<LonLat[][]>([]);
  const [parts, setParts] = useState<Leg[]>([]);
  const [pausedMs, setPausedMs] = useState(0);
  const [gap, setGap] = useState(0), [before, setBefore] = useState(0);
  const [close, setClose] = useState<CloseUp | null>(null), [hasCard, setHasCard] = useState<boolean | null>(null); // null: not looked at yet
  const [shape, setShape] = useState(false);
  // close to home, a trip's map is left off its card: then there is one to make, with a photo, and not one to see
  useEffect(() => { let on = true; firstCard([id]).then((x) => { if (on) setHasCard(!!x); }); return () => { on = false; }; }, [id, version, j?.status]);
  useEffect(() => { wasLeftRight(id).then(setShape).catch(() => {}); }, [id]);
  const { width } = useWindowDimensions();
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [tagging, setTagging] = useState(false), [naming, setNaming] = useState(false);

  useEffect(() => {
    let on = true;
    (async () => {
      const db = await getDb();
      const row = await myJourney(id);
      if (!on) return; // it has been read again since, here and after every wait
      setJ(row ?? undefined);
      if (!row) return;
      const late = await kvGet<number>(`${START_GAP}${id}`, 0).catch(() => 0), early = row.activity === 'walk' && row.steps != null ? await kvGet<number>(`${START_STEPS}${id}`, 0).catch(() => 0) : 0;
      if (!on) return;
      setGap(late); setBefore(early);
      setTitle(row.title ?? '');
      setNote(row.note ?? '');
      const segs: LonLat[][] = row.route ? (JSON.parse(row.route) as string[]).map((e) => decodePolyline(e)) : [];
      setRoute(segs);
      const pieces = await db.getAllAsync<any>('SELECT * FROM explored WHERE user_id = ? AND first_journey = ?', row.user_id, id);
      if (!on) return;
      setNewLines(mergeToLines(pieces.map(rowToPiece)));
      const fixes = await db.getAllAsync<any>(`SELECT t, lat, lon, seg FROM points WHERE journey_id = ? AND t <= ? AND ${OWN} ORDER BY t`, id, row.ended_at ?? Date.now());
      const small = row.activity === 'walk' ? await closeUp(id).then((w) => (w && isSmall(w) ? w : null)).catch(() => null) : null;
      if (on) setClose(small);
      const legs = row.activity === 'walk' ? [] : await inSteps('measuring a trip', legsSteps(fixes), () => !on);
      if (on && legs) setParts(legs);
      const time = await inSteps('measuring a trip', driveTimeSteps(fixes), () => !on);
      if (!on || !time) return;
      setPausedMs(time.pausedMs);
      setTimeout(() => mapRef.current?.fitTo(segs.flat(), { top: 40, bottom: 40, left: 40, right: 40 }), 600);
    })();
    return () => { on = false; };
  }, [id, version, me.id]);

  if (j === undefined) return <View style={{ flex: 1, backgroundColor: t.bg, padding: 24 }}><T>This journey isn’t here.</T></View>;
  if (!j) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  const dur = j.ended_at ? j.ended_at - j.started_at : 0;
  const purpose = effectivePurpose(j);
  const walk = j.activity === 'walk';
  let places: string[] = [];
  try { places = j.places ? JSON.parse(j.places) : []; } catch {}

  const saveTitle = async () => {
    const db = await getDb();
    await db.runAsync('UPDATE journeys SET title = ?, synced = 0, updated_at = ? WHERE id = ?', title.trim() || null, Date.now(), id);
    bumpData();
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{
        title: j.title || (walk ? 'A walk' : 'A drive'),
        headerRight: () => <Pressable testID="trip-rename" onPress={() => setNaming(true)} accessibilityRole="button" accessibilityLabel="Change its name" style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="pencil" size={20} color={t.text} /></Pressable>,
      }} />
      {naming ? (
        <TextInput autoFocus value={title} onChangeText={setTitle} onEndEditing={() => { saveTitle(); setNaming(false); }} placeholder={walk ? 'Name this walk' : 'Name this drive'} accessibilityLabel="Its name"
          multiline scrollEnabled={false} submitBehavior="blurAndSubmit" returnKeyType="done" placeholderTextColor={t.muted}
          style={{ minHeight: 56, fontSize: 24, fontFamily: BIG_FONT, color: t.text, backgroundColor: t.cardAlt, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 }} />
      ) : null}
      <T variant="small">{[fmtDate(j.started_at, true), walk ? 'walking' : j.role === 'passenger' ? 'as a passenger' : 'driving', dur ? fmtDuration(dur) : ''].filter(Boolean).join(', ')}</T>
      <View style={{ height: 300, borderRadius: radius.lg, overflow: 'hidden' }}>
        {close ? <WalkMap pts={close.pts} area={close.area} k={1} walking={false} width={width - 32} height={300} /> : <ExploreMap ref={mapRef} prefetchRoads={false} route={null} track={null} highlight={walk ? undefined : newLines} highlightColor={me.color} showExplored={false}
          altRoute={route} initial={route[0]?.length ? { center: route[0][0], zoom: 12 } : undefined} />}
      </View>
      <T variant="small" center>{close ? (close.area ? 'About where you walked. A phone can’t place steps this close together, so no exact path is drawn.' : 'About the way you walked.') : walk ? 'Dashed: the way you walked. Walks don’t colour roads.' : 'Highlighted: roads explored for the first time on this trip. Dashed: the route driven.'}</T>
      {j.status === 'complete' ? (
        <Row gap={8}>
          <PurposePill purpose={purpose.purpose} guessed={purpose.guessed} onPress={() => setTagging(true)} />
          <T variant="small">{purpose.guessed ? 'Suggested. Tap to tag this trip.' : 'Tap to change'}</T>
        </Row>
      ) : null}
      {SHOW.postcards && !close && hasCard != null && worthACard(j, photoCount(j.photos)) ? <Button title={hasCard ? 'See your postcard' : 'Make a postcard'} icon="mail-open" kind="cta" size="lg" onPress={() => router.push({ pathname: '/postcard', params: { journey: id } })} /> : null}
      {shape ? <Button title="The shape you made" icon="shuffle" kind="cta" onPress={() => router.push(`/left-right/${id}`)} /> : null}
      {close ? <Button title="Walk it again" icon="play" kind="cta" size="lg" onPress={() => router.push(`/walk/${id}`)} /> : SHOW.trips && j.ended_at && j.status !== 'recording' && j.status !== 'paused' ? <Button title="Play" icon="play" kind="secondary" onPress={() => router.push({ pathname: '/trip/play', params: { id: `journey:${id}` } })} /> : null}
      {!close && j.ended_at && j.status !== 'recording' && j.status !== 'paused' ? <Button title="Watch it light up" icon="bulb-outline" kind="secondary" onPress={() => router.push(`/lit/${id}`)} /> : null}
      {j.status === 'pending' ? (
        <Card style={{ gap: 10 }}>
          <T>Its roads aren’t lit yet: there was no reception, or the road map was too busy. They light up by themselves a little later.{SHOW.postcards && !walk && purpose.purpose !== 'work' ? ' If it took you down a new road, its postcard will be here then too.' : ''}</T>
          <Button title="Try now" icon="refresh" kind="secondary" onPress={() => processJourney(id).catch(() => Alert.alert('Not yet', 'Your trip is safe on your phone. Its roads light up by themselves a little later.'))} />
        </Card>
      ) : null}
      <Card>
        {walk ? (
          <BigStats items={[
            { value: j.distance_m >= 50 ? fmtKm(j.distance_m) : 'Close in', label: j.distance_m >= 50 ? 'walked' : 'too near to measure', color: WALK_COLOR },
            { value: j.steps != null ? fmtCount(Number(j.steps)) : '—', label: j.steps != null ? 'steps' : 'steps not counted' },
            { value: dur ? fmtDuration(dur) : '—', label: 'time' },
          ]} />
        ) : (
          <BigStats items={[
            { value: fmtKm(j.distance_m), label: 'driven' },
            { value: newRoadWords(newMetres(j)), label: 'new road', color: t.primary },
            { value: fmtKm(j.repeat_m), label: 'familiar road' },
          ]} />
        )}
        {gap ? <T variant="small" color={t.muted} style={{ marginTop: 10 }}>{j.activity === 'walk'
          ? `The first part wasn’t seen: about ${fmtKm(gap)}, in a straight line, from where you set off. It isn’t drawn or in your distance.${before ? ` The ${before.toLocaleString(deviceLocale())} steps you took on the way are counted.` : ''}`
          : `The start wasn’t recorded: about ${fmtKm(gap)}, in a straight line, from where the app last saw you parked. It isn’t in your distance.`}</T> : null}
        {j.moving_ms != null ? (
          <View accessible accessibilityLabel={`${walk ? 'On foot' : 'Driving time'} ${fmtDuration(j.moving_ms)}${j.stopped_ms ? `, stopped ${fmtDuration(j.stopped_ms)}` : ''}${j.est_ms ? `, ${fmtDuration(j.est_ms)} of it estimated where the GPS was missing` : ''}${pausedMs >= 60_000 ? `. Recording paused for ${fmtDuration(pausedMs)}` : ''}`}
            style={{ marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: t.border, gap: 4 }}>
            <BigStats items={[
              { value: fmtDuration(j.moving_ms), label: walk ? 'on foot' : 'driving time' },
              { value: j.stopped_ms ? fmtDuration(j.stopped_ms) : '—', label: 'stopped' },
              { value: dur ? fmtDuration(dur) : '—', label: 'start to finish' },
            ]} />
            {j.est_ms ? (
              <T variant="small" color={t.muted}>Includes {fmtDuration(j.est_ms)}{j.est_m ? ` and ${fmtKm(j.est_m)}` : ''} estimated where the GPS was missing.</T>
            ) : null}
            {pausedMs >= 60_000 ? <T variant="small" color={t.muted}>Recording was paused for {fmtDuration(pausedMs)}. That isn’t counted as {walk ? 'walking' : 'driving'} or stopped time.</T> : null}
          </View>
        ) : null}
      </Card>
      {parts.length > 1 ? (
        <Card style={{ gap: 10 }}>
          <T variant="label">Drives and stops</T>
          {parts.map((l, i) => (
            <View key={l.from} accessible accessibilityLabel={`Drive ${i + 1}: ${fmtDuration(l.to - l.from)}, ${fmtKm(l.meters)}${l.stopMs ? `, then stopped for ${fmtDuration(l.stopMs)}` : ''}${(l.pausedMs ?? 0) >= 60_000 ? `, then recording paused for ${fmtDuration(l.pausedMs!)}` : ''}`} style={{ gap: 4 }}>
              <Row gap={10}>
                <Ionicons name="car-sport" size={18} color={t.primary} />
                <T style={{ flex: 1, fontWeight: '700' }}>{fmtDuration(l.to - l.from)} · {fmtKm(l.meters)}</T>
                <T variant="small">{new Date(l.from).toLocaleTimeString(deviceLocale(), { hour: 'numeric', minute: '2-digit' })}</T>
              </Row>
              {l.stopMs ? <Row gap={10}><Ionicons name="pause-circle-outline" size={18} color={t.muted} /><T variant="small">Stopped for {fmtDuration(l.stopMs)}</T></Row> : null}
              {(l.pausedMs ?? 0) >= 60_000 ? <Row gap={10}><Ionicons name="pause-outline" size={18} color={t.muted} /><T variant="small">Recording paused for {fmtDuration(l.pausedMs!)}</T></Row> : null}
            </View>
          ))}
        </Card>
      ) : null}
      {j.ended_at && !close ? <OutingStops id={`journey:${id}`} /> : null}
      {places.length ? (
        <Card style={{ gap: 0 }}>
          <T variant="label" style={{ marginBottom: 10 }}>The way you went</T>
          {places.map((p, i) => (
            <Row key={i} gap={12} style={{ alignItems: 'stretch' }}>
              <View style={{ width: 16, alignItems: 'center' }}>
                <View style={{ width: 2, flex: 1, backgroundColor: i ? t.border : 'transparent' }} />
                <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: i === 0 || i === places.length - 1 ? t.primary : t.card, borderWidth: 2, borderColor: t.primary }} />
                <View style={{ width: 2, flex: 1, backgroundColor: i < places.length - 1 ? t.border : 'transparent' }} />
              </View>
              <T style={{ paddingVertical: 6, fontWeight: i === 0 || i === places.length - 1 ? '700' : '400' }}>{p}</T>
            </Row>
          ))}
        </Card>
      ) : null}
      <Card style={{ gap: 8 }}>
        <T variant="label">Journal note</T>
        <TextInput value={note} onChangeText={setNote} onEndEditing={() => setJourneyNote(id, note)} multiline
          placeholder="What did you find? A good café, a view, a road worth repeating…" placeholderTextColor={t.muted}
          style={{ fontSize: 16, color: t.text, minHeight: 60, textAlignVertical: 'top', fontStyle: note ? 'italic' : 'normal' }} />
        <T variant="small">Private to you. Never shown to family.</T>
      </Card>
      <TripPhotosCard journeyId={id} />
      {SHOW.drives && !walk && j.status === 'complete' && effectivePurpose(j).purpose !== 'work' ? (
        <Button testID="share-this-drive" title="Share this drive" icon="share-social-outline" kind="secondary"
          onPress={() => router.push({ pathname: '/share-drive', params: { journey: id } })} />
      ) : null}
      {SHOW.community && j.status === 'complete' && effectivePurpose(j).purpose !== 'work' ? (
        <Button title="Create shareable adventure" icon="git-branch-outline" kind="secondary"
          onPress={() => router.push({ pathname: '/route-draft', params: { journey: id } })} />
      ) : null}
      <Row gap={10}>
        <Button title="Export GPX" icon="share-outline" kind="secondary" style={{ flex: 1 }} onPress={() => Alert.alert('This file shows everything', 'It has the whole trip, with where it started and ended, which may be home, and the times. Share it only with someone you’d tell.', [
          { text: 'Cancel', style: 'cancel' }, { text: 'Export', onPress: () => { shareJourneyGpx(id, title || 'journey').catch(() => {}); } }])} />
        <Button title="Delete" icon="trash" kind="danger" style={{ flex: 1 }} onPress={() =>
          Alert.alert('Delete this journey?', walk ? 'The walk and its photos will be deleted. This can’t be undone.' : 'Roads explored only on this drive will be un-coloured, and the trip’s photos deleted. This can’t be undone.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Delete', style: 'destructive', onPress: async () => { await deleteJourney(id); router.back(); } },
          ])}
        />
      </Row>
      <PurposeSheet visible={tagging} current={isPurpose(j.purpose) ? j.purpose : null} onClose={() => setTagging(false)}
        onPick={async (p) => {
          // shown once it is saved, never before
          try { await setPurpose(id, p); setJ((now: any) => now && { ...now, purpose: p }); } catch { toast('That didn’t save. Please try again.', 'alert-circle'); }
          setTagging(false);
        }} />
    </ScrollView>
  );
}

function TripPhotosCard({ journeyId }: { journeyId: string }) {
  const t = useTheme();
  const version = useApp((s) => s.dataVersion);
  const [photos, setPhotos] = useState<TripPhoto[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [view, setView] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { tripPhotos(journeyId).then(setPhotos).catch(() => {}); }, [journeyId, version]);
  useEffect(() => {
    (async () => {
      const next: Record<string, string> = {};
      for (const p of photos) if (!p.local && p.remote) { const u = await photoUrl(p.remote); if (u) next[p.remote] = u; }
      if (Object.keys(next).length) setUrls((o) => ({ ...o, ...next }));
    })().catch(() => {});
  }, [photos]);
  const src = (p: TripPhoto) => p.local ?? (p.remote ? urls[p.remote] : undefined);

  const add = async (camera: boolean) => {
    const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return Alert.alert('Photos', 'Permission is needed to add photos.');
    const res = camera
      ? await ImagePicker.launchCameraAsync({ quality: 0.9, exif: false })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9, allowsMultipleSelection: true, selectionLimit: 12, exif: false });
    if (res.canceled) return;
    setBusy(true);
    try { await addTripPhotos(journeyId, res.assets.map((a) => a.uri)); } finally { setBusy(false); }
  };

  return (
    <Card style={{ gap: 10 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row gap={8}><Ionicons name="images" size={18} color={t.primary} /><T style={{ fontWeight: '700' }}>Trip photos</T></Row>
        <T variant="small">{photos.length ? `${photos.length} photo${photos.length === 1 ? '' : 's'} · private` : 'Private to you'}</T>
      </Row>
      {photos.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {photos.map((p, i) => (
            <Pressable key={(p.local ?? p.remote ?? '') + i} onPress={() => setView(src(p) ?? null)} accessibilityLabel={`Trip photo ${i + 1}`}
              onLongPress={() => Alert.alert('Remove this photo?', 'It will be deleted from this trip.', [
                { text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => removeTripPhoto(journeyId, p) }])}>
              {src(p) ? <Image source={{ uri: src(p) }} style={{ width: 98, height: 98, borderRadius: 12, backgroundColor: t.cardAlt }} />
                : <View style={{ width: 98, height: 98, borderRadius: 12, backgroundColor: t.cardAlt }} />}
            </Pressable>
          ))}
        </View>
      ) : (
        <T variant="small">Add the photos you took on this trip. They stay with the journey in your journal and in your Memories.</T>
      )}
      <Row gap={10}>
        <Button title={busy ? 'Adding…' : 'Add photos'} icon="images-outline" kind="secondary" loading={busy} style={{ flex: 1 }} onPress={() => add(false)} />
        <Button title="Camera" icon="camera-outline" kind="secondary" style={{ flex: 1 }} onPress={() => add(true)} />
      </Row>
      {photos.length ? <T variant="small">Hold a photo to remove it.</T> : null}
      <Modal visible={!!view} transparent animationType="fade" onRequestClose={() => setView(null)}>
        {view ? <CloseWithPage onClose={() => setView(null)} /> : null}
        <Pressable style={{ flex: 1, backgroundColor: '#000e', justifyContent: 'center' }} onPress={() => setView(null)} accessibilityLabel="Close photo">
          {view ? <Image source={{ uri: view }} style={{ width: '100%', height: '80%' }} resizeMode="contain" /> : null}
        </Pressable>
      </Modal>
    </Card>
  );
}
