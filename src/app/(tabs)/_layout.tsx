import { Ionicons } from '@expo/vector-icons';
import { Redirect, Tabs } from 'expo-router';
import React from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../../state/store';
import { BIG_FONT, useTheme } from '../../theme';
import { View, useWindowDimensions } from 'react-native';
import { LiveStrip } from '../../components/LiveParts';
import { SHOW } from '../../config/release';
import { TAB_BAR } from '../../components/tabBar';
import { TabButton } from '../../components/TabButton';
import { TRACING, trace } from '../../services/trace';

/** Walkthrough builds only: from the press on a tab until its screen has been drawn and the app answers again. */
let pressed: { key?: string; at: number } | null = null;
const tabTimes = ({ route }: { route: { name: string; key: string } }) => ({
  tabPress: () => { pressed = { key: route.key, at: Date.now() }; },
  focus: () => {
    const p = pressed; pressed = null;
    if (p?.key === route.key) requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => trace('tab-shown', { tab: route.name, ms: Date.now() - p.at }), 0)));
  },
});

export default function TabsLayout() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const onboarded = useApp((s) => s.onboarded);
  const recording = useApp((s) => s.recording);
  if (!onboarded) return <Redirect href="/onboarding" />;

  const icon = (name: keyof typeof Ionicons.glyphMap, active: keyof typeof Ionicons.glyphMap) =>
    ({ color, focused }: { color: any; focused: boolean }) => <Ionicons name={focused ? active : name} size={24} color={color} />;

  return (
    <View style={{ flex: 1 }}>
    <Tabs
      screenListeners={TRACING ? tabTimes : undefined}
      // the bar's own style keeps the tabs above the phone's buttons
      safeAreaInsets={{ bottom: 0 }}
      screenOptions={{
        headerShown: false,
        // one plain strip to the bottom edge; screens draw behind it and keep useTabClearance() free
        tabBarActiveTintColor: t.text,
        tabBarInactiveTintColor: t.muted,
        tabBarActiveBackgroundColor: 'transparent', // the chosen tab is marked by TabButton
        tabBarButton: (p) => <TabButton {...p} fill={t.cta} />,
        tabBarHideOnKeyboard: true,
        tabBarStyle: {
          position: 'absolute', left: 0, right: 0, bottom: 0, height: TAB_BAR.height + insets.bottom, paddingTop: 0, paddingBottom: insets.bottom, paddingHorizontal: 0,
          backgroundColor: t.dark ? t.bg : t.card, borderTopWidth: 0, elevation: 0,
        },
        tabBarItemStyle: { padding: 0 },
        tabBarIconStyle: { marginTop: 5, marginBottom: 0 },
        // the label may use the button's own side padding, or “Journeys” is cut on a small phone
        tabBarLabelStyle: { marginHorizontal: -5, maxWidth: 80, fontFamily: BIG_FONT, fontSize: width < 350 ? 10.5 : 12, lineHeight: 16 },
        // six tabs: at large text sizes the labels would be cut to "Journe…"; the screens themselves still scale
        tabBarAllowFontScaling: false,
        sceneStyle: { backgroundColor: t.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ tabBarButtonTestID: 'tab-home', title: 'Home', tabBarIcon: icon('home-outline', 'home'), tabBarBadge: recording ? '●' : undefined, tabBarBadgeStyle: { backgroundColor: 'transparent', color: t.record, fontSize: 14 } }} />
      <Tabs.Screen name="journeys" options={{ tabBarButtonTestID: 'tab-journeys', title: 'Journeys', tabBarIcon: icon('car-outline', 'car') }} />
      <Tabs.Screen name="feed" options={{ tabBarButtonTestID: 'tab-feed', href: SHOW.community ? undefined : null, title: 'Feed', tabBarIcon: icon('images-outline', 'images') }} />
      <Tabs.Screen name="discoveries" options={{ tabBarButtonTestID: 'tab-discover', title: 'Discover', tabBarIcon: icon('diamond-outline', 'diamond') }} />
      {/* My Pins is a first-class tab; the Passport opens from Journeys and Profile */}
      <Tabs.Screen name="boards" options={{ tabBarButtonTestID: 'tab-pins', title: 'My Pins', tabBarIcon: icon('bookmarks-outline', 'bookmarks') }} />
      <Tabs.Screen name="profile" options={{ tabBarButtonTestID: 'tab-profile', title: 'Profile', tabBarIcon: icon('person-circle-outline', 'person-circle') }} />
    </Tabs>
    {SHOW.live ? <LiveStrip /> : null}
    </View>
  );
}
