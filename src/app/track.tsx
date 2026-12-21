import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect } from 'react';
import { ActivityIndicator, Alert, View } from 'react-native';
import { pauseAutoTrack, resumeAutoTrack } from '../services/autoTrack';
import { processJourney } from '../services/processing';
import { finishJourney, startJourney } from '../services/tracking';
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
    (async () => {
      const s = store.get();
      if (!s.onboarded) return router.replace('/onboarding');
      try {
        if (action === 'start') {
          const r = await startJourney(s.settings.defaultRole);
          if (r.ok) toast('Recording. You can lock your phone now.', 'radio-button-on');
          else Alert.alert('Can’t start recording', r.reason ?? 'Unknown problem');
        } else if (action === 'stop') {
          const id = await finishJourney();
          if (id) {
            toast('Journey saved', 'checkmark-circle');
            processJourney(id).catch(() => toast('Journey saved — roads will be coloured when you’re online.', 'time'));
          }
        } else if (action === 'pause') {
          await pauseAutoTrack('hour');
          toast('Automatic recording paused for an hour', 'pause');
        } else if (action === 'resume') {
          await resumeAutoTrack();
          toast('Automatic recording is back on', 'play');
        }
      } finally {
        router.replace('/');
      }
    })();
  }, [action]);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: t.bg }}>
      <ActivityIndicator color={t.primary} />
    </View>
  );
}
