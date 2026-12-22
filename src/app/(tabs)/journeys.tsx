import { WALK_COLOR } from '../../core/walk';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, RefreshControl, SectionList, View } from 'react-native';
import { Patch, RouteThumb } from '../../components/art';
import { BigStat, PillRow, PurposePill, ScreenHeader, StatusShield } from '../../components/brand';
import { PurposeSheet } from '../../components/PurposeSheet';
import { Button, Row, T } from '../../components/ui';
import { LonLat, decodePolyline } from '../../core/geo';
import { Purpose, PURPOSES, effectivePurpose, isPurpose } from '../../core/purpose';
import { getDb } from '../../data/db';
import { setPurpose } from '../../services/journal';
import { processPending } from '../../services/processing';
import { useApp } from '../../state/store';
import { deviceLocale, fmtDuration, fmtKm, radius, useTheme } from '../../theme';

export interface JourneyRow {
  id: string;
  started_at: number;
  ended_at: number | null;
  status: string;
  role: string;
  distance_m: number;
  new_m: number;
  repeat_m: number;
  title: string | null;
  error: string | null;
  route: string | null;
  places: string | null;
  purpose: string | null;
  note: string | null;
  activity: string;
  steps: number | null;
  photos: string;
}

type Filter = 'all' | Purpose;
type Activity = 'all' | 'drive' | 'walk';

export default function Journeys() {
  const t = useTheme();
  const me = useApp((s) => s.me);
  const version = useApp((s) => s.dataVersion);
  const [rows, setRows] = useState<JourneyRow[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [activity, setActivity] = useState<Activity>('all');
  const [tagging, setTagging] = useState<JourneyRow | null>(null);

  const load = useCallback(async () => {
    const db = await getDb();
    setRows(await db.getAllAsync<JourneyRow>('SELECT id, started_at, ended_at, status, role, distance_m, new_m, repeat_m, title, error, route, places, purpose, note, activity, steps, photos FROM journeys WHERE user_id = ? ORDER BY started_at DESC', me.id));
  }, [me.id]);

  useFocusEffect(useCallback(() => { load(); }, [load, version]));

  const shown = useMemo(() => rows
    .filter((r) => activity === 'all' || r.activity === activity)
    .filter((r) => filter === 'all' || (r.status === 'complete' && effectivePurpose(r).purpose === filter)), [rows, filter, activity]);
  const sections = groupByMonth(shown);
  const drives = rows.filter((r) => r.activity !== 'walk');
  const walks = rows.filter((r) => r.activity === 'walk');
  const total = drives.reduce((s, r) => s + r.distance_m, 0);
  const totalNew = drives.reduce((s, r) => s + r.new_m, 0);
  const walked = walks.reduce((s, r) => s + r.distance_m, 0);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <SectionList
        contentContainerStyle={{ paddingBottom: 40 }}
        sections={sections}
        keyExtractor={(r) => r.id}
        stickySectionHeadersEnabled={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await processPending(); await load(); setRefreshing(false); }} />}
        ListHeaderComponent={
          <View>
            <ScreenHeader eyebrow="Travel journal" title="Journeys" seed={11}
              right={rows.length ? (
                <Pressable onPress={() => router.push('/memories')} accessibilityRole="button" accessibilityLabel="Memories"
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: t.card, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 8, marginTop: 4 }}>
                  <Ionicons name="albums" size={16} color={t.primary} />
                  <T style={{ fontWeight: '800', color: t.primary, fontSize: 14 }}>Memories</T>
                </Pressable>
              ) : undefined}>
              {rows.length ? (
                <Row style={{ marginTop: 16, alignItems: 'flex-start' }} gap={12}>
                  <BigStat value={String(rows.length)} label={rows.length === 1 ? 'journey' : 'journeys'} />
                  <BigStat value={fmtKm(total, 0)} label="driven" />
                  <BigStat value={fmtKm(totalNew, 0)} label="of new road" color={t.primary} />
                </Row>
              ) : null}
              {walks.length ? (
                <Row gap={6} style={{ marginTop: 10 }}>
                  <Ionicons name="walk" size={16} color={WALK_COLOR} />
                  <T variant="small" style={{ fontWeight: '700' }} color={WALK_COLOR}>{walks.length} {walks.length === 1 ? 'walk' : 'walks'} · {fmtKm(walked, 1)} on foot</T>
                </Row>
              ) : null}
            </ScreenHeader>
            {rows.length ? (
              <View style={{ marginTop: 14 }}>
                {walks.length ? (
                  <View style={{ marginBottom: 8 }}>
                    <PillRow<Activity> value={activity} onChange={setActivity} options={[
                      { key: 'all', label: 'Everything' },
                      { key: 'drive', label: 'Drives' },
                      { key: 'walk', label: 'Walks', color: WALK_COLOR },
                    ]} />
                  </View>
                ) : null}
                <PillRow<Filter> value={filter} onChange={setFilter} options={[
                  { key: 'all', label: 'All' },
                  { key: 'adventure', label: 'Adventure', color: PURPOSES.adventure.color },
                  { key: 'everyday', label: 'Everyday', color: PURPOSES.everyday.color },
                  { key: 'work', label: 'Work', color: PURPOSES.work.color },
                ]} />
                <T variant="small" style={{ marginHorizontal: 20, marginTop: 8 }}>
                  Tap a trip’s tag to change it. Dashed tags are suggestions from how much new road it had.
                </T>
              </View>
            ) : null}
          </View>
        }
        ListEmptyComponent={rows.length ? (
          <View style={{ padding: 32, alignItems: 'center' }}><T variant="small" center>No {filter === 'all' ? '' : PURPOSES[filter as Purpose].label.toLowerCase() + ' '}trips yet.</T></View>
        ) : <EmptyJournal />}
        renderSectionHeader={({ section }) => (
          <Row style={{ marginTop: 22, marginBottom: 10, marginHorizontal: 20, justifyContent: 'space-between' }}>
            <T variant="displaySm">{section.title}</T>
            <T variant="small">{fmtKm(section.data.reduce((s, r) => s + r.distance_m, 0), 0)} · {fmtKm(section.data.reduce((s, r) => s + r.new_m, 0), 0)} new</T>
          </Row>
        )}
        ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
        renderItem={({ item }) => <JournalCard j={item} onTag={() => setTagging(item)} />}
      />
      <PurposeSheet visible={!!tagging} current={tagging && isPurpose(tagging.purpose) ? tagging.purpose : null} onClose={() => setTagging(null)}
        onPick={async (p) => { if (tagging) await setPurpose(tagging.id, p); setTagging(null); }} />
      <StatusShield />
    </View>
  );
}

function EmptyJournal() {
  const t = useTheme();
  return (
    <View style={{ alignItems: 'center', padding: 28, gap: 12 }}>
      <Patch motif="trailhead" palette="forest" size={132} />
      <T variant="displaySm" center>Your journal starts with one drive</T>
      <T variant="small" center style={{ maxWidth: 320 }}>
        Each trip you record lands here with its route, the places it passed and how much of it was new road. Tag trips as Adventure, Everyday or Work.
      </T>
      <Button title="Start an adventure" icon="play" onPress={() => router.navigate('/')} style={{ marginTop: 6, alignSelf: 'stretch' }} />
      <T variant="small" center color={t.muted}>Or switch on automatic recording in Profile so trips are saved without tapping anything.</T>
    </View>
  );
}

function JournalCard({ j, onTag }: { j: JourneyRow; onTag: () => void }) {
  const t = useTheme();
  const segs = useMemo<LonLat[][]>(() => {
    try { return j.route ? (JSON.parse(j.route) as string[]).map((e) => decodePolyline(e)) : []; } catch { return []; }
  }, [j.route]);
  const places = useMemo<string[]>(() => { try { return j.places ? JSON.parse(j.places) : []; } catch { return []; } }, [j.places]);
  const { purpose, guessed } = effectivePurpose(j);
  const walk = j.activity === 'walk';
  const pc = walk ? WALK_COLOR : PURPOSES[purpose].color;
  const newShare = j.distance_m > 0 ? Math.min(1, j.new_m / j.distance_m) : 0;
  const d = new Date(j.started_at);
  const when = d.toLocaleDateString(deviceLocale(), { weekday: 'short', day: 'numeric', month: 'short' }) + ' · ' + d.toLocaleTimeString(deviceLocale(), { hour: 'numeric', minute: '2-digit' });
  const status =
    j.status === 'recording' || j.status === 'paused' ? { label: 'Recording now', color: t.record, icon: 'radio-button-on' } :
    j.status === 'pending' ? { label: 'Waiting for reception to colour in roads', color: t.accent, icon: 'cloud-offline' } :
    j.status === 'processing' ? { label: 'Colouring in roads…', color: t.accent, icon: 'time' } : null;

  return (
    <Pressable onPress={() => router.push(`/journey/${j.id}`)} accessibilityLabel={`${j.title ?? 'Drive'}, ${when}`}
      style={({ pressed }) => [{ marginHorizontal: 16, backgroundColor: t.card, borderRadius: radius.lg, padding: 12, flexDirection: 'row', gap: 14,
        borderWidth: t.dark ? 1 : 0, borderColor: t.border, shadowColor: t.shadow, shadowOpacity: t.dark ? 0 : 0.07, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: t.dark ? 0 : 2 }, pressed && { opacity: 0.88 }]}>
      {segs.length ? (
        <RouteThumb segs={segs} color={pc} size={92} seed={j.started_at % 97} />
      ) : (
        <View style={{ width: 92, height: 92, borderRadius: 16, backgroundColor: t.paper, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={status ? (status.icon as any) : walk ? 'walk' : 'car-sport'} size={30} color={status?.color ?? (walk ? WALK_COLOR : t.muted)} />
        </View>
      )}
      <View style={{ flex: 1, gap: 3, minWidth: 0 }}>
        <T variant="eyebrow" color={t.muted} style={{ fontSize: 10.5, letterSpacing: 1 }} numberOfLines={1}>{when}{j.ended_at ? ` · ${fmtDuration(j.ended_at - j.started_at)}` : ''}</T>
        <T style={{ fontFamily: 'Fraunces_600SemiBold', fontSize: 18, lineHeight: 22 }} numberOfLines={2}>{j.title ?? (walk ? 'Walk' : j.role === 'passenger' ? 'Passenger trip' : 'Drive')}</T>
        {places.length > 2 ? <T variant="small" numberOfLines={1}>via {places.slice(1, -1).join(', ')}</T> : null}
        {j.note ? <T variant="small" numberOfLines={2} style={{ fontStyle: 'italic' }}>“{j.note}”</T> : null}
        {status ? (
          <Row gap={6} style={{ marginTop: 4 }}><Ionicons name={status.icon as any} size={14} color={status.color} /><T variant="small" color={status.color} style={{ flex: 1 }}>{status.label}</T></Row>
        ) : (
          <View style={{ marginTop: 6, gap: 6 }}>
            <Row style={{ justifyContent: 'space-between' }} gap={6}>
              <PurposePill purpose={purpose} guessed={guessed} onPress={onTag} small />
              <T variant="small" numberOfLines={1} style={{ flexShrink: 1 }}>
                {walk ? <T variant="small" color={WALK_COLOR} style={{ fontWeight: '800' }}>WALK  </T> : null}
                <T variant="small" color={t.text} style={{ fontWeight: '700' }}>{fmtKm(j.distance_m)}</T>
                {walk && j.steps != null ? <T variant="small">{'  ·  '}{j.steps.toLocaleString(deviceLocale())} steps</T> : null}
                {!walk && j.new_m >= 50 ? <T variant="small" color={t.primary} style={{ fontWeight: '700' }}>{'  ·  '}{fmtKm(Math.min(j.new_m, j.distance_m))} new</T> : null}
              </T>
            </Row>
            {!walk ? (
              <View style={{ height: 5, borderRadius: 3, backgroundColor: t.cardAlt, overflow: 'hidden' }}>
                <View style={{ width: `${newShare * 100}%`, height: '100%', backgroundColor: t.primary }} />
              </View>
            ) : null}
          </View>
        )}
      </View>
    </Pressable>
  );
}

function groupByMonth(rows: JourneyRow[]) {
  const out: { title: string; data: JourneyRow[] }[] = [];
  for (const r of rows) {
    const title = new Date(r.started_at).toLocaleDateString(deviceLocale(), { month: 'long', year: 'numeric' });
    let s = out[out.length - 1];
    if (!s || s.title !== title) out.push((s = { title, data: [] }));
    s.data.push(r);
  }
  return out;
}
