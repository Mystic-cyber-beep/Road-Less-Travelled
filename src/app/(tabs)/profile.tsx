import { router, useFocusEffect } from 'expo-router';
import { appBuildLabel } from '../../services/buildInfo';
import { photoStats } from '../../services/placeGallery';
import React, { useEffect, useState } from 'react';
import { Platform, Alert, Linking, Pressable, ScrollView, View } from 'react-native';
import { LEGAL } from '../../config/legal';
import { disableSteps, enableSteps, stepsEnabled } from '../../services/steps';
import { firstsOn, setFirsts } from '../../services/smallSteps';
import { Ionicons } from '@expo/vector-icons';
import { ScreenHeader, StatusShield, BrandLockup } from '../../components/brand';
import { useWanderer } from '../../services/wanderer';
import { Avatar, BigRow, Button, Chip, IconName, Input, ListItem, Row, Section, T, ToggleRow } from '../../components/ui';
import { saveMe, savePrefs } from '../../services/bootstrap';
import { autoTrackLabel } from '../../services/autoTrack';
import { SHOW } from '../../config/release';
import { NAV_NAME, NavApp } from '../../core/navApps';
import { phone, setNavApp, useNavPref } from '../../services/navigation';
import { useApp } from '../../state/store';
import { PALETTES, PaletteId, ROAD_COLORS, BIG_FONT, colorName, themeFor, useTheme } from '../../theme';
import { useTabClearance } from '../../components/tabBar';
import { DayNight, MapChips } from '../../components/PosterPicker';

const BOLD: PaletteId[] = ['gulf', 'earth', 'afterdark'];

/** One set of colours, shown as what it looks like: its ground, its big words and its button. */
function Look({ id, tall }: { id: PaletteId; tall?: boolean }) {
  const t = useTheme(), sel = useApp((s) => s.palette) === id, p = PALETTES.find((x) => x.id === id)!, v = themeFor(id, t.dark);
  return (
    <Pressable testID={`colours-${id}`} onPress={() => savePrefs({ palette: id })} accessibilityRole="radio" accessibilityState={{ checked: sel }} accessibilityLabel={`${p.name} colours: ${p.blurb}${sel ? ', chosen' : ''}`}
      style={({ pressed }) => [tall ? { flex: 1, minHeight: 150 } : { width: '48%', flexGrow: 1, minHeight: 92 }, { borderRadius: 18, padding: 12, justifyContent: 'space-between', backgroundColor: v.header, borderWidth: 3, borderColor: sel ? t.text : 'transparent' }, pressed && { opacity: 0.8 }]}>
      <T cap={1.15} color={v.headerText} style={{ fontFamily: BIG_FONT, fontSize: tall ? 23 : 19, lineHeight: tall ? 25 : 22 }}>{p.name}{id === 'forest' ? ' (original)' : ''}</T>
      <Row gap={6} style={{ justifyContent: 'space-between', marginTop: 10 }}>
        <View style={{ backgroundColor: v.bg, borderRadius: 12, padding: 5 }}><View style={{ width: 36, height: 16, borderRadius: 8, backgroundColor: v.cta }} /></View>
        {sel ? <Ionicons name="checkmark-circle" size={26} color={v.headerText} /> : null}
      </Row>
    </Pressable>
  );
}

/** A plain row that opens where it is: what is inside stays out of the way until somebody wants it. */
function Fold({ icon, title, sub, children, testID }: { icon: IconName; title: string; sub?: string; children: React.ReactNode; testID?: string }) {
  const t = useTheme(), [open, setOpen] = useState(false);
  return (
    <View>
      <BigRow testID={testID} icon={icon} title={title} sub={sub} label={`${title}${sub ? `, ${sub}` : ''}. ${open ? 'Open. Press to close' : 'Press to open'}`} onPress={() => setOpen((x) => !x)} right={<Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={t.muted} />} />
      {open ? <View style={{ gap: 10, paddingLeft: 12, paddingBottom: 14 }}>{children}</View> : null}
    </View>
  );
}

export default function Profile() {
  const t = useTheme();
  const clear = useTabClearance();
  const me = useApp((s) => s.me);
  const cloud = useApp((s) => s.cloud);
  const themePref = useApp((s) => s.themePref);
  const palette = useApp((s) => s.palette);
  const [moreLooks, setMoreLooks] = useState(!BOLD.includes(palette)); // the one you have is always in sight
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
      <ScreenHeader plain title={me.name || 'You'} subtitle="Your look, your family, your privacy" />
      <View style={{ paddingHorizontal: 20, gap: 4 }}>
      <Pressable onPress={() => router.push('/picture')} accessibilityRole="button" accessibilityLabel="Change your picture" style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 18, paddingVertical: 6 }, pressed && { opacity: 0.7 }]}>
        <Avatar mine color={me.color} size={104} />
        <View style={{ flex: 1 }}><T variant="display">That’s you on the map</T><T color={t.primary} style={{ fontWeight: '800' }}>Change your picture</T></View>
      </Pressable>

      <Section title="Your colours">
        <View accessibilityRole="radiogroup" style={{ gap: 10 }}>
          <Row gap={10} style={{ alignItems: 'stretch' }}>{BOLD.map((id) => <Look key={id} id={id} tall />)}</Row>
          {moreLooks ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>{PALETTES.filter((p) => !BOLD.includes(p.id)).map((p) => <Look key={p.id} id={p.id} />)}</View>
            : <Button testID="colours-more" title="More colours" kind="secondary" onPress={() => setMoreLooks(true)} />}
        </View>
      </Section>

      <View style={{ marginTop: 22 }}>
        <Fold icon="person-outline" title="Your name and road colour" sub="How you look to your family">
          <Input value={name} onChangeText={setName} onEndEditing={() => name.trim() && saveMe({ name: name.trim() })} placeholder="Your name" maxLength={30} />
        <T variant="displaySm">Your road colour</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {ROAD_COLORS.map((c) => (
            <Pressable key={c} onPress={() => saveMe({ color: c })} accessibilityRole="radio" accessibilityState={{ selected: me.color === c }} accessibilityLabel={`Road colour: ${colorName(c)}`}
              style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: c, borderWidth: me.color === c ? 4 : 0, borderColor: t.text }} />
          ))}
        </View>
        </Fold>
        <Fold icon="map-outline" title="Map, light and distances" sub="Day or night, kilometres or miles" testID="profile-map">
          <View style={{ paddingVertical: 12, gap: 8 }}>
            <T style={{ fontWeight: '600' }}>Appearance</T>
            <Row gap={8} style={{ flexWrap: 'wrap' }}>
              {(['system', 'light', 'dark'] as const).map((m) => (
                <Chip key={m} label={m === 'system' ? 'Automatic' : m === 'light' ? 'Light' : 'Dark'} icon={m === 'system' ? 'phone-portrait' : m === 'light' ? 'sunny' : 'moon'} selected={themePref === m} onPress={() => savePrefs({ themePref: m })} />
              ))}
            </Row>
          </View>
          <View style={{ paddingVertical: 12, gap: 8 }}>
            {SHOW.posterMaps ? <><T style={{ fontWeight: '600' }}>Map</T><MapChips /></> : <>
              <T style={{ fontWeight: '600' }}>Day or night map</T>
              <T variant="small">Automatic matches the app. Day is the brightest, even with a dark app.</T>
              <DayNight />
            </>}
          </View>
          <View style={{ paddingVertical: 12, gap: 8 }}>
            <T style={{ fontWeight: '600' }}>Distances</T>
            <Row gap={8} style={{ flexWrap: 'wrap' }}>
              {(['auto', 'km', 'mi'] as const).map((u) => (
                <Chip key={u} label={u === 'auto' ? 'Automatic' : u === 'km' ? 'Kilometres' : 'Miles'} selected={(settings.units ?? 'auto') === u} onPress={() => savePrefs({ settings: { ...settings, units: u } })} />
              ))}
            </Row>
          </View>
        </Fold>
        <Fold icon="radio-button-on-outline" title="Recording" sub={autoTrackLabel(autoTrack)} testID="profile-recording">
          <ListItem icon="car-sport" title="Automatic recording" subtitle={autoTrackLabel(autoTrack)} onPress={() => router.push('/auto-recording')} />
          <ListItem icon="navigate-circle-outline" title="Map appearance" subtitle="Your vehicle or walker, and the trail behind it" onPress={() => router.push('/map-look')} />
          <ListItem icon="apps" title="Home screen widgets" subtitle="Start and stop from your home screen" onPress={() => router.push('/tracking-help')} />
          <ListItem icon="footsteps" title="Your circle" subtitle="Watch the ground you’ve covered grow. Only you see it." onPress={() => router.push('/circle')} />
          <ToggleRow icon="sunny-outline" title="First times" subtitle="A quiet card, once, when you do something for the first time. Stays on this phone. No reminders." value={firsts}
            onChange={(v) => { setFirstsOn(v); setFirsts(v).catch(() => {}); }} />
          <ToggleRow icon="walk" title="Count steps on walks" value={steps}
            subtitle="Uses your phone’s step counter while you record a walk. Steps stay on this phone."
            onChange={async (v) => {
              if (!v) { await disableSteps(); setSteps(false); return; }
              const r = await enableSteps();
              if (!r.ok) Alert.alert('Step counting', r.reason ?? 'Not available on this phone.');
              setSteps(r.ok);
            }} />
          <ListItem icon="battery-charging" title="Reliable recording" subtitle={Platform.OS === 'ios' ? 'Location permission and tips' : 'Permissions & Samsung battery settings'} onPress={() => router.push('/tracking-help')} />
        </Fold>
        <Fold icon="trail-sign-outline" title="Roads and directions" sub="Dirt roads, detours and your maps app">
          <ListItem icon="flag-outline" title="Reported places" subtitle={SHOW.testTools ? 'Review queue (test mode, this phone)' : 'Places you said were wrong, hidden on this phone'} onPress={() => router.push('/place-reports')} />
          <ToggleRow icon="trail-sign" title="Include unsealed roads" subtitle="Gravel roads and tracks in Surprise Me and exploration routes" value={settings.allowUnsealed} onChange={(v) => savePrefs({ settings: { ...settings, allowUnsealed: v } })} />
          <ToggleRow icon="car-sport" title="Include 4WD-only tracks" subtitle="Only if your vehicle is suitable" value={settings.allow4wd} onChange={(v) => savePrefs({ settings: { ...settings, allow4wd: v } })} />
          <View style={{ paddingVertical: 12, gap: 8 }}>
            <T style={{ fontWeight: '600' }}>Exploration route detour</T>
            <T variant="small">How much longer than the fastest way an exploration route may take</T>
            <Row gap={8} style={{ flexWrap: 'wrap' }}>
              {[0.25, 0.5, 1].map((d) => <Chip key={d} label={`+${d * 100}%`} selected={settings.maxDetour === d} onPress={() => savePrefs({ settings: { ...settings, maxDetour: d } })} />)}
            </Row>
          </View>
          <View style={{ paddingVertical: 12, gap: 8 }}>
            <T style={{ fontWeight: '600' }}>Directions open in</T>
            <T variant="small">{navApp === 'waze' ? 'Waze is for driving, one place at a time. Walks use another maps app.' : 'The maps app you like best'}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {([null, 'waze', 'google', ...(phone().os === 'ios' ? ['apple' as const] : [])] as (NavApp | null)[]).map((a) => <Chip key={a ?? 'ask'} label={a ? NAV_NAME[a] : 'Ask me'} selected={navApp === a} onPress={() => { setNavApp(a); }} />)}
            </View>
          </View>
        </Fold>
        <Fold icon="people-outline" title="Family and sharing" sub={cloud.familyName || 'Who sees what, and your trip purposes'} testID="profile-family">
          <ListItem icon="color-palette" title="Trip purposes" onPress={() => router.push('/purposes')}
            subtitle="Adventure, Everyday and Work colours, default tag, work privacy" />
          <ListItem icon="people" title="Family" onPress={() => router.push('/family')}
            subtitle={cloud.familyName ? cloud.familyName : 'Share explored roads with your family'} />
          {SHOW.live ? <>
          <ListItem icon="people-circle-outline" title="Share live" onPress={() => router.push('/live')}
            subtitle="Share a journey, meet up or drive in convoy. Off until you start it." />
          </> : null}
          <ToggleRow icon="share-social" title="Share my exploration with family" subtitle="Family members can see the roads you’ve explored (never where you are now)."
            value={me.shareHistory} onChange={(v) => saveMe({ shareHistory: v })} />
        </Fold>
        <BigRow icon="cloud-upload-outline" title="Account and backup" onPress={() => router.push('/account')}
          sub={cloud.signedIn ? `Backed up as ${cloud.email}` : cloud.configured ? 'Not signed in: your data is only on this phone' : 'Set up free cloud backup'} />
        <BigRow icon="ribbon-outline" title="Adventure Passport" sub="Milestones, stamps and areas explored" onPress={() => router.push('/stats')} />
        <BigRow icon="compass-outline" title={wanderer ? 'Wanderer is on' : 'Wanderer'} sub="Adventure Planner, insights and recaps" label="Wanderer: plan adventures, see more" onPress={() => router.push('/wanderer')} />
        <BigRow icon="download-outline" title="Offline maps" sub="For country trips without reception" onPress={() => router.push('/offline')} />
        <BigRow icon="shield-checkmark-outline" title="Privacy and your data" sub="Save a copy, delete trips or your account" onPress={() => router.push('/privacy')} />
        <BigRow icon="help-buoy-outline" title="Help" sub="Common questions, and how to reach us" onPress={() => Linking.openURL(LEGAL.support).catch(() => {})} />
      </View>
      <View style={{ alignItems: 'center', marginTop: 28, marginBottom: 6, opacity: 0.9 }}><BrandLockup size={40} tagline /></View>
      <T variant="small" center>{appBuildLabel()}</T>
      {SHOW.testTools ? <PhotoStatsLine /> : null}
      <T variant="small" center>Maps © OpenStreetMap contributors, OpenFreeMap</T>
      </View>
    </ScrollView>
      <StatusShield plain />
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
