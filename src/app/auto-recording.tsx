import { router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Platform, ScrollView, View } from 'react-native';
import { Button, Card, Chip, Divider, Row, Section, T, ToggleRow } from '../components/ui';
import { autoTrackLabel, disableAutoTrack, enableAutoTrack, isAutoActive, pauseAutoTrack, resumeAutoTrack } from '../services/autoTrack';
import { savePrefs } from '../services/bootstrap';
import { openBatterySettings } from '../services/tracking';
import { useApp } from '../state/store';
import { useTheme } from '../theme';

/** Settings for automatic journey recording, including the privacy pause. */
export default function AutoRecording() {
  const t = useTheme();
  const auto = useApp((s) => s.autoTrack);
  const settings = useApp((s) => s.settings);
  const [busy, setBusy] = useState(false);
  const active = isAutoActive(auto);

  const toggle = async (on: boolean) => {
    setBusy(true);
    try {
      if (on) {
        const r = await enableAutoTrack();
        if (!r.ok) Alert.alert('Automatic recording', r.reason ?? 'Something went wrong.', [{ text: 'Help', onPress: () => router.push('/tracking-help') }, { text: 'OK' }]);
      } else await disableAutoTrack();
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={{ backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 4 }}>
      <T color={t.muted}>
        Record drives without opening the app or pressing Start. Your journeys, new roads and the family map update by themselves.
      </T>

      <Section title="Automatic recording">
        <Card style={{ paddingVertical: 4 }}>
          <ToggleRow icon="car-sport" title="Record my drives automatically" subtitle={autoTrackLabel(auto)} value={auto.enabled} onChange={(v) => !busy && toggle(v)} />
          {auto.enabled ? (
            <>
              <Divider />
              <View style={{ paddingVertical: 12, gap: 10 }}>
                <T style={{ fontWeight: '600' }}>Privacy pause</T>
                <T variant="small">Nothing is recorded while paused. A drive being recorded automatically is deleted.</T>
                {active ? (
                  <Row gap={8} style={{ flexWrap: 'wrap' }}>
                    <Button title="Pause for 1 hour" icon="pause" kind="secondary" size="sm" onPress={() => pauseAutoTrack('hour')} />
                    <Button title="Until tomorrow" icon="moon" kind="secondary" size="sm" onPress={() => pauseAutoTrack('tomorrow')} />
                  </Row>
                ) : (
                  <Button title="Resume now" icon="play" size="sm" onPress={() => resumeAutoTrack()} />
                )}
              </View>
              <Divider />
              <View style={{ paddingVertical: 12, gap: 8 }}>
                <T style={{ fontWeight: '600' }}>Record automatic drives as</T>
                <Row gap={8}>
                  {(['driver', 'passenger'] as const).map((r) => (
                    <Chip key={r} label={r === 'driver' ? 'Driver' : 'Passenger'} selected={settings.defaultRole === r} onPress={() => savePrefs({ settings: { ...settings, defaultRole: r } })} />
                  ))}
                </Row>
              </View>
            </>
          ) : null}
        </Card>
      </Section>

      <Section title="How it works">
        <Card style={{ gap: 10 }}>
          <T>• While you’re not driving, no GPS is used. The phone’s own low-power location system notices when you leave the place you stopped.</T>
          <T>• Then the app checks for a few minutes. Driving speeds become a journey; a walk or bike ride is deleted straight away and never saved.</T>
          <T>• The journey ends by itself after you’ve been parked for 5 minutes. Stops at traffic lights or in queues don’t end it.</T>
          <T>• No reception? Everything is recorded on the phone, and roads are coloured and backed up once you’re online.</T>
          <T variant="small" color={t.muted}>
            The first few hundred metres of a drive can be missed while the phone notices you’ve left. Fast trains or e-bikes may occasionally be recorded: just delete them in Journeys.
          </T>
        </Card>
      </Section>

      <Section title={Platform.OS === 'ios' ? 'On iPhone' : 'On Android'}>
        <Card style={{ gap: 10 }}>
          {Platform.OS === 'ios' ? (
            <>
              <T>Location must be set to <T style={{ fontWeight: '700' }}>Always</T> with <T style={{ fontWeight: '700' }}>Precise Location</T> on (Settings → Road Less Travelled → Location).</T>
              <T>Keep Background App Refresh on for Road Less Travelled. If you swipe the app away, iPhone still wakes it when you set off.</T>
            </>
          ) : (
            <>
              <T>Location must be set to <T style={{ fontWeight: '700' }}>Allow all the time</T>.</T>
              <T>Samsung phones: set battery use for Road Less Travelled to <T style={{ fontWeight: '700' }}>Unrestricted</T> so it isn’t put to sleep.</T>
              <T>If Android won’t let recording start in the background, you’ll get an “Are you driving?” notification: one tap starts recording.</T>
              <Button title="Battery settings" icon="battery-charging" kind="secondary" size="sm" onPress={openBatterySettings} />
            </>
          )}
        </Card>
      </Section>
    </ScrollView>
  );
}
