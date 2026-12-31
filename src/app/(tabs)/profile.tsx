import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { NewLookOffer } from '../../components/NewLookOffer';
import { StatusShield } from '../../components/brand';
import { useTabClearance } from '../../components/tabBar';
import { Button, IconName, T } from '../../components/ui';
import { useApp } from '../../state/store';
import { fmtKm, useTheme } from '../../theme';
import { SKY_GONE, YouTop } from '../../components/PosterTops';
import { countsInTotals, daysOut, daysWords } from '../../core/lifeMapped';
import { countOnce } from '../../core/overlap';
import { getDb } from '../../data/db';
import { perAccount } from '../../components/perAccount';

const open = (page: string) => router.push({ pathname: '/settings/[page]', params: { page } });
const ROWS: [string, IconName, string][] = [
  ['recording', 'radio-button-on-outline', 'Recording'],
  ['family', 'people-outline', 'Family and sharing'],
  ['map', 'map-outline', 'Maps and distances'],
  ['privacy', 'shield-checkmark-outline', 'Privacy and backup'],
  ['help', 'help-buoy-outline', 'Help'],
];

/** You, standing on your map, and five plain ways in. Everything else is on the page behind one of them (settings/[page].tsx). */
export default perAccount(Profile);
function Profile() {
  const t = useTheme(), clear = useTabClearance();
  const name = useApp((s) => s.me.name), out = useDaysOut(), [past, setPast] = useState(false); // scrolled past the sky
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: clear }} onScroll={(e) => setPast(e.nativeEvent.contentOffset.y > SKY_GONE)} scrollEventThrottle={100}>
        <YouTop past={past} name={name || 'You'} line={out} onPress={() => open('look')} />
        <View style={{ paddingHorizontal: 20, paddingTop: 6 }}>
          <Button testID="profile-look" title="Change how I look" kind="cta" size="lg" onPress={() => open('look')} style={{ marginTop: 12, marginBottom: 8 }} />
          <NewLookOffer />
          {ROWS.map(([page, icon, title]) => (
            <Pressable key={page} testID={`profile-${page}`} onPress={() => open(page)} accessibilityRole="button" accessibilityLabel={title}
              style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 54, paddingVertical: 6 }, pressed && { opacity: 0.6 }]}>
              <Ionicons name={icon} size={26} color={t.primary} />
              <T variant="displaySm" style={{ flex: 1 }}>{title}</T>
              <Ionicons name="chevron-forward" size={20} color={t.muted} />
            </Pressable>
          ))}
        </View>
      </ScrollView>
      {past ? <StatusShield plain /> : null}
    </View>
  );
}

/** "6 days out, 742 km": how much of it there has been, and over how long. */
function useDaysOut(): string {
  const me = useApp((s) => s.me.id), version = useApp((s) => s.dataVersion), [line, setLine] = useState('');
  useEffect(() => {
    let live = true;
    getDb().then((db) => db.getAllAsync<{ started_at: number; ended_at: number | null; status: string; distance_m: number }>('SELECT started_at, ended_at, status, distance_m FROM journeys WHERE user_id = ?', [me])).then((js) => {
      const mine = js.filter(countsInTotals), days = daysOut(mine);
      if (live) setLine(days ? `${daysWords(days)} out, ${fmtKm(countOnce(mine as any, (r: any) => r.distance_m).total, 0)}` : 'The road’s all yours');
    }).catch(() => {});
    return () => { live = false; };
  }, [me, version]);
  return line;
}
