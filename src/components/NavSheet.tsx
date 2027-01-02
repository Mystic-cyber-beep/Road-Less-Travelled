import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';
import { NAV_NAME, NavApp, navLegs } from '../core/navApps';
import { chooseNav, closeNav, openAnyway, openLeg, takeMeInApp, useNavAsk } from '../services/navigation';
import { radius, useTheme } from '../theme';
import { Sheet } from './PinButton';
import { Button, Row, T, ToggleRow } from './ui';

const SUB: Record<NavApp, string> = { waze: 'Driving, one place at a time', google: 'Driving or walking', apple: 'Driving or walking' };

/** "Which maps app?", once at the top of the app. Shown only after a tap on something that gives directions. */
export function NavSheetHost() {
  const t = useTheme();
  const ask = useNavAsk();
  const [picked, setPicked] = useState<boolean | null>(null);
  const [ready, setReady] = useState(false);
  const open = !!ask;
  // an iPhone can't show this while the sheet that was tapped is still sliding away
  useEffect(() => { if (!open) { setReady(false); setPicked(null); return; } const id = setTimeout(() => setReady(true), Platform.OS === 'ios' ? 450 : 0); return () => clearTimeout(id); }, [open]);
  if (!ask) return null;
  const many = (ask.trip.waypoints?.length ?? 0) > 0 || !!ask.trip.origin;
  const row = (key: string, title: string, sub: string, icon: any, onPress: () => void, done = false) => (
    <Pressable key={key} onPress={onPress} accessibilityRole="button" accessibilityLabel={`${title}. ${sub}`}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, minHeight: 64, borderRadius: radius.md, borderWidth: 1, borderColor: t.border, backgroundColor: t.card }, pressed && { opacity: 0.8 }]}>
      <Ionicons name={done ? 'checkmark-circle' : icon} size={24} color={t.primary} />
      <View style={{ flex: 1 }}><T style={{ fontWeight: '800', fontSize: 17 }}>{title}</T><T variant="small">{sub}</T></View>
      <Ionicons name="chevron-forward" size={18} color={t.muted} />
    </Pressable>
  );
  const missing = ask.missing, remember = picked ?? !missing;
  return (
    <Sheet everyPage visible={ready} onClose={closeNav} title={ask.legs != null ? 'Waze takes one place at a time' : missing ? `${NAV_NAME[missing]} doesn’t seem to be on this phone` : ask.own ? 'How do you want to go?' : 'Which maps app?'}
      subtitle={ask.legs != null ? 'Open the next one here each time you’ve parked' : missing ? 'Use another one this time' : undefined}>
      <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 10, paddingBottom: 6 }}>
        {ask.legs != null ? <>
          {navLegs(ask.trip).map((l, i) => row(`${i}`, `${i + 1}. ${l.name}`, i < ask.legs! ? 'Opened' : i === ask.legs ? 'Next' : 'Later', 'navigate-outline', () => { openLeg(l.to, i); }, i < ask.legs!))}
          <Button title="Whole trip in Google Maps" kind="ghost" onPress={() => { chooseNav('google', false); }} />
        </> : <>
          {ask.own ? row('own', 'Road Less Travelled', 'In this app, on your own map. New: signs and the road come first', 'compass-outline', () => { takeMeInApp(remember); }) : null}
          {ask.choices.map((a) => row(a, NAV_NAME[a], a === 'waze' && many ? 'One stop at a time, in order' : SUB[a], a === 'waze' ? 'car-outline' : a === 'apple' ? 'map-outline' : 'navigate-outline', () => { chooseNav(a, remember); }))}
          {missing ? <Button title={`Try ${NAV_NAME[missing]} anyway`} kind="ghost" onPress={() => { openAnyway(missing); }} /> : null}
          <ToggleRow icon="bookmark-outline" title="Remember my choice" subtitle="Change it any time in Profile" value={remember} onChange={setPicked} />
          {many && !missing ? <T variant="small" color={t.muted}>Every app picks its own roads between the stops.</T> : null}
        </>}
      </ScrollView>
    </Sheet>
  );
}
