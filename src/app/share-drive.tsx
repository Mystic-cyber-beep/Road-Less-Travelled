import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, Share, TextInput, View, useWindowDimensions } from 'react-native';
import { DriveMap } from '../components/DriveMap';
import { PlainPage } from '../components/PlainPage';
import { BigRow, Button, T } from '../components/ui';
import { DRIVE_RULES, driveLength } from '../core/sharedDrive';
import { driveWords, partsWords, startWords } from '../core/sharedDriveWords';
import { Ready, driveFromTrip, keepDrive, makeFile, messageFor, named, photoToSend } from '../services/sharedDrives';
import { toast } from '../state/store';
import { fmtKm, useTheme } from '../theme';

/**
 * Passing on a drive from a finished trip. The map is drawn from the very letters that will be sent, so what they see is what goes: nothing
 * else is in there. It leaves through the phone's own share sheet, when they press the one button.
 */
export default function ShareDrive() {
  const { journey } = useLocalSearchParams<{ journey: string }>(), t = useTheme(), width = Math.min(useWindowDimensions().width, 700) - 40;
  const [made, setMade] = useState<Ready | null>(null), [why, setWhy] = useState<string | null>(null), [name, setName] = useState(''), [hold, setHold] = useState(false);
  const [photo, setPhoto] = useState<{ uri: string; data: string } | null>(null), [busy, setBusy] = useState(false), [then, setThen] = useState(false);
  useEffect(() => {
    let live = true;
    driveFromTrip(String(journey), () => !live).then((r) => { if (!live || !r) return; if ('why' in r) setWhy(r.why); else { setMade(r); setName(r.drive.name); } })
      .catch(() => live && setWhy('This drive couldn’t be made ready. Nothing was shared. Please try again.'));
    return () => { live = false; };
  }, [journey]);
  const ready = useMemo(() => (made ? named(made, name) : null), [made, name]);
  const choose = async (uri: string | null) => {
    try {
      if (!uri) { const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9, exif: false }); uri = r.canceled ? null : r.assets?.[0]?.uri ?? null; }
      if (!uri) return;
      const p = await photoToSend(uri); if (p) { setPhoto(p); setThen(false); } else Alert.alert('That photo can’t be used', 'Choose another one.');
    } catch { Alert.alert('That photo can’t be used', 'Choose another one.'); }
  };
  const sendPhoto = () => Sharing.shareAsync(photo!.uri, { mimeType: 'image/jpeg', dialogTitle: ready!.drive.name }).catch(() => toast('The photo couldn’t be shared.', 'alert-circle'));
  const send = async () => {
    if (!ready || busy) return;
    setBusy(true);
    try {
      if (ready.link) {
        // an iPhone sends the words and a photo together; Android's sheet takes one of them
        const both = Platform.OS === 'ios' && photo, r = await Share.share({ message: messageFor(ready), ...(both ? { url: photo.uri } : {}) }, { dialogTitle: ready.drive.name });
        if (r.action === Share.dismissedAction) return;
        setThen(!!photo && !both);
      } else await Sharing.shareAsync(await makeFile(ready, photo?.data ?? null), { mimeType: 'application/json', dialogTitle: ready.drive.name });
      await keepDrive(ready.code, { mine: true, photo: photo?.data }).catch(() => {});
    } catch { toast('It couldn’t be shared. Nothing was sent.', 'alert-circle'); } finally { setBusy(false); }
  };
  return (
    <PlainPage title="Share this drive" hold={hold}>
      {why ? <T style={{ fontSize: 18, lineHeight: 26 }}>{why}</T> : !ready ? <View style={{ paddingVertical: 60 }}><ActivityIndicator color={t.primary} size="large" accessibilityLabel="Making it ready" /></View> : <View style={{ gap: 16 }}>
        <View onTouchStart={() => setHold(true)} onTouchEnd={() => setHold(false)} onTouchCancel={() => setHold(false)} style={{ borderRadius: 20, overflow: 'hidden' }}>
          <DriveMap parts={made!.drive.parts} width={width} height={Math.round(width * 0.95)} label={`Map of what will be shared: ${fmtKm(driveLength(ready.drive), 0)}`} />
        </View>
        <View style={{ gap: 4 }}>
          <T style={{ fontSize: 19, lineHeight: 26, fontWeight: '800' }}>{driveWords(ready.drive)}</T>
          {startWords(ready.drive) ? <T style={{ fontSize: 17, lineHeight: 24 }}>{startWords(ready.drive)}</T> : null}
          <T style={{ fontSize: 17, lineHeight: 24 }}>This white line is all they get. Where you started, finished and stopped for long is left out{ready.leftOut >= 1000 ? ` (${fmtKm(ready.leftOut, 0)})` : ''}, and so are your times, your speed and your name.</T>
          {partsWords(ready.drive) ? <T style={{ fontSize: 17, lineHeight: 24 }}>{partsWords(ready.drive)}</T> : null}
        </View>
        <View style={{ gap: 6 }}>
          <T style={{ fontWeight: '800', fontSize: 17 }}>Name</T>
          <TextInput testID="share-drive-name" value={name} onChangeText={setName} maxLength={DRIVE_RULES.name} accessibilityLabel="Name of the drive" style={{ backgroundColor: t.cardAlt, color: t.text, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 19, fontWeight: '700' }} />
        </View>
        {photo ? <View style={{ gap: 4 }}>
          <Image source={{ uri: photo.uri }} style={{ width, height: Math.round(width * 0.6), borderRadius: 20 }} contentFit="cover" accessibilityLabel="Your photo" />
          <BigRow icon="close" title="Leave the photo out" onPress={() => { setPhoto(null); setThen(false); }} />
        </View> : <View>
          {made!.photos.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>{made!.photos.slice(0, 20).map((u, i) => <Pressable key={u} accessibilityRole="button" accessibilityLabel={`Use photo ${i + 1} from this trip`} onPress={() => choose(u)}><Image source={{ uri: u }} style={{ width: 96, height: 96, borderRadius: 14 }} contentFit="cover" /></Pressable>)}</ScrollView> : null}
          <BigRow testID="share-drive-photo" icon="image-outline" title="Add a photo" onPress={() => choose(null)} />
        </View>}
        {then ? <Button testID="share-drive-then" title="Now send the photo" icon="image" kind="cta" size="lg" onPress={sendPhoto} /> : <Button testID="share-drive-send" title="Share this drive" icon="share-outline" kind="cta" size="lg" loading={busy} onPress={send} />}
        {ready.link ? null : <T style={{ fontSize: 16, lineHeight: 23 }}>It’s too long for a link, so it goes as a small file.</T>}
      </View>}
    </PlainPage>
  );
}
