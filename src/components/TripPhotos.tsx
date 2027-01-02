import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Modal, Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { photoUrl } from '../services/sync';
import { TripPhoto, addTripPhotos, removeTripPhoto, tripPhotos } from '../services/tripPhotos';
import { useApp } from '../state/store';
import { radius, useTheme } from '../theme';
import { CloseWithPage } from './CloseWithPage';
import { IconButton, IconName, T } from './ui';

const GAP = 6, /** before "all of them" is asked for; an odd number, so the first is the big one */ FIRST = 7;

/**
 * The photos of one trip, big: two across, and where that leaves one over, the first from edge to edge. Nothing is written on them.
 * One press opens a photo, and then they can be swiped through; holding one asks to take it off the trip. Adding is always last.
 */
export function TripPhotos({ journeyId, width }: { journeyId: string; width: number }) {
  const t = useTheme(), version = useApp((s) => s.dataVersion);
  const [photos, setPhotos] = useState<TripPhoto[]>([]), [urls, setUrls] = useState<Record<string, string>>({});
  const [view, setView] = useState<number | null>(null), [busy, setBusy] = useState(false), [all, setAll] = useState(false);
  useEffect(() => { tripPhotos(journeyId).then(setPhotos).catch(() => {}); }, [journeyId, version]);
  useEffect(() => {
    (async () => {
      const next: Record<string, string> = {};
      for (const p of photos) if (!p.local && p.remote) { const u = await photoUrl(p.remote); if (u) next[p.remote] = u; }
      if (Object.keys(next).length) setUrls((o) => ({ ...o, ...next }));
    })().catch(() => {});
  }, [photos]);
  const src = (p: TripPhoto) => p.local ?? (p.remote ? urls[p.remote] : undefined);

  const add = async (camera: boolean) => {
    const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return Alert.alert('Photos', 'Permission is needed to add photos.');
    const res = camera
      ? await ImagePicker.launchCameraAsync({ quality: 0.9, exif: false })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9, allowsMultipleSelection: true, selectionLimit: 12, exif: false });
    if (res.canceled) return;
    setBusy(true);
    try { await addTripPhotos(journeyId, res.assets.map((a) => a.uri)); } finally { setBusy(false); }
  };
  const remove = (p: TripPhoto) => Alert.alert('Remove this photo?', 'It will be deleted from this trip.', [
    { text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => removeTripPhoto(journeyId, p) }]);

  const shown = all || photos.length <= FIRST + 1 ? photos : photos.slice(0, FIRST), half = (width - GAP) / 2;
  return (
    <View style={{ gap: GAP }}>
      {shown.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP }}>
          {shown.map((p, i) => {
            const wide = !i && shown.length % 2 === 1, size = { width: wide ? width : half, height: wide ? Math.round(width * 0.7) : half, borderRadius: radius.photo, backgroundColor: t.cardAlt };
            return (
              <Pressable key={(p.local ?? p.remote ?? '') + i} onPress={() => src(p) && setView(i)} onLongPress={() => remove(p)} accessibilityRole="imagebutton" accessibilityLabel={`Trip photo ${i + 1}`} accessibilityHint="Hold to remove it"
                style={({ pressed }) => ({ opacity: pressed ? 0.9 : 1 })}>
                {src(p) ? <Image source={{ uri: src(p) }} contentFit="cover" transition={200} style={[size, { overflow: 'hidden' }]} /> : <View style={size} />}
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {shown.length < photos.length ? <Words title={`All ${photos.length} photos`} onPress={() => setAll(true)} /> : null}
      <View style={{ flexDirection: 'row', gap: GAP }}>
        <Add icon="images-outline" title={busy ? 'Adding…' : 'Add photos'} busy={busy} onPress={() => add(false)} />
        <Add icon="camera-outline" title="Camera" busy={busy} onPress={() => add(true)} />
      </View>
      {photos.length ? <T variant="small" style={{ marginTop: 2 }}>Hold a photo to remove it.</T> : null}
      {view != null ? <Gallery photos={photos} src={src} first={view} onClose={() => setView(null)} /> : null}
    </View>
  );
}
function Add({ icon, title, busy, onPress }: { icon: IconName; title: string; busy: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} disabled={busy} accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ busy }}
      style={({ pressed }) => ({ flex: 1, minHeight: 64, paddingVertical: 8, paddingHorizontal: 10, borderRadius: radius.photo, backgroundColor: t.cardAlt, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, opacity: pressed ? 0.7 : 1 })}>
      {busy && icon === 'images-outline' ? <ActivityIndicator color={t.text} /> : <Ionicons name={icon} size={22} color={t.text} />}
      <T style={{ fontWeight: '700', flexShrink: 1 }}>{title}</T>
    </Pressable>
  );
}
const Words = ({ title, onPress }: { title: string; onPress: () => void }) => (
  <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title} style={({ pressed }) => ({ minHeight: 48, justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}><T center style={{ fontWeight: '700' }}>{title}</T></Pressable>
);

/** One photo over the whole screen; the next is a swipe away. A press anywhere, or the cross, goes back. */
function Gallery({ photos, src, first, onClose }: { photos: TripPhoto[]; src: (p: TripPhoto) => string | undefined; first: number; onClose: () => void }) {
  const { width, height } = useWindowDimensions(), insets = useSafeAreaInsets();
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <CloseWithPage onClose={onClose} />
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        <FlatList data={photos} horizontal pagingEnabled showsHorizontalScrollIndicator={false} initialScrollIndex={first} initialNumToRender={1} windowSize={3}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })} keyExtractor={(p, i) => (p.local ?? p.remote ?? '') + i}
          renderItem={({ item, index }) => (
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={`Trip photo ${index + 1} of ${photos.length}. Close photo`} style={{ width, height, justifyContent: 'center' }}>
              {src(item) ? <Image source={{ uri: src(item) }} style={{ width, height: height - insets.top - insets.bottom - 120 }} contentFit="contain" /> : null}
            </Pressable>
          )} />
        <IconButton icon="close" label="Close" bg="#FFFFFF" color="#0E3438" onPress={onClose} style={{ position: 'absolute', right: 20, top: insets.top + 8 }} />
      </View>
    </Modal>
  );
}
