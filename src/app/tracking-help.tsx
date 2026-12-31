import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Platform, ScrollView } from 'react-native';
import { Button, Card, Fold, Row, Section, T } from '../components/ui';
import { Preflight, ProblemReport } from '../components/Preflight';
import { RoadsAgain } from '../components/RoadsAgain';
import { openBatterySettings } from '../services/tracking';
import { fmtDate, useTheme } from '../theme';
import { updateWidgets, widgetStatus, WidgetStatus } from '../services/widgets';
import { Ionicons } from '@expo/vector-icons';

/** Checklist that makes background recording reliable (Samsung / Android and iPhone), and widget help. */
export default function TrackingHelp() {
  const t = useTheme();
  const [ws, setWs] = useState<WidgetStatus | null>(null);
  const [redrawing, setRedrawing] = useState(false);
  const refresh = useCallback(() => {
    widgetStatus().then(setWs).catch(() => {});
  }, []);
  const redraw = async () => {
    setRedrawing(true);
    await updateWidgets(true, true).catch(() => {});
    setWs(await widgetStatus().catch(() => null));
    setRedrawing(false);
  };
  useFocusEffect(refresh);

  return (
    <ScrollView style={{ backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}>
      <Preflight />
      <Fold title="What you’ll see while it records">
      <T color={t.muted}>
        {Platform.OS === 'ios'
          ? 'While a drive is recording, iPhone shows a blue location indicator at the top of the screen. Recording carries on with the screen locked and while Google Maps (or anything else) is open in front. You never need to keep this app on screen.'
          : 'While a drive is recording you’ll see a “Recording your drive” notification. That keeps recording going with the screen locked and while Google Maps (or anything else) is open in front. You never need to keep this app on screen.'}
      </T>
      </Fold>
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
      <RoadsAgain />
      <Section title="Problem report">
        <ProblemReport />
      </Section>
      <Section>
        <Fold title="How it saves your battery">
          <T>GPS is only used while a drive is recording, and stops when you pause or finish. With automatic recording on, no GPS runs between drives: the phone’s low-power location system just notices when you set off. Road matching happens once at the end of each drive, not continuously. Plugging into the car charger on long trips is still a good idea.</T>
        </Fold>
      </Section>
    </ScrollView>
  );
}
