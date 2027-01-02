import { router } from 'expo-router';
import { between } from '../services/autoTrack';
import React, { useEffect, useState } from 'react';
import { Alert, Linking, Platform, ScrollView } from 'react-native';
import { BACKED_UP_NOW, NOT_YET_BACKED_UP } from '../core/backupWords';
import { Card, Divider, ListItem, Section, T } from '../components/ui';
import { LEGAL } from '../config/legal';
import { keptThere } from '../services/keepOnline';
import { SHOW, WORK_FORMS } from '../config/release';
import { useEntitlement, storeName } from '../services/wanderer';
import { initCloud } from '../services/cloud';
import { ExportPlan, clearOldExports, deleteAllJourneys, deleteEverything, exportAll, exportWarning, planExport, sizeText, withoutVideos } from '../services/dataExport';
import { findBackupFiles, importBackupFile, summaryText } from '../services/dataImport';
import { OWNERLESS_LINE, OWNERLESS_STAYS, askOwnerlessAgain, ownerlessHere } from '../services/ownerless';
import { useApp } from '../state/store';
import { getDb } from '../data/db';
import { somebodyElses } from '../data/accountThings';
import { useTheme } from '../theme';

/** They are the calendar's own by then, and it may be shared with somebody (services/workCalendar.ts). */
const IN_CALENDAR = SHOW.workCalendar ? ' Times you added to your calendar stay there.' : '';

export default function Privacy() {
  const t = useTheme();
  const cloud = useApp((s) => s.cloud);
  const plan = useEntitlement();
  // the stores bill it, so deleting the account can't stop it
  const stillPaying = plan.active && plan.willRenew && !plan.gift ? ` This doesn’t cancel your Wanderer subscription: cancel it in ${storeName()} first.` : '';
  const [busy, setBusy] = useState(false);
  const [online, setOnline] = useState(false); // walks, notes, trip photos and pins are saved online too
  useEffect(() => { keptThere().then(setOnline).catch(() => {}); }, []);
  useEffect(() => { clearOldExports().catch(() => {}); }, []); // copies made for earlier exports don't stay on the phone
  const me = useApp((s) => s.me.id), [shared, setShared] = useState(false); // somebody else has things kept on this phone
  useEffect(() => { getDb().then((db) => somebodyElses(db, me)).then(setShared).catch(() => {}); }, [me]);
  const [ownerless, setOwnerless] = useState({ here: false, stays: false }); // adventures nobody can be told to own
  const look = () => ownerlessHere(me).then(setOwnerless).catch(() => {});
  useEffect(() => { look(); }, [me]);
  /** what a long export or restore is doing, in place of its description */
  const [doing, setDoing] = useState<{ what: 'export' | 'restore'; text: string } | null>(null);
  const step = (what: 'export' | 'restore', words: string) => (part: number) => setDoing({ what, text: `${words} ${Math.floor(part * 100)}%. Keep the app open.` });
  const guard = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (e: any) {
      Alert.alert('Something went wrong', e?.message ?? String(e));
    } finally {
      setBusy(false);
      setDoing(null);
    }
  };
  const startExport = () => guard(async () => {
    setDoing({ what: 'export', text: 'Adding up what you have…' });
    const plan = await planExport();
    const go = (plan: ExportPlan, photos: boolean) => guard(async () => {
      setDoing({ what: 'export', text: 'Making your file… Keep the app open.' });
      const { unread } = await exportAll(plan, photos, step('export', 'Making your file…'));
      if (unread) Alert.alert('Not everything could be read', `${unread} of your photos and videos ${unread === 1 ? 'isn’t' : 'aren’t'} in the file. Everything else is.`);
    });
    // videos can be most of the size, so they are a choice of their own
    const few = withoutVideos(plan), which = () => Alert.alert('Your videos too?', `Your videos come to ${sizeText(plan.photos - few.photos)}. Without them, the file still says which video goes where.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: few.files.length ? `Photos only (${sizeText(few.words + few.photos)})` : `Leave them out (${sizeText(few.words)})`, onPress: () => { go(few, few.files.length > 0); } },
      { text: `With videos (${sizeText(plan.words + plan.photos)})`, onPress: () => { go(plan, true); } },
    ]);
    Alert.alert('Export all my data?', exportWarning(plan), [
      { text: 'Cancel', style: 'cancel' },
      ...(plan.files.length ? [{ text: 'Without photos', onPress: () => { go(plan, false); } }] : []),
      { text: !plan.files.length ? 'Export' : plan.videos.length ? 'With photos or videos…' : `With photos (${sizeText(plan.words + plan.photos)})`, onPress: () => { if (plan.videos.length) which(); else go(plan, !!plan.files.length); } },
    ]);
  });

  return (
    <ScrollView style={{ backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
      <Card style={{ gap: 8 }}>
        <T style={{ fontWeight: '700' }}>How your location is handled</T>
        <T variant="small">• A trip’s GPS points are kept only while a drive or walk is being recorded, and your phone shows whenever it is. If automatic recording is on, {between()} If no trip begins, what was checked isn’t kept.</T>
        <T variant="small">• Raw GPS points stay on this phone. The backup only gets a simplified route.</T>
        <T variant="small">• {online ? <>{BACKED_UP_NOW}</> : <>{NOT_YET_BACKED_UP}</>}</T>
        <T variant="small">• Nothing is ever public. Only family members you invite can see your explored roads, and only if “Share my exploration” is on. Journeys (dates and routes) are never shared.</T>
        <T variant="small">• Nobody can follow you, and family can’t see where you are now.{SHOW.live ? ' Live sharing is off until you start it yourself, only for people you invite, and it always ends.' : ''}</T>
        <T variant="small">• Take me there gives the maps app you choose the place, any stops, and sometimes where to start from.</T>
        <T variant="small">• Your phone’s own backup, if you use one, may keep a copy of what’s in the app.</T>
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
          <ListItem icon="download" title="Export all my data" subtitle={doing?.what === 'export' ? doing.text : 'Everything you’ve recorded and saved, with your own photos and videos if you like. You’ll see the size first. Save the file somewhere only you can open, to restore it later or on a new phone'} onPress={startExport} />
          <Divider />
          <ListItem icon="cloud-upload" title="Restore from an export file" subtitle={doing?.what === 'restore' ? doing.text : 'Adds back what’s missing from an export: trips, roads, places, pins, and photos and videos if it has them. Never deletes anything already here'}
            onPress={() => Alert.alert('Restore from an export file?', (Platform.OS === 'ios' ? 'Choose the export you saved in Files (.zip or .json).' : 'Choose the folder where you saved the export (usually Download).') + ' Anything already on this phone is kept as it is; only what’s missing is added.', [
              { text: 'Cancel', style: 'cancel' },
              { text: Platform.OS === 'ios' ? 'Choose file' : 'Choose folder', onPress: () => guard(async () => {
                const files = await findBackupFiles();
                if (!files) return;
                if (!files.length) {
                  Alert.alert('No export found there', 'Look for a file named like road-less-travelled-2026-12-25.json, or …-with-photos.zip (from “Export all my data”), then choose the folder it is in.');
                  return;
                }
                const restore = (uri: string) => guard(async () => { setDoing({ what: 'restore', text: 'Reading your file… Keep the app open.' }); Alert.alert('Restore finished', `${summaryText(await importBackupFile(uri, step('restore', 'Putting photos back…')))}\n\nOn a new phone, turn automatic recording and step counting on again in Profile: each phone has to allow them itself.`); });
                Alert.alert('Which export?', files.length > 2 ? `${files.length} exports found; the two newest are shown.` : 'Newest first.', [
                  ...files.slice(0, 2).map((f) => ({ text: f.name.replace(/^road-less-travelled-|\.(json|zip)$/gi, '').replace('-with-photos', ', with photos'), onPress: () => restore(f.uri) })),
                  { text: 'Cancel', style: 'cancel' as const },
                ]);
              }) },
            ])} />
          {ownerless.here && <>
            <Divider />
            <ListItem icon="help-circle" title={OWNERLESS_LINE} subtitle="We can’t tell whose they are, so nobody sees them. Tap if they’re yours" onPress={() => guard(async () => { await askOwnerlessAgain(); await look(); })} />
          </>}
          <Divider />
          <ListItem icon="trash" danger title="Delete all journeys" subtitle="Removes every journey and all explored roads (here and in the backup)"
            onPress={() => Alert.alert('Delete all journeys?', 'All journeys and your explored roads on this phone will be permanently deleted. Discoveries are kept.' + (SHOW.workReport ? ' Your typed work hours stay, with your clients’ names and times.' : '') + (cloud.signedIn ? '\n\nTrips your other phones have sent to your backup are deleted from the backup too. The copies on those phones stay there until you delete them on each phone, but they are no longer in your backup.' : ''), [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Delete all', style: 'destructive', onPress: () => guard(async () => {
                const { reached } = await deleteAllJourneys();
                if (!cloud.signedIn) return;
                if (!reached) Alert.alert('Deleted on this phone', 'Your backup couldn’t be reached. What it had when this phone last reached it is deleted next time you’re connected. Anything another phone sent after that stays in the backup.');
                await (await import('../services/sync')).fullSync();
              }) },
            ])} />
          <Divider />
          {SHOW.workReport ? <><ListItem icon="time" danger title="Delete my work hours" subtitle="Removes the hours and client times you typed. Your journeys stay"
            onPress={() => Alert.alert('Delete your work hours?', `Every start and finish, client time, client name and work note you typed${WORK_FORMS ? ', and what you typed on work hours forms,' : ''} will be permanently deleted from this phone. Your journeys stay.${IN_CALENDAR}`, [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Delete work hours', style: 'destructive', onPress: () => guard(async () => { await (await import('../services/workReport')).forgetWorkHours(); Alert.alert('Your work hours are deleted'); }) },
            ])} />
          <Divider /></> : null}
          <ListItem icon="person-remove" danger title={cloud.signedIn ? 'Delete my account' : 'Delete all my data'}
            subtitle={cloud.signedIn ? 'Permanently deletes your account, your backup and everything of yours on this phone' : 'Erases everything of yours on this phone'}
            onPress={() => Alert.alert('Delete everything of yours?', 'This permanently deletes your profile, journeys, ' + (SHOW.workReport ? 'work hours, ' : '') + 'explored roads, discoveries and photos' + (cloud.signedIn ? ', including your cloud backup and family membership' : '') + '. This can’t be undone.' + IN_CALENDAR + (shared ? '\n\nSomebody else has used the app on this phone too. What’s theirs isn’t touched.' : '') + (ownerless.stays ? `\n\n${OWNERLESS_STAYS}` : '') + stillPaying, [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Delete forever', style: 'destructive', onPress: () => guard(async () => {
                const photos = await deleteEverything((kept) => Alert.alert('Still deleting', `Something else is still using your phone’s storage. ${kept ? 'The rest is deleted as soon as that has finished, or when you next open the app, before anything is shown.' : 'Please keep the app open until this is done.'}`));
                if (photos) Alert.alert('Your photos aren’t all deleted yet', 'Everything else of yours is gone from this phone. It wouldn’t let go of some of your photos. The app tries again each time you open it, and tells you when that’s done.');
                await initCloud();
                router.replace('/onboarding');
              }) },
            ])} />
        </Card>
      </Section>
    </ScrollView>
  );
}
