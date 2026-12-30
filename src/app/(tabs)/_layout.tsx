import { Ionicons } from '@expo/vector-icons';
import { Redirect, Tabs } from 'expo-router';
import React from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../../state/store';
import { useTheme } from '../../theme';
import { Platform, View, useWindowDimensions } from 'react-native';
import { LiveStrip } from '../../components/LiveParts';
import { SHOW } from '../../config/release';
import { TAB_BAR } from '../../components/tabBar';
import { TabButton } from '../../components/TabButton';


export default function TabsLayout() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const onboarded = useApp((s) => s.onboarded);
  const recording = useApp((s) => s.recording);
  if (!onboarded) return <Redirect href="/onboarding" />;

  const icon = (name: keyof typeof Ionicons.glyphMap, active: keyof typeof Ionicons.glyphMap) =>
    ({ color, focused }: { color: any; focused: boolean }) => <Ionicons name={focused ? active : name} size={22} color={color} />;

  return (
    <View style={{ flex: 1 }}>
    <Tabs
      // the bar floats above the system inset by itself (its bottom offset), so it adds no inset padding
      safeAreaInsets={{ bottom: 0 }}
      screenOptions={{
        headerShown: false,
        // a floating capsule inset from the edges; screens draw behind it and keep
        // useTabClearance() free at the bottom. It floats above the system navigation
        // (Samsung buttons or gestures, iPhone Home indicator), so it never takes their touches.
        tabBarActiveTintColor: t.dark ? t.header : t.headerText,
        tabBarInactiveTintColor: t.tabInactive,
        tabBarActiveBackgroundColor: 'transparent', // drawn by TabButton
        tabBarButton: (p) => <TabButton {...p} fill={t.dark ? t.headerText : t.header} />,
        tabBarHideOnKeyboard: true,
        tabBarStyle: {
          position: 'absolute', left: TAB_BAR.side, right: TAB_BAR.side, bottom: insets.bottom + TAB_BAR.gap,
          height: TAB_BAR.height, paddingTop: 0, paddingBottom: 0, paddingHorizontal: width < 350 ? 3 : 5,
          backgroundColor: 'transparent', borderTopWidth: 0, elevation: 0,
        },
        tabBarBackground: () => (
          <>
            {/* Android: plain ground from halfway down the bar to the edge, so nothing shows behind the phone's own buttons */}
            {Platform.OS === 'ios' ? null : <View style={{ position: 'absolute', top: TAB_BAR.height / 2, bottom: -(insets.bottom + TAB_BAR.gap), left: -TAB_BAR.side, right: -TAB_BAR.side, backgroundColor: t.bg }} />}
            <View style={{
              flex: 1, borderRadius: TAB_BAR.radius, borderWidth: 1, borderColor: t.border, backgroundColor: t.dark ? t.header : t.card,
              elevation: 10, shadowColor: '#000', shadowOpacity: 0.16, shadowRadius: 14, shadowOffset: { width: 0, height: 5 },
            }} />
          </>
        ),
        tabBarItemStyle: { padding: 0 },
        tabBarIconStyle: { marginBottom: -1 },
        // the label may use the button's own side padding, or “Journeys” is cut on a small phone
        tabBarLabelStyle: { marginHorizontal: -5, maxWidth: 80, fontSize: width < 350 ? 10 : 11, lineHeight: 14, fontWeight: '700' },
        // six tabs: at large text sizes the labels would be cut to "Journe…"; the screens themselves still scale
        tabBarAllowFontScaling: false,
        sceneStyle: { backgroundColor: t.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: icon('home-outline', 'home'), tabBarBadge: recording ? '●' : undefined, tabBarBadgeStyle: { backgroundColor: 'transparent', color: t.record, fontSize: 14 } }} />
      <Tabs.Screen name="journeys" options={{ title: 'Journeys', tabBarIcon: icon('car-outline', 'car') }} />
      <Tabs.Screen name="feed" options={{ href: SHOW.community ? undefined : null, title: 'Feed', tabBarIcon: icon('images-outline', 'images') }} />
      <Tabs.Screen name="discoveries" options={{ title: 'Discover', tabBarIcon: icon('diamond-outline', 'diamond') }} />
      {/* My Pins is a first-class tab; the Passport opens from Journeys and Profile */}
      <Tabs.Screen name="boards" options={{ title: 'My Pins', tabBarIcon: icon('bookmarks-outline', 'bookmarks') }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: icon('person-circle-outline', 'person-circle') }} />
    </Tabs>
    {SHOW.live ? <LiveStrip /> : null}
    </View>
  );
}
