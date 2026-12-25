import { Barlow_700Bold } from '@expo-google-fonts/barlow';
import { BarlowCondensed_500Medium, BarlowCondensed_700Bold } from '@expo-google-fonts/barlow-condensed';
import { useFonts } from 'expo-font';
import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import React, { useEffect } from 'react';
import { Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDriveNotificationTaps } from '../hooks/useDriveNotificationTaps';
import { useLiveTracking } from '../hooks/useLiveTracking';
import { PinPickerHost } from '../components/PinButton';
import { bootstrap } from '../services/bootstrap';
import { useApp } from '../state/store';
import { cardShadow, useTheme } from '../theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const ready = useApp((s) => s.ready);
  const t = useTheme();
  // Display type for headings; text falls back to the system font if loading fails.
  useFonts({ Barlow_700Bold, BarlowCondensed_700Bold, BarlowCondensed_500Medium });
  useEffect(() => {
    bootstrap().finally(() => {
      SplashScreen.hideAsync().catch(() => {});
      // reported places: hidden from every suggestion, so load them early (small, local)
      (require('../services/placeReports') as typeof import('../services/placeReports')).loadReports().catch(() => {});
    });
  }, []);
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(t.bg).catch(() => {});
  }, [t.bg]);
  useLiveTracking();
  useDriveNotificationTaps();

  if (!ready) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  return (
    <SafeAreaProvider>
      <StatusBar style={t.dark ? 'light' : 'dark'} />
      <AppStack />
      <ToastHost />
      <PinPickerHost />
    </SafeAreaProvider>
  );
}

/** Screens are drawn edge-to-edge: pad the bottom so nothing sits under the system buttons. */
function AppStack() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const noPad = { contentStyle: { backgroundColor: t.bg } };
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: t.bg },
        headerTintColor: t.text,
        headerTitleStyle: { fontFamily: 'Barlow_700Bold', fontSize: 19 },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: t.bg, paddingBottom: insets.bottom },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false, ...noPad }} />
      <Stack.Screen name="onboarding" options={{ headerShown: false, gestureEnabled: false, ...noPad }} />
      <Stack.Screen name="search" options={{ headerShown: false, presentation: 'modal', animation: 'fade_from_bottom' }} />
      <Stack.Screen name="journey/[id]" options={{ title: 'Journey' }} />
      <Stack.Screen name="route/[id]" options={{ title: 'Shared adventure' }} />
      <Stack.Screen name="route-draft" options={{ title: 'Create shareable adventure' }} />
      <Stack.Screen name="discovery/[id]" options={{ title: 'Discovery' }} />
      <Stack.Screen name="account" options={{ title: 'Account & backup' }} />
      <Stack.Screen name="family" options={{ title: 'Family' }} />
      <Stack.Screen name="offline" options={{ title: 'Offline maps' }} />
      <Stack.Screen name="tracking-help" options={{ title: 'Reliable recording' }} />
      <Stack.Screen name="brand" options={{ title: 'Brand' }} />
      <Stack.Screen name="privacy" options={{ title: 'Privacy & your data' }} />
      <Stack.Screen name="join" options={{ headerShown: false }} />
      <Stack.Screen name="track" options={{ headerShown: false, animation: 'none' }} />
      <Stack.Screen name="auto-recording" options={{ title: 'Automatic recording' }} />
      <Stack.Screen name="wanderer" options={{ headerShown: false, ...noPad }} />
      <Stack.Screen name="plan" options={{ title: 'Adventure Planner' }} />
      <Stack.Screen name="insights" options={{ title: 'Exploration insights' }} />
      <Stack.Screen name="life" options={{ title: 'My life mapped' }} />
      <Stack.Screen name="purposes" options={{ title: 'Trip purposes' }} />
      <Stack.Screen name="memories" options={{ headerShown: false, ...noPad }} />
      <Stack.Screen name="stats" options={{ headerShown: false, ...noPad }} />
      <Stack.Screen name="add-link" options={{ title: 'Add from a link' }} />
      <Stack.Screen name="adventures" options={{ headerShown: false, ...noPad }} />
      <Stack.Screen name="challenge-new" options={{ title: 'New adventure' }} />
      <Stack.Screen name="gems" options={{ title: 'Hidden Gems' }} />
      <Stack.Screen name="gem-nearby" options={{ title: 'Hidden gem nearby' }} />
      <Stack.Screen name="scenic-drives" options={{ title: 'Scenic drives' }} />
      <Stack.Screen name="place-reports" options={{ title: 'Reported places' }} />
      <Stack.Screen name="gem-submit" options={{ title: 'Suggest a Hidden Gem' }} />
      <Stack.Screen name="place-photos" options={{ title: 'Photos' }} />
      <Stack.Screen name="photo-add" options={{ title: 'Add your photo' }} />
      <Stack.Screen name="outing" options={{ title: 'Your outing' }} />
      <Stack.Screen name="post-new" options={{ title: 'Create a post' }} />
      <Stack.Screen name="catalogue" options={{ title: 'Discovery catalogue' }} />
      <Stack.Screen name="recap" options={{ headerShown: false, animation: 'fade', ...noPad }} />
      <Stack.Screen name="rlt/join" options={{ headerShown: false }} />
      <Stack.Screen name="rlt/auth" options={{ title: 'Road Less Travelled' }} />
      <Stack.Screen name="pins/index" options={{ title: 'My Pins' }} />
      <Stack.Screen name="pins/[id]" options={{ title: '' }} />
      <Stack.Screen name="pins/plan" options={{ title: 'Plan from this board' }} />
      <Stack.Screen name="pins/shared" options={{ title: 'Shared boards (test)' }} />
    </Stack>
  );
}

function ToastHost() {
  const toast = useApp((s) => s.toast);
  const t = useTheme();
  const insets = useSafeAreaInsets();
  if (!toast) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: insets.top + 70, left: 16, right: 16, alignItems: 'center' }}>
      <View style={[{ backgroundColor: t.text, borderRadius: 18, paddingHorizontal: 18, paddingVertical: 12, flexDirection: 'row', gap: 10, alignItems: 'center', maxWidth: 420 }, cardShadow(t)]}>
        {toast.icon ? <Ionicons name={toast.icon as any} size={20} color={t.bg} /> : null}
        <Text style={{ color: t.bg, fontWeight: '600', fontSize: 15, flexShrink: 1 }}>{toast.text}</Text>
      </View>
    </View>
  );
}
