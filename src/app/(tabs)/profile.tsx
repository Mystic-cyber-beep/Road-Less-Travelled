import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { Topo } from '../../components/art';
import { ScreenHeader, StatusShield } from '../../components/brand';
import { useTabClearance } from '../../components/tabBar';
import { Button, IconName, T } from '../../components/ui';
import { walkerOf } from '../../core/vehicleMarkers';
import { bigOf, useBigFigure } from '../../services/figures';
import { useLook } from '../../services/mapLook';
import { usePlaceMap } from '../../services/placeMaps';
import { mapState } from '../../state/mapState';
import { useApp } from '../../state/store';
import { useTheme } from '../../theme';

const open = (page: string) => router.push({ pathname: '/settings/[page]', params: { page } });
const ROWS: [string, IconName, string][] = [
  ['recording', 'radio-button-on-outline', 'Recording'],
  ['family', 'people-outline', 'Family and sharing'],
  ['maps', 'map-outline', 'Maps and distances'],
  ['privacy', 'shield-checkmark-outline', 'Privacy and backup'],
  ['help', 'help-buoy-outline', 'Help'],
];

/** You, standing on your map, and five plain ways in. Everything else is on the page behind one of them (settings/[page].tsx). */
export default function Profile() {
  const t = useTheme(), clear = useTabClearance(), { height } = useWindowDimensions();
  const name = useApp((s) => s.me.name);
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: clear }}>
        <ScreenHeader plain title={name || 'You'} />
        <View style={{ paddingHorizontal: 20, paddingTop: 6 }}>
          <You height={Math.round(Math.min(260, Math.max(140, height * 0.27)))} />
          <Button testID="profile-look" title="Change how I look" kind="cta" size="lg" onPress={() => open('look')} style={{ marginTop: 12, marginBottom: 8 }} />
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
      <StatusShield plain />
    </View>
  );
}

/** Your little figure on a piece of your own map: wherever you last had it open. */
function You({ height }: { height: number }) {
  const t = useTheme(), color = useApp((s) => s.me.color), me = walkerOf(useLook());
  useBigFigure(me);
  const map = usePlaceMap(mapState.center), art = me === 'dot' ? null : bigOf(me)?.[0], size = Math.round(height * 1.2); // the picture has room around the figure
  return (
    <Pressable onPress={() => open('look')} accessibilityRole="button" accessibilityLabel="You on your map. Change how you look" style={{ height, borderRadius: 22, overflow: 'hidden', backgroundColor: t.header, alignItems: 'center', justifyContent: 'center' }}>
      <Topo width={420} height={height} seed={29} color={t.headerText} opacity={0.22} />
      {map ? <Image source={{ uri: map }} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} contentFit="cover" transition={250} /> : null}
      {map ? <T cap={1.2} color={t.text} style={{ position: 'absolute', right: 8, bottom: 6, fontSize: 10.5, lineHeight: 14, backgroundColor: t.bg + 'CC', borderRadius: 5, overflow: 'hidden', paddingHorizontal: 5 }}>© OpenStreetMap</T> : null}
      {art ? <Image source={art} style={{ width: size, height: size }} contentFit="contain" /> : <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: color, borderWidth: 4, borderColor: '#fff' }} />}
    </Pressable>
  );
}
