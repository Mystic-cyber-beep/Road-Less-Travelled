import { LinearGradient } from 'expo-linear-gradient';
import React, { ReactNode, memo, useMemo } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Defs, Ellipse, Path, Pattern, Rect } from 'react-native-svg';
import { Pin, pinLabel } from '../core/pins';
import { wallColumns } from '../core/pinWall';
import { pinShape } from '../services/pinShapes';
import { PinPicture } from './PinPicture';
import { INK, PAPER_WHITE } from './PostcardArt';
import { T } from './ui';

export interface Person { name: string; color: string }
export type Board = 'sea' | 'sand';
export const ME: Person = { name: 'You', color: '#E2401F' }, HAND = 'Caveat_700Bold';
const seed = (id: string) => { let h = 7; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
const lean = (id: string, most = 3.6) => { const s = seed(id) % 100, a = 1.1 + (s / 100) * (most - 1.1); return seed(id + 'x') % 2 ? a : -a; };

/** A round-headed pin, pushed in: its shadow, the head, and the light on it. */
export const PinHead = ({ color, size = 22 }: { color: string; size?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24"><Ellipse cx={14.5} cy={16.5} rx={7} ry={5} fill="#1B1206" opacity={0.28} /><Circle cx={11.5} cy={11} r={8} fill={color} /><Circle cx={11.5} cy={11} r={8} fill="none" stroke="#1B1206" strokeOpacity={0.18} strokeWidth={1.2} /><Circle cx={8.8} cy={8.2} r={2.5} fill="#FFFFFF" opacity={0.75} /></Svg>
);
/** One photo, pinned up: white paper round the whole picture, its name by hand, and the pin in the paper above the photo, never on it. */
export const PinnedPrint = memo(function PinnedPrint({ pin, width, by, tilt, onPress, bare, big, tall }: { pin: Pin; width: number; by?: Person | null; tilt?: number; onPress?: () => void; bare?: boolean; big?: boolean; tall?: number }) {
  const edge = bare ? 3 : 6, w = width - edge * 2, h = tall ?? Math.round(Math.min(w * 1.25, w / pinShape(pin, !!pin.photo))), name = pinLabel(pin).split(',')[0], who = by ?? ME, head = bare ? 12 : big ? 26 : 22;
  const inside = (
    <View style={{ width, paddingTop: bare ? 8 : head * 0.86, paddingHorizontal: edge, paddingBottom: bare ? edge : 0, backgroundColor: PAPER_WHITE, borderRadius: 2, shadowColor: '#06262C', shadowOpacity: 0.3, shadowRadius: bare ? 3 : 7, shadowOffset: { width: 1, height: bare ? 2 : 5 }, elevation: 4 }}>
      <PinPicture pin={pin} width={w} height={h} rounded={1} />
      {bare ? null : <View style={{ paddingTop: 5, paddingBottom: 8, minHeight: 36, justifyContent: 'center' }}>
        <T cap={1.5} center color={INK} style={{ fontFamily: HAND, fontSize: big ? 26 : 20, lineHeight: big ? 28 : 21 }}>{name}</T>
        {by && by !== ME ? <T cap={1.5} center color="#5F4A40" style={{ fontFamily: HAND, fontSize: 17, lineHeight: 19 }}>{`from ${by.name}`}</T> : null}
      </View>}
      <View style={{ position: 'absolute', top: bare ? -2 : -head * 0.12, left: width / 2 - head / 2 }}><PinHead color={who.color} size={head} /></View>
    </View>
  );
  const turn = { transform: [{ rotate: `${tilt ?? lean(pin.id)}deg` }] };
  return onPress ? <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${name}${by && by !== ME ? `, pinned by ${by.name}` : ''}. Takes it off the board`} style={({ pressed }) => [turn, pressed && { transform: [{ rotate: '0deg' }, { scale: 1.04 }] }]}>{inside}</Pressable> : <View style={turn}>{inside}</View>;
});

/** The blue board: photos in two loose columns, or a few big ones. */
export function SeaBoard({ pins, width, by, onOpen }: { pins: Pin[]; width: number; by?: (p: Pin) => Person | null; onOpen: (p: Pin) => void }) {
  const { fontScale } = useWindowDimensions(), few = pins.length < 4, gap = 14, cols = few ? 1 : width >= 640 ? 3 : 2, col = (width - gap * (cols - 1)) / cols;
  const lists = useMemo(() => wallColumns(pins, cols, (70 * Math.min(1.5, fontScale)) / col, (p) => 1 / pinShape(p, !!p.photo)), [pins, cols, col, fontScale]);
  return (
    <View style={{ flexDirection: 'row', gap }}>
      {lists.map((l, c) => <View key={c} style={{ width: col, paddingTop: c % 2 ? 30 : 0, gap: few ? 26 : 22 }}>
        {l.map(({ pin }, i) => { const s = seed(pin.id) % 3, w = few ? width * (pins.length === 1 ? 0.86 : 0.72) : col - s * 5; return <View key={pin.id} style={{ alignSelf: few ? (pins.length === 1 ? 'center' : i % 2 ? 'flex-end' : 'flex-start') : (['center', 'flex-start', 'flex-end'] as const)[s] }}><PinnedPrint pin={pin} width={w} by={by?.(pin)} big={few} onPress={() => onOpen(pin)} /></View>; })}
      </View>)}
    </View>
  );
}
/** The sand board: big and small together, and a red thread from the closest to the one furthest out. */
export function SandBoard({ pins, width, by, onOpen }: { pins: Pin[]; width: number; by?: (p: Pin) => Person | null; onOpen: (p: Pin) => void }) {
  const gap = 16, bw = Math.round(width * 0.58), sw = width - bw - gap;
  const { at, height } = useMemo(() => {
    const at: { p: Pin; x: number; y: number; w: number; h: number; big: boolean }[] = []; let y = 10;
    const need = (p: Pin, w: number, big: boolean) => { const h = Math.round(Math.min(w * (big ? 1.15 : 1.05), Math.max(w * 0.72, w / pinShape(p, !!p.photo)))), fs = big ? 26 : 20, lines = Math.ceil((pinLabel(p).split(',')[0].length * fs * 0.42) / (w - 14)); return { h, all: h + (big ? 24 : 20) + 13 + lines * (big ? 28 : 21) + (by?.(p) && by(p) !== ME ? 19 : 0) }; };
    for (let i = 0; i < pins.length; i += 3) {
      const [a, b, c] = pins.slice(i, i + 3), flip = (i / 3) % 2 === 1, A = need(a, bw, true); at.push({ p: a, x: flip ? width - bw : 0, y: y + 8, w: bw, h: A.h, big: true });
      let yy = y + (i % 2 ? 26 : 0); for (const p of [b, c]) if (p) { const B = need(p, sw, false); at.push({ p, x: flip ? 0 : width - sw, y: yy, w: sw, h: B.h, big: false }); yy += B.all + 24; }
      y = Math.max(y + 8 + A.all, yy - 24) + 30;
    }
    return { at, height: y };
  }, [pins, width]);
  const pt = at.map((a) => [a.x + a.w / 2, a.y + 9]), thread = pt.slice(1).map(([x, y], i) => { const [u, v] = pt[i]; return `M${u} ${v}Q${(u + x) / 2} ${Math.max(v, y) + 26} ${x} ${y}`; }).join('');
  return (
    <View style={{ width, height }}>
      <Svg width={width} height={height} style={{ position: 'absolute' }}><Path d={thread} stroke="#C2411F" strokeWidth={2.2} fill="none" strokeLinecap="round" /></Svg>
      {at.map((a) => <View key={a.p.id} style={{ position: 'absolute', left: a.x, top: a.y }}><PinnedPrint pin={a.p} width={a.w} tall={a.h} big={a.big} by={by?.(a.p)} tilt={lean(a.p.id, a.big ? 2.2 : 3.6)} onPress={() => onOpen(a.p)} /></View>)}
    </View>
  );
}
/** What the photos are pinned to. */
export function Back({ look, dark, children }: { look: Board; dark: boolean; children: ReactNode }) {
  if (look === 'sea') return <LinearGradient colors={dark ? ['#0E3F4A', '#0A2C35', '#08232B'] : ['#6CC4C4', '#1F98A3', '#0A7480']} locations={[0, 0.32, 1]} style={{ flex: 1 }}>{children}</LinearGradient>;
  const base = dark ? '#3A2C22' : '#EBD3A8', dot = dark ? '#4B3A2D' : '#DDBE8B', hi = dark ? '#2E231B' : '#F5E3C1';
  return <View style={{ flex: 1, backgroundColor: base }}><Svg width="100%" height="100%" style={{ position: 'absolute' }}><Defs><Pattern id="cork" width={46} height={46} patternUnits="userSpaceOnUse">{[[4, 6, 1.6], [17, 13, 1.1], [31, 5, 1.4], [41, 19, 1.1], [9, 27, 1.2], [24, 31, 1.7], [38, 37, 1.3], [14, 42, 1]].map(([x, y, r], i) => <Circle key={i} cx={x} cy={y} r={r} fill={i % 3 ? dot : hi} />)}</Pattern></Defs><Rect width="100%" height="100%" fill="url(#cork)" /></Svg>{children}</View>;
}
/** A board, small: its first few pinned up, its name by hand under it. */
export function LittleBoard({ name, count, pins, width, onPress, wide, dark, by }: { name: string; count: number; pins: Pin[]; width: number; onPress: () => void; wide?: boolean; dark: boolean; by?: (p: Pin) => Person | null }) {
  const n = wide ? 4 : 3, h = Math.round(wide ? width * 0.42 : width * 0.86), few = pins.slice(0, n), pw = wide ? (width - 60) / 4 : width * 0.4;
  const spot = wide ? few.map((_, i) => [12 + i * (pw + 11), 16 + (i % 2) * 18]) : [[10, 13], [width - pw - 12, 24], [width * 0.29, h - pw * 0.86 - 14]];
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${name}, ${count} places. Opens the board`} style={{ width }}>
      <View style={{ width, height: h, borderRadius: 6, borderWidth: 5, borderColor: dark ? '#6B4F39' : '#B98A57', overflow: 'hidden', shadowColor: '#3a2412', shadowOpacity: 0.25, shadowRadius: 6, shadowOffset: { width: 0, height: 4 } }}>
        <Back look="sand" dark={dark}><View style={{ height: h - 10 }}>{few.map((p, i) => <View key={p.id} style={{ position: 'absolute', left: spot[i][0] - 5, top: spot[i][1] - 5 }}><PinnedPrint pin={p} width={pw} bare tall={Math.round(pw * (wide ? 0.95 : 0.66))} by={by?.(p)} /></View>)}</View></Back>
      </View>
      <T cap={1.5} style={{ fontFamily: HAND, fontSize: 25, lineHeight: 28, marginTop: 7 }}>{name}</T>
    </Pressable>
  );
}
