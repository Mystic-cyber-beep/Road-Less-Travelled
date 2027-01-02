import { router } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Alert, Platform, ScrollView, View } from 'react-native';
import { slowSwitches } from '../core/switches';
import { Button, Card, Fold, Chip, Divider, Row, Section, T, ToggleRow } from '../components/ui';
import { AUTO_EVENT_TEXT, AutoEvent, AutoLogEntry, autoLog, autoTrackLabel, between, disableAutoTrack, enableAutoTrack, isAutoActive, pauseAutoTrack, resumeAutoTrack, sleepsBetween } from '../services/autoTrack';
import { noticesOn, setNotices } from '../services/notices';
import { savePrefs } from '../services/bootstrap';
import { Preflight } from '../components/Preflight';
import { LOCATION_DISCLOSURE, openBatterySettings, openWaitingNotice } from '../services/tracking';
import { enableSteps, stepsReady } from '../services/steps';
import { store, useApp } from '../state/store';
import { deviceLocale, useTheme } from '../theme';

/** Walks were just switched on, and steps aren't counted: asked in the same go, and only switched on by a yes. */
async function offerSteps() {
  const now = await stepsReady().catch(() => 'none');
  if (now !== 'off') return;
  Alert.alert('Count your steps too?', 'Your phone already counts them. Road Less Travelled can show your steps for each day in Journeys, and on each walk. It also helps keep short walks.\n\nOnly you see them. You can switch it off any time in Profile, under Recording.', [
    { text: 'Not now', style: 'cancel' },
    { text: 'Count my steps', onPress: () => { enableSteps().then((r) => { if (!r.ok) Alert.alert('Count my steps', r.reason ?? 'Not available on this phone.'); }).catch(() => {}); } },
  ]);
}

/** Settings for automatic journey recording, including the privacy pause. */
export default function AutoRecording() {
  const t = useTheme();
  const auto = useApp((s) => s.autoTrack);
  const settings = useApp((s) => s.settings);
  const active = isAutoActive(auto);

  const [, again] = useState(0);
  // turning one on can take many seconds (a question, a position): the other can be pressed meanwhile
  const [switches] = useState(() => slowSwitches<'drives' | 'walks'>(async (which, on) => {
    if (!on) { await disableAutoTrack(which); return; }
    const had = !!store.get().autoTrack.walks, r = await enableAutoTrack(which, true);
    if (!r.ok) Alert.alert('Automatic recording', r.reason ?? 'Something went wrong.', [{ text: 'Help', onPress: () => router.push('/tracking-help') }, { text: 'OK' }]);
    else if (!had && store.get().autoTrack.walks) await offerSteps(); // walks are on now, by either switch
  }, () => again((n) => n + 1)));
  const on = auto.enabled || !!auto.walks;

  return (
    <ScrollView style={{ backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 4 }}>
      <T style={{ fontSize: 17, lineHeight: 24, fontWeight: '600' }}>{on ? 'Just go. Your trips record themselves, without opening the app or pressing Start.' : 'Turn this on and just go. Your trips record themselves, without opening the app or pressing Start.'}</T>

      {/* said here too: a phone that already allows location all the time isn't asked again */}
      {on ? null : <T style={{ marginTop: 10 }}>{LOCATION_DISCLOSURE}</T>}

      <Section>
        <Card style={{ paddingVertical: 4 }}>
          <ToggleRow icon="car-sport" title="Record my drives automatically" subtitle={autoTrackLabel(auto)} value={switches.wished('drives') ?? auto.enabled} onChange={(v) => { switches.press('drives', v); }} />
          <Divider />
          <ToggleRow icon="walk" title="Record my walks automatically" subtitle={auto.walks ? 'Steady walks are kept as walks, short ones too' : auto.walks === undefined && !auto.enabled ? 'They go on with your drives. You can switch them off here by themselves' : 'Off: walks are only recorded when you press Start'} value={switches.wished('walks') ?? !!auto.walks} onChange={(v) => { switches.press('walks', v); }} />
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

      <Section>
        <Fold title="How it works">
          <T>• With automatic recording on, {between()} If no trip begins, what was checked isn’t kept.</T>
          <T>• Driving speeds become a journey. A walk is deleted straight away and never saved, unless automatic walks are on (they go on with drives, and have their own switch): then a steady walk is kept as a walk once it has gone some way: {sleepsBetween() ? 'about 250 m' : 'about 120 m from home when your phone’s steps say so, or 250 m without them'} (pottering around the garden or the shops isn’t). Bike rides aren’t recorded.</T>
          {Platform.OS === 'android' && auto.walks ? <T>• {sleepsBetween() ? 'With “Physical activity” allowed, your phone tells the app when you’re walking, so a walk begins sooner.' : 'With “Physical activity” allowed, your phone’s step counter tells the app when you walk away from home, so a walk begins near the door.'} During an automatic drive it also shows when you’ve parked and walked away, so the drive ends at the car. The steps of a walk are saved with it; the other readings are thrown away.</T> : null}
          <T>• Walks never colour roads or count as driving, and getting into a car ends a walk so nothing is counted twice.</T>
          <T>• The journey ends by itself after you’ve been parked for 5 minutes. Stops at traffic lights or in queues don’t end it.</T>
          <T>• No reception? Everything is recorded on the phone, and roads are coloured and backed up once you’re online.</T>
          <T variant="small" color={t.muted}>
            {sleepsBetween() ? 'The first kilometre or so of a drive can be missed while the phone notices you’ve left, and a very short trip can be missed altogether. If a trip matters, press Start yourself.' : 'The first few hundred metres of a drive can be missed while the phone notices you’ve left.'} Fast trains or e-bikes may occasionally be recorded: just delete them in Journeys.
          </T>
        </Fold>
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
              {sleepsBetween() ? <T>Between trips nothing of the app runs. Your phone wakes it when you leave where you stopped, or, with “Physical activity” allowed, when it notices driving or walking.</T> : <T>Android makes us show a quiet “Ready for your next drive” notice. Swipe it away and it stays away until after your next trip (it can come back if your phone restarts or closes the app). Or turn it off for good: trips still record by themselves, and you’ll still see when one is recording. Until you move it uses low-power location (Wi-Fi and mobile network), not GPS.</T>}
              <T>{sleepsBetween() ? 'After restarting your phone, open the app once so it’s ready for your next trip.' : 'After your phone restarts it starts watching again by itself. If that notice hasn’t come back a few minutes later, open the app once.'}</T>
              {sleepsBetween() ? null : <Button title="Turn that notice off" icon="notifications-off" kind="secondary" size="sm" onPress={openWaitingNotice} />}
              <NoticeSwitch />
              <Button title="Battery settings" icon="battery-charging" kind="secondary" size="sm" onPress={openBatterySettings} />
            </>
          )}
        </Card>
      </Section>
    </ScrollView>
  );
}

function NoticeSwitch() {
  const [on, setOn] = useState<boolean | null>(null);
  useFocusEffect(useCallback(() => { noticesOn().then(setOn).catch(() => {}); }, []));
  if (on == null) return null;
  return (
    <ToggleRow icon="notifications" title="Tell me if a drive didn’t record" subtitle="One quiet notice for a drive that can’t be recorded, or when your phone’s Location is off. No sound, day or night" value={on}
      onChange={(v) => { setOn(v); setNotices(v).catch(() => setOn(!v)); }} />
  );
}

/** Is the next drive going to be recorded? And what happened recently? */
function Readiness() {
  const t = useTheme();
  const auto = useApp((s) => s.autoTrack);
  const rec = useApp((s) => s.recording);
  const [log, setLog] = useState<AutoLogEntry[]>([]);
  const load = useCallback(() => {
    autoLog().then((l) => setLog([...l].reverse().slice(0, 8))).catch(() => {});
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load, auto, rec]));
  if (!auto.enabled && !auto.walks) return null;
  return (
    <Section title="Ready for the next one?">
      <Preflight />
      {log.length ? (
        <Card style={{ gap: 8, marginTop: 10 }}>
          <T style={{ fontWeight: '700' }}>Recently</T>
          {log.map((l) => (
            <Row key={l.t + l.e} gap={10} style={{ alignItems: 'flex-start' }}>
              <T variant="small" style={{ width: 92 }}>{new Date(l.t).toLocaleString(deviceLocale(), { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</T>
              <T variant="small" style={{ flex: 1 }}>{AUTO_EVENT_TEXT[l.e]}{l.d ? ` (${l.d})` : ''}</T>
            </Row>
          ))}
          <T variant="small" color={t.muted}>Kept on this phone only, so you can see why a trip was or wasn’t recorded. To share it, open Profile › Recording › Reliable recording › Problem report.</T>
        </Card>
      ) : null}
    </Section>
  );
}
