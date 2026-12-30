import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { CENTRED, Framing, Size, ZOOM_MAX, drawn, settle, zoomed } from '../core/profilePicture';
import { useTheme } from '../theme';
import { Button, Row, T } from './ui';

type Src = Size & { uri: string };
/** The photo as framed, in a square of this size. */
function Framed({ src, f, side, round }: { src: Src; f: Framing; side: number; round?: boolean }) {
  const d = drawn(src, f.zoom), w = d.width * side, h = d.height * side;
  return (
    <View style={{ width: side, height: side, overflow: 'hidden', borderRadius: round ? side / 2 : 0 }}>
      <Image source={{ uri: src.uri }} contentFit="fill" style={{ position: 'absolute', width: w, height: h, left: (side - w) / 2 + f.x * side, top: (side - h) / 2 + f.y * side }} />
    </View>
  );
}

const STEP = 0.08;
const MOVES = [['up', 'Move the photo up', 0, -STEP], ['down', 'Move the photo down', 0, STEP], ['left', 'Move the photo left', -STEP, 0], ['right', 'Move the photo right', STEP, 0]] as const;

/** Slide and zoom a photo under a round frame. What is inside the circle becomes the picture. */
export function PictureCrop({ src, width, color, busy, onUse, onCancel }: { src: Src; width: number; color: string; busy: boolean; onUse: (f: Framing) => void; onCancel: () => void }) {
  const t = useTheme();
  const [f, setF] = useState<Framing>(CENTRED);
  const now = useRef(f), side = useRef(width);
  side.current = width;
  const put = (n: Framing) => { now.current = settle(src, n); setF(now.current); };
  const pan = useMemo(() => {
    let from = now.current, at = { x: 0, y: 0 }, gap = 0, fingers = 0;
    const begin = (e: any, g: { dx: number; dy: number }) => {
      const p = e.nativeEvent.touches ?? [];
      fingers = p.length; from = now.current; at = { x: g.dx, y: g.dy };
      gap = p.length > 1 ? Math.max(1, Math.hypot(p[0].pageX - p[1].pageX, p[0].pageY - p[1].pageY)) : 0;
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false, // the page never scrolls instead
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: begin,
      onPanResponderMove: (e, g) => {
        const p = e.nativeEvent.touches ?? [];
        if (p.length !== fingers) begin(e, g); // a finger more or less: carry on from here
        const z = gap && p.length > 1 ? zoomed(src, from, Math.hypot(p[0].pageX - p[1].pageX, p[0].pageY - p[1].pageY) / gap) : from;
        put({ zoom: z.zoom, x: z.x + (g.dx - at.x) / side.current, y: z.y + (g.dy - at.y) / side.current });
      },
    });
  }, [src]);
  const r = width / 2;
  const zoomKey = (icon: 'remove' | 'add', label: string, by: number, off: boolean) => (
    <Pressable onPress={() => put(zoomed(src, now.current, by))} disabled={off} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: off }}
      style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: t.cardAlt, alignItems: 'center', justifyContent: 'center', opacity: off ? 0.4 : 1 }}>
      <Ionicons name={icon} size={26} color={t.text} />
    </Pressable>
  );
  return (
    <View style={{ gap: 18, alignItems: 'center' }}>
      <T center>Drag the photo to move it. Pinch, or use the buttons, to zoom.</T>
      <View {...pan.panHandlers} accessible accessibilityRole="adjustable" accessibilityLabel="Your photo in a round frame" accessibilityHint="Use the actions to move it or zoom"
        accessibilityValue={{ text: `Zoom ${Math.round(f.zoom * 100)} percent` }}
        accessibilityActions={[{ name: 'increment', label: 'Zoom in' }, { name: 'decrement', label: 'Zoom out' }, ...MOVES.map(([name, label]) => ({ name, label }))]}
        onAccessibilityAction={(e) => {
          const a = e.nativeEvent.actionName, m = MOVES.find((x) => x[0] === a);
          if (m) put({ ...now.current, x: now.current.x + m[2], y: now.current.y + m[3] });
          else put(zoomed(src, now.current, a === 'increment' ? 1.25 : 0.8));
        }}
        style={{ width, height: width, borderRadius: 18, overflow: 'hidden', backgroundColor: t.cardAlt }}>
        <Framed src={src} f={f} side={width} />
        <Svg width={width} height={width} style={{ position: 'absolute' }} pointerEvents="none">
          <Path d={`M0 0H${width}V${width}H0Z M${r} 4 A${r - 4} ${r - 4} 0 1 0 ${r} ${width - 4} A${r - 4} ${r - 4} 0 1 0 ${r} 4 Z`} fill="#0E1411" fillOpacity={0.58} fillRule="evenodd" />
          <Circle cx={r} cy={r} r={r - 4} fill="none" stroke="#FFFFFF" strokeWidth={2.5} />
        </Svg>
      </View>
      <Row gap={18}>
        {zoomKey('remove', 'Zoom out', 0.8, f.zoom <= 1.001)}
        <Row gap={12} style={{ alignItems: 'center' }}>
          {[64, 36].map((s) => <View key={s} style={{ width: s, height: s, borderRadius: s / 2, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}><Framed src={src} f={f} side={s - 5} round /></View>)}
        </Row>
        {zoomKey('add', 'Zoom in', 1.25, f.zoom >= ZOOM_MAX - 0.001)}
      </Row>
      <View style={{ alignSelf: 'stretch', gap: 10 }}>
        <Button title="Use this picture" size="lg" icon="checkmark" loading={busy} disabled={busy} onPress={() => onUse(now.current)} />
        <Button title="Cancel" kind="ghost" disabled={busy} onPress={onCancel} />
      </View>
    </View>
  );
}
