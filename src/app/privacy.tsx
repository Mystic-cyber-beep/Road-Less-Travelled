import { router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Linking, Platform, ScrollView } from 'react-native';
import { Card, Divider, ListItem, Section, T } from '../components/ui';
import { LEGAL } from '../config/legal';
import { SHOW } from '../config/release';
import { useEntitlement, storeName } from '../services/wanderer';
import { initCloud } from '../services/cloud';
import { deleteAllJourneys, deleteEverything, exportAll } from '../services/dataExport';
import { findBackupFiles, importBackupFile, summaryText } from '../services/dataImport';
import { useApp } from '../state/store';
import { useTheme } from '../theme';

export default function Privacy() {
  const t = useTheme();
  const cloud = useApp((s) => s.cloud);
  const plan = useEntitlement();
  // the stores bill it, so deleting the account can't stop it
  const stillPaying = plan.active && plan.willRenew && !plan.gift ? ` This doesn’t cancel your Wanderer subscription: cancel it in ${storeName()} first.` : '';
  const [busy, setBusy] = useState(false);
  const guard = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (e: any) {
      Alert.alert('Something went wrong', e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={{ backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
      <Card style={{ gap: 8 }}>
        <T style={{ fontWeight: '700' }}>How your location is handled</T>
        <T variant="small">• GPS is recorded only while you’re recording a drive or a walk, and your phone shows whenever it is.</T>
        <T variant="small">• Raw GPS points stay on this phone. The backup holds your journeys’ simplified routes, explored road sections and discoveries.</T>
        <T variant="small">• Nothing is ever public. Only family members you invite can see your explored roads, and only if “Share my exploration” is on. Journeys (dates and routes) are never shared.</T>
        <T variant="small">• Nobody can follow you, and family can’t see where you are now.{SHOW.live ? ' Live sharing is off until you start it yourself, only for people you invite, and it always ends.' : ''}</T>
        <T variant="small">• Map, search and road data come from OpenStreetMap services; they see map areas you view or search for, not who you are.</T>
      </Card>
      <Section title="Policies">
        <Card style={{ paddingVertical: 4 }}>
          <ListItem icon="document-text" title="Privacy policy" onPress={() => Linking.openURL(LEGAL.privacy).catch(() => {})} />
          <Divider />
          <ListItem icon="reader" title="Terms of use" onPress={() => Linking.openURL(LEGAL.terms).catch(() => {})} />
        </Card>
      </Section>
      <Section title="Your data">
        <Card style={{ paddingVertical: 4 }}>
          <ListItem icon="download" title="Export all my data" subtitle="JSON (everything) and GPX (journeys). Save the JSON file somewhere safe, such as Downloads, to restore it later. Your own photos aren’t in it: copy those separately" onPress={() => guard(exportAll)} />
          <Divider />
          <ListItem icon="cloud-upload" title="Restore from an export file" subtitle="Adds journeys, roads, discoveries and saved outings from a .json export. Never changes or deletes anything already here"
            onPress={() => Alert.alert('Restore from an export file?', (Platform.OS === 'ios' ? 'Choose the .json export you saved in Files.' : 'Choose the folder where you saved the export (usually Download).') + ' Anything already on this phone is kept as it is; only what’s missing is added.', [
              { text: 'Cancel', style: 'cancel' },
              { text: Platform.OS === 'ios' ? 'Choose file' : 'Choose folder', onPress: () => guard(async () => {
                const files = await findBackupFiles();
                if (!files) return;
                if (!files.length) {
                  Alert.alert('No export found there', 'Look for a file named like road-less-travelled-2026-12-25.json (from “Export all my data”), then choose the folder it is in.');
                  return;
                }
                const restore = (uri: string) => guard(async () => Alert.alert('Restore finished', `${summaryText(await importBackupFile(uri))}\n\nOn a new phone, turn automatic recording and step counting on again in Profile: each phone has to allow them itself.`));
                Alert.alert('Which export?', files.length > 2 ? `${files.length} exports found; the two newest are shown.` : 'Newest first.', [
                  ...files.slice(0, 2).map((f) => ({ text: f.name.replace(/^road-less-travelled-|\.json$/gi, ''), onPress: () => restore(f.uri) })),
                  { text: 'Cancel', style: 'cancel' as const },
                ]);
              }) },
            ])} />
          <Divider />
          <ListItem icon="trash" danger title="Delete all journeys" subtitle="Removes every journey and all explored roads (here and in the backup)"
            onPress={() => Alert.alert('Delete all journeys?', 'All journeys and your explored roads will be permanently deleted. Discoveries are kept.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Delete all', style: 'destructive', onPress: () => guard(async () => {
                await deleteAllJourneys();
                if (cloud.signedIn) await (await import('../services/sync')).fullSync();
              }) },
            ])} />
          <Divider />
          <ListItem icon="person-remove" danger title={cloud.signedIn ? 'Delete my account' : 'Delete all my data'}
            subtitle={cloud.signedIn ? 'Permanently deletes your account, backup and everything on this phone' : 'Erases everything on this phone'}
            onPress={() => Alert.alert('Delete everything?', 'This permanently deletes your profile, journeys, explored roads, discoveries and photos' + (cloud.signedIn ? ', including your cloud backup and family membership' : '') + '. This can’t be undone.' + stillPaying, [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Delete forever', style: 'destructive', onPress: () => guard(async () => {
                await deleteEverything();
                await initCloud();
                router.replace('/onboarding');
              }) },
            ])} />
        </Card>
      </Section>
    </ScrollView>
  );
}
