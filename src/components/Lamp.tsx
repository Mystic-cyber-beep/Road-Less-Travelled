import React, { memo } from 'react';
import Svg, { Circle, Ellipse, G, Path } from 'react-native-svg';
import { LampLook, lampParts } from '../core/lamp';

/** A street lamp inside a picture that is already an <Svg>: `x`, `y` is its foot, `on` 0 off to 1 lit (core/lamp.ts). */
export const Lamp = memo(function Lamp(l: LampLook) {
  return (
    <G>{lampParts(l).map((p, i) => (p.t === 'line' ? <Path key={i} d={p.d} fill="none" stroke={p.stroke} strokeWidth={p.w} strokeLinecap="round" />
      : p.t === 'oval' ? <Ellipse key={i} cx={p.x} cy={p.y} rx={p.rx} ry={p.ry} fill={p.fill} fillOpacity={p.o} />
        : <Circle key={i} cx={p.x} cy={p.y} r={p.r} fill={p.fill} fillOpacity={p.o} stroke={p.stroke} strokeWidth={p.w} />))}</G>
  );
});
/** One lamp by itself, with room for its glow: a box 1.8 times as wide and 1.95 times as tall as the lamp, its foot near the bottom. */
export const LampPicture = memo(function LampPicture({ h, ...l }: Omit<LampLook, 'x' | 'y'>) {
  const w = h * 1.8, tall = h * 1.95, lean = l.lean ?? 1;
  return <Svg width={w} height={tall} accessible={false}><Lamp {...l} h={h} x={w / 2 - lean * h * 0.2} y={tall - h * 0.16} /></Svg>;
});
