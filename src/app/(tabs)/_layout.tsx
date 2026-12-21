import { Ionicons } from '@expo/vector-icons';
import { Redirect, Tabs } from 'expo-router';
import React from 'react';
import { useApp } from '../../state/store';
import { useTheme } from '../../theme';

export default function TabsLayout() {
  const t = useTheme();
  const onboarded = useApp((s) => s.onboarded);
  const recording = useApp((s) => s.recording);
  if (!onboarded) return <Redirect href="/onboarding" />;

  const icon = (name: keyof typeof Ionicons.glyphMap, active: keyof typeof Ionicons.glyphMap) =>
    ({ color, focused }: { color: any; focused: boolean }) => <Ionicons name={focused ? active : name} size={24} color={color} />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: t.primary,
        tabBarInactiveTintColor: t.muted,
        tabBarStyle: { backgroundColor: t.card, borderTopColor: t.border, height: 64, paddingTop: 6 },
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600', marginBottom: 4 },
        sceneStyle: { backgroundColor: t.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Explore', tabBarIcon: icon('map-outline', 'map'), tabBarBadge: recording ? '●' : undefined, tabBarBadgeStyle: { backgroundColor: 'transparent', color: t.record, fontSize: 14 } }} />
      <Tabs.Screen name="journeys" options={{ title: 'Journeys', tabBarIcon: icon('car-outline', 'car') }} />
      <Tabs.Screen name="discoveries" options={{ title: 'Discoveries', tabBarIcon: icon('diamond-outline', 'diamond') }} />
      <Tabs.Screen name="stats" options={{ title: 'Statistics', tabBarIcon: icon('stats-chart-outline', 'stats-chart') }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: icon('person-circle-outline', 'person-circle') }} />
    </Tabs>
  );
}
