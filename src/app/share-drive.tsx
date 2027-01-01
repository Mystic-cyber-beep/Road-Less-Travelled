import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, Share, TextInput, View, useWindowDimensions } from 'react-native';
import { DriveMap } from '../components/DriveMap';
import { StopMap } from '../components/StopMap';
import { PlainPage } from '../components/PlainPage';
import { BigRow, Button, T } from '../components/ui';
import { DRIVE_RULES, driveLength } from '../core/sharedDrive';
import { driveWords, partsWords, startWords } from '../core/sharedDriveWords';
import type { Stopped } from '../services/tripCard';
import { Ready, driveFromTrip, keepDrive, makeFile, messageFor, named, photoToSend } from '../services/sharedDrives';
import { toast } from '../state/store';
import { fmtDuration, fmtKm, useTheme } from '../theme';

/**
 * Passing on a drive from a finished trip. The map is drawn from the very letters that will be sent, so what they see is what goes: nothing
 * else is in there. It leaves through the phone's own share sheet, when they press the one button.
 */
export default function ShareDrive() {
  const { journey } = useLocalSearchParams<{ journey: string }>(), t = useTheme(), win = useWindowDimensions(), width = Math.min(win.width, 700) - 40, big = win.fontScale > 1.3;
  const [made, setMade] = useState<Ready | null>(null), [why, setWhy] = useState<string | null>(null), [name, setName] = useState(''), [hold, setHold] = useState(false);
  const [photo, setPhoto] = useState<{ uri: string; data: string } | null>(null), [busy, setBusy] = useState(false), [show, setShow] = useState<string[]>([]), [stops, setStops] = useState<Stopped[]>([]), [working, setWorking] = useState(false), typed = useRef(false), [then, setThen] = useState(false);
  useEffect(() => {
    let live = true;
    setWorking(true); // what was ready before can't be sent while the next is being made
    driveFromTrip(String(journey), () => !live, show).then((r) => { if (!live || !r) return; setWorking(false); setStops(r.stops ?? []); if ('why' in r) { setMade(null); setWhy(r.why); } else { setWhy(null); setMade(r); if (!typed.current) setName(r.drive.name); } })
      .catch(() => { if (!live) return; setWorking(false); setMade(null); setWhy('This drive couldn’t be made ready. Nothing was shared. Please try again.'); });
    return () => { live = false; };
  }, [journey, show]);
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
    if (!ready || busy || working) return;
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
  // every stop, left out until they press for it. Only they see this: none of it is sent
  const say = (s: Stopped, i: number) => s.name ?? (s.near ? `Stop ${i + 1}, near ${s.near}` : `Stop ${i + 1}`);
  const list = stops.length ? <View style={{ gap: 2 }}>
    <T style={{ fontWeight: '800', fontSize: 19, lineHeight: 26 }}>Where you stopped</T>
    <T style={{ fontSize: 17, lineHeight: 24 }}>{stops.some((s) => s.canShow) ? 'Left out, unless you show it. Only show somewhere for everybody, like a café or a lookout, never somebody’s home.' : 'Left out, so nobody sees somebody’s home.'}</T>
    {stops.map((s, i) => { const long = s.minutes >= 1 ? fmtDuration(s.minutes * 60_000) : 'a moment', name = say(s, i); return (
      <View key={s.id} testID={`share-stop-${i}`} style={{ gap: 10, paddingVertical: 10 }}>
        {s.canShow ? <StopMap at={s.at} width={width} height={big ? 170 : 140} label={`Small map of where ${name} is`} /> : null}
        <View style={{ flexDirection: big ? 'column' : 'row', alignItems: big ? 'flex-start' : 'center', gap: 10 }}>
        <View style={{ flex: big ? undefined : 1 }}><T style={{ fontSize: 18, lineHeight: 24, fontWeight: '700' }}>{name}</T><T style={{ fontSize: 16, lineHeight: 22 }}>{`${long}, ${fmtKm(s.along, 0)} in. ${s.still ? 'Still left out: another stop or place that’s left out is too near' : s.shown ? 'Shown' : s.canShow ? 'Left out' : 'Always left out'}`}</T>{s.canShow && s.noRoad ? <T style={{ fontSize: 16, lineHeight: 22 }}>This shows the way right up to where you stopped.</T> : null}</View>
        {s.canShow ? <Button testID={`share-stop-show-${i}`} size="sm" kind="secondary" title={s.shown ? 'Leave it out' : 'Show this stop'} label={`${s.shown ? 'Leave out' : 'Show'} ${name}, ${long}`} disabled={working || busy} onPress={() => setShow((l) => (l.includes(s.id) ? l.filter((x) => x !== s.id) : [...l, s.id]))} /> : null}
        </View>
      </View>); })}
  </View> : null;
  return (
    <PlainPage title="Share this drive" hold={hold}>
      {why ? <View style={{ gap: 16 }}><T style={{ fontSize: 18, lineHeight: 26 }}>{why}</T>{list}</View> : !ready ? <View style={{ paddingVertical: 60 }}><ActivityIndicator color={t.primary} size="large" accessibilityLabel="Making it ready" /></View> : <View style={{ gap: 16 }}>
        <View onTouchStart={() => setHold(true)} onTouchEnd={() => setHold(false)} onTouchCancel={() => setHold(false)} style={{ borderRadius: 20, overflow: 'hidden' }}>
          <DriveMap parts={made!.drive.parts} width={width} height={Math.round(width * 0.95)} label={`Map of what will be shared: ${fmtKm(driveLength(ready.drive), 0)}`} />
        </View>
        <View style={{ gap: 4 }}>
          <T style={{ fontSize: 19, lineHeight: 26, fontWeight: '800' }}>{driveWords(ready.drive)}</T>
          {startWords(ready.drive) ? <T style={{ fontSize: 17, lineHeight: 24 }}>{startWords(ready.drive)}</T> : null}
          <T style={{ fontSize: 17, lineHeight: 24 }}>They get this line, the name, the roads and turns along it, and how much is dirt. Where you started and finished is left out. Stops are left out unless you show them. For a few minutes at the roadside, the line just goes past.{ready.leftOut >= 1000 ? ` ${fmtKm(ready.leftOut, 0)} is left out in all.` : ''} Your times, your speed and your own name aren’t in it.</T>
          {partsWords(ready.drive) ? <T style={{ fontSize: 17, lineHeight: 24 }}>{partsWords(ready.drive)}</T> : null}
        </View>
        {list}
        <View style={{ gap: 6 }}>
          <T style={{ fontWeight: '800', fontSize: 17 }}>Name</T>
          <TextInput testID="share-drive-name" value={name} onChangeText={(x) => { typed.current = true; setName(x); }} maxLength={DRIVE_RULES.name} accessibilityLabel="Name of the drive" style={{ backgroundColor: t.cardAlt, color: t.text, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 19, fontWeight: '700' }} />
        </View>
        {photo ? <View style={{ gap: 4 }}>
          <Image source={{ uri: photo.uri }} style={{ width, height: Math.round(width * 0.6), borderRadius: 20 }} contentFit="cover" accessibilityLabel="Your photo" />
          <BigRow icon="close" title="Leave the photo out" onPress={() => { setPhoto(null); setThen(false); }} />
        </View> : <View>
          {made!.photos.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>{made!.photos.slice(0, 20).map((u, i) => <Pressable key={u} accessibilityRole="button" accessibilityLabel={`Use photo ${i + 1} from this trip`} onPress={() => choose(u)}><Image source={{ uri: u }} style={{ width: 96, height: 96, borderRadius: 14 }} contentFit="cover" /></Pressable>)}</ScrollView> : null}
          <BigRow testID="share-drive-photo" icon="image-outline" title="Add a photo" onPress={() => choose(null)} />
        </View>}
        <T style={{ fontSize: 17, lineHeight: 24 }}>Anyone you send this to can keep it and pass it on.</T>
        {then ? <Button testID="share-drive-then" title="Now send the photo" icon="image" kind="cta" size="lg" onPress={sendPhoto} /> : <Button testID="share-drive-send" title="Share this drive" icon="share-outline" kind="cta" size="lg" loading={busy || working} onPress={send} />}
        {ready.link ? null : <T style={{ fontSize: 16, lineHeight: 23 }}>It’s too long for a link, so it goes as a small file.</T>}
      </View>}
    </PlainPage>
  );
}
