import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { ReactNode, useEffect, useState } from 'react';
import { Alert, Linking, Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BigFigure } from '../../components/LittleScene';
import { DayNight, MapChips } from '../../components/PosterPicker';
import { BrandLockup, ScreenHeader, StatusShield } from '../../components/brand';
import { Avatar, BigRow, Button, Card, Chip, IconName, Input, ListItem, Row, Section, SquareButton, T, ToggleRow } from '../../components/ui';
import { LEGAL } from '../../config/legal';
import { SHOW } from '../../config/release';
import { WorkChoice } from '../../components/WorkChoice';
import { Figure, WHO, WHO_LABEL, personId } from '../../core/figure';
import { NAV_NAME, NavApp } from '../../core/navApps';
import { WALKERS } from '../../core/vehicleMarkers';
import { autoTrackLabel } from '../../services/autoTrack';
import { saveMe, savePrefs } from '../../services/bootstrap';
import { backupLine, backupWords } from '../../core/backupWords';
import { countBackup } from '../../services/sync';
import { appBuildLabel } from '../../services/buildInfo';
import { setLook, useLook } from '../../services/mapLook';
import { phone, setNavApp, useNavPref } from '../../services/navigation';
import { photoStats } from '../../services/placeGallery';
import { firstsOn, setFirsts } from '../../services/smallSteps';
import { disableSteps, enableSteps, stepsEnabled } from '../../services/steps';
import { useApp } from '../../state/store';
import { ALWAYS_DARK, BIG_FONT, PALETTES, PaletteId, ROAD_COLORS, ThemePref, colorName, themeFor, useTheme } from '../../theme';

/** Everything behind Profile, one clean page for each of its rows (profilePages.test.ts lists what lives where). */
export default function SettingsPage() {
  const t = useTheme(), insets = useSafeAreaInsets(), { page } = useLocalSearchParams<{ page: string }>();
  const [title, Body] = PAGES[page as keyof typeof PAGES] ?? PAGES.help;
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 40 }} keyboardShouldPersistTaps="handled">
        <ScreenHeader plain title={title} right={<SquareButton icon="close" label="Close" onPress={() => (router.canGoBack() ? router.back() : router.dismissTo('/profile'))} />} />
        <View style={{ paddingHorizontal: 20, paddingTop: 10, gap: 4 }}><Body /></View>
      </ScrollView>
      <StatusShield plain />
    </View>
  );
}

const ROWS: [string, IconName, string][] = [
  ['look', 'person-outline', 'My look'],
  ['recording', 'radio-button-on-outline', 'Recording'],
  ['family', 'people-outline', 'Family and sharing'],
  ['map', 'map-outline', 'Maps and distances'],
  ['privacy', 'shield-checkmark-outline', 'Privacy and backup'],
  ['help', 'help-buoy-outline', 'Help'],
];
/** One quiet way in from Profile, to one clean page for each of these. */
function All() {
  return <>{ROWS.map(([page, icon, title]) => <BigRow key={page} testID={`settings-${page}`} icon={icon} title={title} onPress={() => router.push({ pathname: '/settings/[page]', params: { page } })} />)}</>;
}

const PAGES = {
  all: ['Settings', All],
  look: ['My look', Look],
  recording: ['Recording', Recording],
  family: ['Family and sharing', Family],
  map: ['Maps and distances', Maps],
  privacy: ['Privacy and backup', Privacy],
  help: ['Help', Help],
} as const satisfies Record<string, readonly [string, () => ReactNode]>;

const BOLD: PaletteId[] = ['gulf', 'earth', 'afterdark'];

/** One set of colours, shown as what it looks like: its ground, its big words and its button. */
function Colours({ id, tall }: { id: PaletteId; tall?: boolean }) {
  const t = useTheme(), sel = useApp((s) => s.palette) === id, p = PALETTES.find((x) => x.id === id)!, v = themeFor(id, t.dark);
  return (
    <Pressable testID={`colours-${id}`} onPress={() => savePrefs({ palette: id })} accessibilityRole="radio" accessibilityState={{ checked: sel }} accessibilityLabel={`${p.name} colours: ${p.blurb}${sel ? ', chosen' : ''}`}
      style={({ pressed }) => [tall ? { flex: 1, minHeight: 150 } : { minWidth: '48%', flexGrow: 1, minHeight: 92 }, { borderRadius: 18, padding: 12, justifyContent: 'space-between', backgroundColor: v.header, borderWidth: 3, borderColor: sel ? t.text : 'transparent' }, pressed && { opacity: 0.8 }]}>
      <T cap={1.15} color={v.headerText} style={{ fontFamily: BIG_FONT, fontSize: tall ? 23 : 19, lineHeight: tall ? 25 : 22 }}>{p.name}{id === 'forest' ? ' (original)' : ''}</T>
      <Row gap={6} style={{ justifyContent: 'space-between', marginTop: 10 }}>
        <View style={{ backgroundColor: v.bg, borderRadius: 12, padding: 5 }}><View style={{ width: 26, height: 16, borderRadius: 8, backgroundColor: v.cta }} /></View>
        {sel ? <Ionicons name="checkmark-circle" size={26} color={v.headerText} /> : null}
      </Row>
    </Pressable>
  );
}

const LIGHT: [ThemePref, string, IconName][] = [['light', 'Always light', 'sunny-outline'], ['dark', 'Always dark', 'moon-outline'], ['system', 'Follow my phone', 'phone-portrait-outline']];
/** Whether the pages are light or dark. Photos and map prints never change, and the big map turns dark with the phone by itself. */
function LightDark() {
  const t = useTheme(), themePref = useApp((s) => s.themePref), palette = useApp((s) => s.palette);
  if (ALWAYS_DARK.includes(palette)) return <T>After dark is always dark. Pick other colours above to have it light.</T>;
  return (
    <View accessibilityRole="radiogroup">
      {LIGHT.map(([m, title, icon]) => (
        <Pressable key={m} testID={`light-${m}`} onPress={() => savePrefs({ themePref: m })} accessibilityRole="radio" accessibilityState={{ checked: themePref === m }} accessibilityLabel={title}
          style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 54 }, pressed && { opacity: 0.6 }]}>
          <Ionicons name={icon} size={24} color={t.primary} />
          <T style={{ flex: 1, fontSize: 18, lineHeight: 24, fontWeight: themePref === m ? '800' : '600' }}>{title}</T>
          <Ionicons name={themePref === m ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={themePref === m ? t.primary : t.muted} />
        </Pressable>
      ))}
      <T variant="small">Your photos stay as you took them. The map turns dark when your phone does.</T>
    </View>
  );
}

function Look() {
  const t = useTheme(), me = useApp((s) => s.me), palette = useApp((s) => s.palette), look = useLook();
  const [name, setName] = useState(me.name), [more, setMore] = useState(!BOLD.includes(palette)); // the one you have is always in sight
  // three across only where the longest word and the tick both fit whole; otherwise one under the other
  const { width, fontScale } = useWindowDimensions(), side = (width - 60) / 3 - 30 >= 66 * Math.min(1.15, fontScale);
  const carry = WALKERS.find((m) => m === look.walk) ?? 'walk';
  return (
    <>
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: 12 }}>
        {WHO.map((who) => {
          const f: Figure = { skin: null, hair: null, ...look.figure, who }, on = look.figure?.who === who;
          return (
            <Pressable key={who} testID={`figure-${who}`} onPress={() => { setLook({ figure: f, walk: carry }).catch(() => {}); }} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={WHO_LABEL[who]}
              style={{ flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: 20, borderWidth: 3, borderColor: on ? t.text : 'transparent', backgroundColor: t.cardAlt }}>
              <View style={{ width: 110, height: 128, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}><BigFigure marker={personId(f, carry)} size={168} /></View>
            </Pressable>
          );
        })}
      </View>
      <BigRow testID="look-figure" icon="shirt-outline" title="Skin, hair, car and trail" onPress={() => router.push('/map-look')} />
      <Pressable onPress={() => router.push('/picture')} accessibilityRole="button" accessibilityLabel="Your picture, beside your name" style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60 }, pressed && { opacity: 0.6 }]}>
        <Avatar mine color={me.color} size={40} /><T variant="displaySm" style={{ flex: 1 }}>Your picture</T><Ionicons name="chevron-forward" size={20} color={t.muted} />
      </Pressable>
      <Section title="The app’s colours">
        <View accessibilityRole="radiogroup" style={{ gap: 10 }}>
          <View style={{ flexDirection: side ? 'row' : 'column', gap: 10 }}>{BOLD.map((id) => <Colours key={id} id={id} tall={side} />)}</View>
          {more ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>{PALETTES.filter((p) => !BOLD.includes(p.id)).map((p) => <Colours key={p.id} id={p.id} />)}</View>
            : <Button testID="colours-more" title="More colours" kind="secondary" onPress={() => setMore(true)} />}
        </View>
      </Section>
      <Section title="Light or dark">
        <LightDark />
      </Section>
      <Section title="Your name">
        <Input value={name} onChangeText={setName} onEndEditing={() => name.trim() && saveMe({ name: name.trim() })} placeholder="Your name" maxLength={30} />
      </Section>
      <Section title="Your roads">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {ROAD_COLORS.map((c) => (
            <Pressable key={c} onPress={() => saveMe({ color: c })} accessibilityRole="radio" accessibilityState={{ selected: me.color === c }} accessibilityLabel={`Road colour: ${colorName(c)}`}
              style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: c, borderWidth: me.color === c ? 4 : 0, borderColor: t.text }} />
          ))}
        </View>
      </Section>
    </>
  );
}

function Recording() {
  const autoTrack = useApp((s) => s.autoTrack), [steps, setSteps] = useState(false);
  const [firsts, setFirstsOn] = useState(true);
  useFocusEffect(React.useCallback(() => { firstsOn().then(setFirstsOn).catch(() => {}); }, []));
  useEffect(() => { stepsEnabled().then(setSteps).catch(() => {}); }, []);
  return (
    <>
      <ListItem icon="car-sport" title="Automatic recording" subtitle={autoTrackLabel(autoTrack)} onPress={() => router.push('/auto-recording')} />
      <ListItem icon="battery-charging" title="Reliable recording" subtitle={Platform.OS === 'ios' ? 'Location permission and tips' : 'Permissions and Samsung battery settings'} onPress={() => router.push('/tracking-help')} />
      <ListItem icon="color-palette" title="Trip purposes" subtitle="What each trip was for, and its colour" onPress={() => router.push('/purposes')} />
      <WorkChoice />
      <ListItem icon="apps" title="Home screen widgets" subtitle="Start and stop from your home screen" onPress={() => router.push('/tracking-help')} />
          <ToggleRow icon="walk" title="Count steps on walks" value={steps}
            subtitle="Uses your phone’s step counter while you record a walk. Steps stay on this phone."
            onChange={async (v) => {
              if (!v) { await disableSteps(); setSteps(false); return; }
              const r = await enableSteps();
              if (!r.ok) Alert.alert('Step counting', r.reason ?? 'Not available on this phone.');
              setSteps(r.ok);
            }} />
      <ListItem icon="footsteps" title="Your circle" subtitle="Watch the ground you’ve covered grow. Only you see it." onPress={() => router.push('/circle')} />
      <ToggleRow icon="sunny-outline" title="First times" subtitle="A quiet card, once, when you do something for the first time. Stays on this phone. No reminders." value={firsts}
        onChange={(v) => { setFirstsOn(v); setFirsts(v).catch(() => {}); }} />
    </>
  );
}

function Family() {
  const me = useApp((s) => s.me), cloud = useApp((s) => s.cloud);
  return (
    <>
      <ListItem icon="people" title="Family" subtitle={cloud.familyName ? cloud.familyName : 'Share explored roads with your family'} onPress={() => router.push('/family')} />
      {SHOW.live ? <ListItem icon="people-circle-outline" title="Share live" subtitle="Share a journey, meet up or drive in convoy. Off until you start it." onPress={() => router.push('/live')} /> : null}
          <ToggleRow icon="share-social" title="Share my exploration with family" subtitle="Family members can see the roads you’ve explored (never where you are now)."
            value={me.shareHistory} onChange={(v) => saveMe({ shareHistory: v })} />
    </>
  );
}

function Maps() {
  const settings = useApp((s) => s.settings), navApp = useNavPref().drive ?? null;
  return (
    <>
          <View style={{ paddingVertical: 12, gap: 8 }}>
            {SHOW.posterMaps ? <><T variant="displaySm">Map</T><MapChips /></> : <>
              <T variant="displaySm">Day or night map</T>
              <T variant="small">Automatic turns dark when your phone does. Day is always bright.</T>
              <DayNight />
            </>}
          </View>
          <View style={{ paddingVertical: 12, gap: 8 }}>
            <T variant="displaySm">Distances</T>
            <Row gap={8} style={{ flexWrap: 'wrap' }}>
              {(['auto', 'km', 'mi'] as const).map((u) => (
                <Chip key={u} label={u === 'auto' ? 'Automatic' : u === 'km' ? 'Kilometres' : 'Miles'} selected={(settings.units ?? 'auto') === u} onPress={() => savePrefs({ settings: { ...settings, units: u } })} />
              ))}
            </Row>
          </View>
          <View style={{ paddingVertical: 12, gap: 8 }}>
            <T variant="displaySm">Directions open in</T>
            <T variant="small">{navApp === 'waze' ? 'Waze is for driving, one place at a time. Walks use another maps app.' : 'The maps app you like best'}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {([null, 'waze', 'google', ...(phone().os === 'ios' ? ['apple' as const] : [])] as (NavApp | null)[]).map((a) => <Chip key={a ?? 'ask'} label={a ? NAV_NAME[a] : 'Ask me'} selected={navApp === a} onPress={() => { setNavApp(a); }} />)}
            </View>
          </View>
          <ToggleRow icon="trail-sign" title="Include unsealed roads" subtitle="Gravel roads and tracks in Surprise Me and exploration routes" value={settings.allowUnsealed} onChange={(v) => savePrefs({ settings: { ...settings, allowUnsealed: v } })} />
          <ToggleRow icon="car-sport" title="Include 4WD-only tracks" subtitle="Only if your vehicle is suitable" value={settings.allow4wd} onChange={(v) => savePrefs({ settings: { ...settings, allow4wd: v } })} />
          <View style={{ paddingVertical: 12, gap: 8 }}>
            <T variant="displaySm">Exploration route detour</T>
            <T variant="small">How much longer than the fastest way an exploration route may take</T>
            <Row gap={8} style={{ flexWrap: 'wrap' }}>
              {[0.25, 0.5, 1].map((d) => <Chip key={d} label={`+${d * 100}%`} selected={settings.maxDetour === d} onPress={() => savePrefs({ settings: { ...settings, maxDetour: d } })} />)}
            </Row>
          </View>
          <ListItem icon="download" title="Offline maps" subtitle="For country trips without reception" onPress={() => router.push('/offline')} />
      <ListItem icon="flag-outline" title="Reported places" subtitle={SHOW.testTools ? 'Review queue (test mode, this phone)' : 'Places you said were wrong, hidden on this phone'} onPress={() => router.push('/place-reports')} />
    </>
  );
}

function Privacy() {
  const cloud = useApp((s) => s.cloud), notes = cloud.signedIn && cloud.backup ? backupWords(cloud.backup).notes : [];
  useFocusEffect(React.useCallback(() => { countBackup().catch(() => {}); }, []));
  return (
    <>
      {notes.length ? <Card style={{ gap: 8 }}>{notes.map((n) => <T key={n}>{n}</T>)}</Card> : null}
      <ListItem icon="cloud-upload" title="Account and backup" onPress={() => router.push('/account')}
        subtitle={cloud.signedIn ? backupLine(cloud.email, cloud.backup) : cloud.configured ? 'Not signed in: your data is only on this phone' : 'Set up free cloud backup'} />
      <ListItem icon="shield-checkmark" title="Privacy and your data" subtitle="Save a copy, bring one back, delete trips or your account" onPress={() => router.push('/privacy')} />
    </>
  );
}

function Help() {
  return (
    <>
      <ListItem icon="help-buoy" title="Questions and answers" subtitle="And how to reach us" onPress={() => Linking.openURL(LEGAL.support).catch(() => {})} />
      <ListItem icon="battery-charging" title="A trip didn’t record" subtitle="Check what your phone needs, or send us a report" onPress={() => router.push('/tracking-help')} />
      <View style={{ alignItems: 'center', marginTop: 40, gap: 6 }}>
        <BrandLockup size={40} tagline />
        <T variant="small" center style={{ marginTop: 10 }}>{appBuildLabel()}</T>
        {SHOW.testTools ? <PhotoStatsLine /> : null}
        <T variant="small" center>Maps © OpenStreetMap contributors, OpenFreeMap</T>
      </View>
    </>
  );
}

/** How place photos have loaded on this phone (counts only), for testing. */
function PhotoStatsLine() {
  const [s, setS] = useState<Awaited<ReturnType<typeof photoStats>>>(null);
  useFocusEffect(React.useCallback(() => { photoStats().then(setS).catch(() => {}); }, []));
  if (!s) return null;
  const shown = s.bundled.shown + s.online.shown, failed = s.bundled.failed + s.online.failed;
  return <T variant="small" center>Place photos on this phone: {shown} shown ({s.bundled.shown} built in) · {failed} didn’t load</T>;
}
