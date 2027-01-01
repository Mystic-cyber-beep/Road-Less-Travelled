import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, View, useWindowDimensions } from 'react-native';
import { DriveMap } from '../components/DriveMap';
import { PlainPage } from '../components/PlainPage';
import { WarningLine } from '../components/PlanStops';
import { BigRow, Button, T } from '../components/ui';
import { driveLength } from '../core/sharedDrive';
import { beforeWords, dirtWords, driveWords, partsWords, startWords } from '../core/sharedDriveWords';
import { useDriverLocked } from '../hooks/useDriverLocked';
import { getHere } from '../services/exploreActions';
import { followDrive, stopFollowing, useFollowDrive } from '../services/followDrive';
import { openLiveMap } from '../services/placeActions';
import { Opened, dropDrive, findDrive, keepDrive } from '../services/sharedDrives';
import { startJourney } from '../services/tracking';
import { store, toast } from '../state/store';
import { fmtKm, useTheme } from '../theme';

/** One drive somebody passed on, or one of their own: what it is, on a map, and the button to follow it. Nothing here is fetched from whoever sent it. */
export default function CoolDrive() {
  const { id, why } = useLocalSearchParams<{ id?: string; why?: string }>(), t = useTheme(), width = Math.min(useWindowDimensions().width, 700) - 40;
  const [o, set] = useState<Opened | null | undefined>(undefined), [hold, setHold] = useState(false), [busy, setBusy] = useState(false), locked = useDriverLocked(), now = useFollowDrive();
  useEffect(() => { let live = true; set(undefined); (id ? findDrive(String(id)) : Promise.resolve(null)).then((x) => live && set(x), () => live && set(null)); return () => { live = false; }; }, [id]);
  if (o === undefined) return <PlainPage title="Cool drive" home="/cool-drives"><View style={{ paddingVertical: 60 }}><ActivityIndicator color={t.primary} size="large" /></View></PlainPage>;
  if (!o) return <PlainPage title="Cool drive" home="/cool-drives"><View style={{ gap: 16 }}><T style={{ fontSize: 18, lineHeight: 26 }}>{why === 'newer' ? 'This drive was made with a newer version of the app. Update yours, then tap the link again.' : why ? 'That link is cut short or changed, so the drive can’t be read. Ask for it again, or copy the whole message and open it from Cool drives.' : 'This drive isn’t here any more. If somebody sent it to you, tap their link again.'}</T><Button title="Cool drives" icon="car-sport" kind="secondary" onPress={() => router.replace('/cool-drives')} /></View></PlainPage>;
  const d = o.drive, on = now?.id === o.id;
  const follow = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const here = await getHere({ ask: true }).catch(() => null);
      if (!store.get().recording) await new Promise<void>((done) => Alert.alert('Record this trip?', 'Your own trail draws over the line as you go. Your trip stays private, like any other.', [
        { text: 'Not now', style: 'cancel', onPress: () => done() },
        { text: 'Record it', onPress: async () => { const r = await startJourney('driver').catch(() => null); if (r?.ok) toast('Recording. You can lock your phone now.', 'radio-button-on'); done(); } },
      ], { cancelable: true, onDismiss: () => done() }));
      if (!o.mine && !o.kept) await keepDrive(o.code).then(() => set({ ...o, kept: true })).catch(() => {});
      followDrive(o.id, d, here);
      openLiveMap();
    } finally { setBusy(false); }
  };
  return (
    <PlainPage title={d.name} home="/cool-drives" hold={hold}>
      <View style={{ gap: 16 }}>
        <View onTouchStart={() => setHold(true)} onTouchEnd={() => setHold(false)} onTouchCancel={() => setHold(false)} style={{ borderRadius: 20, overflow: 'hidden' }}>
          <DriveMap parts={d.parts} width={width} height={Math.round(width * 0.95)} label={`Map of ${d.name}, ${fmtKm(driveLength(d), 0)}`} />
        </View>
        <View style={{ gap: 4 }}>
          <T style={{ fontSize: 19, lineHeight: 26, fontWeight: '800' }}>{driveWords(d)}</T>
          {startWords(d) ? <T style={{ fontSize: 17, lineHeight: 24 }}>{startWords(d)}</T> : null}
          {partsWords(d) ? <T style={{ fontSize: 17, lineHeight: 24 }}>{partsWords(d)}</T> : null}
          <WarningLine texts={[dirtWords(d)]} />
          {o.mine ? null : <T style={{ fontSize: 17, lineHeight: 24 }}>{beforeWords()}</T>}
        </View>
        {on ? <Button testID="drive-stop" title="Stop following" icon="close" kind="secondary" size="lg" onPress={stopFollowing} />
          : locked ? <T style={{ fontSize: 18, lineHeight: 25, fontWeight: '700' }}>Stop somewhere safe first, then follow it from here.</T>
          : <Button testID="drive-follow" title="Follow this drive" icon="navigate" kind="cta" size="lg" loading={busy} onPress={follow} />}
        {!o.kept && !on && !locked ? <T style={{ fontSize: 16, lineHeight: 23 }}>Following it also keeps it in Cool drives.</T> : null}
        {o.photo ? <Image source={{ uri: o.photo }} style={{ width, height: Math.round(width * 0.66), borderRadius: 20 }} contentFit="cover" accessibilityLabel="Photo sent with this drive" /> : null}
        {o.kept ? <BigRow testID="drive-drop" icon="trash-outline" title="Remove it from Cool drives" onPress={() => Alert.alert('Remove this drive?', 'Only this copy goes. Your trips stay as they are.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => { dropDrive(o.id).then(() => (router.canGoBack() ? router.back() : router.replace('/cool-drives'))).catch(() => toast('It couldn’t be removed. Try again.', 'alert-circle')); } }])} />
          : <Button testID="drive-save" title="Save it for later" icon="bookmark-outline" kind="secondary" size="lg" onPress={() => keepDrive(o.code).then(() => { set({ ...o, kept: true }); toast('Saved in Cool drives.', 'bookmark'); }).catch(() => toast('It couldn’t be saved. Try again.', 'alert-circle'))} />}
      </View>
    </PlainPage>
  );
}
