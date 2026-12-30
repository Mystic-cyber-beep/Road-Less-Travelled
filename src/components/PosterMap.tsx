import { Ionicons } from '@expo/vector-icons';
import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { GalleryPhoto } from '../services/placeGallery';
import { FeedPhoto } from './FeedPhoto';

/** The bold Red Earth map (the poster team's core/posterMap.ts is its home: swap these for lookOf('red') once that is in). */
const RED = { land: '#BF4128', wood: '#A93720', sea: '#0F3B47', small: '#D9704E', big: '#EE9E7C', road: '#FFF3D9', edge: '#5A1508' };

interface Shapes { sea: string; wood: string; big: string; small: string; road: [number, number][]; pin: [number, number] }
/** Little maps made ahead of time from OpenStreetMap (tools/feed-maps.mjs): they draw at once, with no reception and no live map. */
const MAPS = require('../data/feedMaps.json') as Record<string, Shapes>;
export const hasPoster = (placeId: string) => !!MAPS[placeId];

/** From the map's own 400 by 400 to a box it covers. */
const place = (w: number, h: number) => { const k = Math.max(w, h) / 400; return { k, at: ([x, y]: [number, number]) => ({ x: w / 2 + (x - 200) * k, y: h / 2 + (y - 200) * k }) }; };

const Ground = memo(function Ground({ id, w, h }: { id: string; w: number; h: number }) {
  const m = MAPS[id], road = `M${m.road.map((p) => p.join(' ')).join('L')}`;
  const line = (d: string, color: string, width: number) => <Path d={d} fill="none" stroke={color} strokeWidth={width} strokeLinejoin="round" strokeLinecap="round" />;
  return (
    <Svg width={w} height={h} viewBox="0 0 400 400" preserveAspectRatio="xMidYMid slice" style={{ backgroundColor: RED.land }}>
      <Path d={m.wood} fill={RED.wood} /><Path d={m.sea} fill={RED.sea} />
      {line(m.small, RED.small, 1.2)}{line(m.big, RED.big, 2.4)}{line(road, RED.edge, 9)}{line(road, RED.road, 5)}
    </Svg>
  );
});

/** Someone going along the road, over and over: two moves, both done by the phone's own animator, so scrolling stays smooth. */
function Mover({ id, w, h, walk, km }: { id: string; w: number; h: number; walk: boolean; km: number }) {
  const go = useRef(new Animated.Value(0)).current;
  const path = useMemo(() => {
    const to = place(w, h), ps = MAPS[id].road.map(to.at); let run = 0;
    const at = ps.map((p, i) => (run += i ? Math.max(0.01, Math.hypot(p.x - ps[i - 1].x, p.y - ps[i - 1].y)) : 0));
    return { at: at.map((x) => x / run), x: ps.map((p) => p.x - 15), y: ps.map((p) => p.y - 15) };
  }, [id, w, h]);
  useEffect(() => {
    const run = Animated.loop(Animated.sequence([
      Animated.timing(go, { toValue: 1, duration: Math.min(9000, 4500 + km * 180), delay: 500, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.delay(900),
    ]));
    run.start();
    return () => run.stop();
  }, [go, km]);
  const move = (out: number[]) => go.interpolate({ inputRange: path.at, outputRange: out });
  return (
    <Animated.View pointerEvents="none" style={{ position: 'absolute', width: 30, height: 30, borderRadius: 15, backgroundColor: '#FFC24A', borderWidth: 2.5, borderColor: RED.edge, alignItems: 'center', justifyContent: 'center', transform: [{ translateX: move(path.x) }, { translateY: move(path.y) }] }}>
      <Ionicons name={walk ? 'walk' : 'car-sport'} size={16} color={RED.edge} />
    </Animated.View>
  );
}

const RING = 96, RIM = 5;
/**
 * A photo that shrinks to a round pin on its own little map, and opens back out. `open`: the map is showing.
 * `active`: it is the post in front of you, so whoever is on the road moves.
 */
export function PhotoOnMap({ id, photo, name, w, h, open, active, still, walk, km, onState }: { id: string; photo: GalleryPhoto | null; name: string; w: number; h: number; open: boolean; active: boolean; still: boolean; walk: boolean; km: number; onState: (s: 'waiting' | 'shown' | 'failed') => void }) {
  const go = useRef(new Animated.Value(open ? 1 : 0)).current;
  const [stage, setStage] = useState<'photo' | 'moving' | 'map'>(open ? 'map' : 'photo');
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (still) { go.setValue(open ? 1 : 0); setStage(open ? 'map' : 'photo'); return; }
    setStage('moving');
    const run = Animated.timing(go, { toValue: open ? 1 : 0, duration: open ? 720 : 520, easing: Easing.bezier(0.65, 0, 0.15, 1), useNativeDriver: true });
    run.start(({ finished }) => { if (finished) setStage(open ? 'map' : 'photo'); });
    return () => run.stop();
  }, [open, still, go]);
  const shape = useMemo(() => {
    const p = place(w, h).at(MAPS[id].pin), edge = RING / 2 + 10, clamp = (v: number, max: number) => Math.max(edge, Math.min(max - edge, v));
    const x = clamp(p.x, w), y = clamp(p.y, h - 84); // never under the name
    // a circle that covers the box from the pin and shrinks to it; the photo inside is held still against it, so it looks
    // cut away, not squashed, and only near the end draws in to fit
    const D = 2 * Math.ceil(Math.hypot(Math.max(x, w - x), Math.max(y, h - y))), end = RING / D, fit = Math.max(RING / w, RING / h);
    const steps = Array.from({ length: 21 }, (_, i) => i / 20), late = (u: number) => Math.max(0, (u - 0.35) / 0.65), outer = (u: number) => end ** u;
    const of = (f: (u: number) => number) => go.interpolate({ inputRange: steps, outputRange: steps.map(f) });
    return { x, y, D, scale: of(outer), hold: of((u) => (1 + (fit - 1) * late(u) ** 1.4) / outer(u)), dx: of((u) => ((w / 2 - x) * (1 - late(u))) / outer(u)), dy: of((u) => ((h / 2 - y) * (1 - late(u))) / outer(u)) };
  }, [id, w, h, go]);
  if (stage === 'photo') return <FeedPhoto photo={photo} name={name} width={w} height={h} still={still} onState={onState} />;
  const { D } = shape;
  return (
    <View style={{ width: w, height: h, overflow: 'hidden' }}>
      <Ground id={id} w={w} h={h} />
      {stage === 'map' && active && !still ? <Mover id={id} w={w} h={h} walk={walk} km={km} /> : null}
      {photo ? (
        <Animated.View pointerEvents="none" style={{ position: 'absolute', left: shape.x - D / 2, top: shape.y - D / 2, width: D, height: D, borderRadius: D / 2, overflow: 'hidden', backgroundColor: RED.road, transform: [{ scale: shape.scale }] }}>
          <Animated.View style={{ position: 'absolute', left: D / 2 - w / 2, top: D / 2 - h / 2, transform: [{ translateX: shape.dx }, { translateY: shape.dy }, { scale: shape.hold }] }}>
            <FeedPhoto photo={photo} name={name} width={w} height={h} still onState={onState} />
          </Animated.View>
          <Animated.View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: D / 2, borderWidth: (RIM * D) / RING, borderColor: RED.road, opacity: go.interpolate({ inputRange: [0, 0.72, 0.92, 1], outputRange: [0, 0, 1, 1] }) }} />
        </Animated.View>
      ) : null}
    </View>
  );
}
