import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { Button, Card, Row, Section, T } from '../components/ui';
import { PermissionStatus, openBatterySettings, permissionStatus, requestTrackingPermissions } from '../services/tracking';
import { useTheme } from '../theme';
import { Ionicons } from '@expo/vector-icons';

/** Checklist that makes background recording reliable on Samsung / Android. */
export default function TrackingHelp() {
  const t = useTheme();
  const [st, setSt] = useState<PermissionStatus | null>(null);
  const refresh = useCallback(() => { permissionStatus().then(setSt).catch(() => {}); }, []);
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
        While a drive is recording you’ll see a “Recording your drive” notification. That keeps recording going with the screen locked and while Google Maps (or anything else) is open in front. You never need to keep this app on screen.
      </T>
      <Item ok={st?.servicesEnabled} title="Location is turned on" text="Your phone’s Location setting must be on." action={<Button title="Open settings" kind="secondary" onPress={() => Linking.openSettings()} />} />
      <Item ok={st?.foreground} title="Location permission" text="Needed to record drives." action={<Button title="Allow" onPress={async () => { await requestTrackingPermissions(); refresh(); }} />} />
      <Item ok={st?.background} title="“Allow all the time”" text="Needed so recording continues with the screen off or another app open. In Settings → Apps → Road Less Travelled → Permissions → Location, choose “Allow all the time”."
        action={<Button title="Open app settings" onPress={() => Linking.openSettings()} />} />
      <Item ok={st?.notifications} title="Notifications" text="Lets the recording notification show, so you always know when you’re being recorded." action={<Button title="Open app settings" kind="secondary" onPress={() => Linking.openSettings()} />} />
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
      <Section title="Battery use">
        <View style={{ gap: 6 }}>
          <T variant="small">GPS is only used while a drive is recording, and stops when you pause or finish. Road matching happens once at the end of each drive, not continuously. Plugging into the car charger on long trips is still a good idea.</T>
        </View>
      </Section>
    </ScrollView>
  );
}
