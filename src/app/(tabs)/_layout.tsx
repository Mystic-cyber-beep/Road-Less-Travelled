import { Ionicons } from '@expo/vector-icons';
import { Redirect, Tabs } from 'expo-router';
import React from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../../state/store';
import { useTheme } from '../../theme';

/** Height of the tab buttons themselves, above the system navigation bar. */
const TAB_CONTENT = 64;

export default function TabsLayout() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const onboarded = useApp((s) => s.onboarded);
  const recording = useApp((s) => s.recording);
  if (!onboarded) return <Redirect href="/onboarding" />;

  const icon = (name: keyof typeof Ionicons.glyphMap, active: keyof typeof Ionicons.glyphMap) =>
    ({ color, focused }: { color: any; focused: boolean }) => <Ionicons name={focused ? active : name} size={26} color={color} />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: t.primary,
        tabBarInactiveTintColor: t.tabInactive,
        // The height must include the system navigation bar (Samsung's buttons or gesture
        // bar): a fixed height here would squash the tabs underneath those buttons, where
        // Android takes the touches. The tab bar adds the inset as bottom padding itself.
        tabBarStyle: { backgroundColor: t.card, borderTopColor: t.border, borderTopWidth: 1, height: TAB_CONTENT + insets.bottom, paddingTop: 6 },
        tabBarItemStyle: { paddingBottom: 6 },
        tabBarLabelStyle: { fontSize: 12.5, fontWeight: '700' },
        // six tabs: at large text sizes the labels would be cut to "Journe…"; the screens themselves still scale
        tabBarAllowFontScaling: false,
        sceneStyle: { backgroundColor: t.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: icon('home-outline', 'home'), tabBarBadge: recording ? '●' : undefined, tabBarBadgeStyle: { backgroundColor: 'transparent', color: t.record, fontSize: 14 } }} />
      <Tabs.Screen name="journeys" options={{ title: 'Journeys', tabBarIcon: icon('car-outline', 'car') }} />
      <Tabs.Screen name="feed" options={{ title: 'Feed', tabBarIcon: icon('images-outline', 'images') }} />
      <Tabs.Screen name="discoveries" options={{ title: 'Discover', tabBarIcon: icon('diamond-outline', 'diamond') }} />
      {/* My Pins is a first-class tab; the Passport opens from Journeys and Profile */}
      <Tabs.Screen name="boards" options={{ title: 'My Pins', tabBarIcon: icon('bookmarks-outline', 'bookmarks') }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: icon('person-circle-outline', 'person-circle') }} />
    </Tabs>
  );
}
