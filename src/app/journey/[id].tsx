import { Stack, router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, TextInput, View } from 'react-native';
import { ExploreMap, ExploreMapHandle } from '../../components/ExploreMap';
import { Ionicons } from '@expo/vector-icons';
import { BigStat, PurposePill, StatusTag } from '../../components/brand';
import { PurposeSheet } from '../../components/PurposeSheet';
import { Button, Card, Row, T } from '../../components/ui';
import { effectivePurpose, isPurpose } from '../../core/purpose';
import { setJourneyNote, setPurpose } from '../../services/journal';
import { mergeToLines } from '../../core/explore';
import { LonLat, decodePolyline } from '../../core/geo';
import { getDb } from '../../data/db';
import { shareJourneyGpx } from '../../services/dataExport';
import { deleteJourney, processJourney } from '../../services/processing';
import { rowToPiece } from '../../services/stats';
import { bumpData, useApp } from '../../state/store';
import { fmtDate, fmtDuration, fmtKm, radius, useTheme } from '../../theme';

export default function JourneyDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTheme();
  const me = useApp((s) => s.me);
  const version = useApp((s) => s.dataVersion);
  const mapRef = useRef<ExploreMapHandle>(null);
  const [j, setJ] = useState<any>(null);
  const [route, setRoute] = useState<LonLat[][]>([]);
  const [newLines, setNewLines] = useState<LonLat[][]>([]);
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [tagging, setTagging] = useState(false);

  useEffect(() => {
    (async () => {
      const db = await getDb();
      const row = await db.getFirstAsync<any>('SELECT * FROM journeys WHERE id = ?', id);
      setJ(row);
      if (!row) return;
      setTitle(row.title ?? '');
      setNote(row.note ?? '');
      const segs: LonLat[][] = row.route ? (JSON.parse(row.route) as string[]).map((e) => decodePolyline(e)) : [];
      setRoute(segs);
      const pieces = await db.getAllAsync<any>('SELECT * FROM explored WHERE user_id = ? AND first_journey = ?', row.user_id, id);
      setNewLines(mergeToLines(pieces.map(rowToPiece)));
      setTimeout(() => mapRef.current?.fitTo(segs.flat(), { top: 40, bottom: 40, left: 40, right: 40 }), 600);
    })();
  }, [id, version]);

  if (!j) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  const dur = j.ended_at ? j.ended_at - j.started_at : 0;
  const purpose = effectivePurpose(j);
  let places: string[] = [];
  try { places = j.places ? JSON.parse(j.places) : []; } catch {}

  const saveTitle = async () => {
    const db = await getDb();
    await db.runAsync('UPDATE journeys SET title = ?, synced = 0, updated_at = ? WHERE id = ?', title.trim() || null, Date.now(), id);
    bumpData();
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}>
      <Stack.Screen options={{ title: fmtDate(j.started_at) }} />
      <View style={{ height: 300, borderRadius: radius.lg, overflow: 'hidden' }}>
        <ExploreMap ref={mapRef} prefetchRoads={false} route={null} track={null} highlight={newLines} highlightColor={me.color} showExplored={false}
          altRoute={route} initial={route[0]?.length ? { center: route[0][0], zoom: 12 } : undefined} />
      </View>
      <T variant="small" center>Highlighted: roads explored for the first time on this trip. Dashed: the route driven.</T>
      <T variant="eyebrow" color={t.muted}>{fmtDate(j.started_at, true)} · {j.role === 'passenger' ? 'Passenger' : 'Driver'}{dur ? ` · ${fmtDuration(dur)}` : ''}</T>
      <TextInput
        value={title}
        onChangeText={setTitle}
        onEndEditing={saveTitle}
        placeholder="Name this journey"
        placeholderTextColor={t.muted}
        style={{ fontSize: 26, fontFamily: 'Fraunces_600SemiBold', color: t.text, paddingVertical: 2 }}
      />
      {j.status === 'complete' ? (
        <Row gap={8}>
          <PurposePill purpose={purpose.purpose} guessed={purpose.guessed} onPress={() => setTagging(true)} />
          <T variant="small">{purpose.guessed ? 'Suggested. Tap to tag this trip.' : 'Tap to change'}</T>
        </Row>
      ) : null}
      {j.status === 'pending' ? (
        <Card style={{ gap: 10 }}>
          <T>This journey was recorded without reception. Its roads will be coloured automatically once you’re connected.</T>
          <Button title="Try now" icon="refresh" kind="secondary" onPress={() => processJourney(id).catch((e) => Alert.alert('Not yet', String(e?.message ?? e)))} />
        </Card>
      ) : null}
      <Card>
        <Row gap={12} style={{ alignItems: 'flex-start' }}>
          <BigStat value={fmtKm(j.distance_m)} label="driven" />
          <BigStat value={fmtKm(Math.min(j.new_m, j.distance_m))} label="new road" color={t.primary} />
          <BigStat value={fmtKm(j.repeat_m)} label="familiar road" />
        </Row>
      </Card>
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
        <T variant="small">Kept on this phone only for now.</T>
      </Card>
      <Card style={{ gap: 6, borderWidth: 1, borderStyle: 'dashed', borderColor: t.border, backgroundColor: 'transparent', elevation: 0, shadowOpacity: 0 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Row gap={8}><Ionicons name="images-outline" size={18} color={t.muted} /><T style={{ fontWeight: '700' }}>Trip photos</T></Row>
          <StatusTag kind="planned" />
        </Row>
        <T variant="small">Photos from this trip in one album, with a story recap to share. Planned for Wanderer+. For now, add photos to a place in Discoveries.</T>
      </Card>
      <Row gap={10}>
        <Button title="Export GPX" icon="share-outline" kind="secondary" style={{ flex: 1 }} onPress={() => shareJourneyGpx(id, title || 'journey')} />
        <Button title="Delete" icon="trash" kind="danger" style={{ flex: 1 }} onPress={() =>
          Alert.alert('Delete this journey?', 'Roads explored only on this drive will be un-coloured. This can’t be undone.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Delete', style: 'destructive', onPress: async () => { await deleteJourney(id); router.back(); } },
          ])}
        />
      </Row>
      <PurposeSheet visible={tagging} current={isPurpose(j.purpose) ? j.purpose : null} onClose={() => setTagging(false)}
        onPick={async (p) => { await setPurpose(id, p); setJ({ ...j, purpose: p }); setTagging(false); }} />
    </ScrollView>
  );
}
