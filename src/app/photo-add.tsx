import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusTag } from '../components/brand';
import { Consent, Field } from '../components/forms';
import { Button, Card, Row, T } from '../components/ui';
import { MAX_PHOTOS_PER_PLACE, contributionProblems } from '../core/contributions';
import { placeLabel } from '../core/places';
import { lastCreditName, pendingFor, submitPhotos } from '../services/contributions';
import { getAge, setAge } from '../services/gems';
import { placeFromParam } from '../services/placeGallery';
import { radius, useTheme } from '../theme';

/** Add your own photo to a place that's already on the map (test mode: stays on this phone). */
export default function PhotoAdd() {
  const t = useTheme();
  const { p } = useLocalSearchParams<{ p: string }>();
  const place = placeFromParam(p);
  const [age, setAgeState] = useState<'adult' | 'minor' | null | undefined>(undefined);
  const [pending, setPending] = useState(0);
  const [uris, setUris] = useState<string[]>([]);
  const [caption, setCaption] = useState('');
  const [name, setName] = useState('');
  const [ownPhoto, setOwn] = useState(false);
  const [rightPlace, setRight] = useState(false);
  const [noPeople, setNoPeople] = useState(false);
  const [consentShow, setShow] = useState(false);
  const [tried, setTried] = useState(false);
  useEffect(() => {
    getAge().then(setAgeState);
    lastCreditName().then((n) => n && setName(n));
    if (place) pendingFor(place.id).then(setPending);
  }, [p]);
  if (!place || age === undefined) return null;
  if (age !== 'adult') {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg, padding: 20 }}>
        <Card style={{ gap: 12 }}>
          <Ionicons name="shield-checkmark" size={32} color={t.primary} />
          <T variant="displaySm">{age === 'minor' ? 'Photo sharing is for adults' : 'Before you share a photo'}</T>
          {age === 'minor' ? (
            <>
              <T>To keep you safe, people under 18 can’t add photos for everyone to see. Your own photos stay in your journeys and places.</T>
              <Button title="Back" kind="secondary" onPress={() => router.back()} />
            </>
          ) : (
            <>
              <T>Photos on places are seen by people you don’t know, so only adults can add them. Are you 18 or over?</T>
              <Button title="Yes, I’m 18 or over" onPress={async () => { await setAge('adult'); setAgeState('adult'); }} />
              <Button title="No, I’m under 18" kind="secondary" onPress={async () => { await setAge('minor'); setAgeState('minor'); }} />
            </>
          )}
        </Card>
      </View>
    );
  }
  const draft = { caption, creditName: name, ownPhoto, rightPlace, noPeople, consentShow, photos: uris.length };
  const problems = contributionProblems(draft, { adult: true, pendingHere: pending });
  const pick = async (camera: boolean) => {
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.9, exif: false, allowsMultipleSelection: !camera, selectionLimit: MAX_PHOTOS_PER_PLACE };
    if (camera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return;
    }
    const r = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (!r.canceled) setUris([...uris, ...r.assets.map((a) => a.uri)].slice(0, MAX_PHOTOS_PER_PLACE));
  };
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
      <Card style={{ gap: 6, backgroundColor: t.paper }}>
        <Row gap={8}><StatusTag kind="test" /><T style={{ fontWeight: '800', flex: 1 }}>Test mode</T></Row>
        <T variant="small">Nothing is uploaded or published: the photo, the review and the result stay on this phone, so you can try every step.</T>
      </Card>
      <T variant="displaySm">{placeLabel(place)}</T>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        {uris.map((u) => (
          <Pressable key={u} onLongPress={() => setUris(uris.filter((x) => x !== u))} accessibilityLabel="Chosen photo. Hold to remove">
            <Image source={{ uri: u }} style={{ width: 96, height: 96, borderRadius: radius.md }} />
          </Pressable>
        ))}
      </Row>
      <Row gap={8}>
        <Button title="Choose photo" icon="images" kind="secondary" style={{ flex: 1 }} onPress={() => pick(false)} />
        <Button title="Camera" icon="camera" kind="secondary" style={{ flex: 1 }} onPress={() => pick(true)} />
      </Row>
      <T variant="small">The app saves its own copy, which leaves out the photo’s hidden details (where and when it was taken, and the camera).</T>
      <Field label="Caption (optional)" value={caption} onChange={setCaption} max={140} multiline />
      <Field label="Credit me as" value={name} onChange={setName} max={30} />
      <Card style={{ gap: 12 }}>
        <Consent value={ownPhoto} onChange={setOwn} text="I took this photo myself." />
        <Consent value={rightPlace} onChange={setRight} text="It really shows this place." />
        <Consent value={noPeople} onChange={setNoPeople} text="No one can be recognised, and there are no number plates or homes." />
        <Consent value={consentShow} onChange={setShow} text="It can be shown to everyone on this place with my credit name. I can withdraw it any time." />
      </Card>
      {tried && problems.length ? (
        <Card style={{ gap: 6 }}>
          {problems.map((x) => <Row key={x} gap={8} style={{ alignItems: 'flex-start' }}><Ionicons name="alert-circle" size={16} color={t.danger} /><T variant="small" style={{ flex: 1 }}>{x}</T></Row>)}
        </Card>
      ) : null}
      <Button title="Send for review" icon="send" onPress={async () => {
        setTried(true);
        if (problems.length) return;
        await submitPhotos(place, uris, { caption, creditName: name });
        Alert.alert('Sent for review', 'A person checks every photo before anyone else sees it. In this test build the review happens on this phone (Hidden Gems › Review queue).',
          [{ text: 'OK', onPress: () => router.back() }]);
      }} />
    </ScrollView>
  );
}
