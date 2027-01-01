import { Ionicons } from '@expo/vector-icons';
import { router, usePathname } from 'expo-router';
import React, { useEffect } from 'react';
import { AppState, Platform, Pressable, View, ViewStyle } from 'react-native';
import { whyWords } from '../core/missed';
import { isAutoActive } from '../services/autoTrack';
import { lookAtRecording, putAway, useRecordingNote } from '../services/recordingNote';
import { openLocationSettings } from '../services/tracking';
import { useApp } from '../state/store';
import { cardShadow, deviceLocale, useTheme } from '../theme';
import { T } from './ui';

const time = (t: number, day: boolean) => new Date(t).toLocaleString(deviceLocale(), { ...(day ? { weekday: 'long' as const } : {}), hour: 'numeric', minute: '2-digit' });

/** The map, over the trip's own card, once they have driven on with the trip paused: too big to miss at a glance. Pressing it is Resume. */
export function PausedLine({ onResume }: { onResume: () => void }) {
  const t = useTheme(), { driving } = useRecordingNote(), rec = useApp((s) => s.recording), walk = rec?.activity === 'walk';
  if (!driving || rec?.state !== 'paused') return null;
  // a paused walk isn't carried on by car: it is finished, with the button below
  const words = walk ? 'Your walk is paused, so this drive isn’t being recorded.' : 'Your trip is paused. Tap to carry on.';
  return (
    <Pressable testID="trip-paused" disabled={walk} onPress={onResume} accessibilityRole={walk ? 'text' : 'button'} accessibilityLiveRegion="polite" accessibilityLabel={words}
      style={{ marginHorizontal: 12, minHeight: 72, borderRadius: 18, paddingHorizontal: 18, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: '#B3261E', ...cardShadow(t) }}>
      <Ionicons name={walk ? 'pause-circle' : 'play-circle'} size={40} color="#FFFFFF" />
      <T variant="h2" cap={1.4} style={{ flex: 1, fontSize: 24, lineHeight: 30, color: '#FFFFFF' }}>{words}</T>
    </Pressable>
  );
}

/** One line while the phone's Location is off and trips should record, or else a card about a drive that wasn't recorded. Usually nothing. */
export function RecordingNote({ style }: { style?: ViewStyle }) {
  const t = useTheme(), { off, missed } = useRecordingNote(), here = usePathname() === '/';
  const auto = useApp((s) => s.autoTrack), recording = useApp((s) => s.recording?.state === 'recording');
  useEffect(() => {
    if (!here) return;
    const look = () => { lookAtRecording().catch(() => {}); };
    look();
    const a = AppState.addEventListener('change', (s) => { if (s === 'active') look(); });
    // turned on from the panel that slides down over the app, which Android doesn't count as leaving it
    const f = Platform.OS === 'android' ? AppState.addEventListener('focus', look) : null;
    return () => { a.remove(); f?.remove(); };
  }, [here]);
  const box = { borderRadius: 16, backgroundColor: t.card, ...cardShadow(t), ...style };
  if (off && (recording || isAutoActive(auto))) {
    const what = recording ? 'this trip isn’t being recorded' : !auto.walks ? 'drives can’t be recorded' : auto.enabled ? 'drives and walks can’t be recorded' : 'walks can’t be recorded';
    return (
      <Pressable testID="location-off" onPress={() => { openLocationSettings().catch(() => {}); }} accessibilityRole="button" accessibilityLabel={`Location is off, so ${what}. Turn it on`}
        style={{ ...box, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingHorizontal: 14, paddingVertical: 8 }}>
        <Ionicons name="location" size={22} color={t.danger} />
        <T variant="small" cap={1.4} style={{ flex: 1, fontWeight: '700' }}>{`Location is off, so ${what}. Turn it on`}</T>
        <Ionicons name="chevron-forward" size={20} color={t.muted} />
      </Pressable>
    );
  }
  if (!missed || recording) return null;
  return (
    <View testID="missed-drive" style={{ ...box, flexDirection: 'row', alignItems: 'flex-start', paddingLeft: 14, paddingVertical: 10, gap: 10 }}>
      <Ionicons name="alert-circle" size={24} color={t.accent} style={{ marginTop: 2 }} />
      <Pressable style={{ flex: 1, gap: 2 }} accessibilityRole="button" accessibilityHint="Opens automatic recording" onPress={() => router.push('/auto-recording')}>
        <T cap={1.4} style={{ fontWeight: '800' }}>A drive wasn’t recorded</T>
        <T variant="small" cap={1.4}>{`Your phone noticed one on ${time(missed.from, true)}, until ${time(missed.to, false)}. ${whyWords(missed)}`}</T>
      </Pressable>
      <Pressable testID="missed-drive-close" onPress={() => { putAway().catch(() => {}); }} accessibilityRole="button" accessibilityLabel="Put this away" style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="close" size={24} color={t.text} />
      </Pressable>
    </View>
  );
}
