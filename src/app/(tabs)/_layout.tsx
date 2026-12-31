import { Ionicons } from '@expo/vector-icons';
import { Redirect, Tabs } from 'expo-router';
import React from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../../state/store';
import { BIG_FONT, useTheme } from '../../theme';
import { LinearGradient } from 'expo-linear-gradient';
import { Platform, View, useWindowDimensions } from 'react-native';
import { LiveStrip } from '../../components/LiveParts';
import { LightUp } from '../../components/LightUp';
import { PostcardOffer } from '../../components/PostcardOffer';
import { SHOW } from '../../config/release';
import { TAB_BAR, tabSizes } from '../../components/tabBar';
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
  const recording = useApp((s) => !!s.recording);
  if (!onboarded) return <Redirect href="/onboarding" />;

  const on = { fill: t.tabOn, ink: t.tabOnText }, { pad } = tabSizes(width);
  const icon = (name: keyof typeof Ionicons.glyphMap, active: keyof typeof Ionicons.glyphMap) =>
    ({ focused }: { focused: boolean }) => <Ionicons name={focused ? active : name} size={23} color={focused ? on.ink : t.tabInactive} />;

  return (
    <View style={{ flex: 1 }}>
    <Tabs
      screenListeners={TRACING ? tabTimes : undefined}
      // the bar floats above the phone's own buttons by itself, so it adds no inset padding
      safeAreaInsets={{ bottom: 0 }}
      screenOptions={{
        headerShown: false,
        // a floating capsule; screens draw behind it and keep useTabClearance() free
        tabBarActiveTintColor: t.text,
        tabBarInactiveTintColor: t.tabInactive,
        tabBarActiveBackgroundColor: 'transparent', // the chosen tab is marked by TabButton
        tabBarButton: (p) => <TabButton {...p} fill={on.fill} />,
        tabBarHideOnKeyboard: true,
        tabBarStyle: {
          position: 'absolute', left: TAB_BAR.side, right: TAB_BAR.side, bottom: insets.bottom + TAB_BAR.gap, height: TAB_BAR.height, paddingTop: 0, paddingBottom: 0, paddingHorizontal: pad,
          backgroundColor: 'transparent', borderTopWidth: 0, elevation: 0,
        },
        tabBarBackground: () => <>
          {/* Samsung's row of buttons: whatever is under it fades to the page, so the buttons can be read. A gesture line needs nothing */}
          {Platform.OS === 'android' && insets.bottom > 30 ? <LinearGradient pointerEvents="none" colors={[t.bg + '00', t.bg]} locations={[0, 0.45]} style={{ position: 'absolute', top: TAB_BAR.height - 20, bottom: -(insets.bottom + TAB_BAR.gap), left: -TAB_BAR.side, right: -TAB_BAR.side }} /> : null}
          <View style={{ flex: 1, borderRadius: TAB_BAR.radius, backgroundColor: t.dark ? t.card : '#FFFCF4', elevation: 12, shadowColor: '#000', shadowOpacity: t.dark ? 0.4 : 0.2, shadowRadius: 16, shadowOffset: { width: 0, height: 6 } }} />
        </>,
        tabBarItemStyle: { padding: 0 },
        tabBarIconStyle: { marginTop: 11, marginBottom: 0 },
        // the label may use the button's own side padding, or “Journeys” is cut on a small phone
        tabBarLabelStyle: { marginHorizontal: -5, maxWidth: 80, fontFamily: BIG_FONT, fontSize: width < 350 ? 10 : 12, lineHeight: 16 },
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
    <PostcardOffer />
    <LightUp />
    </View>
  );
}
