import { Ionicons } from '@expo/vector-icons';
import { Redirect, router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { Topo } from '../components/art';
import { FooterShield, BrandLockup, useStatusBar } from '../components/brand';
import { enableAutoTrack } from '../services/autoTrack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Button, Input, Row, T } from '../components/ui';
import { kvSet } from '../data/db';
import { saveMe } from '../services/bootstrap';
import { getPendingInvite } from '../services/invite';
import { openBatterySettings, requestTrackingPermissions } from '../services/tracking';
import { store, useApp } from '../state/store';
import { EMOJI_NAMES, PROFILE_EMOJI, ROAD_COLORS, colorName, WANDER_AMBER, radius, useTheme } from '../theme';

/** Three friendly steps: welcome → your name & colour → permissions. */
export default function Onboarding() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const me = useApp((s) => s.me);
  const [step, setStep] = useState(0);
  useStatusBar(step === 0 || t.dark ? 'light' : 'dark');
  const [name, setName] = useState(me.name);
  const [color, setColor] = useState(me.color);
  const [emoji, setEmoji] = useState(me.emoji);
  const [perm, setPerm] = useState<{ fg: boolean; bg: boolean } | null>(null);
  const onboarded = useApp((s) => s.onboarded);
  const [auto, setAuto] = useState(false);
  const { width } = useWindowDimensions();

  const finish = async () => {
    await kvSet('onboarded', true);
    store.set({ onboarded: true });
    router.dismissTo('/');
    // opened from a family invitation: carry on to joining
    if (await getPendingInvite()) router.push('/family');
  };

  // Already set up (for example after pressing Back on the map): never show setup again.
  if (onboarded) return <Redirect href="/" />;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, padding: 24, paddingTop: insets.top + 32, paddingBottom: insets.bottom + 24, gap: 20 }} keyboardShouldPersistTaps="handled">
        {step === 0 ? (
          <View style={{ flex: 1, gap: 16 }}>
            <View style={{ marginHorizontal: -24, marginTop: -(insets.top + 32), borderBottomLeftRadius: 32, borderBottomRightRadius: 32, overflow: 'hidden' }}>
              <View style={{ backgroundColor: t.header, paddingTop: insets.top + 40, paddingBottom: 28, paddingHorizontal: 24, gap: 26 }}>
                <Topo width={width} height={insets.top + 260} seed={17} color={t.sage} opacity={0.12} />
                <BrandLockup color={t.headerText} size={64} tagline />
                <View style={{ gap: 6 }}>
                  <T style={{ color: t.sage, fontSize: 12, fontWeight: '800', letterSpacing: 1.8 }}>FIND THE ROADS YOU’VE NEVER DRIVEN</T>
                  <T style={{ color: t.headerText, fontFamily: 'Barlow_700Bold', fontSize: 26, lineHeight: 31 }}>Every road you drive, walk and wander, mapped.</T>
                </View>
              </View>
            </View>
            <T color={t.muted}>Every road you drive gets coloured in. Wander without a plan, stop at places worth the detour, and collect passport stamps as your map fills up.</T>
            <View style={{ gap: 14 }}>
              {[
                ['compass', WANDER_AMBER, 'Wander', 'Roads you’ve never driven glow amber. Just pick one.'],
                ['location', '#7A5AA6', 'Places worth a stop', 'Lookouts, waterfalls, beaches and picnic spots near you.'],
                ['ribbon', t.accent, 'Adventure Passport', 'A stamp for each first: new roads, towns, walks.'],
              ].map(([icon, color, title, text]) => (
                <Row key={title} gap={14}>
                  <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: color + '22', alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name={icon as any} size={22} color={color} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <T style={{ fontWeight: '700' }}>{title}</T>
                    <T variant="small">{text}</T>
                  </View>
                </Row>
              ))}
            </View>
            <View style={{ flex: 1 }} />
            <Button testID="welcome-go" title="Let’s go" size="lg" icon="arrow-forward" onPress={() => setStep(1)} />
          </View>
        ) : step === 1 ? (
          <View style={{ flex: 1, gap: 18 }}>
            <T variant="eyebrow">Step 1 of 2</T>
            <T variant="display">Make it yours</T>
            <View style={{ alignItems: 'center', gap: 8 }}>
              <Avatar emoji={emoji} color={color} size={88} />
              <View style={{ height: 8, width: 160, borderRadius: 4, backgroundColor: color }} />
              <T variant="small">This is how your roads will look</T>
            </View>
            <Input testID="welcome-name" label="Your name" value={name} onChangeText={setName} placeholder="e.g. Sam" autoCapitalize="words" maxLength={30} />
            <T variant="label">Road colour</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
              {ROAD_COLORS.map((c) => (
                <Pressable key={c} onPress={() => setColor(c)} accessibilityRole="radio" accessibilityState={{ selected: color === c }} accessibilityLabel={`Road colour: ${colorName(c)}`}
                  style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: c, borderWidth: color === c ? 4 : 0, borderColor: t.text }} />
              ))}
            </View>
            <T variant="label">Icon</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {PROFILE_EMOJI.map((e) => (
                <Pressable key={e} onPress={() => setEmoji(e)} accessibilityRole="radio" accessibilityState={{ selected: emoji === e }} accessibilityLabel={EMOJI_NAMES[e]} style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: emoji === e ? t.primary + '33' : t.cardAlt, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ fontSize: 24 }}>{e}</Text>
                </Pressable>
              ))}
            </View>
            <View style={{ flex: 1 }} />
            <Button testID="welcome-next" title="Next" size="lg" icon="arrow-forward" disabled={!name.trim()} onPress={async () => { await saveMe({ name: name.trim(), color, emoji }); setStep(2); }} />
          </View>
        ) : (
          <View style={{ flex: 1, gap: 18 }}>
            <T variant="eyebrow">Step 2 of 2</T>
            <T variant="display">Recording your drives</T>
            <T color={t.muted}>Road Less Travelled collects location data to record the drives and walks you choose to record and colour in those roads, even when the app is closed or not in use: with your screen locked, or while a maps app is open.</T>
            <View style={{ backgroundColor: t.card, borderRadius: radius.md, padding: 16, gap: 12 }}>
              {Platform.OS === 'ios' ? (
                <>
                  <Step n={1} text="Tap “Allow location” below, then choose “Allow While Using App”." />
                  <Step n={2} text="When asked next, choose “Change to Always Allow”." />
                  <Step n={3} text="Keep Precise Location on, so the right roads are coloured in." />
                </>
              ) : (
                <>
                  <Step n={1} text="Tap “Allow” below, then choose “While using the app”." />
                  <Step n={2} text="On the next screen choose “Allow all the time”." />
                  <Step n={3} text="Allow notifications, so you can always see when recording is on." />
                </>
              )}
            </View>
            <Row style={{ backgroundColor: t.primary + '14', padding: 12, borderRadius: radius.sm }}>
              <Ionicons name="shield-checkmark" size={20} color={t.primary} />
              <T variant="small" style={{ flex: 1 }}>Location is only recorded while you’re recording a drive (or, if you turn on automatic recording, while you’re driving). It’s never public, and family can’t see where you are.</T>
            </Row>
            {perm ? (
              <T variant="small" color={perm.bg ? t.primary : t.accent}>
                {perm.bg ? '✓ All set — recording will work in the background.' : perm.fg ? (Platform.OS === 'ios' ? 'Almost: in Settings → Road Less Travelled → Location, choose “Always” so recording continues with the screen off.' : 'Almost: choose “Allow all the time” in Settings → Location so recording continues with the screen off.') : 'Location wasn’t allowed. You can change this later in your phone settings.'}
              </T>
            ) : null}
            <View style={{ flex: 1 }} />
            {!perm?.bg ? (
              <Button title={perm ? 'Try again' : 'Allow location'} size="lg" icon="location" onPress={async () => { const p = await requestTrackingPermissions(); setPerm({ fg: p.foreground, bg: p.background }); }} />
            ) : null}
            {perm?.bg ? (
              <View style={{ backgroundColor: t.card, borderRadius: radius.md, padding: 16, gap: 10, borderWidth: 2, borderColor: auto ? t.primary : t.border }}>
                <Row gap={12}>
                  <Ionicons name="car-sport" size={24} color={t.primary} />
                  <View style={{ flex: 1 }}>
                    <T style={{ fontWeight: '800' }}>Record drives automatically?</T>
                    <T variant="small">Optional and free. Drives are saved without tapping anything; walks and stops aren’t kept. You can pause or turn it off any time.</T>
                  </View>
                </Row>
                <Button title={auto ? 'Automatic recording is on' : 'Turn on automatic recording'} icon={auto ? 'checkmark-circle' : 'flash'} kind={auto ? 'secondary' : 'primary'} disabled={auto}
                  onPress={async () => { const r = await enableAutoTrack(); if (r.ok) setAuto(true); else Alert.alert('Automatic recording', r.reason ?? 'Something went wrong.'); }} />
              </View>
            ) : null}
            {perm?.bg && Platform.OS === 'android' ? <Button title="Stop Samsung pausing the app" kind="secondary" icon="battery-charging" onPress={() => openBatterySettings()} /> : null}
            <Button testID="welcome-skip" title={perm?.bg ? 'Start exploring' : 'Skip for now'} kind={perm?.bg ? 'primary' : 'ghost'} size="lg" onPress={finish} />
          </View>
        )}
      </ScrollView>
      <FooterShield />
    </KeyboardAvoidingView>
  );
}

function Step({ n, text }: { n: number; text: string }) {
  const t = useTheme();
  return (
    <Row gap={12}>
      <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: t.primary, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: t.primaryText, fontWeight: '800' }}>{n}</Text>
      </View>
      <T style={{ flex: 1 }}>{text}</T>
    </Row>
  );
}
