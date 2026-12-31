import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { ReactNode, memo, useCallback, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Pressable, ScrollView, StyleProp, View, ViewStyle, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Ellipse } from 'react-native-svg';
import { MAP_BY } from '../core/bigFeed';
import { Pin, pinAsPlace, pinLabel } from '../core/pins';
import { nearScreen, wallColumns } from '../core/pinWall';
import { closureFor } from '../services/closures';
import { useOpenAgain } from '../services/openAgain';
import { usePinCovers } from '../services/pinCovers';
import { learnPinShape, pinShape, usePinShapes } from '../services/pinShapes';
import { WallScroll } from '../services/wallScroll';
import { useTheme } from '../theme';
import { useStatusBar } from './brand';
import { PinPicture } from './PinPicture';
import { INK, PAPER_WHITE, SUN } from './PostcardArt';
import { BigTitle, IconName, T } from './ui';

/**
 * How a pin board looks, and nothing else: what it is made of, a photo pinned to it, its labels and its paper. What is on it and
 * what pressing does belongs to the pages (app/pins), so the whole look can be changed here.
 */
export interface Person { name: string; color: string }
export const ME: Person = { name: 'You', color: '#E2401F' };
/** The page's side margin, the same as every page's. */
export const SIDES = 16;
const HAND = 'Caveat_700Bold', SOFT = '#5F4A40', TEAL = '#0A6A75', RED = '#A32B16';
const DAY = ['#6CC4C4', '#1F98A3', '#0A7480'] as const, NIGHT = ['#0E3F4A', '#0A2C35', '#08232B'] as const;
/** The words on the board itself: dark at the pale top of it, light at its deep foot. */
export const useBoardInk = () => { const dark = useTheme().dark; return { top: dark ? '#F4F7F2' : '#0C2B31', low: '#FFFFFF' }; };

const seed = (id: string) => { let h = 7; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
/** Which way a print hangs. It belongs to the pin, so nothing moves when another goes up. */
export const lean = (id: string) => { const a = 1 + ((seed(id) % 100) / 100) * 2.4; return seed(`${id}x`) % 2 ? a : -a; };
const paper = { backgroundColor: PAPER_WHITE, borderRadius: 2, shadowColor: '#06262C', shadowOpacity: 0.28, shadowRadius: 6, shadowOffset: { width: 1, height: 4 }, elevation: 4 } as const;

/** A round-headed pin, pushed in: its shadow, the head, and the light on it. */
export const PinHead = ({ color, size = 22 }: { color: string; size?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24"><Ellipse cx={14.5} cy={16.5} rx={7} ry={5} fill="#1B1206" opacity={0.28} /><Circle cx={11.5} cy={11} r={8} fill={color} /><Circle cx={11.5} cy={11} r={8} fill="none" stroke="#1B1206" strokeOpacity={0.18} strokeWidth={1.2} /><Circle cx={8.8} cy={8.2} r={2.5} fill="#FFFFFF" opacity={0.75} /></Svg>
);

/** How big a name is written: smaller only when a long word of it would be cut in two. */
export const nameSize = (name: string, w: number, scale: number, most: number) => Math.max(13, Math.min(most, Math.floor(w / (Math.max(...name.split(' ').map((x) => x.length)) * 0.48 * Math.min(scale, 1.3)))));
/** One photo, pinned up: white paper round the whole picture, its name by hand, and the pin in the paper above the photo, never on it. */
export const PinnedPrint = memo(function PinnedPrint({ pin, width, by, onPress, big, own, away, loose, state, hint = 'Takes it off the board' }: { pin: Pin; width: number; /** whose pin it is, on a board that friends pin to as well */ by?: Person | null; onPress: (p: Pin) => void; big?: boolean; /** it has a photo of its own, for its shape */ own?: boolean; /** far from the screen: its picture is put down, its place kept */ away?: boolean; /** not pinned yet: no pin in it, and it says so */ loose?: boolean; /** "Been there", or that it is closed */ state?: { words: string; bad?: boolean } | null; hint?: string }) {
  const edge = 6, w = width - edge * 2, h = Math.round(Math.min(w * 1.4, w / pinShape(pin, own || !!pin.photo))), name = pinLabel(pin).split(',')[0], from = by && by !== ME ? by : null, head = big ? 26 : 22, [, learned] = useState(0);
  const { fontScale } = useWindowDimensions(), hand = (size: number, line: number) => ({ fontFamily: HAND, fontSize: size, lineHeight: line });
  const size = nameSize(name, w, fontScale, big ? 26 : 20);
  return (
    <Pressable onPress={() => onPress(pin)} accessibilityRole="button" accessibilityLabel={[name, from ? `pinned by ${from.name}` : null, state?.words, loose ? 'not pinned yet' : null].filter(Boolean).join(', ')} accessibilityHint={hint}
      style={({ pressed }) => [{ width, paddingTop: head * 0.86, paddingHorizontal: edge, ...paper, transform: pressed ? [{ rotate: '0deg' }, { scale: 1.05 }] : [{ rotate: `${lean(pin.id)}deg` }] }, pressed && { shadowRadius: 14, shadowOffset: { width: 2, height: 12 }, elevation: 12 }]}>
      {away ? <View style={{ width: w, height: h, backgroundColor: '#D9E6E2' }} /> : <PinPicture pin={pin} width={w} height={h} rounded={1} onSize={(a, b) => { if (learnPinShape(pin, a, b)) learned((n) => n + 1); }} />}
      <View style={{ paddingTop: 5, paddingBottom: 8, minHeight: 36, justifyContent: 'center' }}>
        <T cap={1.3} center color={INK} style={hand(size, Math.round(size * 1.07))}>{name}</T>
        {from ? <T cap={1.5} center color={SOFT} style={hand(17, 19)}>{`from ${from.name}`}</T> : null}
        {state ? <T cap={1.5} center color={state.bad ? RED : TEAL} style={{ fontSize: 13.5, lineHeight: 18, fontWeight: '800' }}>{state.words}</T> : null}
        {loose ? <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingTop: 3 }}><PinHead color={ME.color} size={17} /><T cap={1.5} color={TEAL} style={{ fontSize: 14, lineHeight: 18, fontWeight: '800' }}>Pin it up</T></View> : null}
      </View>
      {loose ? null : <View style={{ position: 'absolute', top: -head * 0.12, left: width / 2 - head / 2 }}><PinHead color={(by ?? ME).color} size={head} /></View>}
    </Pressable>
  );
});
/** Kept at its place down the page, so its picture is only there while it is on the screen or near it. */
const Hung = memo(function Hung({ scroll, top, first, at, ...x }: React.ComponentProps<typeof PinnedPrint> & { scroll?: WallScroll; top: React.RefObject<number>; /** one of the few at the top, there before anything is measured */ first: boolean; at: StyleProp<ViewStyle> }) {
  const mine = useRef<{ y: number; h: number } | null>(null);
  const near = useSyncExternalStore(useCallback((f: () => void) => scroll?.listen(f) ?? (() => {}), [scroll]),
    () => !scroll || (mine.current && scroll.screen.h ? nearScreen({ y: scroll.box + top.current + mine.current.y, h: mine.current.h }, scroll.screen) : first));
  return <View onLayout={scroll ? (e) => { const l = e.nativeEvent.layout; mine.current = { y: l.y, h: l.height }; scroll.tell(); } : undefined} style={at}><PinnedPrint {...x} away={!near} /></View>;
});

const FEW = 4, SIDE = ['center', 'flex-start', 'flex-end'] as const;
/** Everything on a board, in two loose columns, each photo in its own shape; a few are put up big. */
export function SeaBoard({ pins, width, by, onOpen, scroll, loose, hint }: { pins: Pin[]; width: number; by?: (p: Pin) => Person | null; onOpen: (p: Pin) => void; scroll?: WallScroll; loose?: boolean; hint?: string }) {
  const { fontScale } = useWindowDimensions(), ready = usePinShapes(), covers = usePinCovers(), again = useOpenAgain(pins, !loose), top = useRef(0);
  const n = pins.length, few = n < FEW && !loose, gap = 14, cols = few ? 1 : width >= 640 ? 3 : 2, col = Math.floor((width - gap * (cols - 1)) / cols);
  // a photo stays in the column it first landed in for as long as the board is open
  const landed = useRef({ cols, in: new Map<string, number>() }); if (landed.current.cols !== cols) landed.current = { cols, in: new Map() };
  const lists = useMemo(() => !ready ? [] : wallColumns(pins, cols, (78 * Math.min(1.5, fontScale)) / col, (p) => Math.min(1.4, 1 / pinShape(p, !!covers[p.id] || !!p.photo)), landed.current.in), [pins, covers, cols, col, fontScale, ready]);
  if (!ready) return null;
  const state = (p: Pin) => { const shut = closureFor(pinAsPlace(p)); return shut ? { words: shut.label, bad: true } : again.has(p.id) ? { words: 'Open again' } : p.visitedAt ? { words: 'Been there' } : null; };
  const fewW = Math.round(width * (n === 1 ? 0.86 : 0.7));
  return (
    <View onLayout={(e) => { top.current = e.nativeEvent.layout.y; scroll?.tell(); }} style={{ flexDirection: 'row', gap }}>
      {lists.map((l, c) => (
        <View key={c} style={{ width: col, paddingTop: c % 2 ? 30 : 0, gap: few ? 26 : 22 }}>
          {l.map(({ pin }, i) => { const s = seed(pin.id) % 3; return <Hung key={pin.id} scroll={scroll} top={top} first={i < 4} at={{ alignSelf: few ? (n === 1 ? 'center' : i % 2 ? 'flex-end' : 'flex-start') : SIDE[s] }} pin={pin} width={few ? fewW : col - s * 9} own={!!covers[pin.id]} by={by?.(pin)} big={few} loose={loose} hint={hint} state={state(pin)} onPress={onOpen} />; })}
        </View>
      ))}
    </View>
  );
}
/** An empty print with a pin in it, waiting for a place. Only a picture: "Add a pin" is the way to fill it. */
export function BlankPrint({ width, words }: { width: number; words: string }) {
  return (
    <View accessible accessibilityRole="text" accessibilityLabel={`Nothing pinned here yet. ${words}`} style={{ width, padding: 7, paddingTop: 22, ...paper, transform: [{ rotate: '-2deg' }] }}>
      <View style={{ height: Math.round(width * 0.72), borderRadius: 1, overflow: 'hidden' }}><LinearGradient colors={['#CFE6E2', '#F6EBD0', '#F0DDB4']} locations={[0, 0.62, 1]} style={{ flex: 1 }} /></View>
      <T cap={1.5} center color={INK} style={{ fontFamily: HAND, fontSize: 28, lineHeight: 31, paddingVertical: 8 }}>{words}</T>
      <View style={{ position: 'absolute', top: -3, left: width / 2 - 13 }}><PinHead color={ME.color} size={26} /></View>
    </View>
  );
}

/** Your boards, as small paper labels along the top. */
export function BoardLabels({ list, onPress, first }: { /** a slip with a picture on it, before them */ first?: RoundAct; list: { id: string; name: string; count: number }[]; onPress: (id: string) => void }) {
  const slip = (id: string) => ({ ...paper, shadowRadius: 3, shadowOffset: { width: 0, height: 2 }, elevation: 2, paddingHorizontal: 8, paddingVertical: 4, transform: [{ rotate: `${lean(id) * 0.4}deg` }] });
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -SIDES, flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: SIDES, gap: 7 }}>
      {first ? <Pressable onPress={first.onPress} accessibilityRole="button" accessibilityLabel={first.label} style={({ pressed }) => [{ minHeight: 48, minWidth: 48, alignItems: 'center', justifyContent: 'center', marginHorizontal: -3 }, pressed && { transform: [{ scale: 1.05 }] }]}><View style={slip('map')}><Ionicons name={first.icon} size={21} color={INK} style={{ height: 24, lineHeight: 24 }} /></View></Pressable> : null}
      {list.map((b) => (
        <Pressable key={b.id} onPress={() => onPress(b.id)} accessibilityRole="button" accessibilityLabel={`${b.name}, ${b.count} place${b.count === 1 ? '' : 's'}. Open the board`} style={({ pressed }) => [{ minHeight: 48, justifyContent: 'center' }, pressed && { transform: [{ scale: 1.05 }] }]}>
          <View style={slip(b.id)}><T cap={1.4} color={INK} style={{ fontFamily: HAND, fontSize: 20, lineHeight: 24 }}>{b.name}</T></View>
        </Pressable>
      ))}
    </ScrollView>
  );
}
/** Something to press, on a slip of paper: quieter than the app's red button, which waits until a place is off the board. */
export function PaperButton({ title, icon, onPress, label }: { title: string; icon: IconName; onPress: () => void; label?: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label ?? title} style={({ pressed }) => [{ ...paper, borderRadius: 24, minHeight: 48, paddingVertical: 8, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }, pressed && { opacity: 0.85 }]}>
      <Ionicons name={icon} size={20} color={INK} /><T cap={1.5} color={INK} style={{ fontSize: 16, lineHeight: 21, fontWeight: '800', flexShrink: 1 }}>{title}</T>
    </Pressable>
  );
}
export interface RoundAct { icon: IconName; label: string; onPress: () => void }
/** The name of a board, and the one yellow button. With large words it goes under the name; with a way back, that has a line of its own with the rest, so a long name has the width. */
export function BoardTop({ title, line, back, more, onAdd }: { title: string; line?: string | null; back?: boolean; more?: RoundAct; onAdd?: () => void }) {
  const ink = useBoardInk().top, { width, fontScale } = useWindowDimensions(), stack = !back && fontScale > 1.3, [taken, setTaken] = useState(130);
  const round = (a: RoundAct) => <Pressable key={a.label} onPress={a.onPress} accessibilityRole="button" accessibilityLabel={a.label} style={({ pressed }) => [{ width: 48, height: 48, borderRadius: 24, backgroundColor: PAPER_WHITE, alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.8 }]}><Ionicons name={a.icon} size={23} color={INK} /></Pressable>;
  const add = onAdd ? <Pressable onLayout={(e) => setTaken(Math.ceil(e.nativeEvent.layout.width))} onPress={onAdd} accessibilityRole="button" accessibilityLabel="Add a pin" style={({ pressed }) => [{ minHeight: 48, borderRadius: 24, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: SUN }, pressed && { opacity: 0.85 }]}><Ionicons name="add" size={22} color={INK} /><T cap={1.3} color={INK} style={{ fontSize: 16, lineHeight: 21, fontWeight: '800' }}>Add a pin</T></Pressable> : null;
  const words = (w: number) => <View style={back || stack ? undefined : { flex: 1 }}><BigTitle width={w} max={48} lines={back ? 2 : 1} color={ink}>{title}</BigTitle>{line ? <T cap={1.6} color={ink} style={{ fontSize: 16, lineHeight: 21, fontWeight: '700' }}>{line}</T> : null}</View>;
  if (stack) return <View style={{ alignItems: 'flex-start', gap: 4 }}>{words(width - SIDES * 2)}{add}</View>;
  if (!back) return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>{words(width - SIDES * 2 - (add ? taken + 10 : 0))}{add}</View>;
  return <View style={{ gap: 10 }}><View style={{ flexDirection: 'row', gap: 10 }}>{round({ icon: 'arrow-back', label: 'Back', onPress: () => (router.canGoBack() ? router.back() : router.dismissTo('/boards')) })}<View style={{ flex: 1 }} />{more ? round(more) : null}{add}</View>{words(width - SIDES * 2)}</View>;
}
/** The board itself, the whole of the screen. It stays where it is and what is pinned to it moves. */
export function BoardPage({ children, over, scroll, onScroll, foot }: { children: ReactNode; /** sheets, and anything that doesn't move */ over?: ReactNode; scroll?: ReturnType<typeof import('../services/wallScroll').useWallScroll>; onScroll?: React.ComponentProps<typeof ScrollView>['onScroll']; /** the room to leave under the last thing */ foot: number }) {
  const t = useTheme(), top = useSafeAreaInsets().top, c = t.dark ? NIGHT : DAY;
  useStatusBar(t.dark ? 'light' : 'dark');
  return (
    <LinearGradient colors={c} locations={[0, 0.34, 1]} style={{ flex: 1 }}>
      <ScrollView onLayout={scroll?.onLayout} onScroll={onScroll ?? scroll?.onScroll} scrollEventThrottle={100} contentContainerStyle={{ flexGrow: 1, paddingTop: top + 12, paddingHorizontal: SIDES, paddingBottom: foot }}>{children}</ScrollView>
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: top, backgroundColor: c[0] }} />
      {over}
    </LinearGradient>
  );
}
/** The small print at the foot of a board, down where the board is deepest. */
export const BoardNote = () => <T cap={1.6} center color={useBoardInk().low} style={{ marginTop: 'auto', fontSize: 12.5, lineHeight: 17, paddingTop: 34, paddingHorizontal: 10 }}>{`Only you see your pins. ${MAP_BY}`}</T>;
