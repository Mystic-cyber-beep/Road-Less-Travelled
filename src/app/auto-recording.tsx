import { router } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Alert, Linking, Platform, Pressable, ScrollView, Share, View } from 'react-native';
import { Button, Card, Chip, Divider, Row, Section, T, ToggleRow } from '../components/ui';
import { AUTO_EVENT_TEXT, AutoEvent, AutoLogEntry, armNow, autoLog, autoReadiness, autoTrackLabel, disableAutoTrack, enableAutoTrack, isAutoActive, pauseAutoTrack, resumeAutoTrack } from '../services/autoTrack';
import { savePrefs } from '../services/bootstrap';
import { appBuildLabel } from '../services/buildInfo';
import { openBatterySettings, requestTrackingPermissions } from '../services/tracking';
import { useApp } from '../state/store';
import { deviceLocale, useTheme } from '../theme';

/** Settings for automatic journey recording, including the privacy pause. */
export default function AutoRecording() {
  const t = useTheme();
  const auto = useApp((s) => s.autoTrack);
  const settings = useApp((s) => s.settings);
  const [busy, setBusy] = useState(false);
  const active = isAutoActive(auto);

  const toggle = async (on: boolean, which: 'drives' | 'walks' = 'drives') => {
    setBusy(true);
    try {
      if (on) {
        const r = await enableAutoTrack(which);
        if (!r.ok) Alert.alert('Automatic recording', r.reason ?? 'Something went wrong.', [{ text: 'Help', onPress: () => router.push('/tracking-help') }, { text: 'OK' }]);
      } else await disableAutoTrack(which);
    } finally {
      setBusy(false);
    }
  };
  const on = auto.enabled || !!auto.walks;

  return (
    <ScrollView style={{ backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 4 }}>
      <T color={t.muted}>
        Record drives without opening the app or pressing Start. Your journeys, new roads and the family map update by themselves.
      </T>

      <Section title="Automatic recording">
        <Card style={{ paddingVertical: 4 }}>
          <ToggleRow icon="car-sport" title="Record my drives automatically" subtitle={autoTrackLabel(auto)} value={auto.enabled} onChange={(v) => !busy && toggle(v)} />
          <Divider />
          <ToggleRow icon="walk" title="Record my walks automatically" subtitle={auto.walks ? 'Walks of 10 minutes or more are kept as walks' : 'Off: walks are only recorded when you press Start'} value={!!auto.walks} onChange={(v) => !busy && toggle(v, 'walks')} />
          {on ? (
            <>
              <Divider />
              <View style={{ paddingVertical: 12, gap: 10 }}>
                <T style={{ fontWeight: '600' }}>Privacy pause</T>
                <T variant="small">Nothing is recorded while paused. A drive or walk being recorded automatically is deleted.</T>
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

      <Readiness />

      <Section title="How it works">
        <Card style={{ gap: 10 }}>
          <T>• While you’re not driving, no GPS is used. The phone’s own low-power location system notices when you leave the place you stopped.</T>
          <T>• Then the app checks for a few minutes. Driving speeds become a journey. A walk is deleted straight away and never saved, unless you’ve turned on automatic walks: then a steady walk of 10 minutes or more is kept as a walk (pottering around the garden or the shops isn’t). Bike rides aren’t recorded.</T>
          <T>• Walks never colour roads or count as driving, and getting into a car ends a walk so nothing is counted twice.</T>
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
              <T>On Android a quiet “Ready for your next drive” notification stays while automatic recording is on. Android requires it: it’s what lets recording start by itself without you touching the phone. Until you move it uses low-power location (Wi-Fi and mobile network), not GPS.</T>
              <T>After restarting your phone, open the app once so it can start watching again.</T>
              <Button title="Battery settings" icon="battery-charging" kind="secondary" size="sm" onPress={openBatterySettings} />
            </>
          )}
        </Card>
      </Section>
    </ScrollView>
  );
}

type Item = Awaited<ReturnType<typeof autoReadiness>>[number];

/** Is the next drive going to be recorded? And what happened recently? */
function Readiness() {
  const t = useTheme();
  const auto = useApp((s) => s.autoTrack);
  const rec = useApp((s) => s.recording);
  const [items, setItems] = useState<Item[]>([]);
  const [log, setLog] = useState<AutoLogEntry[]>([]);
  const load = useCallback(() => {
    autoReadiness().then(setItems).catch(() => {});
    autoLog().then((l) => setLog([...l].reverse().slice(0, 8))).catch(() => {});
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load, auto, rec]));
  if (!auto.enabled && !auto.walks) return null;
  const blocking = items.filter((i) => i.ok === false);
  const fix = async (i: Item) => {
    if (i.fix === 'permissions') await requestTrackingPermissions();
    else if (i.fix === 'settings') await Linking.openSettings();
    else if (i.fix === 'battery') await openBatterySettings();
    else if (i.fix === 'resume') await resumeAutoTrack();
    else if (i.fix === 'arm') await armNow();
    else if (i.fix === 'motion') { const M = require('../services/motion'); if (await M.requestMotion()) await M.ensureMotion(); else await Linking.openSettings(); }
    setTimeout(load, 800);
  };
  const setup = blocking.filter((i) => i.key !== 'proven');
  const failed = items.some((i) => i.key === 'proven' && i.ok === false);
  const unproven = items.some((i) => i.key === 'proven' && i.ok === null);
  const ready = !setup.length && !failed;
  const head = setup.length ? `Not ready: ${setup.length} thing${setup.length === 1 ? '' : 's'} to fix`
    : failed ? 'Set up, but recent trips didn’t start by themselves'
    : unproven ? 'Set up: not yet confirmed by a real trip'
    : 'Ready: recent trips started by themselves';
  const sub = setup.length ? 'Tap an item to fix it.'
    : failed ? 'See Recently below. Until a trip confirms it, record by hand when you’ve stopped safely.'
    : 'No need to open the app or tap anything. A notification shows while it watches and records.';
  return (
    <Section title="Readiness">
      <Card style={{ gap: 10 }}>
        <Row gap={10}>
          <Ionicons name={ready ? (unproven ? 'help-circle' : 'checkmark-circle') : 'alert-circle'} size={28} color={ready ? (unproven ? '#B8862F' : '#2E8B57') : '#C4553F'} />
          <View style={{ flex: 1 }}>
            <T style={{ fontWeight: '800' }}>{head}</T>
            <T variant="small">{sub}</T>
          </View>
        </Row>
        {items.map((i) => (
          <Pressable key={i.key} disabled={!i.fix || i.ok === true} onPress={() => fix(i)} accessibilityRole={i.fix && i.ok !== true ? 'button' : undefined}
            style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <Ionicons name={i.ok === true ? 'checkmark' : i.ok === false ? 'close' : 'help'} size={18} color={i.ok === true ? '#2E8B57' : i.ok === false ? '#C4553F' : '#B8862F'} />
            <T variant="small" style={{ flex: 1, color: i.ok === false ? t.text : undefined }}>{i.text}</T>
            {i.fix && i.ok !== true ? <T style={{ color: t.primary, fontWeight: '700', fontSize: 13 }}>Fix</T> : null}
          </Pressable>
        ))}
      </Card>
      {log.length ? (
        <Card style={{ gap: 8, marginTop: 10 }}>
          <T style={{ fontWeight: '700' }}>Recently</T>
          {log.map((l) => (
            <Row key={l.t + l.e} gap={10} style={{ alignItems: 'flex-start' }}>
              <T variant="small" style={{ width: 92 }}>{new Date(l.t).toLocaleString(deviceLocale(), { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</T>
              <T variant="small" style={{ flex: 1 }}>{AUTO_EVENT_TEXT[l.e]}{l.d ? ` (${l.d})` : ''}</T>
            </Row>
          ))}
          <T variant="small" color={t.muted}>Kept on this phone only, so you can see why a trip was or wasn’t recorded.</T>
          <Button title="Share diagnostics" icon="share-outline" size="sm" kind="ghost" onPress={async () => {
            const all = await autoLog();
            const lines = all.map((l) => `${new Date(l.t).toISOString().slice(0, 16)} ${l.e}${l.d ? ` (${l.d})` : ''}`);
            const ready = items.map((i) => `${i.ok === true ? 'OK' : i.ok === false ? 'NO' : '?'} ${i.key}`);
            Share.share({ message: [`Road Less Travelled ${appBuildLabel()} automatic recording`, `${Platform.OS} ${String(Platform.Version)}`, '', 'Readiness:', ...ready, '', 'Recently (no places or locations):', ...lines].join('\n') }).catch(() => {});
          }} />
        </Card>
      ) : null}
    </Section>
  );
}
