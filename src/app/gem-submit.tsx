import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, Switch, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusTag } from '../components/brand';
import { Button, Card, Chip, Row, T } from '../components/ui';
import { GEM_CATEGORIES, gemProblems } from '../core/gems';
import { LonLat } from '../core/geo';
import { Discovery, categoryOf, getDiscovery } from '../services/discoveries';
import { getAge, myPrivateSpots, setAge, submitGem } from '../services/gems';
import { radius, useTheme } from '../theme';

/** Suggest one of your saved places as a public Hidden Gem (test mode: stays on this phone). */
export default function GemSubmit() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [d, setD] = useState<Discovery | null>(null);
  const [age, setAgeState] = useState<'adult' | 'minor' | null | undefined>(undefined);
  const [spots, setSpots] = useState<LonLat[]>([]);
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [category, setCategory] = useState('');
  const [pick, setPick] = useState<string[]>([]);
  const [consentAccess, setConsentAccess] = useState(false);
  const [consentPublic, setConsentPublic] = useState(false);
  const [consentPhotos, setConsentPhotos] = useState(false);
  const [tried, setTried] = useState(false);

  useEffect(() => {
    getAge().then(setAgeState);
    myPrivateSpots().then(setSpots).catch(() => {});
    getDiscovery(id).then((x) => {
      if (!x) return;
      setD(x); setTitle(x.title); setDesc(x.note ?? ''); setCategory(GEM_CATEGORIES[x.category] ? x.category : '');
    });
  }, [id]);

  if (age === undefined || !d) return null;
  if (age === null) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg, padding: 20, gap: 14 }}>
        <Card style={{ gap: 12 }}>
          <Ionicons name="shield-checkmark" size={32} color={t.primary} />
          <T variant="displaySm">Before you share publicly</T>
          <T>Hidden Gems are seen by people you don’t know, so only adults can share them. Are you 18 or over?</T>
          <Button title="Yes, I’m 18 or over" onPress={async () => { await setAge('adult'); setAgeState('adult'); }} />
          <Button title="No, I’m under 18" kind="secondary" onPress={async () => { await setAge('minor'); setAgeState('minor'); }} />
          <T variant="small">You can still save places for yourself and share them with your family.</T>
        </Card>
      </View>
    );
  }
  if (age === 'minor') {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg, padding: 20 }}>
        <Card style={{ gap: 10 }}>
          <Ionicons name="lock-closed" size={28} color={t.muted} />
          <T variant="displaySm">Hidden Gems are for adults</T>
          <T>To keep you safe, people under 18 can’t share places publicly. Your places stay yours, and you can share them with your family.</T>
          <Button title="Back" kind="secondary" onPress={() => router.back()} />
        </Card>
      </View>
    );
  }

  const photos = d.photos.map((p) => p.local).filter(Boolean) as string[];
  const draft = { title, description: desc, category, lonlat: [d.lon, d.lat] as LonLat, consentAccess, consentPublic, consentPhotos, photos: pick.length };
  const problems = gemProblems(draft, { adult: true, spots });
  const nearPrivate = problems.some((p) => p.includes('can’t be shared'));

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
      <Card style={{ gap: 6, backgroundColor: t.paper }}>
        <Row gap={8}><StatusTag kind="test" /><T style={{ fontWeight: '800', flex: 1 }}>Test mode</T></Row>
        <T variant="small">Everything here stays on this phone: nothing is published or sent anywhere. It shows exactly how sharing will work once it’s approved for launch.</T>
      </Card>
      {nearPrivate ? (
        <Card style={{ gap: 6, borderWidth: 1, borderColor: t.danger }}>
          <Row gap={8}><Ionicons name="home" size={18} color={t.danger} /><T style={{ fontWeight: '800', color: t.danger }}>This spot can’t be shared</T></Row>
          <T variant="small">It’s close to somewhere you often start or finish trips (like home, work or school), or a work stop. That stays private, always.</T>
        </Card>
      ) : null}
      <Field label="Name" value={title} onChange={setTitle} max={60} />
      <Field label="What makes it worth the detour?" value={desc} onChange={setDesc} max={400} multiline />
      <T variant="eyebrow">Kind of place</T>
      <Row gap={6} style={{ flexWrap: 'wrap' }}>
        {Object.keys(GEM_CATEGORIES).map((c) => <Chip key={c} label={categoryOf(c).label} selected={category === c} onPress={() => setCategory(c)} />)}
      </Row>
      {photos.length ? (
        <>
          <T variant="eyebrow">Photos to include (up to 3)</T>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            {photos.map((u) => {
              const on = pick.includes(u);
              return (
                <Pressable key={u} onPress={() => setPick(on ? pick.filter((x) => x !== u) : pick.length < 3 ? [...pick, u] : pick)}
                  accessibilityRole="checkbox" accessibilityState={{ checked: on }}
                  style={{ borderRadius: radius.md, borderWidth: 3, borderColor: on ? t.primary : 'transparent' }}>
                  <Image source={{ uri: u }} style={{ width: 92, height: 92, borderRadius: radius.md - 2 }} />
                </Pressable>
              );
            })}
          </Row>
        </>
      ) : null}
      <Card style={{ gap: 12 }}>
        <Consent value={consentAccess} onChange={setConsentAccess} text="It’s open to the public. It isn’t private land, a home, a school or somewhere people would expect privacy." />
        <Consent value={consentPublic} onChange={setConsentPublic} text="I understand it will be public, shown without my name, and I can withdraw it at any time." />
        {pick.length ? <Consent value={consentPhotos} onChange={setConsentPhotos} text="My photos show no people, number plates or homes." /> : null}
      </Card>
      {tried && problems.length ? (
        <Card style={{ gap: 6 }}>
          {problems.map((p) => <Row key={p} gap={8} style={{ alignItems: 'flex-start' }}><Ionicons name="alert-circle" size={16} color={t.danger} /><T variant="small" style={{ flex: 1 }}>{p}</T></Row>)}
        </Card>
      ) : null}
      <Button title="Send for review" icon="send" disabled={nearPrivate} onPress={async () => {
        setTried(true);
        if (problems.length) return;
        await submitGem(d.id, draft, pick);
        Alert.alert('Sent for review', 'A person checks every suggestion before anyone else can see it. In this test build the review happens on this phone (Hidden Gems › Review queue).',
          [{ text: 'OK', onPress: () => router.replace('/gems') }]);
      }} />
      <T variant="small" center color={t.muted}>Your routes, trips and where you are are never shared. Only this place, its description and the photos you pick.</T>
    </ScrollView>
  );
}

function Field({ label, value, onChange, max, multiline }: { label: string; value: string; onChange: (s: string) => void; max: number; multiline?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Row style={{ justifyContent: 'space-between' }}><T variant="eyebrow">{label}</T><T variant="small">{value.length}/{max}</T></Row>
      <TextInput value={value} onChangeText={onChange} maxLength={max} multiline={multiline} accessibilityLabel={label}
        style={{ backgroundColor: t.card, color: t.text, borderRadius: radius.md, padding: 12, fontSize: 16, minHeight: multiline ? 96 : undefined, textAlignVertical: multiline ? 'top' : 'center', borderWidth: 1, borderColor: t.border }} />
    </View>
  );
}

function Consent({ value, onChange, text }: { value: boolean; onChange: (v: boolean) => void; text: string }) {
  const t = useTheme();
  return (
    <Row gap={10} style={{ alignItems: 'flex-start' }}>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: t.primary, false: t.border }} thumbColor="#fff" accessibilityLabel={text} />
      <T variant="small" style={{ flex: 1 }}>{text}</T>
    </Row>
  );
}
