import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BigFigure, FEET } from '../../components/LittleScene';
import { FirstStreet, MyLitMap } from '../../components/MyLitMap';
import { BIG } from '../../components/PosterPage';
import { useStatusBar } from '../../components/brand';
import { useTabClearance } from '../../components/tabBar';
import { Button, IconName, T } from '../../components/ui';
import { SHOW } from '../../config/release';
import { JourneyRow, sameTrips } from '../../core/journeyDays';
import { countsInTotals, daysOut, lifeSummary, periodRange } from '../../core/lifeMapped';
import { routesOf, sameRoutes } from '../../core/litRoads';
import { fmtCount } from '../../core/units';
import { countOnce } from '../../core/overlap';
import { usesWork } from '../../core/purpose';
import { walkerOf } from '../../core/vehicleMarkers';
import { getDb } from '../../data/db';
import { useLook } from '../../services/mapLook';
import { useApp } from '../../state/store';
import { BIG_FONT, CREDIT, fmtKm, themeFor } from '../../theme';
import { perAccount } from '../../components/perAccount';

/** Always night here: the lit map, melting into the ocean under it. Somebody who chose other colours has their own by night. */
const OCEAN = { bg: '#0B2F3C', text: '#FFF3DE', muted: '#A9D9CE', border: '#1F5160' };
type Night = typeof OCEAN;
const open = (page: string) => router.push({ pathname: '/settings/[page]', params: { page } });
const ROWS: [string, IconName, string][] = [
  ['look', 'person-outline', 'How it looks'],
  ['family', 'people-outline', 'Family'],
  ['recording', 'radio-button-on-outline', 'Recording'],
  ['privacy', 'shield-checkmark-outline', 'Account and privacy'],
];

/** You, and your settings. Nothing else (docs/PAGE_PLAN.md). */
export default perAccount(Profile);
function Profile() {
  const clear = useTabClearance(), top = useSafeAreaInsets().top, { width, height, fontScale } = useWindowDimensions(), name = useApp((s) => s.me.name), palette = useApp((s) => s.palette), work = useApp((s) => usesWork(s.purposePrefs)), m = useMine();
  const [past, setPast] = useState(false), n: Night = palette === 'gulf' ? OCEAN : themeFor(palette, true), none = m.routes?.length === 0; // nothing to light yet
  const w = Math.min(width, 640), h = Math.round(Math.max(230, height * 0.37)), walker = walkerOf(useLook()), tight = width < 350 || fontScale > 1.3, size = tight ? 140 : 190;
  useStatusBar('light');
  const facts = m.facts ? <View testID="profile-facts" style={{ flexDirection: 'row', gap: 10 }}>{m.facts.map(([v, what]) => <Fact key={what} v={v} what={what} n={n} />)}</View> : null;
  return (
    <View style={{ flex: 1, backgroundColor: n.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: clear }} onScroll={(e) => setPast(e.nativeEvent.contentOffset.y > h - top)} scrollEventThrottle={100}>
        <View>
          {none ? <FirstStreet width={width} height={h} /> : <MyLitMap routes={m.routes} who={m.me} width={width} height={h} pad={{ top: top + 26, bottom: 74 }} />}
          <LinearGradient pointerEvents="none" colors={[`${n.bg}00`, n.bg]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 70 }} />
          {none ? null : <T cap={1.1} color={n.muted} style={{ position: 'absolute', right: 16, bottom: 40, ...CREDIT.map }}>© OpenStreetMap</T>}
        </View>
        <View style={{ width: w, alignSelf: 'center', paddingHorizontal: 16 }}>
          {/* them, standing on the shore of their own map: beside the roads, never on them */}
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 14, marginTop: -36 }}>
            <View style={{ width: size * 0.4, height: size * FEET, alignItems: 'center' }} accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
              <BigFigure marker={walker === 'dot' ? 'walk' : walker} size={size} steps={6} />
            </View>
            <View style={{ flex: 1, gap: 8, paddingBottom: 4 }}>
              <T cap={1.15} header color={n.text} numberOfLines={2} adjustsFontSizeToFit style={{ ...BIG, fontSize: tight ? 34 : 42, lineHeight: tight ? 37 : 44 }}>{name || 'You'}</T>
              {m.fresh ? <T color={n.muted} style={{ fontSize: 17, lineHeight: 23, fontWeight: '700' }}>Your lights come on as you go.</T> : tight ? null : facts}
            </View>
          </View>
          {tight && facts ? <View style={{ paddingTop: 16 }}>{facts}</View> : null}
          {m.fresh ? <Button testID="profile-start" title="Start an adventure" icon="play" kind="cta" size="lg" onPress={() => router.dismissTo('/')} style={{ marginTop: 20 }} /> : null}
          <View style={{ marginTop: 20 }}>
            {SHOW.live ? <Way id="people" icon="navigate-circle-outline" title="My people" n={n} onPress={() => router.push('/live')} /> : null}
            {ROWS.map(([page, icon, title]) => <Way key={page} id={page} icon={icon} title={title} n={n} onPress={() => open(page)} />)}
            {/* only for somebody who said they use it for work (settings/recording) */}
            {SHOW.workReport ? work && <Way id="work" icon="briefcase-outline" title="Work" n={n} onPress={() => router.push('/work-report')} /> : null}
          </View>
        </View>
      </ScrollView>
      {past ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: top, backgroundColor: n.bg }} /> : null}
    </View>
  );
}
function Fact({ v, what, n }: { v: string; what: string; n: Night }) {
  return (
    <View accessible accessibilityLabel={`${v} ${what}`} style={{ flex: 1 }}>
      <T cap={1.3} color={n.text} numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: BIG_FONT, fontSize: 26, lineHeight: 30, letterSpacing: -0.6 }}>{v}</T>
      <T cap={1.6} color={n.muted} numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 15, lineHeight: 20, fontWeight: '600' }}>{what}</T>
    </View>
  );
}
function Way({ id, icon, title, n, onPress }: { id: string; icon: IconName; title: string; n: Night; onPress: () => void }) {
  return (
    <Pressable testID={`profile-${id}`} onPress={onPress} accessibilityRole="button" accessibilityLabel={title} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 60, paddingVertical: 9, borderTopWidth: 1, borderColor: n.border }, pressed && { opacity: 0.6 }]}>
      <Ionicons name={icon} size={25} color={n.muted} /><T variant="displaySm" color={n.text} style={{ flex: 1 }}>{title}</T><Ionicons name="chevron-forward" size={20} color={n.muted} />
    </Pressable>
  );
}

/** Everything of theirs the page shows, read again when the page is opened or a trip changes. */
function useMine() {
  const me = useApp((s) => s.me.id), version = useApp((s) => s.dataVersion), [got, setGot] = useState<{ me: string; rows: JourneyRow[] } | null>(null);
  useFocusEffect(useCallback(() => {
    let live = true;
    getDb().then((db) => db.getAllAsync<JourneyRow>('SELECT id, started_at, ended_at, status, role, distance_m, new_m, repeat_m, title, error, route, places, purpose, note, activity, steps, photos, moving_ms, est_ms FROM journeys WHERE user_id = ? ORDER BY started_at DESC', [me]))
      .then((now) => { if (live) setGot((was) => { const rows = sameTrips(was?.me === me ? was.rows : [], now); return was?.me === me && rows === was.rows ? was : { me, rows }; }); }).catch(() => {});
    return () => { live = false; };
  }, [me, version]));
  const rows = got?.me === me ? got.rows : null, had = useRef<string[] | null>(null);
  return useMemo(() => {
    const routes = (had.current = rows && sameRoutes(had.current, routesOf(rows)));
    if (!rows?.length) return { me, routes, fresh: !!rows, facts: null };
    const mine = rows.filter(countsInTotals), days = daysOut(mine), places = lifeSummary(rows, periodRange('all')).places.length, [km, unit] = fmtKm(countOnce(mine, (r) => r.distance_m).total, 0).split(/\s/);
    return { me, routes, fresh: false, facts: [[km, unit], [fmtCount(days), days === 1 ? 'day' : 'days'], [fmtCount(places), places === 1 ? 'place' : 'places']] as [string, string][] };
  }, [me, rows]);
}
