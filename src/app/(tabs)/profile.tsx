import { router, useFocusEffect } from 'expo-router';
import { appBuildLabel } from '../../services/buildInfo';
import { photoStats } from '../../services/placeGallery';
import React, { useEffect, useState } from 'react';
import { Platform, Alert, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { LEGAL } from '../../config/legal';
import { disableSteps, enableSteps, stepsEnabled } from '../../services/steps';
import { firstsOn, setFirsts } from '../../services/smallSteps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Patch } from '../../components/art';
import { ScreenHeader, StatusShield, BrandLockup } from '../../components/brand';
import { useWanderer } from '../../services/wanderer';
import { Avatar, Card, Chip, Divider, Input, ListItem, Row, Section, T, ToggleRow } from '../../components/ui';
import { saveMe, savePrefs } from '../../services/bootstrap';
import { autoTrackLabel } from '../../services/autoTrack';
import { SHOW } from '../../config/release';
import { NAV_NAME, NavApp } from '../../core/navApps';
import { phone, setNavApp, useNavPref } from '../../services/navigation';
import { useApp } from '../../state/store';
import { PALETTES, ROAD_COLORS, colorName, themeFor, useTheme } from '../../theme';
import { useTabClearance } from '../../components/tabBar';
import { MAP_PREFS } from '../../services/mapStyle';

const MAP_LABEL = { auto: 'Automatic', day: 'Day', night: 'Night' } as const;

export default function Profile() {
  const t = useTheme();
  const clear = useTabClearance();
  const insets = useSafeAreaInsets();
  const me = useApp((s) => s.me);
  const cloud = useApp((s) => s.cloud);
  const themePref = useApp((s) => s.themePref);
  const palette = useApp((s) => s.palette);
  const mapPref = useApp((s) => s.mapPref);
  const settings = useApp((s) => s.settings);
  const autoTrack = useApp((s) => s.autoTrack);
  const navApp = useNavPref().drive ?? null;
  const [name, setName] = useState(me.name);
  const wanderer = useWanderer();
  const [steps, setSteps] = useState(false);
  const [firsts, setFirstsOn] = useState(true);
  useFocusEffect(React.useCallback(() => { firstsOn().then(setFirstsOn).catch(() => {}); }, []));
  useEffect(() => { stepsEnabled().then(setSteps).catch(() => {}); }, []);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
    <ScrollView style={{ backgroundColor: t.bg }} contentContainerStyle={{ paddingBottom: clear }} keyboardShouldPersistTaps="handled">
      <ScreenHeader eyebrow="Profile" title={me.name || 'You'} subtitle="Your colours, family, backup and privacy" seed={29} />
      <View style={{ padding: 16 }}>
      <Pressable onPress={() => router.push('/wanderer')} accessibilityRole="button" accessibilityLabel="Wanderer: plan adventures, see more"
        style={({ pressed }) => [{ backgroundColor: t.header, borderWidth: t.dark ? 1 : 0, borderColor: t.border, borderRadius: 20, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 14, overflow: 'hidden', marginBottom: 16 }, pressed && { opacity: 0.85 }]}>
        <Patch motif="compass" palette="gold" shape="hex" size={56} />
        <View style={{ flex: 1 }}>
          <T style={{ color: t.headerMuted, fontSize: 11, fontWeight: '800', letterSpacing: 1.4 }}>{wanderer ? 'WANDERER IS ON' : 'WANDERER'}</T>
          <T style={{ color: t.headerText, fontFamily: 'Barlow_700Bold', fontSize: 19 }}>Plan adventures, see more</T>
          <T style={{ color: t.headerMuted, fontSize: 13 }}>Adventure Planner, insights and recaps</T>
        </View>
        <Ionicons name="chevron-forward" size={22} color={t.headerText} />
      </Pressable>
      <Card style={{ gap: 16 }}>
        <Row>
          <Pressable onPress={() => router.push('/picture')} accessibilityRole="button" accessibilityLabel="Change your picture">
            <Avatar mine color={me.color} size={72} />
            <View style={{ position: 'absolute', right: -2, bottom: -2, width: 26, height: 26, borderRadius: 13, backgroundColor: t.cta, borderWidth: 2, borderColor: t.card, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="pencil" size={12} color={t.ctaText} /></View>
          </Pressable>
          <View style={{ flex: 1 }}>
            <Input value={name} onChangeText={setName} onEndEditing={() => name.trim() && saveMe({ name: name.trim() })} placeholder="Your name" maxLength={30} />
          </View>
        </Row>
        <T variant="label">Your road colour</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {ROAD_COLORS.map((c) => (
            <Pressable key={c} onPress={() => saveMe({ color: c })} accessibilityRole="radio" accessibilityState={{ selected: me.color === c }} accessibilityLabel={`Road colour: ${colorName(c)}`}
              style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: c, borderWidth: me.color === c ? 4 : 0, borderColor: t.text }} />
          ))}
        </View>
      </Card>

      <Section title="Family & backup">
        <Card style={{ paddingVertical: 4 }}>
          <ListItem icon="color-palette" title="Trip purposes" onPress={() => router.push('/purposes')}
            subtitle="Adventure, Everyday and Work colours, default tag, work privacy" />
          <Divider />
          <ListItem icon="cloud-upload" title="Account & backup" onPress={() => router.push('/account')}
            subtitle={cloud.signedIn ? `Backed up as ${cloud.email}` : cloud.configured ? 'Not signed in — your data is only on this phone' : 'Set up free cloud backup'} />
          <Divider />
          <ListItem icon="people" title="Family" onPress={() => router.push('/family')}
            subtitle={cloud.familyName ? cloud.familyName : 'Share explored roads with your family'} />
          <Divider />
          {SHOW.live ? <>
          <ListItem icon="people-circle-outline" title="Share live" onPress={() => router.push('/live')}
            subtitle="Share a journey, meet up or drive in convoy. Off until you start it." />
          <Divider />
          </> : null}
          <ToggleRow icon="share-social" title="Share my exploration with family" subtitle="Family members can see the roads you’ve explored (never where you are now)."
            value={me.shareHistory} onChange={(v) => saveMe({ shareHistory: v })} />
        </Card>
      </Section>

      <Section title="Recording">
        <Card style={{ paddingVertical: 4 }}>
          <ListItem icon="car-sport" title="Automatic recording" subtitle={autoTrackLabel(autoTrack)} onPress={() => router.push('/auto-recording')} />
          <ListItem icon="ribbon-outline" title="Adventure Passport" subtitle="Milestones, stamps and areas explored" onPress={() => router.push('/stats')} />
          <ListItem icon="bookmarks-outline" title="My Pins" subtitle="Boards, trips and places you saved" onPress={() => router.dismissTo('/boards')} />
          <ListItem icon="flag-outline" title="Reported places" subtitle={SHOW.testTools ? 'Review queue (test mode, this phone)' : 'Places you said were wrong, hidden on this phone'} onPress={() => router.push('/place-reports')} />
          <Divider />
          <ListItem icon="navigate-circle-outline" title="Map appearance" subtitle="Your vehicle or walker, and the trail behind it" onPress={() => router.push('/map-look')} />
          <Divider />
          <ListItem icon="apps" title="Home screen widgets" subtitle="Start and stop from your home screen" onPress={() => router.push('/tracking-help')} />
          <Divider />
          <ListItem icon="footsteps" title="Your circle" subtitle="Watch the ground you’ve covered grow. Only you see it." onPress={() => router.push('/circle')} />
          <Divider />
          <ToggleRow icon="sunny-outline" title="First times" subtitle="A quiet card, once, when you do something for the first time. Stays on this phone. No reminders." value={firsts}
            onChange={(v) => { setFirstsOn(v); setFirsts(v).catch(() => {}); }} />
          <Divider />
          <ToggleRow icon="walk" title="Count steps on walks" value={steps}
            subtitle="Uses your phone’s step counter while you record a walk. Steps stay on this phone."
            onChange={async (v) => {
              if (!v) { await disableSteps(); setSteps(false); return; }
              const r = await enableSteps();
              if (!r.ok) Alert.alert('Step counting', r.reason ?? 'Not available on this phone.');
              setSteps(r.ok);
            }} />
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
          <Divider />
          <View style={{ paddingVertical: 12, gap: 8 }}>
            <T style={{ fontWeight: '600' }}>Directions open in</T>
            <T variant="small">{navApp === 'waze' ? 'Waze is for driving, one place at a time. Walks use another maps app.' : 'The maps app you like best'}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {([null, 'waze', 'google', ...(phone().os === 'ios' ? ['apple' as const] : [])] as (NavApp | null)[]).map((a) => <Chip key={a ?? 'ask'} label={a ? NAV_NAME[a] : 'Ask me'} selected={navApp === a} onPress={() => { setNavApp(a); }} />)}
            </View>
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
            <T style={{ fontWeight: '600' }}>Day or night map</T>
            <T variant="small">Automatic matches the app. Day is the brightest, even with a dark app.</T>
            <Row gap={8} style={{ flexWrap: 'wrap' }}>
              {MAP_PREFS.map((m) => (
                <Chip key={m} label={MAP_LABEL[m]} spoken={`Map: ${MAP_LABEL[m]}`} icon={m === 'auto' ? 'phone-portrait' : m === 'day' ? 'sunny' : 'moon'} selected={mapPref === m} onPress={() => savePrefs({ mapPref: m })} />
              ))}
            </Row>
          </View>
          <Divider />
          <View style={{ paddingVertical: 12, gap: 8 }}>
            <T style={{ fontWeight: '600' }}>Colours</T>
            <T variant="small">Forest is the original. Maps, road colours and photos stay the same.</T>
            <Row gap={8} style={{ flexWrap: 'wrap' }}>
              {PALETTES.map((p) => {
                const pv = themeFor(p.id, t.dark);
                const sel = palette === p.id;
                return (
                  <Pressable key={p.id} onPress={() => savePrefs({ palette: p.id })} accessibilityRole="radio" accessibilityState={{ checked: sel }}
                    accessibilityLabel={`${p.name} colours: ${p.blurb}${sel ? ', chosen' : ''}`}
                    style={{ width: '47%', borderRadius: 14, borderWidth: sel ? 2.5 : 1, borderColor: sel ? t.cta : t.border, overflow: 'hidden', backgroundColor: pv.bg }}>
                    <View style={{ height: 34, backgroundColor: pv.header, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, gap: 6 }}>
                      <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: pv.cta }} />
                      <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: pv.sage }} />
                      <View style={{ flex: 1 }} />
                      {sel ? <Ionicons name="checkmark-circle" size={18} color={pv.headerText} /> : null}
                    </View>
                    <View style={{ padding: 10, gap: 4 }}>
                      <Text style={{ color: pv.text, fontWeight: '700' }}>{p.name}{p.id === 'forest' ? ' (original)' : ''}</Text>
                      <Text style={{ color: pv.muted, fontSize: 12 }} numberOfLines={2}>{p.blurb}</Text>
                      <View style={{ alignSelf: 'flex-start', marginTop: 2, backgroundColor: pv.cta, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 }}>
                        <Text style={{ color: pv.ctaText, fontSize: 11, fontWeight: '700' }}>Explore</Text>
                      </View>
                    </View>
                  </Pressable>
                );
              })}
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
          <ListItem icon="battery-charging" title="Reliable recording" subtitle={Platform.OS === 'ios' ? 'Location permission and tips' : 'Permissions & Samsung battery settings'} onPress={() => router.push('/tracking-help')} />
          <Divider />
          <ListItem icon="shield-checkmark" title="Privacy & your data" subtitle="Export, delete journeys, delete account" onPress={() => router.push('/privacy')} />
          <Divider />
          <ListItem icon="help-buoy" title="Help & support" subtitle="Common questions, and how to reach us" onPress={() => Linking.openURL(LEGAL.support).catch(() => {})} />
        </Card>
      </Section>
      <View style={{ alignItems: 'center', marginTop: 28, marginBottom: 6, opacity: 0.9 }}><BrandLockup size={40} tagline /></View>
      <T variant="small" center>{appBuildLabel()}</T>
      {SHOW.testTools ? <PhotoStatsLine /> : null}
      <T variant="small" center>Maps © OpenStreetMap contributors, OpenFreeMap</T>
      </View>
    </ScrollView>
      <StatusShield />
    </View>
  );
}

/** How place photos have loaded on this phone (counts only), for testing. */
function PhotoStatsLine() {
  const [s, setS] = React.useState<Awaited<ReturnType<typeof photoStats>>>(null);
  useFocusEffect(React.useCallback(() => { photoStats().then(setS).catch(() => {}); }, []));
  if (!s) return null;
  const shown = s.bundled.shown + s.online.shown, failed = s.bundled.failed + s.online.failed;
  return <T variant="small" center>Place photos on this phone: {shown} shown ({s.bundled.shown} built in) · {failed} didn’t load</T>;
}
