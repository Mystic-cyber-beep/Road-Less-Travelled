import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Linking, Platform, ScrollView, Share, View } from 'react-native';
import { Button, Card, Row, Section, T } from '../components/ui';
import { PermissionStatus, openBatterySettings, permissionStatus, requestTrackingPermissions } from '../services/tracking';
import { fmtDate, useTheme } from '../theme';
import { updateWidgets, widgetStatus, WidgetStatus } from '../services/widgets';
import { Ionicons } from '@expo/vector-icons';
import { describeLaunch, LaunchTrace, recentLaunches } from '../services/diagnostics';

/** Checklist that makes background recording reliable (Samsung / Android and iPhone), and widget help. */
export default function TrackingHelp() {
  const t = useTheme();
  const [st, setSt] = useState<PermissionStatus | null>(null);
  const [ws, setWs] = useState<WidgetStatus | null>(null);
  const [redrawing, setRedrawing] = useState(false);
  const [launches, setLaunches] = useState<LaunchTrace[]>([]);
  const refresh = useCallback(() => {
    recentLaunches().then(setLaunches).catch(() => {});
    permissionStatus().then(setSt).catch(() => {});
    widgetStatus().then(setWs).catch(() => {});
  }, []);
  const redraw = async () => {
    setRedrawing(true);
    await updateWidgets(true).catch(() => {});
    setWs(await widgetStatus().catch(() => null));
    setRedrawing(false);
  };
  useFocusEffect(refresh);

  const Item = ({ ok, title, text, action }: { ok: boolean | undefined; title: string; text: string; action?: React.ReactNode }) => (
    <Card style={{ gap: 8 }}>
      <Row>
        <Ionicons name={ok ? 'checkmark-circle' : 'alert-circle'} size={24} color={ok ? t.primary : t.accent} />
        <T style={{ flex: 1, fontWeight: '700' }}>{title}</T>
      </Row>
      <T variant="small">{text}</T>
      {!ok ? action : null}
    </Card>
  );

  return (
    <ScrollView style={{ backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}>
      <T color={t.muted}>
        {Platform.OS === 'ios'
          ? 'While a drive is recording, iPhone shows a blue location indicator at the top of the screen. Recording carries on with the screen locked and while Google Maps (or anything else) is open in front. You never need to keep this app on screen.'
          : 'While a drive is recording you’ll see a “Recording your drive” notification. That keeps recording going with the screen locked and while Google Maps (or anything else) is open in front. You never need to keep this app on screen.'}
      </T>
      <Item ok={st?.servicesEnabled} title="Location is turned on" text="Your phone’s Location setting must be on." action={<Button title="Open settings" kind="secondary" onPress={() => Linking.openSettings()} />} />
      <Item ok={st?.foreground} title="Location permission" text="Needed to record drives." action={<Button title="Allow" onPress={async () => { await requestTrackingPermissions(); refresh(); }} />} />
      <Item ok={st?.background} title={Platform.OS === 'ios' ? 'Location “Always”' : '“Allow all the time”'} text={Platform.OS === 'ios'
          ? 'Needed so recording continues with the screen off or another app open. In Settings → Road Less Travelled → Location, choose “Always” and turn on Precise Location.'
          : 'Needed so recording continues with the screen off or another app open. In Settings → Apps → Road Less Travelled → Permissions → Location, choose “Allow all the time”.'}
        action={<Button title="Open app settings" onPress={() => Linking.openSettings()} />} />
      <Item ok={st?.notifications} title="Notifications" text="Lets the recording notification show, so you always know when you’re being recorded." action={<Button title="Open app settings" kind="secondary" onPress={() => Linking.openSettings()} />} />
      {Platform.OS === 'android' ? (
      <Section title="Samsung battery settings (important)">
        <Card style={{ gap: 10 }}>
          <T variant="small">
            Samsung phones can put apps to sleep to save battery, which can stop recording. Set Road Less Travelled to “Unrestricted”:
          </T>
          <T variant="small">Settings → Apps → Road Less Travelled → Battery → Unrestricted.</T>
          <T variant="small">Also check Settings → Battery → Background usage limits, and make sure the app isn’t in “Sleeping apps” or “Deep sleeping apps”.</T>
          <Button title="Open battery settings" icon="battery-charging" onPress={() => openBatterySettings()} />
        </Card>
      </Section>
      ) : null}
      <Section title="Home screen widgets">
        <Card style={{ gap: 8 }}>
          <T variant="small">Two widgets: a compact road badge with a Start / Stop button, and an explorer map of your roads with km explored and the controls. Stretch either one to the size you like and it rearranges itself.</T>
          <T variant="small">
            {Platform.OS === 'ios'
              ? 'To add one: touch and hold an empty part of the Home Screen, tap Edit → Add Widget, search for Road Less Travelled, choose a size and tap Add Widget.'
              : 'To add one: touch and hold an empty part of the home screen, tap Widgets, find Road Less Travelled, then touch and hold a widget and drag it into place.'}
          </T>
          <T variant="small">Tapping Start opens the app for a moment to begin recording (phones only allow GPS recording to be started by the app itself), then you can lock your phone.</T>
          <Row gap={8}>
            <Ionicons name={ws && !ws.error ? 'checkmark-circle' : 'information-circle'} size={18} color={ws && !ws.error ? t.primary : t.accent} />
            <T variant="small" style={{ flex: 1 }}>
              {!ws ? 'Widgets haven’t been updated yet.' : ws.error ? `Last widget update had a problem (${fmtDate(ws.at, true)}): ${ws.error}` : `Widgets last updated ${fmtDate(ws.at, true)}.`}
            </T>
          </Row>
          <Button title="Refresh widgets" icon="refresh" kind="secondary" size="sm" loading={redrawing} onPress={redraw} />
        </Card>
      </Section>
      <Section title="App start-up check">
        <Card style={{ gap: 8 }}>
          <T variant="small">How quickly the app became usable on recent openings, and its longest pauses. Timings only: no places or personal details. If the app ever freezes, share this with the developer.</T>
          {launches.slice(0, 3).map((l) => (
            <T key={l.at} variant="small" color={l.longestStallMs > 2000 ? t.accent : t.muted}>
              {describeLaunch(l)}
            </T>
          ))}
          {!launches.length ? <T variant="small" color={t.muted}>Nothing recorded yet.</T> : null}
          {launches.length ? <Button title="Share start-up check" icon="share-outline" kind="secondary" size="sm" onPress={() => Share.share({ message: launches.slice(0, 3).map(describeLaunch).join('\n\n') })} /> : null}
        </Card>
      </Section>
      <Section title="Battery use">
        <View style={{ gap: 6 }}>
          <T variant="small">GPS is only used while a drive is recording, and stops when you pause or finish. With automatic recording on, no GPS runs between drives: the phone’s low-power location system just notices when you set off. Road matching happens once at the end of each drive, not continuously. Plugging into the car charger on long trips is still a good idea.</T>
        </View>
      </Section>
    </ScrollView>
  );
}
