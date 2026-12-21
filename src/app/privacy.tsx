import { router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, ScrollView } from 'react-native';
import { Card, Divider, ListItem, Section, T } from '../components/ui';
import { initCloud } from '../services/cloud';
import { deleteAllJourneys, deleteEverything, exportAll } from '../services/dataExport';
import { useApp } from '../state/store';
import { useTheme } from '../theme';

export default function Privacy() {
  const t = useTheme();
  const cloud = useApp((s) => s.cloud);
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
        <T variant="small">• GPS is recorded only while you’re recording a drive, and a notification shows whenever it is.</T>
        <T variant="small">• Raw GPS points stay on this phone. The backup holds your journeys’ simplified routes, explored road sections and discoveries.</T>
        <T variant="small">• Nothing is ever public. Only family members you invite can see your explored roads, and only if “Share my exploration” is on. Journeys (dates and routes) are never shared.</T>
        <T variant="small">• There is no live location sharing or family tracking.</T>
        <T variant="small">• Map, search and road data come from OpenStreetMap services; they see map areas you view or search for, not who you are.</T>
      </Card>
      <Section title="Your data">
        <Card style={{ paddingVertical: 4 }}>
          <ListItem icon="download" title="Export all my data" subtitle="JSON (everything) and GPX (journeys)" onPress={() => guard(exportAll)} />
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
            onPress={() => Alert.alert('Delete everything?', 'This permanently deletes your profile, journeys, explored roads, discoveries and photos' + (cloud.signedIn ? ', including your cloud backup and family membership' : '') + '. This can’t be undone.', [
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
