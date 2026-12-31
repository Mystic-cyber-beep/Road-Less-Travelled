import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect } from 'react';
import { ActivityIndicator, Alert, View } from 'react-native';
import { pauseAutoTrack, resumeAutoTrack } from '../services/autoTrack';
import { processJourney } from '../services/processing';
import { finishJourney, finishedWithDrive, startJourney } from '../services/tracking';
import { store, toast } from '../state/store';
import { useTheme } from '../theme';

/**
 * Quick actions from the home-screen widgets and the "Are you driving?" notification:
 * roadlesstravelled://track?action=start | stop | pause | resume
 * (Starting GPS recording needs the app in front, so the widgets open the app for a moment.)
 */
export default function TrackAction() {
  const t = useTheme();
  const { action } = useLocalSearchParams<{ action?: string }>();
  useEffect(() => {
    const s = store.get();
    // straight to the app: the action runs behind it, so a slow phone service can't leave this
    // empty screen up (the recording card shows what is happening)
    router.dismissTo(s.onboarded ? '/' : '/onboarding');
    if (s.onboarded) run(action).catch(() => Alert.alert('That didn’t work', action === 'stop' ? 'Your trip is still recording and nothing is lost. Press Finish on the map to try again.' : 'Please try again.'));
  }, [action]);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: t.bg }}>
      <ActivityIndicator color={t.primary} />
    </View>
  );
}

async function run(action: string | undefined) {
  if (action === 'start') {
    const r = await startJourney(store.get().settings.defaultRole);
    if (r.ok) toast('Recording. You can lock your phone now.', 'radio-button-on');
    else Alert.alert('Can’t start recording', r.reason ?? 'Unknown problem');
  } else if (action === 'stop') {
    const id = await finishJourney();
    if (id) {
      const two = finishedWithDrive(id);
      toast(two ? 'Two trips saved: your drive to where you parked, and your walk from there.' : 'Journey saved', 'checkmark-circle');
      processJourney(id, { quiet: two }).catch(() => toast('Journey saved — roads will be coloured when you’re online.', 'time'));
    }
  } else if (action === 'pause') {
    await pauseAutoTrack('hour');
    toast('Automatic recording paused for an hour', 'pause');
  } else if (action === 'resume') {
    await resumeAutoTrack();
    toast('Automatic recording is back on', 'play');
  }
}
