import { router, useFocusEffect } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { RefreshControl, ScrollView, SectionList, View, useWindowDimensions } from 'react-native';
import { StatusShield, useStatusBar } from '../../components/brand';
import { DayFeature, DayRow, DaySheet } from '../../components/JourneyDays';
import { MapRangeSheet } from '../../components/MapRangePicker';
import { Sheet } from '../../components/PinButton';
import { PurposeSheet } from '../../components/PurposeSheet';
import { BigRow, BigTitle, Button, Chip, SquareButton, T } from '../../components/ui';
import { useTabClearance } from '../../components/tabBar';
import { SHOW } from '../../config/release';
import { sumDriveTime } from '../../core/driveTime';
import { Day, JourneyRow, MonthJump, nextJump, sameDays, sameTrips } from '../../core/journeyDays';
import { countsInTotals, groupByDay, lifeHeadline, lifeSummary, periodRange, daysOut, daysWords } from '../../core/lifeMapped';
import { countOnce } from '../../core/overlap';
import { Purpose, PURPOSES, effectivePurpose, isPurpose, purposesShown, usesWork } from '../../core/purpose';
import { WALK_COLOR } from '../../core/walk';
import { getDb } from '../../data/db';
import { setPurpose } from '../../services/journal';
import { processPending } from '../../services/processing';
import { RoadsTop, SKY_GONE } from '../../components/PosterTops';
import { usePage } from '../../components/PosterPage';
import { LAMP } from '../../core/lamp';
import { START_GAP } from '../../services/autoTrack';
import { useApp } from '../../state/store';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dateWords, fmtDuration, fmtKm, useTheme, wordedFor } from '../../theme';
import { fmtCount } from '../../core/units';

type Filter = 'all' | Purpose;
type Activity = 'all' | 'drive' | 'walk';

/** Room at each side of the page: everything on it starts on this one line. */
const EDGE = 20;

/**
 * Journeys (docs/PAGE_PLAN.md): how far and over how many days, My trips, the newest day big with its map lit up, the day
 * before it smaller, then every older day the same. Everything else is in one place, under the three dots.
 */
export default function Journeys() {
  const t = useTheme();
  const clear = useTabClearance();
  const [calOpen, setCalOpen] = useState(false);
  const mapRange = useApp((s) => s.mapRange);
  const me = useApp((s) => s.me), work = useApp((s) => usesWork(s.purposePrefs));
  const version = useApp((s) => s.dataVersion);
  const c = usePage(), top = useSafeAreaInsets().top;
  const [rows, setRows] = useState<JourneyRow[]>([]), [late, setLate] = useState<ReadonlySet<string>>(new Set()), [loaded, setLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [activity, setActivity] = useState<Activity>('all');
  const [open, setOpen] = useState<Day | null>(null);
  const [more, setMore] = useState(false);
  const { width, fontScale } = useWindowDimensions();
  const [tagging, setTagging] = useState<JourneyRow | null>(null);

  const worded = useRef('');
  const load = useCallback(async () => {
    const db = await getDb();
    const now = await db.getAllAsync<JourneyRow>('SELECT id, started_at, ended_at, status, role, distance_m, new_m, repeat_m, title, error, route, places, purpose, note, activity, steps, photos, moving_ms, est_ms FROM journeys WHERE user_id = ? ORDER BY started_at DESC', me.id);
    // trips whose start was missed: where they began is never named
    const missed = await db.getAllAsync<{ k: string }>('SELECT k FROM kv WHERE k >= ? AND k < ?', START_GAP, `${START_GAP}~`).catch(() => []);
    // only what changed is drawn again; all of it when the day, the units or the phone's language has changed
    const words = wordedFor(), same = words === worded.current;
    worded.current = words;
    setRows((before) => (same ? sameTrips(before, now) : now));
    setLate((was) => (was.size === missed.length && missed.every((x) => was.has(x.k.slice(START_GAP.length))) ? was : new Set(missed.map((x) => x.k.slice(START_GAP.length))))); setLoaded(true);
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
  const walked = countOnce(walks, (r) => r.distance_m).total;
  // of what is shown: with no filter, the same sum Profile has, on wheels and on foot
  const all = (shown.length ? shown : rows).filter(countsInTotals), far = countOnce(all, (r) => r.distance_m).total, over = `over ${daysWords(daysOut(all))}`.replace(/ /g, '\u00A0'); // kept together, so a line never ends on its own number
  const headline = !rows.length ? '' : far >= 500 ? `${fmtKm(far, 0).replace(' ', '\u00A0')} ${over}` : all.length ? `${fmtCount(all.length)} ${all.length === 1 ? 'trip' : 'trips'} ${over}` : 'Your first road is on its way';

  // as big as its longest part allows, at any text size
  const size = Math.min(42, (Math.min(width, 640) - EDGE * 2 - 72) / (0.52 * Math.max(...headline.split(' ').map((x) => x.length), 1) * Math.min(fontScale, 1.25)));

  // the two newest days are pictures; the first of the older ones in each month carries the month's name
  const [latest, second, months] = useMemo(() => {
    const list = sections.flatMap((x) => x.data), older = new Map<string, string>();
    for (const x of sections) { const d = x.data.find((y) => y !== list[0] && y !== list[1]); if (d) older.set(d.key, x.title); }
    return [list[0], list[1], older] as const;
  }, [sections]);
  const page = Math.min(width, 640), w = page - EDGE * 2, only = activity !== 'all' ? (activity === 'walk' ? 'walks' : 'drives') : filter !== 'all' ? PURPOSES[filter].label.toLowerCase() + ' trips' : '';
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

  const [past, setPast] = useState(false), none = loaded && !rows.length; // scrolled past the sky
  useStatusBar((past ? t.dark : c.scene.id !== 'gulf') ? 'light' : 'dark');
  const moreButton = <SquareButton icon="ellipsis-horizontal" label="More: memories, passport, calendar and what to show" testID="journeys-more" onPress={() => setMore(true)} />;
  // the one yellow button. A new person's is the way out of the door, and My trips is then under the three dots
  const trips = SHOW.trips ? <Button testID="journeys-trips" title="My trips" icon="trail-sign" size="lg" kind="paper" color={LAMP.glow} onPress={() => go('/trip')} /> : null;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <SectionList
        contentContainerStyle={{ paddingBottom: none ? 0 : clear + 12 }}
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
          none ? (
            <RoadsTop past={past} lines={[]} title="Your first road goes here." line="Walk it, drive it, and it lights up." right={moreButton}>
              <View style={{ paddingHorizontal: EDGE - 16 }}><Button title="Start an adventure" icon="play" size="lg" kind="paper" color={LAMP.glow} onPress={() => router.dismissTo('/')} /></View>
            </RoadsTop>
          ) : (
            <View style={{ marginBottom: 20 }}>
              <LinearGradient pointerEvents="none" colors={[c.scene.sky[0], c.scene.sky[1], t.dark ? t.bg : c.scene.sky[2], t.bg]} locations={[0, 0.5, 0.85, 1]} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: top + 270 }} />
              <View style={{ width: page, alignSelf: 'center', paddingHorizontal: EDGE, paddingTop: top + 16, gap: 16 }}>
                <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, minHeight: 92 }}>
                  <View style={{ flex: 1 }}>{headline ? <BigTitle width={w - 72} max={size} min={Math.min(size, 24)} color={c.scene.skyText}>{headline}</BigTitle> : null}</View>
                  {moreButton}
                </View>
                {trips}
                {only ? <Button title={`Only ${only}. Show everything`} icon="close" kind="secondary" onPress={() => { setFilter('all'); setActivity('all'); }} /> : null}
              </View>
            </View>
          )
        }
        ListEmptyComponent={rows.length ? (
          <View style={{ padding: 32, alignItems: 'center' }}><T center>No {only || 'trips'} yet.</T></View>
        ) : undefined}
        renderItem={({ item }) => (
          <View style={{ width: page, alignSelf: 'center', paddingHorizontal: EDGE }}>
            {item === latest || item === second ? <View style={{ paddingBottom: 20 }}><DayFeature day={item} width={w} big={item === latest} late={late} onOpen={setOpen} /></View> : (
              <>
                {months.has(item.key) ? <T variant="display" header style={{ marginTop: 14, marginBottom: 8 }}>{months.get(item.key)}</T> : null}
                <DayRow day={item} late={late.has(item.items[0].id)} onOpen={setOpen} />
              </>
            )}
          </View>
        )}
      />
      <DaySheet day={open} onClose={() => setOpen(null)} onTag={setTagging} />
      <Sheet visible={more} onClose={() => setMore(false)} title="More">
        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 8 }}>
          {SHOW.trips && none ? <BigRow testID="journeys-trips-first" icon="trail-sign-outline" title="My trips" sub="Plan one before you go" onPress={() => go('/trip')} /> : null}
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
