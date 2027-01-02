import React, { memo } from 'react';
import Svg, { Circle, Ellipse, G, Image, Path } from 'react-native-svg';
import { LampLook, SHAPE, lampParts } from '../core/lamp';
import { FRAME, HALO, LANTERN } from '../data/lampArt';

interface Look extends LampLook { /** how it is drawn: `small` has a bigger head, for where it is only a few millimetres tall. Left out: by its height */ as?: 'small' | 'mid' | 'big' }
const part = (v: number) => Math.min(1, Math.max(0, v));

/** A street lamp inside a picture that is already an <Svg>: `x`, `y` is its foot, `on` 0 off to 1 lit (core/lamp.ts). */
export const Lamp = memo(function Lamp(l: Look) {
  if (!LANTERN) return <Plain {...l} />;
  const { x, y, h, day = false } = l, time = day ? 'day' : 'night', as = l.as ?? (h < 34 ? 'small' : h < 64 ? 'mid' : 'big'), k = part(l.on ?? 0), f = FRAME[as], art = LANTERN[as][time];
  const box = { x: x - (h * f.w) / 2, y: y - h * (1 + f.over), width: h * f.w, height: h * (1 + f.over + f.under) }, ly = y - h * (as === 'small' ? SHAPE.onMap : SHAPE).light;
  // its light: behind it, a little of it over the glass, and a pool on the ground. Wider where the lamp is small, so it still says "lit"
  const r = h * (as === 'small' ? 0.66 : day ? 0.46 : 0.62) * (0.7 + 0.3 * k), halo = HALO[time], glow = (size: number, o: number, cy = ly, flat = 1) => <Image href={halo as any} x={x - size} y={cy - size * flat} width={size * 2} height={size * 2 * flat} preserveAspectRatio="none" opacity={o * k} />;
  return (
    <G>
      {k > 0 ? <>{glow(h * 0.5, day ? 0.5 : 0.62, y, 0.26)}{glow(r, day ? 0.8 : 0.9)}</> : null}
      {k < 1 ? <Image href={art.off as any} {...box} /> : null}
      {k > 0 ? <Image href={art.lit as any} {...box} opacity={k} /> : null}
      {k > 0 ? glow(r * 0.55, 0.32) : null}
    </G>
  );
});
const Plain = (l: LampLook) => (
  <G>{lampParts(l).map((p, i) => (p.t === 'line' ? <Path key={i} d={p.d} fill="none" stroke={p.stroke} strokeWidth={p.w} strokeLinecap="round" />
    : p.t === 'oval' ? <Ellipse key={i} cx={p.x} cy={p.y} rx={p.rx} ry={p.ry} fill={p.fill} fillOpacity={p.o} />
      : <Circle key={i} cx={p.x} cy={p.y} r={p.r} fill={p.fill} fillOpacity={p.o} stroke={p.stroke} strokeWidth={p.w} />))}</G>
);
/** One lamp by itself, with room for its glow: a box 1.8 times as wide and 1.95 times as tall as the lamp, its foot near the bottom. */
export const LampPicture = memo(function LampPicture({ h, ...l }: Omit<Look, 'x' | 'y'>) {
  const w = h * 1.8, tall = h * 1.95, lean = l.lean ?? 1;
  return <Svg width={w} height={tall} accessible={false}><Lamp {...l} h={h} x={w / 2 - lean * h * SHAPE.arm} y={tall - h * 0.16} /></Svg>;
});
