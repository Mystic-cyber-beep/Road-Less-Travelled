import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { StatusBar } from 'expo-status-bar';
import React, { ReactNode, useEffect, useRef, useState } from 'react';
import { Animated, Image, Modal, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { screenOn } from '../services/screenOn';
import { BIG_FONT, cardShadow, useTheme } from '../theme';
import { useReduceMotion } from './TripMap';
import { Row, T } from './ui';
import { CloseWithPage } from './CloseWithPage';

/** The sheet over the map. It says how tall it is, so the map can keep both people in view above it. */
export function Panel({ children, foot, onHeight }: { children: ReactNode; /** the buttons: always in view, however large the text */ foot: ReactNode; onHeight: (h: number) => void }) {
  const t = useTheme(), insets = useSafeAreaInsets(), { height } = useWindowDimensions();
  return (
    <View onLayout={(e) => onHeight(e.nativeEvent.layout.height)} style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: t.bg, maxHeight: height * 0.52, paddingTop: 18, paddingBottom: insets.bottom + 14, gap: 12 }, cardShadow(t)]}>
      <ScrollView style={{ flexShrink: 1, flexGrow: 0 }} contentContainerStyle={{ gap: 12, paddingHorizontal: 18 }} alwaysBounceVertical={false}>{children}</ScrollView>
      <View style={{ paddingHorizontal: 18, gap: 10 }}>{foot}</View>
    </View>
  );
}
export function Round({ icon, label, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) {
  const t = useTheme();
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [{ width: 48, height: 48, borderRadius: 24, backgroundColor: t.card, alignItems: 'center', justifyContent: 'center' }, cardShadow(t), pressed && { opacity: 0.8 }]}><Ionicons name={icon} size={22} color={t.text} /></Pressable>;
}
/** One line that matters, with its picture. `tone`: what it says about how far to trust it. */
export function Fact({ icon, tone, children, live }: { icon: keyof typeof Ionicons.glyphMap; tone?: 'good' | 'warn'; children: ReactNode; live?: boolean }) {
  const t = useTheme();
  return (
    <Row gap={10} style={{ alignItems: 'flex-start' }}>
      <Ionicons name={icon} size={19} color={tone === 'warn' ? t.danger : tone === 'good' ? t.primary : t.muted} style={{ marginTop: 1 }} />
      <View style={{ flex: 1 }} accessibilityLiveRegion={live ? 'polite' : 'none'}><T style={{ fontSize: 15.5 }}>{children}</T></View>
    </Row>
  );
}
/** The photo and the few words: what GPS can't say. */
export function Around({ uri, note, onPress }: { uri: string | null; note: string | null; onPress?: () => void }) {
  const t = useTheme();
  if (!uri && !note) return null;
  return (
    <Row gap={12} style={{ }}>
      {uri ? <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : 'image'} accessibilityLabel={onPress ? 'Their photo of what’s around them. Open it' : 'Your photo of what’s around you'}><View style={[{ padding: 5, paddingBottom: 12, backgroundColor: '#FFFDF8', borderRadius: 3, transform: [{ rotate: '-3deg' }] }, cardShadow(t)]}><Image source={{ uri }} style={{ width: 92, height: 70 }} /></View></Pressable> : null}
      {note ? <T style={{ flex: 1, fontFamily: BIG_FONT, fontSize: 19, lineHeight: 25 }}>“{note}”</T> : <T variant="small" style={{ flex: 1 }}>What’s around {onPress ? 'them' : 'you'}</T>}
    </Row>
  );
}
export function BigPhoto({ uri, onClose }: { uri: string | null; onClose: () => void }) {
  return (
    <Modal visible={!!uri} transparent animationType="fade" onRequestClose={onClose}>
      {uri ? <CloseWithPage onClose={onClose} /> : null}
      <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close the photo" style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center' }}>
        {uri ? <Image source={{ uri }} resizeMode="contain" style={{ width: '100%', height: '80%' }} /> : null}
      </Pressable>
    </Modal>
  );
}

/**
 * "Flash my screen", so a driver can pick you out in the dark. Once a second and no faster: quicker flashing
 * can set off a seizure. With "reduce motion" on it stays bright and still.
 */
export function Flash({ on, onClose }: { on: boolean; onClose: () => void }) {
  const still = useReduceMotion(), [lit, setLit] = useState(true);
  useEffect(() => {
    if (!on) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setLit(true);
    const free = screenOn(10 * 60_000), id = still ? null : setInterval(() => setLit((x) => !x), 500);
    return () => { free(); if (id) clearInterval(id); };
  }, [on, still]);
  return (
    <Modal visible={on} animationType="none" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      {on ? <CloseWithPage onClose={onClose} /> : null}
      <StatusBar hidden />
      <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Your screen is flashing. Tap to stop" style={{ flex: 1, backgroundColor: lit ? '#FFFFFF' : '#F28C28', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <T center cap={1.2} color="#14201A" style={{ fontFamily: BIG_FONT, fontSize: 84, lineHeight: 92 }}>I’m here</T>
        <T center cap={1.4} color="#14201A" style={{ position: 'absolute', bottom: 56, fontSize: 17, fontWeight: '700' }}>Hold it up, facing the road. Turn your brightness right up. Tap to stop.</T>
      </Pressable>
    </Modal>
  );
}

/** Which way, as an arrow that turns with you. Without a direction there is no arrow: a wrong one is worse than none. */
export function WayArrow({ turn, size = 108 }: { turn: number | null; size?: number }) {
  const t = useTheme(), still = useReduceMotion(), a = useRef(new Animated.Value(turn ?? 0)).current, at = useRef(turn ?? 0);
  useEffect(() => {
    if (turn == null) return;
    const to = at.current + (((turn - at.current) % 360) + 540) % 360 - 180; // the short way round
    at.current = to;
    if (still) a.setValue(to); else Animated.timing(a, { toValue: to, duration: 220, useNativeDriver: true }).start();
  }, [turn, still]);
  return (
    <View style={{ width: size, height: size, borderRadius: size, backgroundColor: t.cta, alignItems: 'center', justifyContent: 'center' }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {turn == null ? <Ionicons name="walk" size={size * 0.5} color={t.ctaText} />
        : <Animated.View style={{ transform: [{ rotate: a.interpolate({ inputRange: [-36000, 36000], outputRange: ['-36000deg', '36000deg'] }) }] }}><Ionicons name="arrow-up" size={size * 0.66} color={t.ctaText} /></Animated.View>}
    </View>
  );
}
