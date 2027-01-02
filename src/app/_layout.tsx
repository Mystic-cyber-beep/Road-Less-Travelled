import { LiveKeeper } from '../services/liveUi';
import { LETS_GO, NAVIGATION, PRACTICE_TRIAL, SHOW, WORK_FORMS } from '../config/release';
import { forSale } from '../services/wanderer';
import { BarlowCondensed_500Medium, BarlowCondensed_700Bold } from '@expo-google-fonts/barlow-condensed';
import { useFonts } from 'expo-font';
import { Ionicons } from '@expo/vector-icons';
import { Stack, router } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDriveNotificationTaps } from '../hooks/useDriveNotificationTaps';
import { useLiveTracking } from '../hooks/useLiveTracking';
import { NavSheetHost } from '../components/NavSheet';
import { PageInFront } from '../components/CloseWithPage';
import { PageBar } from '../components/PageBar';
import { Drop, MOVE } from '../components/motion';
import { useToastTop } from '../state/toastRoom';
import { ClosedSheetHost } from '../components/ClosedNote';
import { PinPickerHost } from '../components/PinButton';
import { bootstrap, retryBootstrap } from '../services/bootstrap';
import { note } from '../services/incidents';
import { TRACING, touchWait, trace, traceStalls } from '../services/trace';
import { keepPainted, useWantedFooter, useWantedStatusBar } from '../state/statusBar';
import { setSystemButtons } from '../../modules/rlt-bars';
import { useApp } from '../state/store';
import { usesWork } from '../core/purpose';
import { BIG_FONT, HAND_FONT, cardShadow, useTheme } from '../theme';

SplashScreen.preventAutoHideAsync().catch(() => {});
traceStalls();

export default function RootLayout() {
  const ready = useApp((s) => s.ready);
  const t = useTheme();
  const bar = useWantedStatusBar() ?? (t.dark ? 'light' : 'dark');
  // Display type for headings; text falls back to the system font if loading fails.
  // Older screens ask for Barlow_700Bold by name: they get the same big lettering as the rest.
  const big = require('../../assets/fonts/Overpass_900Black.ttf');
  useFonts({ [BIG_FONT]: big, Barlow_700Bold: big, [HAND_FONT]: require('../../assets/fonts/Caveat_700Bold.ttf'), BarlowCondensed_700Bold, BarlowCondensed_500Medium });
  useEffect(() => {
    // the phone's own opening picture never stays up for long: the opening screen takes over
    const id = setTimeout(() => SplashScreen.hideAsync().catch(() => {}), 2500);
    bootstrap().finally(() => {
      clearTimeout(id);
      SplashScreen.hideAsync().catch(() => {});
      // reported places: hidden from every suggestion, so load them early (small, local)
      (require('../services/placeReports') as typeof import('../services/placeReports')).loadReports().catch(() => {});
    });
  }, []);
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(t.bg).catch(() => {});
  }, [t.bg]);
  const darkButtons = (useWantedFooter() ?? (t.dark ? 'light' : 'dark')) === 'dark';
  useEffect(() => keepPainted(() => { StatusBar.setStyle(bar); setSystemButtons(darkButtons); }), [bar, darkButtons, ready]);
  useLiveTracking();
  useDriveNotificationTaps();

  if (!ready) return <Opening />;
  return (
    <SafeAreaProvider>
      <StatusBar style={bar} />
      <Touches><AppStack /></Touches>
      <ToastHost />
      <PageInFront />
      {SHOW.live ? <LiveKeeper /> : null}
      <PinPickerHost />
      <NavSheetHost />
      <ClosedSheetHost />
    </SafeAreaProvider>
  );
}

/** Walkthrough builds only: every touch the phone hands over, and whether it was taken back. Nothing in a real build. */
function Touches({ children }: { children: React.ReactNode }) {
  if (!TRACING) return <>{children}</>;
  const say = (what: string) => (e: any) => trace(what, { waited: touchWait(e), x: Math.round(e.nativeEvent?.pageX ?? -1), y: Math.round(e.nativeEvent?.pageY ?? -1) });
  return <View style={{ flex: 1 }} onTouchStart={say('touch')} onTouchEnd={say('touch-up')} onTouchCancel={say('touch-taken')}>{children}</View>;
}

/** Shown while the app opens; if that is slow or fails, says so and offers to try again. */
function Opening() {
  const t = useTheme();
  const boot = useApp((s) => s.boot);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setSlow(true), 5000);
    return () => clearTimeout(id);
  }, []);
  const safe = boot.deleting ? 'You asked for everything of yours to be deleted. That isn’t finished yet: it is done as soon as your saved data opens, before anything is shown or sent.'
    : 'Your journeys are safe on this phone. Please don’t uninstall the app or clear its data.';
  return <Recovery title={boot.error ? 'Couldn’t open your saved data' : slow ? 'Still opening…' : 'Opening Road Less Travelled'} busy={!boot.error}
    text={boot.error || slow ? safe : undefined}
    detail={boot.error || slow ? `While ${boot.phase}${boot.error ? ` · ${boot.error}` : ''}` : undefined}
    onRetry={boot.error ? () => { retryBootstrap(); } : undefined} color={t.text} muted={t.muted} bg={t.bg} button={t.primary} buttonText={t.primaryText} />;
}

function Recovery({ title, text, detail, busy, onRetry, color, muted, bg, button, buttonText }: {
  title: string; text?: string; detail?: string; busy?: boolean; onRetry?: () => void; color: string; muted: string; bg: string; button: string; buttonText: string;
}) {
  return (
    <View accessibilityLiveRegion="polite" style={{ flex: 1, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 16 }}>
      {busy ? <ActivityIndicator size="large" color={button} /> : null}
      <Text testID={onRetry ? 'problem-title' : undefined} accessibilityRole="header" style={{ color, fontSize: 20, fontWeight: '700', textAlign: 'center' }}>{title}</Text>
      {text ? <Text style={{ color, fontSize: 15, lineHeight: 22, textAlign: 'center' }}>{text}</Text> : null}
      {onRetry ? (
        <Pressable onPress={onRetry} accessibilityRole="button" accessibilityLabel="Try again" style={{ backgroundColor: button, borderRadius: 26, minHeight: 52, paddingHorizontal: 32, justifyContent: 'center' }}>
          <Text style={{ color: buttonText, fontSize: 17, fontWeight: '700' }}>Try again</Text>
        </Pressable>
      ) : null}
      {detail ? <Text testID={onRetry ? 'problem-detail' : undefined} style={{ color: muted, fontSize: 12, textAlign: 'center' }}>{detail}</Text> : null}
    </View>
  );
}

/** A screen that fails to draw shows this instead of nothing. Recording carries on underneath. */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  const t = useTheme();
  useEffect(() => { SplashScreen.hideAsync().catch(() => {}); note('screen-failed', { d: error?.name === 'TypeError' ? 'type error' : 'error' }); }, []);
  return <Recovery title="This screen had a problem" text="Your journeys are safe on this phone, and a trip being recorded carries on." detail={String(error?.message ?? error).slice(0, 160)}
    onRetry={() => { retry().catch(() => {}); }} color={t.text} muted={t.muted} bg={t.bg} button={t.primary} buttonText={t.primaryText} />;
}

/** How a map, a playback or the light-up arrives: it fades in. */
const ARRIVES = { animation: 'fade', animationDuration: MOVE.fade } as const;
/** Screens are drawn edge-to-edge: pad the bottom so nothing sits under the system buttons. */
function AppStack() {
  const t = useTheme(), work = useApp((s) => usesWork(s.purposePrefs));
  const insets = useSafeAreaInsets();
  const bar = useWantedStatusBar() ?? (t.dark ? 'light' : 'dark');
  const noPad = { contentStyle: { backgroundColor: t.bg } };
  return (
    <Stack
      screenOptions={{
        // every page you go into has the same top: components/PageBar.tsx
        header: ({ options, navigation }) => (
          <PageBar title={options.title ?? ''} right={options.headerRight?.({ canGoBack: navigation.canGoBack() })} bg={(options.headerStyle as { backgroundColor?: string } | undefined)?.backgroundColor} ink={options.headerTintColor as string | undefined}
            onBack={() => (navigation.canGoBack() ? navigation.goBack() : router.dismissTo('/'))} />
        ),
        // a page you go into comes in from the right on both phones; maps, playbacks and the light-up fade in (ARRIVES above). components/motion.tsx, plugins/withPageMoves.js
        ...(Platform.OS === 'android' ? { animation: 'ios_from_right' as const } : null),
        // an iPhone takes it from the screen that is showing
        ...(Platform.OS === 'ios' ? { statusBarStyle: bar } : null),
        // the trip player may turn sideways; Android would then let every other screen turn too
        ...(SHOW.trips && Platform.OS === 'android' ? { orientation: 'portrait' as const } : null),
        contentStyle: { backgroundColor: t.bg, paddingBottom: insets.bottom },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false, ...noPad }} />
      <Stack.Screen name="onboarding" options={{ headerShown: false, gestureEnabled: false, ...noPad }} />
      <Stack.Screen name="search" options={{ headerShown: false, presentation: 'modal', animation: 'fade_from_bottom' }} />
      <Stack.Screen name="journey/[id]" options={{ headerShown: false, ...noPad }} />
      <Stack.Screen name="walk/[id]" options={{ headerShown: false, ...ARRIVES, ...noPad }} />
      <Stack.Screen name="left-right/index" options={{ headerShown: false, ...ARRIVES, ...noPad }} />
      <Stack.Screen name="left-right/[id]" options={{ headerShown: false, ...noPad }} />
      <Stack.Screen name="circle" options={{ headerShown: false, ...ARRIVES, ...noPad }} />
      <Stack.Screen name="discovery/[id]" options={{ title: 'Discovery' }} />
      <Stack.Screen name="account" options={{ title: 'Account & backup' }} />
      <Stack.Screen name="family" options={{ title: 'Family' }} />
      <Stack.Screen name="offline" options={{ title: 'Offline maps' }} />
      <Stack.Screen name="tracking-help" options={{ title: 'Reliable recording' }} />
      <Stack.Screen name="privacy" options={{ title: 'Privacy & your data' }} />
      <Stack.Screen name="join" options={{ headerShown: false }} />
      <Stack.Screen name="track" options={{ headerShown: false, animation: 'none' }} />
      <Stack.Screen name="auto-recording" options={{ title: 'Automatic recording' }} />
      <Stack.Protected guard={forSale()}>
        <Stack.Screen name="wanderer" options={{ headerShown: false, ...noPad }} />
      </Stack.Protected>
      <Stack.Screen name="plan" options={{ headerShown: false, ...noPad }} />
      <Stack.Screen name="insights" options={{ title: 'Exploration insights' }} />
      <Stack.Screen name="life" options={SHOW.today ? { headerShown: false, ...noPad } : { title: 'My life mapped' }} />
      <Stack.Screen name="purposes" options={{ title: 'Trip purposes' }} />
      <Stack.Screen name="memories" options={{ headerShown: false, ...noPad }} />
      <Stack.Screen name="stats" options={{ headerShown: false, ...noPad }} />
      <Stack.Screen name="add-link" options={{ title: 'Add from a link' }} />
      <Stack.Screen name="adventures" options={{ headerShown: false, ...noPad }} />
      <Stack.Screen name="challenge-new" options={{ title: 'New adventure' }} />
      <Stack.Screen name="gem-nearby" options={{ title: 'Another area, or a 4WD' }} />
      <Stack.Screen name="closer" options={{ headerShown: false, ...ARRIVES, ...noPad }} />
      <Stack.Screen name="somewhere" options={{ headerShown: false, ...noPad }} />
      <Stack.Screen name="find" options={{ headerShown: false, ...noPad }} />
      <Stack.Screen name="how-long" options={{ headerShown: false, ...noPad }} />
      <Stack.Screen name="new-street" options={{ headerShown: false, ...ARRIVES, ...noPad }} />
      <Stack.Screen name="unlit" options={{ headerShown: false, ...ARRIVES, ...noPad }} />
      <Stack.Screen name="lit/[id]" options={{ headerShown: false, ...ARRIVES, ...noPad }} />
      <Stack.Screen name="scenic-drives" options={{ headerShown: false, ...noPad }} />
      <Stack.Protected guard={SHOW.drives}>
        <Stack.Screen name="cool-drives" options={{ headerShown: false, ...noPad }} />
        <Stack.Screen name="cool-drive" options={{ headerShown: false, ...noPad }} />
        <Stack.Screen name="share-drive" options={{ headerShown: false, ...noPad }} />
      </Stack.Protected>
      <Stack.Screen name="place-reports" options={{ title: 'Reported places' }} />
      <Stack.Screen name="place-photos" options={{ title: 'Photos' }} />
      <Stack.Screen name="outing" options={{ headerShown: false, ...noPad }} />
      <Stack.Screen name="catalogue" options={{ title: 'Every place we know' }} />
      <Stack.Screen name="recap" options={{ headerShown: false, ...ARRIVES, ...noPad }} />
      <Stack.Screen name="rlt/join" options={{ headerShown: false }} />
      <Stack.Screen name="rlt/drive" options={{ headerShown: false }} />
      <Stack.Screen name="settings/[page]" options={{ headerShown: false, ...noPad }} />
      <Stack.Screen name="picture" options={{ title: 'Your picture' }} />
      <Stack.Screen name="map-look" options={{ title: 'Map appearance' }} />
      <Stack.Screen name="rlt/auth" options={{ title: 'Road Less Travelled' }} />
      <Stack.Screen name="pins/index" options={{ headerShown: false, ...noPad }} />
      <Stack.Screen name="pins/[id]" options={{ headerShown: false, ...noPad }} />
      <Stack.Screen name="pins/plan" options={{ headerShown: false, ...noPad }} />
      {/* unfinished or on-phone-only parts: in a store build these screens don't exist, even by link (config/release.ts) */}
      <Stack.Protected guard={SHOW.community}>
        <Stack.Screen name="gems" options={{ title: 'Hidden Gems' }} />
        <Stack.Screen name="gem-submit" options={{ title: 'Suggest a Hidden Gem' }} />
        <Stack.Screen name="photo-add" options={{ title: 'Add your photo' }} />
        <Stack.Screen name="post-new" options={{ headerShown: false, ...noPad }} />
        <Stack.Screen name="post-tips" />
        <Stack.Screen name="route/[id]" options={{ title: 'Shared adventure' }} />
        <Stack.Screen name="route-draft" options={{ title: 'Create shareable adventure' }} />
        <Stack.Screen name="pins/shared" options={{ title: 'Shared boards (test)' }} />
      </Stack.Protected>
      <Stack.Protected guard={SHOW.live}>
        <Stack.Screen name="live/index" options={{ title: 'My people' }} />
        <Stack.Screen name="live/new" options={{ title: 'Share live' }} />
        <Stack.Screen name="live/join" options={{ title: 'Invitation' }} />
        <Stack.Screen name="live/come" options={{ ...noPad, headerShown: false }} />
        <Stack.Screen name="live/[id]" options={{ title: 'Share live' }} />
        <Stack.Screen name="rlt/live" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={SHOW.trips}>
        <Stack.Screen name="trip/index" options={{ title: 'My Trips' }} />
        <Stack.Screen name="trip/[id]" options={{ title: 'Trip' }} />
        <Stack.Screen name="trip/new" options={{ title: 'Plan a trip' }} />
        <Stack.Screen name="trip/board" options={{ headerShown: false, ...noPad }} />
        <Stack.Screen name="trip/stay" options={{ title: 'Somewhere to stay' }} />
        <Stack.Screen name="trip/way" options={{ title: 'The whole way' }} />
        <Stack.Screen name="trip/leg" options={{ title: 'A leg of your trip' }} />
        <Stack.Screen name="trip/stop" options={{ title: 'Stop' }} />
        <Stack.Screen name="trip/film" options={{ title: 'Save as a video' }} />
        <Stack.Screen name="trip/part" options={{ title: 'Part of a journey' }} />
        <Stack.Screen name="trip/play" options={{ headerShown: false, ...ARRIVES, ...noPad }} />
      </Stack.Protected>
      <Stack.Protected guard={LETS_GO}>
        <Stack.Screen name="lets-go" options={{ title: 'Let’s go.' }} />
      </Stack.Protected>
      <Stack.Protected guard={SHOW.postcards}>
        <Stack.Screen name="postcard" options={{ headerShown: false, ...noPad }} />
      </Stack.Protected>
      <Stack.Protected guard={SHOW.workReport}><Stack.Protected guard={work}>
        <Stack.Screen name="work-report/index" options={{ title: 'Work report' }} />
        <Stack.Screen name="work-report/mark" options={{ title: 'Which were work?' }} />
        <Stack.Screen name="work-report/trip" options={{ title: 'This trip' }} />
        <Stack.Screen name="work-report/private" options={{ title: 'What was private?' }} />
        <Stack.Screen name="work-report/hours" options={{ title: 'My hours' }} />
        <Stack.Screen name="work-report/client" options={{ title: 'Client time' }} />
        <Stack.Screen name="work-report/drives" options={{ title: 'My driving' }} />
        <Stack.Screen name="work-report/email" options={{ title: 'Email it' }} />
        <Stack.Screen name="work-report/calendar" options={{ title: 'My calendar' }} />
        <Stack.Screen name="work-report/setup" options={{ title: 'What it shows' }} />
        <Stack.Screen name="work-report/check" options={{ title: 'Check and share' }} />
        <Stack.Protected guard={WORK_FORMS}>
          <Stack.Screen name="work-report/forms" options={{ title: 'Work hours forms' }} />
          <Stack.Screen name="work-report/form-setup" options={{ title: 'Set up a form' }} />
          <Stack.Screen name="work-report/form" options={{ title: 'Work hours' }} />
        </Stack.Protected>
      </Stack.Protected></Stack.Protected>
      <Stack.Protected guard={NAVIGATION}>
        <Stack.Screen name="nav/preview" options={{ headerShown: false, ...ARRIVES, ...noPad }} />
        <Stack.Screen name="nav/voice" options={{ title: 'Voice for directions' }} />
        <Stack.Screen name="nav/guide" options={{ headerShown: false, gestureEnabled: false, ...ARRIVES, ...noPad }} />
      </Stack.Protected>
      <Stack.Protected guard={SHOW.testTools}>
        <Stack.Screen name="brand" options={{ title: 'Brand' }} />
        <Stack.Screen name="spotlight-admin" />
        <Stack.Screen name="social-admin" />
      </Stack.Protected>
      <Stack.Protected guard={SHOW.testTools || PRACTICE_TRIAL}>
        <Stack.Screen name="test-server" />
      </Stack.Protected>
    </Stack>
  );
}

function ToastHost() {
  const said = useApp((s) => s.toast);
  const t = useTheme();
  const insets = useSafeAreaInsets(), top = useToastTop();
  return (
    <Drop what={said} style={{ position: 'absolute', top: insets.top + top, left: 16, right: 16, alignItems: 'center' }}>{(toast) => (
      <View style={[{ backgroundColor: t.text, borderRadius: 18, paddingHorizontal: 18, paddingVertical: 12, flexDirection: 'row', gap: 10, alignItems: 'center', maxWidth: 420 }, cardShadow(t)]}>
        {toast.icon ? <Ionicons name={toast.icon as any} size={20} color={t.bg} /> : null}
        <Text style={{ color: t.bg, fontWeight: '600', fontSize: 15, flexShrink: 1 }}>{toast.text}</Text>
      </View>
    )}</Drop>
  );
}
