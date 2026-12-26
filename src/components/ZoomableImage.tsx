import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, GestureResponderEvent, PanResponder, PanResponderGestureState, Pressable, View } from 'react-native';

/**
 * A photo you can zoom into on both Android and iPhone, with the app's own touch handling (no
 * extra native library): pinch to zoom, double-tap to zoom in where you tapped (and again to zoom
 * back out), and drag to look around while zoomed. At normal size a one-finger swipe is left to
 * the gallery around it, so swiping between photos keeps working; while zoomed the gallery is told
 * (onZoomChange) so it can stop paging until the photo is back to normal size.
 */
const MAX = 4;
const DOUBLE_TAP_ZOOM = 2.5;
// generous: a single tap does nothing else here, and slower hands (and the emulator walkthrough) still get the zoom
const DOUBLE_TAP_MS = 450;

type Pt = { x: number; y: number };
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

export function ZoomableImage({ width, height, children, onZoomChange, label, resetKey }: {
  width: number;
  height: number;
  children: React.ReactNode;
  onZoomChange?: (zoomed: boolean) => void;
  /** accessibility hint target: what the photo shows */
  label?: string;
  /** change it to go back to normal size (another photo was chosen) */
  resetKey?: unknown;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const tx = useRef(new Animated.Value(0)).current;
  const ty = useRef(new Animated.Value(0)).current;
  const s = useRef({ scale: 1, x: 0, y: 0, start: { scale: 1, x: 0, y: 0, d: 0, mid: { x: 0, y: 0 }, gx: 0, gy: 0 }, touches: 0, page: { x: 0, y: 0 }, lastTap: { t: 0, x: 0, y: 0 }, zoomed: false }).current;
  const view = useRef<React.ComponentRef<typeof View>>(null);
  const zoomCb = useRef(onZoomChange);
  zoomCb.current = onZoomChange;
  const size = useRef({ width, height });
  size.current = { width, height };

  const clamp = (x: number, y: number, sc: number) => {
    const mx = (size.current.width * sc - size.current.width) / 2;
    const my = (size.current.height * sc - size.current.height) / 2;
    return { x: Math.max(-mx, Math.min(mx, x)), y: Math.max(-my, Math.min(my, y)) };
  };
  const apply = (sc: number, x: number, y: number) => {
    s.scale = sc; s.x = x; s.y = y;
    scale.setValue(sc); tx.setValue(x); ty.setValue(y);
  };
  const settle = (sc: number, x: number, y: number) => {
    const z = sc > 1.02 ? Math.min(MAX, sc) : 1;
    const c = z === 1 ? { x: 0, y: 0 } : clamp(x, y, z);
    s.scale = z; s.x = c.x; s.y = c.y;
    Animated.parallel([
      Animated.spring(scale, { toValue: z, useNativeDriver: true, bounciness: 0 }),
      Animated.spring(tx, { toValue: c.x, useNativeDriver: true, bounciness: 0 }),
      Animated.spring(ty, { toValue: c.y, useNativeDriver: true, bounciness: 0 }),
    ]).start();
    const zoomed = z > 1;
    if (zoomed !== s.zoomed) { s.zoomed = zoomed; zoomCb.current?.(zoomed); }
  };
  useEffect(() => { if (s.scale !== 1 || s.x || s.y) settle(1, 0, 0); }, [resetKey]);

  /** a touch point relative to the photo's centre */
  const local = (pageX: number, pageY: number): Pt => ({ x: pageX - s.page.x - size.current.width / 2, y: pageY - s.page.y - size.current.height / 2 });
  const measure = () => view.current?.measure((_x: number, _y: number, _w: number, _h: number, px: number, py: number) => { if (px != null) s.page = { x: px, y: py }; });

  const begin = (e: GestureResponderEvent, g?: PanResponderGestureState) => {
    const t = e.nativeEvent.touches;
    s.touches = t.length;
    s.start.scale = s.scale; s.start.x = s.x; s.start.y = s.y;
    s.start.gx = g?.dx ?? 0; s.start.gy = g?.dy ?? 0;
    if (t.length >= 2) {
      const a = { x: t[0].pageX, y: t[0].pageY }, b = { x: t[1].pageX, y: t[1].pageY };
      s.start.d = Math.max(1, dist(a, b));
      s.start.mid = local((a.x + b.x) / 2, (a.y + b.y) / 2);
    }
  };

  const responder = useMemo(() => PanResponder.create({
    // two fingers: always ours (pinch). One finger: only while zoomed, and only once it moves (a tap stays a tap)
    onStartShouldSetPanResponderCapture: (e) => e.nativeEvent.touches.length >= 2,
    onMoveShouldSetPanResponderCapture: (e, g: PanResponderGestureState) =>
      e.nativeEvent.touches.length >= 2 || (s.zoomed && Math.abs(g.dx) + Math.abs(g.dy) > 4),
    onPanResponderGrant: (e, g) => { measure(); begin(e, g); if (!s.zoomed) { s.zoomed = true; zoomCb.current?.(true); } },
    onPanResponderMove: (e, g) => {
      const t = e.nativeEvent.touches;
      if (t.length !== s.touches) begin(e, g); // a finger was added or lifted: carry on from here
      if (t.length >= 2) {
        const a = { x: t[0].pageX, y: t[0].pageY }, b = { x: t[1].pageX, y: t[1].pageY };
        const sc = Math.max(0.8, Math.min(MAX * 1.2, s.start.scale * (dist(a, b) / s.start.d)));
        const mid = local((a.x + b.x) / 2, (a.y + b.y) / 2);
        // keep the point between the fingers under the fingers
        const k = sc / s.start.scale;
        apply(sc, mid.x - (s.start.mid.x - s.start.x) * k, mid.y - (s.start.mid.y - s.start.y) * k);
      } else if (s.scale > 1) {
        const c = clamp(s.start.x + g.dx - s.start.gx, s.start.y + g.dy - s.start.gy, s.scale);
        apply(s.scale, c.x, c.y);
      }
    },
    onPanResponderRelease: () => settle(s.scale, s.x, s.y),
    onPanResponderTerminate: () => settle(s.scale, s.x, s.y),
    onPanResponderTerminationRequest: () => false,
    onShouldBlockNativeResponder: () => true,
  }), []);

  // double-tap: zoom in where you tapped, or back out
  const onPress = (e: GestureResponderEvent) => {
    const now = Date.now();
    const { pageX, pageY } = e.nativeEvent;
    const last = s.lastTap;
    s.lastTap = { t: now, x: pageX, y: pageY };
    if (now - last.t > DOUBLE_TAP_MS || Math.hypot(pageX - last.x, pageY - last.y) > 60) return;
    s.lastTap = { t: 0, x: 0, y: 0 };
    if (s.scale > 1) { settle(1, 0, 0); return; }
    const f = local(pageX, pageY);
    settle(DOUBLE_TAP_ZOOM, -f.x * (DOUBLE_TAP_ZOOM - 1), -f.y * (DOUBLE_TAP_ZOOM - 1));
  };

  return (
    <View ref={view} onLayout={measure} style={{ width, height, overflow: 'hidden' }} {...responder.panHandlers}>
      <Pressable onPressIn={measure} onPress={onPress} accessibilityRole="imagebutton"
        accessibilityLabel={label} accessibilityHint="Double-tap to zoom in or out; pinch to zoom"
        accessibilityActions={[{ name: 'magicTap', label: 'Zoom' }]}
        onAccessibilityAction={() => (s.scale > 1 ? settle(1, 0, 0) : settle(DOUBLE_TAP_ZOOM, 0, 0))}>
        <Animated.View style={{ width, height, transform: [{ translateX: tx }, { translateY: ty }, { scale }] }}>
          {children}
        </Animated.View>
      </Pressable>
    </View>
  );
}
