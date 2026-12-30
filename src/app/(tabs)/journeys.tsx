import { SHOW } from '../../config/release';
import { dayRange } from '../../core/mapRange';
import { MapRangeSheet } from '../../components/MapRangePicker';
import { WALK_COLOR } from '../../core/walk';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { Image, Pressable, RefreshControl, ScrollView, SectionList, View, useWindowDimensions } from 'react-native';
import { DayThumb, Patch } from '../../components/art';
import { LifeMappedCard } from '../../components/LifeMapped';
import { DayGroup, countsInTotals, groupByDay } from '../../core/lifeMapped';
import { BigStat, PillRow, PurposePill, ScreenHeader, StatusShield } from '../../components/brand';
import { FirstTimeCard, TripPicture } from '../../components/SmallSteps';
import { softArea } from '../../core/smallWalks';
import { PurposeSheet } from '../../components/PurposeSheet';
import { Button, Row, T, holdsButtons, rowWords } from '../../components/ui';
import { LonLat, decodePolyline } from '../../core/geo';
import { Purpose, PURPOSES, effectivePurpose, isPurpose } from '../../core/purpose';
import { getDb } from '../../data/db';
import { setPurpose } from '../../services/journal';
import { processPending } from '../../services/processing';
import { store, useApp } from '../../state/store';
import { deviceLocale, fmtDuration, fmtKm, radius, useTheme } from '../../theme';
import { sumDriveTime } from '../../core/driveTime';
import { countOnce } from '../../core/overlap';
import { useTabClearance } from '../../components/tabBar';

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
  /** driving (or walking) time from its fixes, parked stops left out; null until worked out */
  moving_ms?: number | null;
  /** of which estimated across GPS gaps */
  est_ms?: number | null;
}

type Filter = 'all' | Purpose;
type Activity = 'all' | 'drive' | 'walk';

export default function Journeys() {
  const t = useTheme();
  const clear = useTabClearance();
  const { width } = useWindowDimensions();
  const [calOpen, setCalOpen] = useState(false);
  const mapRange = useApp((s) => s.mapRange);
  const me = useApp((s) => s.me);
  const version = useApp((s) => s.dataVersion);
  const [rows, setRows] = useState<JourneyRow[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [activity, setActivity] = useState<Activity>('all');
  const [tagging, setTagging] = useState<JourneyRow | null>(null);

  const load = useCallback(async () => {
    const db = await getDb();
    setRows(await db.getAllAsync<JourneyRow>('SELECT id, started_at, ended_at, status, role, distance_m, new_m, repeat_m, title, error, route, places, purpose, note, activity, steps, photos, moving_ms, est_ms FROM journeys WHERE user_id = ? ORDER BY started_at DESC', me.id));
  }, [me.id]);

  useFocusEffect(useCallback(() => { load(); }, [load, version]));

  const shown = useMemo(() => rows
    .filter((r) => activity === 'all' || r.activity === activity)
    .filter((r) => filter === 'all' || (r.status === 'complete' && effectivePurpose(r).purpose === filter)), [rows, filter, activity]);
  const sections = useMemo(() => groupByMonth(shown), [shown]);
  const listRef = React.useRef<SectionList<DayGroup<JourneyRow>, { title: string; short: string; trips: JourneyRow[] }>>(null);
  // the header follows the purpose filter (e.g. Work: that period's work kilometres and driving time)
  const counted = filter === 'all' ? rows : shown;
  const drives = counted.filter((r) => r.activity !== 'walk' && countsInTotals(r));
  const walks = counted.filter((r) => r.activity === 'walk');
  const driveTime = sumDriveTime(drives);
  const total = countOnce(drives, (r) => r.distance_m).total;
  const totalNew = drives.reduce((s, r) => s + Math.min(r.new_m, r.distance_m), 0); // matching can credit a little more than was driven
  const walked = countOnce(walks, (r) => r.distance_m).total;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <SectionList
        contentContainerStyle={{ paddingBottom: clear }}
        sections={sections}
        ref={listRef}
        keyExtractor={(g) => g.key}
        onScrollToIndexFailed={() => {}}
        stickySectionHeadersEnabled={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await processPending(); await load(); setRefreshing(false); }} />}
        ListHeaderComponent={
          <View>
            <ScreenHeader eyebrow="Your life journal" title="Journeys" seed={11}
              right={rows.length ? (
                <Row gap={8}>
                  <Pressable onPress={() => setCalOpen(true)} accessibilityRole="button" accessibilityLabel="Calendar: show a day on the map"
                    style={{ width: 38, height: 38, alignItems: 'center', justifyContent: 'center', backgroundColor: t.card, borderRadius: 19, marginTop: 4 }}>
                    <Ionicons name="calendar" size={18} color={t.primary} />
                  </Pressable>
                  <Pressable onPress={() => router.push('/memories')} accessibilityRole="button" accessibilityLabel="Memories"
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: t.card, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 8, marginTop: 4 }}>
                    <Ionicons name="albums" size={16} color={t.primary} />
                    <T style={{ fontWeight: '800', color: t.primary, fontSize: 14 }}>Memories</T>
                  </Pressable>
                </Row>
              ) : undefined}>
              {rows.length ? (
                <Row style={{ marginTop: 16, alignItems: 'flex-start' }} gap={12}>
                  <BigStat value={String(counted.length)} label={counted.length === 1 ? 'journey' : 'journeys'} />
                  {drives.length ? <BigStat value={fmtKm(total, 0)} label="driven" /> : null}
                  {drives.length ? <BigStat value={fmtKm(totalNew, 0)} label="of new road" color={t.cta} /> : null}
                </Row>
              ) : null}
              {driveTime.movingMs ? (
                <View accessible accessibilityLabel={`${fmtDuration(driveTime.movingMs)} driving${driveTime.estMs ? `, ${fmtDuration(driveTime.estMs)} of it estimated` : ''}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 }}>
                  <Ionicons name="time" size={16} color={t.headerMuted} />
                  <T variant="small" style={{ fontWeight: '700' }} color={t.headerMuted}>{fmtDuration(driveTime.movingMs)} driving{driveTime.estMs >= 60_000 ? ` · ${fmtDuration(driveTime.estMs)} estimated` : ''}</T>
                </View>
              ) : null}
              {driveTime.overlapping ? (
                <T variant="small" color={t.headerMuted} style={{ marginTop: 6 }}>{driveTime.overlapping} journeys overlap in time, so totals count that time once.</T>
              ) : null}
              {walks.length ? (
                <Row gap={6} style={{ marginTop: 10 }}>
                  <Ionicons name="walk" size={16} color={t.sage} />
                  <T variant="small" style={{ fontWeight: '700' }} color={t.sage}>{walks.length} {walks.length === 1 ? 'walk' : 'walks'}{walked >= 50 ? ` · ${fmtKm(walked, 1)} on foot` : ''}</T>
                </Row>
              ) : null}
            </ScreenHeader>
            <FirstTimeCard width={width} />
            {/* the Passport (milestones and stamps) lives here now, with Profile; My Pins took its tab */}
            <Pressable onPress={() => router.push('/stats')} accessibilityRole="button" accessibilityLabel="Adventure Passport: milestones and stamps"
              style={{ marginHorizontal: 16, marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, backgroundColor: t.card, borderWidth: 1, borderColor: t.border }}>
              <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.header, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="ribbon" size={22} color={t.cta} /></View>
              <View style={{ flex: 1 }}>
                <T style={{ fontWeight: '800' }}>Adventure Passport</T>
                <T variant="small">Milestones, stamps and areas explored</T>
              </View>
              <Ionicons name="chevron-forward" size={18} color={t.muted} />
            </Pressable>
            {rows.length ? (
              <Pressable onPress={() => router.push('/circle')} accessibilityRole="button" accessibilityLabel="Your circle: watch the ground you’ve covered grow"
                style={{ marginHorizontal: 16, marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, backgroundColor: t.card, borderWidth: 1, borderColor: t.border }}>
                <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.header, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="footsteps" size={21} color={t.cta} /></View>
                <View style={{ flex: 1 }}>
                  <T style={{ fontWeight: '800' }}>Your circle</T>
                  <T variant="small">Watch the ground you’ve covered grow</T>
                </View>
                <Ionicons name="chevron-forward" size={18} color={t.muted} />
              </Pressable>
            ) : null}
            {SHOW.trips ? (
              <Pressable onPress={() => router.push('/trip')} accessibilityRole="button" accessibilityLabel="My Trips: plan a trip, then watch it again on the map"
                style={{ marginHorizontal: 16, marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, backgroundColor: t.card, borderWidth: 1, borderColor: t.border }}>
                <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.header, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="airplane" size={21} color={t.cta} /></View>
                <View style={{ flex: 1 }}>
                  <T style={{ fontWeight: '800' }}>My Trips</T>
                  <T variant="small">Plan one, then watch it again on the map</T>
                </View>
                <Ionicons name="chevron-forward" size={18} color={t.muted} />
              </Pressable>
            ) : null}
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
                {SHOW.workReport && filter === 'work' ? (
                  <Pressable onPress={() => router.push('/work-report')} accessibilityRole="button" accessibilityLabel="Work report: check your work trips and save a copy"
                    style={({ pressed }) => ({ marginHorizontal: 16, marginTop: 10, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.md, backgroundColor: t.card, borderWidth: 1, borderColor: t.border, opacity: pressed ? 0.8 : 1 })}>
                    <Ionicons name="document-text-outline" size={20} color={t.primary} />
                    <T style={{ flex: 1, fontWeight: '700' }}>Work report</T>
                    <Ionicons name="chevron-forward" size={18} color={t.muted} />
                  </Pressable>
                ) : null}
                <T variant="small" style={{ marginHorizontal: 20, marginTop: 8 }}>
                  Tap a trip’s tag to change it. Dashed tags are suggestions from how much new road it had.
                </T>
                <View style={{ marginTop: 14 }}><LifeMappedCard rows={rows} /></View>
                {sections.length > 1 ? (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 8, marginTop: 14 }}>
                    {sections.map((sec, i) => (
                      <Pressable key={sec.title} onPress={() => listRef.current?.scrollToLocation({ sectionIndex: i, itemIndex: 0, viewOffset: 60 })} accessibilityRole="button" accessibilityLabel={`Jump to ${sec.title}`}
                        style={{ backgroundColor: t.card, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7, borderWidth: 1, borderColor: t.border }}>
                        <T variant="small" style={{ fontWeight: '700' }} color={t.text}>{sec.short}</T>
                      </Pressable>
                    ))}
                  </ScrollView>
                ) : null}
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
            <T variant="small">{[countOnce(section.trips, (r) => r.distance_m).total, section.trips.reduce((s, r) => s + Math.min(r.new_m, r.distance_m), 0)].map((v, i) => (v >= 500 || section.trips.some((r) => r.activity !== 'walk') ? `${fmtKm(v, 0)}${i ? ' new' : ''}` : '')).filter(Boolean).join(' · ')}</T>
          </Row>
        )}
        ItemSeparatorComponent={() => <View style={{ height: 14 }} />}
        renderItem={({ item }) => <DayCard day={item} onTag={setTagging} />}
      />
      <PurposeSheet visible={!!tagging} current={tagging && isPurpose(tagging.purpose) ? tagging.purpose : null} onClose={() => setTagging(null)}
        onPick={async (p) => { if (tagging) await setPurpose(tagging.id, p); setTagging(null); }} />
      <StatusShield />
      <MapRangeSheet visible={calOpen} onClose={() => setCalOpen(false)} value={mapRange} onPicked={() => router.dismissTo('/')} />
    </View>
  );
}

function EmptyJournal() {
  const t = useTheme();
  return (
    <View style={{ alignItems: 'center', padding: 28, gap: 12 }}>
      <Patch motif="trailhead" palette="forest" size={132} />
      <T variant="displaySm" center>Nothing mapped yet</T>
      <T variant="small" center style={{ maxWidth: 320 }}>
        A walk round the block or a long drive to somewhere new: each one you record becomes a day in your journal, with its map, the places you passed and any photos or notes you add.
      </T>
      <Button title="Start an adventure" icon="play" onPress={() => router.dismissTo('/')} style={{ marginTop: 6, alignSelf: 'stretch' }} />
      <T variant="small" center color={t.muted}>Or switch on automatic recording in Profile so trips are saved without tapping anything.</T>
    </View>
  );
}

function DayCard({ day, onTag }: { day: DayGroup<JourneyRow>; onTag: (j: JourneyRow) => void }) {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const w = Math.min(width, 640) - 32;
  const trips = useMemo(() => day.items.map((j) => {
    let segs: LonLat[][] = [];
    try { segs = j.route ? (JSON.parse(j.route) as string[]).map((e) => decodePolyline(e)) : []; } catch {}
    const small = j.activity === 'walk' && !!softArea(segs.flat()); // too close in to draw as a line
    return { segs, small, color: j.activity === 'walk' ? WALK_COLOR : PURPOSES[effectivePurpose(j).purpose].color };
  }), [day.items]);
  const drawable = trips.filter((x) => !x.small && x.segs.some((s) => s.length >= 2));
  const places = useMemo(() => {
    const out: string[] = [];
    for (const j of day.items) { try { for (const p of (j.places ? JSON.parse(j.places) : []) as string[]) if (!out.includes(p)) out.push(p); } catch {} }
    return out;
  }, [day.items]);
  const photo = useMemo(() => {
    for (const j of day.items) { try { const ps = JSON.parse(j.photos || '[]') as { local?: string }[]; const p = ps.find((x) => x.local); if (p?.local) return p.local; } catch {} }
    return null;
  }, [day.items]);
  const note = day.items.map((j) => j.note).find((n) => n && n.trim());
  const km = countOnce(day.items, (j) => j.distance_m).total;
  const walks = day.items.filter((j) => j.activity === 'walk').length;
  const d = new Date(day.start);
  const today = new Date(); const isToday = d.toDateString() === today.toDateString();
  const title = isToday ? 'Today' : d.toLocaleDateString(deviceLocale(), { weekday: 'long', day: 'numeric', month: 'long' });
  const dayDrive = sumDriveTime(day.items.filter((j) => j.activity !== 'walk' && countsInTotals(j)));
  const summary = [`${day.items.length} ${day.items.length === 1 ? 'journey' : 'journeys'}`, km >= 50 ? fmtKm(km) : '', dayDrive.movingMs >= 60_000 ? `${fmtDuration(dayDrive.movingMs)} driving` : '', walks ? `${walks} ${walks === 1 ? 'walk' : 'walks'}` : ''].filter(Boolean).join(' · ');
  const first = drawable[0]?.segs.find((s) => s.length)?.[0];
  return (
    <View style={{ marginHorizontal: 16, backgroundColor: t.card, borderRadius: radius.lg, overflow: 'hidden', borderWidth: t.dark ? 1 : 0, borderColor: t.border,
      shadowColor: t.shadow, shadowOpacity: t.dark ? 0 : 0.07, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: t.dark ? 0 : 2 }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: 10, gap: 2 }}>
        <Row gap={8} style={{ alignItems: 'center' }}>
          <T style={{ flex: 1, fontFamily: 'Barlow_700Bold', fontSize: 21, lineHeight: 26 }} numberOfLines={1}>{title}</T>
          {SHOW.trips && day.items.some((j) => j.ended_at && j.status !== 'recording' && j.status !== 'paused') ? (
            <Pressable onPress={() => router.push({ pathname: '/trip/play', params: { id: `day:${day.start}` } })} accessibilityRole="button" accessibilityLabel={`Play ${title}`} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 34, paddingHorizontal: 12, borderRadius: 17, backgroundColor: t.cardAlt, opacity: pressed ? 0.7 : 1 })}>
              <Ionicons name="play" size={14} color={t.primary} /><T variant="small" cap={1.4} style={{ fontWeight: '700' }} color={t.primary}>Play</T>
            </Pressable>
          ) : null}
        </Row>
        <T variant="small" numberOfLines={1}>{isToday ? `${d.toLocaleDateString(deviceLocale(), { weekday: 'long', day: 'numeric', month: 'long' })} · ` : ''}{summary}</T>
      </View>
      {drawable.length ? (
        <DayThumb trips={drawable} width={w} height={150} seed={day.start % 97} style={{ borderRadius: 0 }}>
          {photo ? <Image source={{ uri: photo }} accessibilityLabel="Your photo from this day" style={{ position: 'absolute', right: 10, bottom: 10, width: 76, height: 76, borderRadius: 14, borderWidth: 3, borderColor: '#fff' }} /> : null}
          {first ? (
            <Pressable onPress={() => { store.set({ mapRange: dayRange(day.start), focus: { lonlat: first, zoom: 12.5, at: Date.now() } }); router.dismissTo('/'); }} accessibilityRole="button" accessibilityLabel="View this day on the map"
              style={{ position: 'absolute', left: 10, bottom: 10, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: t.overlay, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6 }}>
              <Ionicons name="map" size={14} color={t.primary} /><T variant="small" style={{ fontWeight: '700' }} color={t.primary}>On the map</T>
            </Pressable>
          ) : null}
        </DayThumb>
      ) : trips.some((x) => x.small) ? <TripPicture line={trips.find((x) => x.small)!.segs.flat()} walk width={w} height={150} /> : null}
      <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 6, gap: 4 }}>
        {places.length ? <T variant="small" numberOfLines={2} color={t.text}>{places.slice(0, 5).join(' · ')}</T> : null}
        {note ? <T variant="small" numberOfLines={3} style={{ fontStyle: 'italic' }}>“{note}”</T> : null}
      </View>
      {day.items.map((j) => <TripRow key={j.id} j={j} onTag={() => onTag(j)} />)}
      {isToday && !note && day.items.some((j) => j.status === 'complete') ? (
        <Pressable onPress={() => router.push(`/journey/${day.items[day.items.length - 1].id}`)} accessibilityRole="button" accessibilityLabel="Add a note or photo about today"
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1, borderTopColor: t.border }}>
          <Ionicons name="create-outline" size={16} color={t.muted} />
          <T variant="small" style={{ flex: 1 }}>Add a note or photo from today</T>
        </Pressable>
      ) : <View style={{ height: 8 }} />}
    </View>
  );
}

function TripRow({ j, onTag }: { j: JourneyRow; onTag: () => void }) {
  const t = useTheme();
  const { purpose, guessed } = effectivePurpose(j);
  const walk = j.activity === 'walk';
  const d = new Date(j.started_at);
  const time = d.toLocaleTimeString(deviceLocale(), { hour: 'numeric', minute: '2-digit' });
  const status =
    j.status === 'recording' || j.status === 'paused' ? { label: 'Recording now', color: t.record, icon: 'radio-button-on' } :
    j.status === 'pending' ? { label: 'Waiting for reception to colour in roads', color: t.accent, icon: 'cloud-offline' } :
    j.status === 'processing' ? { label: 'Colouring in roads…', color: t.accent, icon: 'time' } : null;
  const steps = walk && j.steps != null ? `${j.steps.toLocaleString(deviceLocale())} steps` : '';
  const far = walk && j.distance_m < 50 ? '' : fmtKm(j.distance_m); // “0 m” is a poor thing to say about a walk
  const name = j.title ?? (walk ? 'Walk' : j.role === 'passenger' ? 'Passenger trip' : 'Drive');
  return (
    <Pressable onPress={() => router.push(`/journey/${j.id}`)} accessibilityLabel={`${name}, ${time}`} {...holdsButtons}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 8 }, pressed && { backgroundColor: t.cardAlt }]}>
      <View style={{ width: 4, alignSelf: 'stretch', borderRadius: 2, backgroundColor: walk ? WALK_COLOR : PURPOSES[purpose].color }} />
      <View style={{ flex: 1, minWidth: 0 }} {...rowWords(`${name}, ${time}, ${status ? status.label : far || steps}`)}>
        <T style={{ fontWeight: '700', fontSize: 15 }} numberOfLines={1}>{name}</T>
        {status ? (
          <Row gap={6}><Ionicons name={status.icon as any} size={13} color={status.color} /><T variant="small" color={status.color} numberOfLines={1} style={{ flex: 1 }}>{status.label}</T></Row>
        ) : (
          <T variant="small" numberOfLines={2}>
            {time}{j.moving_ms != null ? ` · ${fmtDuration(j.moving_ms)}${walk ? '' : ' driving'}` : j.ended_at ? ` · ${fmtDuration(j.ended_at - j.started_at)}` : ''}{far ? ` · ${far}` : ''}{steps ? ` · ${steps}` : ''}
            {!walk && j.new_m >= 50 ? <T variant="small" color={t.primary} style={{ fontWeight: '700' }}>{` · ${fmtKm(Math.min(j.new_m, j.distance_m))} new`}</T> : null}
          </T>
        )}
      </View>
      {!status && !walk ? <PurposePill purpose={purpose} guessed={guessed} onPress={onTag} small /> : null}
      <Ionicons name="chevron-forward" size={16} color={t.muted} />
    </Pressable>
  );
}

function groupByMonth(rows: JourneyRow[]) {
  const out: { title: string; short: string; trips: JourneyRow[]; data: DayGroup<JourneyRow>[] }[] = [];
  for (const r of rows) {
    const d = new Date(r.started_at);
    const title = d.toLocaleDateString(deviceLocale(), { month: 'long', year: 'numeric' });
    let sec = out[out.length - 1];
    if (!sec || sec.title !== title) out.push((sec = { title, short: d.toLocaleDateString(deviceLocale(), { month: 'short', year: '2-digit' }), trips: [], data: [] }));
    sec.trips.push(r);
  }
  for (const sec of out) sec.data = groupByDay(sec.trips);
  return out;
}
