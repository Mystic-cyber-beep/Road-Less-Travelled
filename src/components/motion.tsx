import * as Haptics from 'expo-haptics';
import React, { ReactNode, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, PressableProps, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { useReduceMotion } from '../services/reduceMotion';

/**
 * How everything in the app moves, waits and feels, in one place (docs/KARA_PAGE_NOTES.md, "the bar for everything").
 * The phone runs every one of these by itself (useNativeDriver), so a busy app never makes them stutter and they never make
 * the app wait. For anybody who has turned movement off on their phone they are plain fades.
 */
export const MOVE = {
  /** the photo lifting off the map, and coming back */ home: 420, back: 300,
  /** from one page on the bar to the next, and the yellow shape going with it */ tab: 180, bubble: 260,
  /** a map, a playback or the light-up coming in (the other pages slide: app/_layout.tsx) */ fade: 350,
  /** a button under a finger, and let go */ down: 90, up: 180,
  /** a message */ say: 220, unsay: 180,
  /** a card or a button arriving */ rise: 300,
  /** a map taking the place of what stood in for it */ map: 250,
  /** anything quicker than this needs nothing to stand in for it */ soon: 400,
  /** one breath of what stands in for something */ breath: 1200,
} as const;
const out = Easing.out(Easing.cubic), inOut = Easing.inOut(Easing.cubic);
const go = (v: Animated.Value, toValue: number, duration: number, easing = out) => Animated.timing(v, { toValue, duration, easing, useNativeDriver: true });
const between = (v: Animated.Value, from: number, to: number) => v.interpolate({ inputRange: [0, 1], outputRange: [from, to] });

/** What the phone does in the hand. Only ever for something they have just pressed, or the last light of their own trip coming on. */
export const feel = {
  /** choosing */ tick: () => { Haptics.selectionAsync().catch(() => {}); },
  /** Start and Finish */ thud: () => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); },
  /** the last light is on; a pin has landed */ done: () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); },
};

/** Something that can be pressed: it goes down a little under the finger and comes back softly. `dim`: a row or a wide card, which fades instead. */
export function Press({ dim, style, disabled, onPressIn, onPressOut, children, ...p }: Omit<PressableProps, 'style' | 'children'> & { dim?: number; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  const still = useReduceMotion(), [at] = useState(() => new Animated.Value(0)), flat = StyleSheet.flatten(style) ?? {};
  const full = typeof flat.opacity === 'number' ? flat.opacity : 1, fade = dim ?? (still ? 0.75 : null);
  return (
    <Moving {...p} disabled={disabled}
      onPressIn={(e) => { go(at, 1, MOVE.down).start(); onPressIn?.(e); }} onPressOut={(e) => { go(at, 0, MOVE.up).start(); onPressOut?.(e); }}
      style={[flat, fade === null ? { transform: [...((flat.transform as object[] | undefined) ?? []), { scale: between(at, 1, 0.97) }] as never } : { opacity: between(at, full, full * fade) }]}>
      {children}
    </Moving>
  );
}
const Moving = Animated.createAnimatedComponent(Pressable);

/**
 * One page lying whole over another (Home over the map). Going, it lifts towards you and fades while what is under it settles into place;
 * coming, the same the other way. `covered`: it lies there whole, so what is under it may change without being seen.
 */
export function useLift(show: boolean, /** nobody is looking at either of them: no movement */ away: () => boolean) {
  const still = useReduceMotion(), [at] = useState(() => new Animated.Value(show ? 1 : 0)), [s, set] = useState({ on: show, covered: show }), first = useRef(true), left = useRef(false);
  const ask = useRef(away), plain = useRef(still); ask.current = away; plain.current = still;
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    left.current = !show;
    if (ask.current()) { at.setValue(show ? 1 : 0); set({ on: show, covered: show }); return; }
    // leaving, it is still on and no longer whole, which is known already (`left`): the page isn't drawn a second time just after the press
    if (show) set({ on: true, covered: false });
    const a = go(at, show ? 1 : 0, show ? MOVE.back : MOVE.home, show ? out : Easing.bezier(0.3, 0.1, 0.2, 1));
    a.start(({ finished }) => { if (finished) set({ on: show, covered: show }); });
    return () => a.stop();
  }, [show]);
  const whole = show && s.covered && !left.current;
  return {
    on: show || s.on, covered: whole,
    /** the words of the one button they both have in the same place: the old ones have gone before the new ones come. Both ways */
    words: { over: at.interpolate({ inputRange: [0, 0.55, 1], outputRange: [0, 0, 1] }), under: at.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0, 0] }) },
    over: { opacity: at, ...(still ? null : { transform: [{ translateY: between(at, -14, 0) }, { scale: between(at, 1.05, 1) }] }) },
    under: still || whole ? null : { transform: [{ scale: between(at, 1, 1.04) }] },
  };
}

/** A message: it drops in, and it leaves. What it said stays on it until it has gone. */
export function Drop<K>({ what, style, children }: { what: K | null; style?: StyleProp<ViewStyle>; children: (k: K) => ReactNode }) {
  const still = useReduceMotion(), [at] = useState(() => new Animated.Value(0)), [last, setLast] = useState<K | null>(what);
  useEffect(() => {
    if (what !== null) setLast(what);
    const a = go(at, what === null ? 0 : 1, what === null ? MOVE.unsay : MOVE.say);
    a.start(({ finished }) => { if (finished && what === null) setLast(null); });
    return () => a.stop();
  }, [what]);
  const said = what ?? last;
  return said === null ? null : <Animated.View pointerEvents="none" style={[style, { opacity: at, ...(still ? null : { transform: [{ translateY: between(at, -12, 0) }] }) }]}>{children(said)}</Animated.View>;
}

/** Comes up a little and fades in, once, as it is put on the page. `whole`: it only comes up (what it is in does the fading). */
export function Rise({ by = 16, ms = MOVE.rise, whole, style, children }: { by?: number; ms?: number; whole?: boolean; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const still = useReduceMotion(), [at] = useState(() => new Animated.Value(0));
  useEffect(() => { const a = go(at, 1, ms); a.start(); return () => a.stop(); }, []);
  return <Animated.View style={[style, whole ? null : { opacity: at }, still ? null : { transform: [{ translateY: between(at, by, 0) }] }]}>{children}</Animated.View>;
}

/** The shape behind the chosen thing in a row: it slides to the next one and settles. */
export function Slide({ to, style, testID }: { to: number; style?: StyleProp<ViewStyle>; testID?: string }) {
  const still = useReduceMotion(), [x] = useState(() => new Animated.Value(to)), was = useRef(to);
  useEffect(() => {
    if (was.current === to) return;
    was.current = to;
    if (still) { x.setValue(to); return; }
    const a = go(x, to, MOVE.bubble, Easing.out(Easing.back(1.15))); a.start(); return () => a.stop();
  }, [to, still]);
  return <Animated.View pointerEvents="none" testID={testID} style={[style, { transform: [{ translateX: x }] }]} />;
}

/** One picture turning into another as something is chosen. It waits for the shape from Slide to get there, and lets go of it at once. */
export function Swap({ on, chosen, other }: { on: boolean; chosen: ReactNode; other: ReactNode }) {
  const [at] = useState(() => new Animated.Value(on ? 1 : 0)), first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const a = Animated.timing(at, { toValue: on ? 1 : 0, duration: on ? 110 : 70, delay: on ? 70 : 0, easing: Easing.linear, useNativeDriver: true }); a.start(); return () => a.stop();
  }, [on]);
  return <View><Animated.View style={{ opacity: between(at, 1, 0) }}>{other}</Animated.View><Animated.View style={[StyleSheet.absoluteFill, { opacity: at }]}>{chosen}</Animated.View></View>;
}

/** True once something has been waited for long enough to need saying: quick things never flash. */
export function useSlow(waiting: boolean, ms: number = MOVE.soon): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => { if (!waiting) { setSlow(false); return; } const id = setTimeout(() => setSlow(true), ms); return () => clearTimeout(id); }, [waiting, ms]);
  return waiting && slow;
}

/** Stands in for what is on its way: the shapes inside gently brighten and dim. Nothing at all until it has taken a moment. `label`: what a screen reader says. */
export function Waiting({ label, style, children }: { label: string; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const slow = useSlow(true), still = useReduceMotion(), [come] = useState(() => new Animated.Value(0)), [at] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (!slow) return;
    const a = go(come, 1, MOVE.map); a.start();
    if (still) return () => a.stop();
    const half = MOVE.breath / 2, b = Animated.loop(Animated.sequence([go(at, 0.5, half, inOut), go(at, 1, half, inOut)])); b.start();
    return () => { a.stop(); b.stop(); };
  }, [slow, still]);
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityLiveRegion="polite" style={style}>
      <Animated.View style={{ opacity: come }} importantForAccessibility="no-hide-descendants"><Animated.View style={{ opacity: at }}>{children}</Animated.View></Animated.View>
    </View>
  );
}

/** Stays over something until `gone`, then fades off it. */
export function Veil({ gone, style, children }: { gone: boolean; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  const [at] = useState(() => new Animated.Value(gone ? 0 : 1)), [off, setOff] = useState(gone);
  useEffect(() => {
    if (!gone) { setOff(false); at.setValue(1); return; }
    const a = go(at, 0, MOVE.map); a.start(({ finished }) => { if (finished) setOff(true); }); return () => a.stop();
  }, [gone]);
  return off ? null : <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, style, { opacity: at }]}>{children}</Animated.View>;
}
