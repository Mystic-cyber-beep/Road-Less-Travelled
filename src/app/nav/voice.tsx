import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, T } from '../../components/ui';
import { VoiceChoice } from '../../core/voices';
import { useDriverLocked } from '../../hooks/useDriverLocked';
import { useGuidance } from '../../services/guidance';
import { forgetVoices, hush, setVoice, tryVoice, useChosenVoice, voicesToOffer } from '../../services/voice';
import { radius, useTheme } from '../../theme';

/** Press a voice: it says a line, and it's chosen. Only voices the phone already has; its own stays until another is pressed. */
export default function ChooseVoice() {
  const t = useTheme(), insets = useSafeAreaInsets(), mine = useChosenVoice(), recording = useDriverLocked(), locked = (useGuidance()?.moving ?? false) || recording;
  const [list, setList] = useState<VoiceChoice[] | null>(null);
  useEffect(() => {
    let on = true;
    const look = () => { forgetVoices(); voicesToOffer().then((l) => { if (on) setList(l); }).catch(() => { if (on) setList([]); }); };
    look();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') look(); }); // back from the phone's settings, perhaps with another voice
    return () => { on = false; sub.remove(); hush(); };
  }, []);
  useEffect(() => { if (locked) hush(); }, [locked]);
  if (locked) return (
    <View style={{ flex: 1, backgroundColor: t.bg, justifyContent: 'center', padding: 28, gap: 16 }}>
      <T variant="h2" center>Eyes on the road</T>
      <T center>Choose a voice once you’re parked.</T>
      <Button title="Back" icon="arrow-back" kind="secondary" onPress={() => router.back()} />
    </View>
  );
  const gone = !!mine && !!list && !list.some((v) => v.id === mine.id);
  const pick = (v: VoiceChoice | null) => { setVoice(v).catch(() => {}); tryVoice(v?.id); };
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 20, gap: 10, paddingBottom: insets.bottom + 24 }}>
      <T>Press one to hear it.</T>
      {gone ? <View accessibilityLiveRegion="polite"><T>{`${mine.title} isn’t on this phone any more, so your phone’s voice is used.`}</T></View> : null}
      <View accessibilityRole="radiogroup" style={{ gap: 10 }}>
        <One title="My phone’s voice" on={!mine || gone} onPress={() => pick(null)} />
        {list?.map((v) => <One key={v.id} title={v.title} sub={v.sub} on={mine?.id === v.id} onPress={() => pick(v)} />)}
      </View>
      {!list ? <ActivityIndicator color={t.primary} accessibilityLabel="Finding your phone’s voices" /> : !list.length ? <T variant="small">Your phone has no other English voices that work without reception.</T> : null}
    </ScrollView>
  );
}

function One({ title, sub, on, onPress }: { title: string; sub?: string; on: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={sub ? `${title}, ${sub}` : title} accessibilityHint="Says a line in this voice and chooses it"
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64, paddingHorizontal: 18, paddingVertical: 10, borderRadius: radius.md, backgroundColor: on ? t.cardAlt : t.card, borderWidth: 2, borderColor: on ? t.primary : t.border, opacity: pressed ? 0.7 : 1 })}>
      <Ionicons name="volume-high" size={24} color={t.primary} />
      <View style={{ flex: 1 }}><T variant="h2">{title}</T>{sub ? <T variant="small">{sub}</T> : null}</View>
      {on ? <Ionicons name="checkmark-circle" size={26} color={t.primary} /> : null}
    </Pressable>
  );
}
