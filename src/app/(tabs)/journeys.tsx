import { newMetres, newRoadWords } from '../../core/newRoad';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { RefreshControl, ScrollView, SectionList, View, useWindowDimensions } from 'react-native';
import { StatusShield } from '../../components/brand';
import { DayButtons, DayPostcard, DayRow, DaySheet } from '../../components/JourneyDays';
import { MapRangeSheet } from '../../components/MapRangePicker';
import { Sheet } from '../../components/PinButton';
import { FirstTimeCard } from '../../components/SmallSteps';
import { PurposeSheet } from '../../components/PurposeSheet';
import { BigRow, Button, Chip, SquareButton, T } from '../../components/ui';
import { useTabClearance } from '../../components/tabBar';
import { SHOW } from '../../config/release';
import { sumDriveTime } from '../../core/driveTime';
import { Day, JourneyRow, MonthJump, earnedDays, nextJump, roadsSteps, roadsTop, sameDays, sameTrips } from '../../core/journeyDays';
import { countsInTotals, groupByDay, lifeHeadline, lifeSummary, periodRange, daysOut, daysWords } from '../../core/lifeMapped';
import { countOnce } from '../../core/overlap';
import { Purpose, PURPOSES, effectivePurpose, isPurpose, purposesShown, usesWork } from '../../core/purpose';
import { WALK_COLOR } from '../../core/walk';
import { getDb } from '../../data/db';
import { setPurpose } from '../../services/journal';
import { processPending } from '../../services/processing';
import { RoadsTop, SKY_GONE } from '../../components/PosterTops';
import { LonLat } from '../../core/geo';
import { useSteps } from '../../services/longTrip';
import { useApp } from '../../state/store';
import { newRoadM } from '../../services/stats';
import { dateWords, fmtDuration, fmtKm, useTheme, wordedFor } from '../../theme';
import { perAccount } from '../../components/perAccount';
import { fmtCount } from '../../core/units';

type Filter = 'all' | Purpose;
type Activity = 'all' | 'drive' | 'walk';

/** Everywhere you've been, day by day. The last day out is a postcard at the top; press any day to open it. */
export default perAccount(Journeys);
function Journeys() {
  const t = useTheme();
  const clear = useTabClearance();
  const [calOpen, setCalOpen] = useState(false);
  const mapRange = useApp((s) => s.mapRange);
  const me = useApp((s) => s.me), work = useApp((s) => usesWork(s.purposePrefs));
  const version = useApp((s) => s.dataVersion);
  const [rows, setRows] = useState<JourneyRow[]>([]), [allNew, setAllNew] = useState(0), [loaded, setLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [activity, setActivity] = useState<Activity>('all');
  const [open, setOpen] = useState<Day | null>(null);
  const [more, setMore] = useState(false);
  const { width } = useWindowDimensions();
  const [tagging, setTagging] = useState<JourneyRow | null>(null);

  const worded = useRef('');
  const load = useCallback(async () => {
    const db = await getDb(), lit = await newRoadM(me.id);
    const now = await db.getAllAsync<JourneyRow>('SELECT id, started_at, ended_at, status, role, distance_m, new_m, repeat_m, title, error, route, places, purpose, note, activity, steps, photos, moving_ms, est_ms FROM journeys WHERE user_id = ? ORDER BY started_at DESC', me.id);
    // only what changed is drawn again; all of it when the day, the units or the phone's language has changed
    const words = wordedFor(), same = words === worded.current;
    worded.current = words;
    setRows((before) => (same ? sameTrips(before, now) : now));
    setAllNew(lit); setLoaded(true);
  }, [me.id]);

  useFocusEffect(useCallback(() => { load(); }, [load, version]));

  const shown = useMemo(() => rows
    .filter((r) => activity === 'all' || r.activity === activity)
    .filter((r) => filter === 'all' || (r.status === 'complete' && effectivePurpose(r).purpose === filter)), [rows, filter, activity]);
  const days = useRef(new Map<string, Day>());
  const sections = useMemo(() => {
    const out = groupByMonth(shown);
    for (const s of out) s.data = sameDays(days.current, s.data);
    days.current = new Map(out.flatMap((s) => s.data).map((d) => [d.key, d]));
    return out;
  }, [shown]);
  const listRef = useRef<SectionList<Day, { title: string; short: string; trips: JourneyRow[]; data: Day[] }>>(null);
  // the header follows the purpose filter (e.g. Work: that period's work kilometres and driving time)
  const counted = filter === 'all' ? rows : shown;
  const drives = counted.filter((r) => r.activity !== 'walk' && countsInTotals(r));
  const walks = counted.filter((r) => r.activity === 'walk');
  const driveTime = sumDriveTime(drives);
  const total = countOnce(drives, (r) => r.distance_m).total;
  const totalNew = filter !== 'all' ? drives.reduce((s, r) => s + newMetres(r), 0) : allNew; // of everything, the figure the Passport has
  const walked = countOnce(walks, (r) => r.distance_m).total;

  const cards = useMemo(() => earnedDays(sections.flatMap((s) => s.data)), [sections]), latest = sections[0]?.data[0];
  const w = Math.min(width, 640) - 32, only = activity !== 'all' ? (activity === 'walk' ? 'walks' : 'drives') : filter !== 'all' ? PURPOSES[filter].label.toLowerCase() + ' trips' : '';
  const line = !rows.length ? 'Everywhere you go, kept for you' : [`${fmtCount(counted.length)} ${counted.length === 1 ? 'trip' : 'trips'}`, total >= 500 ? `${fmtKm(total, 0)} driven on ${daysWords(daysOut(drives))}` : '', totalNew >= 500 ? `${newRoadWords(totalNew)} of new road` : ''].filter(Boolean).join(', ');
  const week = useMemo(() => lifeHeadline(lifeSummary(rows, periodRange('week')), 'week'), [rows]);
  // a month further down than the list has got to yet: go as far as it reaches, and ask again, until it is there or you take over
  const month = useRef<MonthJump | null>(null);
  const toMonth = (section: number) => { month.current = { section, reached: -1 }; ask(); };
  const ask = () => { if (month.current) listRef.current?.scrollToLocation({ sectionIndex: month.current.section, itemIndex: 0, viewOffset: 60, animated: month.current.reached < 0 }); };
  const notYet = (e: { index: number; highestMeasuredFrameIndex: number; averageItemLength: number }) => {
    month.current = nextJump(month.current, e.highestMeasuredFrameIndex);
    if (!month.current) return;
    listRef.current?.getScrollResponder()?.scrollTo({ y: e.averageItemLength * e.index, animated: false });
    setTimeout(ask, 90);
  };
  // one sheet at a time: close this one, then go
  const away = (f: () => void) => { setMore(false); setTimeout(f, 350); };
  const go = (href: Parameters<typeof router.push>[0]) => { setMore(false); router.push(href); };

  // every road so far, without what can't be seen in a picture of all of them
  const roads = useSteps<LonLat[][]>(() => (loaded ? roadsSteps(rows) : null), [rows, loaded]).is, tops = useMemo(() => roadsTop(loaded, rows, roads), [loaded, rows, roads]), [past, setPast] = useState(false); // scrolled past the sky
  const moreButton = <SquareButton icon="ellipsis-horizontal" label="More: your trips, memories, passport and calendar" testID="journeys-more" onPress={() => setMore(true)} />;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <SectionList
        contentContainerStyle={{ paddingBottom: !rows.length ? 0 : clear + 12 }}
        sections={sections}
        ref={listRef}
        keyExtractor={(g) => g.key}
        onScrollToIndexFailed={notYet}
        onScroll={(e) => setPast(e.nativeEvent.contentOffset.y > SKY_GONE)} scrollEventThrottle={100}
        onScrollBeginDrag={() => { month.current = null; }}
        windowSize={7} // three screens each way: left to itself it keeps ten, with every day's map
        stickySectionHeadersEnabled={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await processPending(); await load(); setRefreshing(false); }} />}
        ListHeaderComponent={
          <View>
            {/* its place, its words and More are there from the start, and the roads come onto it: nothing under it moves */}
            <RoadsTop past={past} lines={tops} title={!loaded ? '' : rows.length ? 'You’ve been places.' : 'Your first road goes here.'} line={!loaded ? '' : rows.length ? (total >= 500 ? `${fmtKm(total, 0)} driven on ${daysWords(daysOut(drives))}` : line) : 'Walk it, drive it, and it lights up.'} right={moreButton} onPress={() => go('/circle')}>
              {!loaded || rows.length ? null : <Button title="Start an adventure" icon="play" kind="cta" size="xl" onPress={() => router.dismissTo('/')} />}
            </RoadsTop>
            {rows.length ? <FirstTimeCard width={Math.min(width, 640)} /> : null}
            {only ? <View style={{ paddingHorizontal: 16, paddingTop: 10, alignItems: 'flex-start' }}><Button title={`Only ${only}. Show everything`} icon="close" kind="secondary" onPress={() => { setFilter('all'); setActivity('all'); }} /></View> : null}
          </View>
        }
        ListEmptyComponent={rows.length ? (
          <View style={{ padding: 32, alignItems: 'center' }}><T center>No {only || 'trips'} yet.</T></View>
        ) : undefined}
        renderSectionHeader={({ section }) => (section.data[0] === latest ? null : <T variant="display" style={{ marginTop: 30, marginBottom: 8, marginHorizontal: 20 }}>{section.title}</T>)}
        ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
        renderItem={({ item }) => (
          <View style={{ marginHorizontal: 16 }}>
            {item === latest ? (
              <View style={{ paddingTop: 14, paddingBottom: 12, gap: 18 }}><DayPostcard day={item} width={w} onOpen={setOpen} /><DayButtons day={item} /></View>
            ) : cards.has(item.key) ? <View style={{ paddingVertical: 10 }}><DayPostcard day={item} width={w} onOpen={setOpen} /></View>
              : <DayRow day={item} onOpen={setOpen} />}
          </View>
        )}
      />
      <DaySheet day={open} onClose={() => setOpen(null)} onTag={setTagging} />
      <Sheet visible={more} onClose={() => setMore(false)} title="More">
        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 8 }}>
          {SHOW.trips ? <BigRow testID="journeys-trips" icon="airplane-outline" title="My trips" sub="Plan one, then watch it again on the map" onPress={() => go('/trip')} /> : null}
          <BigRow icon="albums-outline" title="Memories" sub="The best of each month" onPress={() => go('/memories')} />
          {rows.length ? <BigRow icon="footsteps-outline" title="Your circle" sub="Watch the ground you’ve covered grow" onPress={() => go('/circle')} /> : null}
          <BigRow icon="ribbon-outline" title="Adventure Passport" sub="Milestones, stamps and areas explored" onPress={() => go('/stats')} />
          <BigRow icon="pulse-outline" title={SHOW.today ? 'Today, and every day' : 'Your week'} sub={SHOW.today ? 'Your days, weeks and years, each as one picture' : week} onPress={() => go('/life')} />
          <BigRow icon="calendar-outline" title="Pick a day" sub="See any day, or any few, on the map" onPress={() => away(() => setCalOpen(true))} />
          {SHOW.workReport ? work && <BigRow icon="document-text-outline" title="Work report" sub="Your hours and work trips, on one tidy page to hand in" onPress={() => go('/work-report')} /> : null}
          {rows.length ? (
            <View style={{ gap: 10, paddingTop: 14 }}>
              <T variant="displaySm">Show me</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <Chip big label="Everything" selected={!only} onPress={() => { setFilter('all'); setActivity('all'); setMore(false); }} />
                {walks.length || activity !== 'all' ? <><Chip big label="Drives" selected={activity === 'drive'} onPress={() => { setFilter('all'); setActivity('drive'); setMore(false); }} /><Chip big label="Walks" color={WALK_COLOR} selected={activity === 'walk'} onPress={() => { setFilter('all'); setActivity('walk'); setMore(false); }} /></> : null}
                {purposesShown((k) => rows.some((r) => r.purpose === k)).map((p) => <Chip big key={p} label={PURPOSES[p].label} color={PURPOSES[p].color} selected={filter === p} onPress={() => { setActivity('all'); setFilter(p); setMore(false); }} />)}
              </View>
              {sections.length > 1 ? (
                <>
                  <T variant="displaySm" style={{ marginTop: 8 }}>Go back to</T>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {sections.map((sec, i) => <Chip big key={sec.title} label={sec.short} spoken={`Go to ${sec.title}`} onPress={() => away(() => toMonth(i))} />)}
                  </View>
                </>
              ) : null}
              {driveTime.movingMs || walks.length ? (
                <T variant="small" style={{ marginTop: 8 }}>
                  {[driveTime.movingMs ? `${fmtDuration(driveTime.movingMs)} of driving${driveTime.estMs >= 60_000 ? `, ${fmtDuration(driveTime.estMs)} of it estimated` : ''}` : '', walks.length ? `${walks.length} ${walks.length === 1 ? 'walk' : 'walks'}${walked >= 50 ? `, ${fmtKm(walked, 1)} on foot` : ''}` : ''].filter(Boolean).join('. ')}.
                  {driveTime.overlapping ? ` ${driveTime.overlapping} trips overlap in time, so that time is counted once.` : ''}
                </T>
              ) : null}
            </View>
          ) : null}
        </ScrollView>
      </Sheet>
      <PurposeSheet visible={!!tagging} current={tagging && isPurpose(tagging.purpose) ? tagging.purpose : null} onClose={() => setTagging(null)}
        onPick={async (p) => { if (tagging) await setPurpose(tagging.id, p); setTagging(null); }} />
      {past ? <StatusShield plain /> : null}
      <MapRangeSheet visible={calOpen} onClose={() => setCalOpen(false)} value={mapRange} onPicked={() => router.dismissTo('/')} />
    </View>
  );
}

function groupByMonth(rows: JourneyRow[]) {
  const out: { title: string; short: string; trips: JourneyRow[]; data: Day[] }[] = [];
  for (const r of rows) {
    const title = dateWords(r.started_at, { month: 'long', year: 'numeric' });
    let sec = out[out.length - 1];
    if (!sec || sec.title !== title) out.push((sec = { title, short: dateWords(r.started_at, { month: 'short', year: '2-digit' }), trips: [], data: [] }));
    sec.trips.push(r);
  }
  for (const sec of out) sec.data = groupByDay(sec.trips);
  return out;
}
