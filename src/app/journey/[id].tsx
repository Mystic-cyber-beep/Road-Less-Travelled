import { Stack, router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, TextInput, View } from 'react-native';
import { ExploreMap, ExploreMapHandle } from '../../components/ExploreMap';
import { Button, Card, Row, Stat, T } from '../../components/ui';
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

  useEffect(() => {
    (async () => {
      const db = await getDb();
      const row = await db.getFirstAsync<any>('SELECT * FROM journeys WHERE id = ?', id);
      setJ(row);
      if (!row) return;
      setTitle(row.title ?? '');
      const segs: LonLat[][] = row.route ? (JSON.parse(row.route) as string[]).map((e) => decodePolyline(e)) : [];
      setRoute(segs);
      const pieces = await db.getAllAsync<any>('SELECT * FROM explored WHERE user_id = ? AND first_journey = ?', row.user_id, id);
      setNewLines(mergeToLines(pieces.map(rowToPiece)));
      setTimeout(() => mapRef.current?.fitTo(segs.flat(), { top: 40, bottom: 40, left: 40, right: 40 }), 600);
    })();
  }, [id, version]);

  if (!j) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  const dur = j.ended_at ? j.ended_at - j.started_at : 0;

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
      <T variant="small" center>Highlighted: roads explored for the first time on this drive. Dashed: the route driven.</T>
      <TextInput
        value={title}
        onChangeText={setTitle}
        onEndEditing={saveTitle}
        placeholder="Name this journey"
        placeholderTextColor={t.muted}
        style={{ fontSize: 22, fontWeight: '800', color: t.text, paddingVertical: 4 }}
      />
      <T variant="small">{fmtDate(j.started_at, true)} · {j.role === 'passenger' ? 'Passenger' : 'Driver'}{dur ? ` · ${fmtDuration(dur)}` : ''}</T>
      {j.status === 'pending' ? (
        <Card style={{ gap: 10 }}>
          <T>This journey was recorded without reception. Its roads will be coloured automatically once you’re connected.</T>
          <Button title="Try now" icon="refresh" kind="secondary" onPress={() => processJourney(id).catch((e) => Alert.alert('Not yet', String(e?.message ?? e)))} />
        </Card>
      ) : null}
      <Row gap={10} style={{ flexWrap: 'wrap' }}>
        <Stat value={fmtKm(j.distance_m)} label="Driven" icon="speedometer" />
        <Stat value={fmtKm(j.new_m)} label="New roads" icon="sparkles" color={t.primary} />
        <Stat value={fmtKm(j.repeat_m)} label="Familiar roads" icon="repeat" />
      </Row>
      {j.places ? <T variant="small">Places: {(JSON.parse(j.places) as string[]).join(' → ') || '—'}</T> : null}
      <Row gap={10}>
        <Button title="Export GPX" icon="share-outline" kind="secondary" style={{ flex: 1 }} onPress={() => shareJourneyGpx(id, title || 'journey')} />
        <Button title="Delete" icon="trash" kind="danger" style={{ flex: 1 }} onPress={() =>
          Alert.alert('Delete this journey?', 'Roads explored only on this drive will be un-coloured. This can’t be undone.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Delete', style: 'destructive', onPress: async () => { await deleteJourney(id); router.back(); } },
          ])}
        />
      </Row>
    </ScrollView>
  );
}
