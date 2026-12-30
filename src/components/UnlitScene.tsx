import React, { memo, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Animated, Easing, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Look, lookOf } from '../core/posterMap';
import { Pick, View as Over, flat, lookOver } from '../core/unlit';
import { Figure } from './SmallSteps';

/** It is always night on an unlit road, whatever the app's colours; it is day once it has been lit. */
export const NIGHT = { ...lookOf('dark'), gold: '#FFC24A', goldInk: '#1C2B22', panel: '#0E2922', ink: '#F1F6EA' };
const DAY = lookOf('gulf');
const LINE = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/** Lines on the ground as they look from here, in three sizes: near, further, far. */
function drawn(list: number[][], v: Over): [string, string, string] {
  const out: [string, string, string] = ['', '', ''];
  for (const l of list) {
    let was = -1;
    for (let i = 0; i < l.length; i += 2) {
      const q = v.at(l[i], l[i + 1]);
      if (!q) { was = -1; continue; }
      const b = q.d > 0.85 ? 0 : q.d > 0.5 ? 1 : 2, s = `${q.x.toFixed(1)} ${q.y.toFixed(1)}`;
      if (was < 0) out[b] += `M${s}`;
      else if (b === was) out[b] += `L${s}`;
      else { const o = v.at(l[i - 2], l[i - 1])!; out[b] += `M${o.x.toFixed(1)} ${o.y.toFixed(1)}L${s}`; }
      was = b;
    }
  }
  return out;
}

const Land = memo(function Land({ pick, v, width, height, horizon, look, night }: { pick: Pick; v: Over; width: number; height: number; horizon: number; look: Look; night: boolean }) {
  const id = useId().replace(/\W/g, ''), dim = useMemo(() => drawn(pick.dim, v), [pick, v]), lit = useMemo(() => drawn(pick.lit, v), [pick, v]);
  const line = night ? NIGHT.gold : '#E53A19';
  return (
    <Svg width={width} height={height}>
      <Defs>
        <LinearGradient id={`k${id}`} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={look.sky[0]} /><Stop offset="0.55" stopColor={look.sky[1]} /><Stop offset="1" stopColor={look.sky[2]} /></LinearGradient>
        <LinearGradient id={`h${id}`} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={look.sky[2]} stopOpacity={0.95} /><Stop offset="1" stopColor={look.sky[2]} stopOpacity={0} /></LinearGradient>
      </Defs>
      <Rect x={0} y={horizon - 1} width={width} height={height - horizon + 1} fill={look.land} />
      {dim.map((d, i) => (d ? <Path key={`d${i}`} d={d} stroke={night ? '#3C6E5E' : '#FFFAEE'} strokeWidth={[4.5, 2.8, 1.5][i]} {...LINE} /> : null))}
      {lit.map((d, i) => (d ? <G key={`l${i}`}><Path d={d} stroke={line} strokeOpacity={night ? 0.22 : 0} strokeWidth={[15, 10, 6][i]} {...LINE} /><Path d={d} stroke={line} strokeWidth={[4.8, 3.2, 1.9][i]} {...LINE} /></G> : null))}
      <Rect x={0} y={0} width={width} height={horizon} fill={`url(#k${id})`} />
      <Circle cx={width * (night ? 0.9 : 0.85)} cy={horizon * (night ? 0.14 : 0.9)} r={Math.min(width, horizon * 1.9) * (night ? 0.046 : 0.085)} fill={look.sun} fillOpacity={night ? 0.92 : 1} />
      {night ? STARS.map(([x, y, r], i) => <Circle key={i} cx={x * width} cy={y * horizon} r={r} fill="#F1F6EA" fillOpacity={0.55} />) : null}
      <Rect x={0} y={horizon - 1} width={width} height={(height - horizon) * 0.2} fill={`url(#h${id})`} />
    </Svg>
  );
});
const STARS = [[0.06, 0.1, 1.1], [0.2, 0.06, 0.9], [0.36, 0.12, 1.2], [0.52, 0.05, 0.9], [0.68, 0.15, 1.1], [0.93, 0.12, 1], [0.6, 0.86, 0.8], [0.95, 0.75, 1], [0.76, 0.66, 0.8]];

/** The road itself: a dark gap with a faint kerb, then gold from one end to the other. `k`: how much of it is lit. */
function Road({ pick, v, width, height, k, day }: { pick: Pick; v: Over; width: number; height: number; k: number; day: boolean }) {
  const id = useId().replace(/\W/g, '');
  const p = useMemo(() => {
    const way = drawn([pick.line.flatMap((q) => flat(pick.here, q))], v).join('');
    // one line where the pieces join, a new one where they don't
    const runs: number[][] = []; let end = '';
    for (const [a, b] of pick.road) { const x = flat(pick.here, a), y = flat(pick.here, b); if (x.join() !== end) runs.push([...x]); runs[runs.length - 1].push(...y); end = y.join(); }
    const pts = runs.map((r) => { const o: { x: number; y: number; d: number }[] = []; for (let i = 0; i < r.length; i += 2) { const q = v.at(r[i], r[i + 1]); if (q) o.push(q); } return o; });
    let long = 0; const flatPts = pts.flatMap((r) => r.map((q, i) => { if (i) long += Math.hypot(q.x - r[i - 1].x, q.y - r[i - 1].y); return { ...q, m: long }; }));
    const mid = flatPts.reduce((a, q) => (Math.abs(q.m - long / 2) < Math.abs(a.m - long / 2) ? q : a), flatPts[0]);
    return { way, pts, long, mid, w: Math.max(5.5, 13 * mid.d) };
  }, [pick, v]);
  const path = (upTo: number) => { let m = 0, s = ''; for (const r of p.pts) for (let i = 0; i < r.length; i++) {
    if (!i) { if (m < upTo) s += `M${r[0].x.toFixed(1)} ${r[0].y.toFixed(1)}`; continue; }
    const a = r[i - 1], b = r[i], l = Math.hypot(b.x - a.x, b.y - a.y); if (m >= upTo) return s;
    const f = Math.min(1, (upTo - m) / (l || 1)); s += `L${(a.x + (b.x - a.x) * f).toFixed(1)} ${(a.y + (b.y - a.y) * f).toFixed(1)}`; m += l;
  } return s; };
  const all = useMemo(() => path(Infinity), [p]), on = k > 0 ? (k >= 1 ? all : path(p.long * k)) : '', { mid, w } = p, H = Math.max(34, 62 * mid.d), lamp = k >= 0.5;
  const gold = day ? '#E53A19' : NIGHT.gold;
  return (
    <Svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0 }}>
      <Defs>
        <RadialGradient id={`g${id}`} cx="0.5" cy="0.5" r="0.5"><Stop offset="0" stopColor="#FFE9A8" stopOpacity={0.95} /><Stop offset="0.35" stopColor={NIGHT.gold} stopOpacity={0.45} /><Stop offset="1" stopColor={NIGHT.gold} stopOpacity={0} /></RadialGradient>
      </Defs>
      <Path d={p.way} stroke={day ? '#0B2F34' : '#F1F6EA'} strokeOpacity={day ? 0.55 : 0.75} strokeWidth={2.6} strokeDasharray="0.1 8" {...LINE} />
      {k < 1 ? <><Path d={all} stroke="#A9CDBB" strokeWidth={w + 4} {...LINE} /><Path d={all} stroke="#04110E" strokeWidth={w} {...LINE} /></> : null}
      {on ? <>{day ? <Path d={on} stroke="#FFFFFF" strokeWidth={w + 7} {...LINE} /> : <><Path d={on} stroke={gold} strokeOpacity={0.16} strokeWidth={w * 4} {...LINE} /><Path d={on} stroke={gold} strokeOpacity={0.35} strokeWidth={w * 2.2} {...LINE} /></>}<Path d={on} stroke={gold} strokeWidth={w} {...LINE} />{day ? null : <Path d={on} stroke="#FFF6D8" strokeWidth={w * 0.32} {...LINE} />}</> : null}
      {lamp && !day ? <><Circle cx={mid.x + H * 0.24} cy={mid.y - H * 0.9} r={H * 1.15} fill={`url(#g${id})`} /><Ellipse cx={mid.x + H * 0.24} cy={mid.y} rx={H * 0.75} ry={H * 0.22} fill="#FFE9A8" fillOpacity={0.4} /></> : null}
      {/* a street lamp half way along, not lit yet */}
      <Path d={`M${mid.x} ${mid.y}V${mid.y - H * 0.86}Q${mid.x} ${mid.y - H} ${mid.x + H * 0.24} ${mid.y - H}`} stroke={day ? '#0B2F34' : '#C5DDD0'} strokeWidth={Math.max(2.4, H * 0.055)} {...LINE} />
      <Path d={`M${mid.x + H * 0.12} ${mid.y - H * 0.93}H${mid.x + H * 0.37}L${mid.x + H * 0.31} ${mid.y - H * 1.03}H${mid.x + H * 0.18}Z`} fill={day ? '#0B2F34' : '#C5DDD0'} />
      <Circle cx={mid.x + H * 0.245} cy={mid.y - H * 0.9} r={H * 0.075} fill={lamp ? '#FFE9A8' : '#04110E'} stroke={day ? '#0B2F34' : '#C5DDD0'} strokeWidth={1.4} />
    </Svg>
  );
}

/**
 * Today's road from where they stand, drawn from what was kept with it. `lit`: false is night with the road dark, true is
 * day with it lit, 'now' lights it from end to end and then the sun comes up (with less movement: straight to the end).
 */
export function UnlitScene({ pick, width, height, horizon, base, lit, still, onLit, figure = 74 }: { pick: Pick; width: number; height: number; horizon: number; /** where they stand, down the picture */ base: number; lit: boolean | 'now'; still?: boolean; onLit?: () => void; figure?: number }) {
  const v = useMemo(() => lookOver(pick, width, horizon, base), [pick, width, horizon, base]);
  const [k, setK] = useState(lit === true || (lit === 'now' && still) ? 1 : 0), sun = useRef(new Animated.Value(lit === true || (lit === 'now' && still) ? 1 : 0)).current, told = useRef(onLit);
  const [up, setUp] = useState(lit === true || (lit === 'now' && !!still));
  told.current = onLit;
  useEffect(() => {
    if (lit !== 'now') { setK(lit ? 1 : 0); setUp(!!lit); sun.setValue(lit ? 1 : 0); return; }
    if (still) { setK(1); setUp(true); sun.setValue(1); told.current?.(); return; }
    setK(0); setUp(false); sun.setValue(0);
    let id = 0, t0 = 0, rise: Animated.CompositeAnimation | null = null;
    const step = (t: number) => {
      t0 ||= t;
      const x = Math.min(1, Math.max(0, (t - t0 - 700) / 2200)); // a moment in the dark first
      setK(x < 0.5 ? 2 * x * x : 1 - (2 - 2 * x) ** 2 / 2);
      if (x < 1) { id = requestAnimationFrame(step); return; }
      rise = Animated.timing(sun, { toValue: 1, duration: 1700, delay: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
      rise.start(({ finished }) => { if (finished) { setUp(true); told.current?.(); } });
    };
    id = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(id); rise?.stop(); };
  }, [lit, still]);
  const me = v.at(0, 0), walk = pick.mode === 'walk', first = pick.road[0], to = v.at(...flat(pick.here, pick.line[Math.min(3, pick.line.length - 1)] ?? first[0]));
  const layer = { position: 'absolute', left: 0, top: 0 } as const;
  return (
    <View style={{ width, height, overflow: 'hidden', backgroundColor: NIGHT.land }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden pointerEvents="none">
      {up ? null : <View style={layer}><Land pick={pick} v={v} width={width} height={height} horizon={horizon} look={NIGHT} night /><Road pick={pick} v={v} width={width} height={height} k={k} day={false} /></View>}
      {lit ? <Animated.View style={[layer, { opacity: sun }]}><Land pick={pick} v={v} width={width} height={height} horizon={horizon} look={DAY} night={false} /><Road pick={pick} v={v} width={width} height={height} k={1} day /></Animated.View> : null}
      {me && to ? <View style={{ position: 'absolute', left: me.x - figure / 2, top: me.y - figure * (walk ? 0.8 : 0.55) }}><Figure walk={walk} size={figure} heading={((Math.atan2(to.x - me.x, me.y - to.y) * 180) / Math.PI + 360) % 360} /></View> : null}
    </View>
  );
}
