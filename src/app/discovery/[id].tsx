import { SHOW } from '../../config/release';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { SavedPlacePhoto } from '../../components/PlacePhoto';
import { rememberPlaceRef } from '../../services/placePhotos';
import React, { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, Switch, View } from 'react-native';
import { Segmented } from '../../components/brand';
import { Button, Chip, Input, Row, T } from '../../components/ui';
import { LetsGoButton } from '../../components/LetsGoButton';
import { PinButton } from '../../components/PinButton';
import { kindForCategory } from '../../core/pins';
import { readable } from '../../core/posterMap';
import { openDirections } from '../../services/navigation';
import { CATEGORIES, categoryOf, deleteDiscovery, getDiscovery, keepPhoto, saveDiscovery } from '../../services/discoveries';
import { nearbyPlace } from '../../services/geocode';
import { Photo, openFamilyDiscovery, photoUrl, wanted } from '../../services/sync';
import { showOnMap } from '../../services/placeActions';
import { store } from '../../state/store';
import { fmtDate, radius, useTheme } from '../../theme';

/** Add / edit a discovery (or view a family member's shared one). */
export default function DiscoveryScreen() {
  const params = useLocalSearchParams<{ id: string; lat?: string; lon?: string; family?: string; title?: string; category?: string; note?: string; wish?: string; ref?: string }>();
  const t = useTheme();
  const isNew = params.id === 'new';
  const readOnly = params.family === '1';
  const [loaded, setLoaded] = useState(isNew);
  const [title, setTitle] = useState(params.title ?? '');
  const [note, setNote] = useState(params.note ?? '');
  const [category, setCategory] = useState<string>(params.category ?? 'gem');
  const [lat, setLat] = useState(Number(params.lat ?? NaN));
  const [lon, setLon] = useState(Number(params.lon ?? NaN));
  const [visitedAt, setVisitedAt] = useState(Date.now());
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [shared, setShared] = useState(true);
  const [wish, setWish] = useState(params.wish === '1');
  const [owner, setOwner] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [missing, setMissing] = useState<'gone' | 'away' | null>(null);

  useEffect(() => {
    let here = true;
    (async () => {
      if (isNew) {
        if (isFinite(lat) && isFinite(lon)) {
          const r = await nearbyPlace([lon, lat]);
          if (r?.place) setTitle((cur) => cur || r.place!);
        }
        return;
      }
      if (readOnly) {
        return openFamilyDiscovery(params.id, (data, why) => { // at once with what the phone has, then again with the online copy
          if (!here) return;
          setMissing(why ?? null); setLoaded(true);
          if (!data) return;
          setTitle(data.title); setNote(data.note ?? ''); setCategory(data.category); setLat(data.lat); setLon(data.lon);
          setVisitedAt(Date.parse(data.visited_at)); setWish(wanted(data)); setPhotos((data.photos ?? []).map((p: string) => ({ remote: p })));
          setOwner(store.get().members.find((m) => m.userId === data.user_id)?.name ?? 'Family member');
        });
      } else {
        const d = await getDiscovery(params.id);
        if (d) {
          setTitle(d.title); setNote(d.note ?? ''); setCategory(d.category); setLat(d.lat); setLon(d.lon);
          setVisitedAt(d.visited_at); setPhotos(d.photos); setShared(d.shared); setWish(!!d.wish);
        }
      }
      setLoaded(true);
    })();
    return () => { here = false; };
  }, [params.id]);

  // signed URLs for photos that only exist in the cloud (restored backup / family)
  useEffect(() => {
    (async () => {
      const next: Record<string, string> = {};
      for (const p of photos) if (!p.local && p.remote && !urls[p.remote]) {
        const u = await photoUrl(p.remote);
        if (u) next[p.remote] = u;
      }
      if (Object.keys(next).length) setUrls((u) => ({ ...u, ...next }));
    })();
  }, [photos]);

  const addPhoto = async (camera: boolean) => {
    const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return Alert.alert('Photos', 'Permission is needed to add photos.');
    const res = camera
      ? await ImagePicker.launchCameraAsync({ quality: 0.9, exif: false })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9, allowsMultipleSelection: true, selectionLimit: 6, exif: false });
    if (res.canceled) return;
    const kept: Photo[] = [];
    for (const a of res.assets) kept.push(await keepPhoto(a.uri));
    setPhotos((p) => [...p, ...kept]);
  };

  const save = async () => {
    if (!title.trim()) return Alert.alert('Give it a name', 'What should we call this place?');
    if (!isFinite(lat) || !isFinite(lon)) return Alert.alert('Location', 'No location for this discovery.');
    setSaving(true);
    try {
      const savedId = await saveDiscovery({ id: isNew ? undefined : params.id, title: title.trim(), note: note.trim() || null, category, lat, lon, visited_at: visitedAt, photos, shared, wish });
      if (isNew && params.ref) await rememberPlaceRef(savedId, params.ref);
      router.back();
    } finally {
      setSaving(false);
    }
  };

  const shiftDate = (days: number) => setVisitedAt((v) => Math.min(Date.now(), v + days * 86400000));
  const c = categoryOf(category);
  if (!loaded || missing) return (
    <View style={{ flex: 1, backgroundColor: t.bg, padding: 16 }}>
      {readOnly ? <Stack.Screen options={{ title: 'Family’s discovery' }} /> : null}
      {readOnly ? <T>{missing === 'gone' ? 'This place isn’t shared with you any more.' : missing ? 'This place couldn’t be reached. Try again when you have reception.' : 'Getting this place…'}</T> : null}
    </View>
  );

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: t.bg }}>
      <Stack.Screen options={{ title: isNew ? (wish ? 'Save for later' : 'New discovery') : readOnly ? `${owner ?? 'Family'}’s discovery` : 'Discovery' }} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        {!photos.length && isFinite(lat) ? <SavedPlacePhoto discoveryId={isNew ? null : params.id} refJson={params.ref} lonlat={[lon, lat]} /> : null}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
          {photos.map((p, i) => {
            const uri = p.local ?? (p.remote ? urls[p.remote] : undefined);
            return (
              <View key={i}>
                {uri ? <Image source={{ uri }} style={{ width: 150, height: 150, borderRadius: radius.md }} contentFit="cover" /> : <View style={{ width: 150, height: 150, borderRadius: radius.md, backgroundColor: t.cardAlt }} />}
                {!readOnly ? (
                  <Pressable onPress={() => setPhotos((ps) => ps.filter((_, j) => j !== i))} style={{ position: 'absolute', top: 6, right: 6, backgroundColor: '#0008', borderRadius: 14, padding: 3 }}>
                    <Ionicons name="close" size={18} color="#fff" />
                  </Pressable>
                ) : null}
              </View>
            );
          })}
          {!readOnly ? (
            <View style={{ gap: 10 }}>
              <PhotoButton icon="camera" label="Camera" onPress={() => addPhoto(true)} />
              <PhotoButton icon="images" label="Gallery" onPress={() => addPhoto(false)} />
            </View>
          ) : null}
        </ScrollView>

        {readOnly ? (
          <View style={{ gap: 6 }}>
            <T variant="title">{title}</T>
            <T variant="small" color={readable(c.color, [t.bg])}>{c.label} · {wish ? 'Wants to go' : fmtDate(visitedAt)}</T>
            {note ? <T>{note}</T> : null}
          </View>
        ) : (
          <>
            <Segmented<'wish' | 'been'> value={wish ? 'wish' : 'been'} onChange={(k) => { setWish(k === 'wish'); if (k === 'been' && wish) setVisitedAt(Date.now()); }}
              options={[{ key: 'wish', label: 'Want to go', icon: 'pin-outline' }, { key: 'been', label: 'Been there', icon: 'checkmark-circle-outline' }]} />
            <Input label="Name" value={title} onChangeText={setTitle} placeholder="e.g. Secret swimming hole" />
            <T variant="label">Category</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {CATEGORIES.map((x) => <Chip key={x.id} label={x.label} icon={x.icon as any} color={x.color} selected={category === x.id} onPress={() => setCategory(x.id)} />)}
            </View>
            <Input label="Notes" value={note} onChangeText={setNote} placeholder="What made it special? Best time to visit?" multiline style={{ minHeight: 100, textAlignVertical: 'top' }} />
            {!wish ? <><T variant="label">Date visited</T>
            <Row>
              <Pressable onPress={() => shiftDate(-1)} hitSlop={8} accessibilityLabel="Previous day"><Ionicons name="chevron-back-circle" size={34} color={t.primary} /></Pressable>
              <T style={{ flex: 1, textAlign: 'center', fontWeight: '700' }}>{fmtDate(visitedAt)}</T>
              <Pressable onPress={() => shiftDate(1)} hitSlop={8} accessibilityLabel="Next day"><Ionicons name="chevron-forward-circle" size={34} color={visitedAt > Date.now() - 86400000 ? t.border : t.primary} /></Pressable>
            </Row></> : null}
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <T style={{ fontWeight: '600' }}>Share with family</T>
                <T variant="small">Family members can see this place (only if you share your history).</T>
              </View>
              <Switch value={shared} onValueChange={setShared} trackColor={{ true: t.primary, false: t.border }} thumbColor="#fff" />
            </Row>
          </>
        )}

        {!isNew && !readOnly ? <LetsGoButton saved={params.id} size="lg" /> : null}
        <Row>
          <Button title="Show on map" icon="map" kind="secondary" style={{ flex: 1 }} onPress={() => { const name = title.trim() || 'Your place'; showOnMap({ title: name, spots: [{ id: params.id ?? 'new', name, lonlat: [lon, lat] }] }); }} />
          <Button title="Navigate" icon="navigate" kind="secondary" style={{ flex: 1 }} onPress={() => { openDirections([lon, lat], { names: [title.trim() || 'Your place'] }); }} />
        </Row>
        {!isNew && !readOnly ? (
          <PinButton size="md" source={{ kind: 'place', place: { id: `wish:${params.id}`, kind: kindForCategory(category), name: title.trim() || 'Saved place', lonlat: [lon, lat], source: 'community', info: {} } }} />
        ) : null}
        {!readOnly ? <Button title={isNew ? 'Save discovery' : 'Save changes'} icon="checkmark" size="lg" loading={saving} onPress={save} /> : null}
        {SHOW.community && !isNew && !readOnly && !wish ? (
          <Button title="Suggest as a Hidden Gem" icon="diamond-outline" kind="secondary"
            onPress={() => router.push({ pathname: '/gem-submit', params: { id: params.id } })} />
        ) : null}
        {!isNew && !readOnly ? (
          <Button title="Delete" icon="trash" kind="ghost" onPress={() => Alert.alert('Delete discovery?', 'Its photos will be deleted too.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Delete', style: 'destructive', onPress: async () => { await deleteDiscovery(params.id); router.back(); } },
          ])} />
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function PhotoButton({ icon, label, onPress }: { icon: any; label: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} style={{ width: 150, height: 70, borderRadius: radius.md, borderWidth: 2, borderStyle: 'dashed', borderColor: t.border, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 }}>
      <Ionicons name={icon} size={22} color={t.primary} />
      <T style={{ fontWeight: '600' }}>{label}</T>
    </Pressable>
  );
}
