import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DayPostcard, DaySheet } from '../../components/JourneyDays';
import { BigFigure, FEET } from '../../components/LittleScene';
import { FirstStreet, MyLitMap } from '../../components/MyLitMap';
import { NewLookOffer } from '../../components/NewLookOffer';
import { PurposeSheet } from '../../components/PurposeSheet';
import { useStatusBar } from '../../components/brand';
import { useTabClearance } from '../../components/tabBar';
import { Avatar, Button, T } from '../../components/ui';
import { LonLat } from '../../core/geo';
import { Day, JourneyRow, roadsSteps, roadsTop, sameTrips } from '../../core/journeyDays';
import { countsInTotals, daysOut, daysWords } from '../../core/lifeMapped';
import { countOnce } from '../../core/overlap';
import { profileCard } from '../../core/profileCard';
import { isPurpose } from '../../core/purpose';
import { walkerOf } from '../../core/vehicleMarkers';
import { getDb } from '../../data/db';
import { setPurpose } from '../../services/journal';
import { useSteps } from '../../services/longTrip';
import { useLook } from '../../services/mapLook';
import { openLiveMap } from '../../services/placeActions';
import { useApp } from '../../state/store';
import { BIG_FONT, fmtKm } from '../../theme';

/** This page is always night: the lit map, melting into the ocean under it. */
const SEA = '#0B2F3C', CREAM = '#FFF3DE', SOFT = '#A9D9CE', LINE = '#1F5160';
const open = (page: string) => router.push({ pathname: '/settings/[page]', params: { page } });
const look = () => open('look');

/** Yours: everywhere you have been, you, your latest day out, and one quiet way to the settings. */
export default function Profile() {
  const clear = useTabClearance(), top = useSafeAreaInsets().top, { width, height, fontScale } = useWindowDimensions(), me = useApp((s) => s.me), m = useMine();
  const [day, setDay] = useState<Day | null>(null), [tagging, setTagging] = useState<JourneyRow | null>(null), [past, setPast] = useState(false);
  const w = Math.min(width, 640), h = Math.round(Math.max(320, height * (m.fresh ? 0.46 : 0.54))), walker = walkerOf(useLook()), size = width < 350 || fontScale > 1.3 ? 132 : 172;
  const none = m.roads?.length === 0; // nothing to light yet
  useStatusBar('light');
  return (
    <View style={{ flex: 1, backgroundColor: SEA }}>
      <ScrollView contentContainerStyle={{ paddingBottom: clear }} onScroll={(e) => setPast(e.nativeEvent.contentOffset.y > h - top)} scrollEventThrottle={100}>
        <View>
          {none ? <FirstStreet width={width} height={h} /> : <MyLitMap lines={m.roads} width={width} height={h} pad={{ top: top + 56, bottom: 104 }} onPress={openLiveMap} />}
          <LinearGradient pointerEvents="none" colors={[`${SEA}00`, SEA]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 90 }} />
          {none ? null : <T cap={1.1} color={SOFT} style={{ position: 'absolute', right: 14, bottom: 50, fontSize: 10.5, lineHeight: 14 }}>© OpenStreetMap</T>}
        </View>
        <View style={{ width: w, alignSelf: 'center', paddingHorizontal: 20 }}>
          {/* them, standing on the shore of their own map, beside the roads and never on them */}
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6, marginTop: -44 }}>
            <Pressable testID="profile-figure" onPress={look} accessibilityRole="button" accessibilityLabel="You. Change how you look" style={({ pressed }) => [{ width: size * 0.5, height: size * FEET, alignItems: 'center' }, pressed && { opacity: 0.8 }]}>
              <BigFigure marker={walker === 'dot' ? 'walk' : walker} size={size} steps={6} />
            </Pressable>
            <View style={{ flex: 1 }}>
              <T cap={1.15} header color={CREAM} numberOfLines={2} adjustsFontSizeToFit style={{ fontFamily: BIG_FONT, fontSize: 40, lineHeight: 43, letterSpacing: -1.2 }}>{me.name || 'You'}</T>
              <T cap={1.4} color={SOFT} style={{ fontSize: 17, lineHeight: 23, fontWeight: '700' }}>{m.line}</T>
              <Pressable testID="profile-look" onPress={look} accessibilityRole="button" accessibilityLabel="Change how I look"
                style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 9, minHeight: 48, marginTop: 8, paddingLeft: 6, paddingRight: 16, paddingVertical: 5, borderRadius: 24, borderWidth: 1.5, borderColor: LINE }, pressed && { opacity: 0.6 }]}>
                <Avatar mine color={me.color} size={34} /><T cap={1.4} color={CREAM} style={{ flexShrink: 1, fontSize: 16, lineHeight: 21, fontWeight: '700' }}>Change how I look</T>
              </Pressable>
            </View>
          </View>
          {m.fresh ? (
            <View style={{ paddingTop: 30, gap: 16 }}>
              <T cap={1.3} color={CREAM} style={{ fontFamily: BIG_FONT, fontSize: 25, lineHeight: 30 }}>Go somewhere, and its lights come on.</T>
              <Button testID="profile-start" title="Start an adventure" icon="play" kind="cta" size="xl" onPress={() => router.dismissTo('/')} />
            </View>
          ) : null}
          {m.card ? <View style={{ alignItems: 'center', paddingTop: 34 }}><DayPostcard day={m.card} width={w - 48} onOpen={setDay} /></View> : null}
          <NewLookOffer />
          <Pressable testID="profile-settings" onPress={() => open('all')} accessibilityRole="button" accessibilityLabel="Settings"
            style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 62, borderTopWidth: 1, borderColor: LINE, marginTop: 34 }, pressed && { opacity: 0.6 }]}>
            <Ionicons name="settings-outline" size={22} color={SOFT} /><T color={SOFT} style={{ flex: 1, fontSize: 18, lineHeight: 24, fontWeight: '700' }}>Settings</T><Ionicons name="chevron-forward" size={20} color={SOFT} />
          </Pressable>
        </View>
      </ScrollView>
      {past ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: top, backgroundColor: SEA }} /> : null}
      <DaySheet day={day} onClose={() => setDay(null)} onTag={setTagging} />
      <PurposeSheet visible={!!tagging} current={tagging && isPurpose(tagging.purpose) ? tagging.purpose : null} onClose={() => setTagging(null)}
        onPick={async (p) => { if (tagging) await setPurpose(tagging.id, p); setTagging(null); }} />
    </View>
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
  const rows = got?.me === me ? got.rows : null, all = useSteps<LonLat[][]>(() => (rows ? roadsSteps(rows) : null), [rows]).is;
  return useMemo(() => {
    const mine = (rows ?? []).filter(countsInTotals), days = daysOut(mine), roads = roadsTop(!!rows, rows ?? [], all);
    return {
      roads, fresh: !!rows && !rows.length, card: rows ? profileCard(rows) : null,
      line: !rows ? ' ' : days ? `${daysWords(days)} out, ${fmtKm(countOnce(mine, (r) => r.distance_m).total, 0)}` : 'The road’s all yours',
    };
  }, [rows, all]);
}
