import { Ionicons } from '@expo/vector-icons';
import { useIsFocused } from 'expo-router';
import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, Animated, Linking, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { CloseWithPage } from './CloseWithPage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMoving } from '../hooks/useDriverLocked';
import { mapState } from '../state/mapState';
import { listenFor, press, sayYes, stopAsking, useAsking } from '../services/ask';
import { useReduceMotion } from '../services/reduceMotion';
import { Button, T } from './ui';
import { radius, useTheme } from '../theme';

/**
 * Ask out loud (services/ask.ts): one big button, found without looking, that says plainly when it is listening. Only in a build made
 * with EXPO_PUBLIC_ASK=1; the screens leave it out otherwise (config/release.ts).
 */
export const ASK_SIZE = 84;
const SIGN = { waiting: 'One moment', listening: 'Listening', thinking: 'Looking', saying: 'Tap to stop' } as const;
/** It is for hearing: on the screen, only what it is about. */
export const short = (line: string): string => { const l = line.replace(/^(I think you mean this one|There’s no reception just now|The map is busy just now)\. /, ''); return /^.{6,}?[.?!](?=\s|$)/.exec(l)?.[0].replace(/\.$/, '') ?? l; };
/** `quiet`: on the move, so what it says is heard and never put up to be read. `side`: where there is room for its sign. */
export function AskButton({ quiet, side = 'above' }: { quiet?: boolean; side?: 'above' | 'right' }) {
  const t = useTheme(), a = useAsking(), on = a.step !== 'off' && a.step !== 'first', hears = a.step === 'listening', still = useReduceMotion();
  const ring = useRef(new Animated.Value(0)).current;
  useEffect(() => { const at = mapState.userPos; if (at) { const h = setTimeout(() => listenFor(at), 1500); return () => clearTimeout(h); } }, []);
  useEffect(() => {
    if (!hears || still) { ring.setValue(hears ? 1 : 0); return; }
    const l = Animated.loop(Animated.sequence([Animated.timing(ring, { toValue: 1, duration: 700, useNativeDriver: true }), Animated.timing(ring, { toValue: 0.35, duration: 700, useNativeDriver: true })]));
    l.start(); return () => { l.stop(); ring.setValue(0); };
  }, [hears, still]);
  // another page over this one has its own, and there is only ever one conversation
  if (!useIsFocused()) return null;
  const words = on ? (!quiet && a.step === 'saying' && a.line ? short(a.line) : SIGN[a.step as keyof typeof SIGN]) : null;
  return (
    <>
      <View pointerEvents="box-none" style={{ flexDirection: side === 'above' ? 'column' : 'row-reverse', alignItems: 'flex-end', gap: side === 'above' ? 18 : 16 }}>
        {words ? (
          <View accessible accessibilityLiveRegion="polite" style={{ flexShrink: 1, maxWidth: 260, marginBottom: side === 'above' ? 0 : 14, borderRadius: radius.md, backgroundColor: t.card, paddingHorizontal: 16, paddingVertical: 12, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 6 }}>
            <T style={{ fontWeight: '800', fontSize: a.step === 'saying' && !quiet ? 16 : 20 }} numberOfLines={4}>{words}</T>
          </View>
        ) : null}
        <View style={{ width: ASK_SIZE, height: ASK_SIZE }}>
          <Animated.View pointerEvents="none" style={{ position: 'absolute', top: -9, left: -9, right: -9, bottom: -9, borderRadius: 60, borderWidth: 6, borderColor: t.accent, opacity: ring }} />
          <Pressable testID="ask" accessibilityRole="button" accessibilityLabel={on ? 'Stop' : 'Ask out loud'} accessibilityHint={on ? undefined : 'Say what you’re looking for, like the nearest toilet'} hitSlop={10} onPress={() => { press(); }}
            style={({ pressed }) => ({ flex: 1, borderRadius: ASK_SIZE / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: hears ? t.accent : t.primary, borderWidth: 3, borderColor: '#FFFFFF', transform: [{ scale: pressed ? 0.95 : 1 }], shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 8 })}>
            {a.step === 'thinking' ? <ActivityIndicator color="#FFFFFF" size="large" /> : <Ionicons name={a.step === 'saying' ? 'stop' : 'mic'} size={42} color="#FFFFFF" />}
          </Pressable>
        </View>
      </View>
      <First />
    </>
  );
}

/** The map's, which has to find out for itself whether the car is moving. */
export const AskHere = (p: { side?: 'above' | 'right' }) => <AskButton quiet={useMoving()} {...p} />;

/** Once, before the phone's own question: what it is for, and what happens to what they say. */
function First() {
  const t = useTheme(), insets = useSafeAreaInsets(), a = useAsking(), who = Platform.OS === 'ios' ? 'Apple' : 'the company behind its voice typing, usually Google';
  return (
    <Modal visible={a.step === 'first'} transparent animationType="slide" onRequestClose={stopAsking} statusBarTranslucent>
      {a.step === 'first' ? <CloseWithPage onClose={stopAsking} /> : null}
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#00000066' }}>
        <ScrollView style={{ flexGrow: 0, backgroundColor: t.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28 }} contentContainerStyle={{ padding: 24, paddingBottom: insets.bottom + 20, gap: 14 }}>
          <T variant="hero">{a.refused ? 'The microphone is off' : 'Ask out loud'}</T>
          {a.refused ? <T>Your phone isn’t letting the app listen. You can change that in its settings.</T> : <>
            <T>Press the button and say what you want: “nearest toilet”, “what’s close to me?”</T>
            <T>It only listens after you press. You’ll hear a sound when it starts and when it stops. Nothing you say is recorded or kept.</T>
            {a.online
              ? <View style={{ borderRadius: radius.md, backgroundColor: t.cardAlt, padding: 16, gap: 6 }}><T variant="displaySm">Your voice leaves the phone</T><T>{`This phone can’t understand speech by itself, so it sends what you say to ${who}. It’s up to you.`}</T></View>
              : <T>Your phone works out the words itself, so your voice stays on it.</T>}
            <T variant="small">The name of a place you ask for goes to the map search, the same as when you type it.</T>
          </>}
          {a.refused ? <Button title="Open settings" icon="settings" size="lg" onPress={() => { stopAsking(); Linking.openSettings().catch(() => {}); }} /> : <Button testID="ask-yes" title={a.online ? 'Send it, and listen' : 'Yes, listen when I press'} icon="mic" size="lg" onPress={() => { sayYes(); }} />}
          <Button title="No thanks" kind="secondary" size="lg" onPress={stopAsking} />
        </ScrollView>
      </View>
    </Modal>
  );
}
