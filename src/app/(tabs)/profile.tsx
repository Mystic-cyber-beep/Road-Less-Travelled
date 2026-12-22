import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Card, Chip, Divider, Input, ListItem, Row, Section, T, ToggleRow } from '../../components/ui';
import { saveMe, savePrefs } from '../../services/bootstrap';
import { autoTrackLabel } from '../../services/autoTrack';
import { useApp } from '../../state/store';
import { PROFILE_EMOJI, ROAD_COLORS, useTheme } from '../../theme';

export default function Profile() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const me = useApp((s) => s.me);
  const cloud = useApp((s) => s.cloud);
  const themePref = useApp((s) => s.themePref);
  const settings = useApp((s) => s.settings);
  const autoTrack = useApp((s) => s.autoTrack);
  const [name, setName] = useState(me.name);
  const [pickEmoji, setPickEmoji] = useState(false);

  return (
    <ScrollView style={{ backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, paddingTop: insets.top + 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Card style={{ gap: 16 }}>
        <Row>
          <Pressable onPress={() => setPickEmoji(!pickEmoji)} accessibilityLabel="Change icon">
            <Avatar emoji={me.emoji} color={me.color} size={64} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Input value={name} onChangeText={setName} onEndEditing={() => name.trim() && saveMe({ name: name.trim() })} placeholder="Your name" maxLength={30} />
          </View>
        </Row>
        {pickEmoji ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {PROFILE_EMOJI.map((e) => (
              <Pressable key={e} onPress={() => { saveMe({ emoji: e }); setPickEmoji(false); }} style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: me.emoji === e ? t.primary + '33' : t.cardAlt, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontSize: 22 }}>{e}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        <T variant="label">Your road colour</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {ROAD_COLORS.map((c) => (
            <Pressable key={c} onPress={() => saveMe({ color: c })} accessibilityLabel={`Colour ${c}`}
              style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: c, borderWidth: me.color === c ? 4 : 0, borderColor: t.text }} />
          ))}
        </View>
      </Card>

      <Section title="Family & backup">
        <Card style={{ paddingVertical: 4 }}>
          <ListItem icon="cloud-upload" title="Account & backup" onPress={() => router.push('/account')}
            subtitle={cloud.signedIn ? `Backed up as ${cloud.email}` : cloud.configured ? 'Not signed in — your data is only on this phone' : 'Set up free cloud backup'} />
          <Divider />
          <ListItem icon="people" title="Family" onPress={() => router.push('/family')}
            subtitle={cloud.familyName ? cloud.familyName : 'Share explored roads with your family'} />
          <Divider />
          <ToggleRow icon="share-social" title="Share my exploration with family" subtitle="Family members can see the roads you’ve explored (never your live location)."
            value={me.shareHistory} onChange={(v) => saveMe({ shareHistory: v })} />
        </Card>
      </Section>

      <Section title="Recording">
        <Card style={{ paddingVertical: 4 }}>
          <ListItem icon="car-sport" title="Automatic recording" subtitle={autoTrackLabel(autoTrack)} onPress={() => router.push('/auto-recording')} />
          <Divider />
          <ListItem icon="apps" title="Home screen widgets" subtitle="Start and stop from your home screen" onPress={() => router.push('/tracking-help')} />
        </Card>
      </Section>

      <Section title="Exploring preferences">
        <Card style={{ paddingVertical: 4 }}>
          <ToggleRow icon="trail-sign" title="Include unsealed roads" subtitle="Gravel roads and tracks in Surprise Me and exploration routes" value={settings.allowUnsealed} onChange={(v) => savePrefs({ settings: { ...settings, allowUnsealed: v } })} />
          <Divider />
          <ToggleRow icon="car-sport" title="Include 4WD-only tracks" subtitle="Only if your vehicle is suitable" value={settings.allow4wd} onChange={(v) => savePrefs({ settings: { ...settings, allow4wd: v } })} />
          <Divider />
          <View style={{ paddingVertical: 12, gap: 8 }}>
            <T style={{ fontWeight: '600' }}>Exploration route detour</T>
            <T variant="small">How much longer than the fastest way an exploration route may take</T>
            <Row gap={8}>
              {[0.25, 0.5, 1].map((d) => <Chip key={d} label={`+${d * 100}%`} selected={settings.maxDetour === d} onPress={() => savePrefs({ settings: { ...settings, maxDetour: d } })} />)}
            </Row>
          </View>
        </Card>
      </Section>

      <Section title="App">
        <Card style={{ paddingVertical: 4 }}>
          <View style={{ paddingVertical: 12, gap: 8 }}>
            <T style={{ fontWeight: '600' }}>Appearance</T>
            <Row gap={8}>
              {(['system', 'light', 'dark'] as const).map((m) => (
                <Chip key={m} label={m === 'system' ? 'Automatic' : m === 'light' ? 'Light' : 'Dark'} icon={m === 'system' ? 'phone-portrait' : m === 'light' ? 'sunny' : 'moon'} selected={themePref === m} onPress={() => savePrefs({ themePref: m })} />
              ))}
            </Row>
          </View>
          <Divider />
          <View style={{ paddingVertical: 12, gap: 8 }}>
            <T style={{ fontWeight: '600' }}>Distances</T>
            <Row gap={8}>
              {(['auto', 'km', 'mi'] as const).map((u) => (
                <Chip key={u} label={u === 'auto' ? 'Automatic' : u === 'km' ? 'Kilometres' : 'Miles'} selected={(settings.units ?? 'auto') === u} onPress={() => savePrefs({ settings: { ...settings, units: u } })} />
              ))}
            </Row>
          </View>
          <Divider />
          <ListItem icon="download" title="Offline maps" subtitle="Download areas for country trips without reception" onPress={() => router.push('/offline')} />
          <Divider />
          <ListItem icon="battery-charging" title="Reliable recording" subtitle="Permissions & Samsung battery settings" onPress={() => router.push('/tracking-help')} />
          <Divider />
          <ListItem icon="shield-checkmark" title="Privacy & your data" subtitle="Export, delete journeys, delete account" onPress={() => router.push('/privacy')} />
        </Card>
      </Section>
      <T variant="small" center style={{ marginTop: 24 }}>Road Less Travelled 1.0 · Maps © OpenStreetMap contributors, OpenFreeMap</T>
    </ScrollView>
  );
}
