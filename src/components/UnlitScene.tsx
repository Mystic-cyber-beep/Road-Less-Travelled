import React, { memo, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Animated, Easing, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { footBeside } from '../core/lampClear';
import { lightClock } from '../core/lightClock';
import { Look, lookOf } from '../core/posterMap';
import { Scene, Spot, View as Over, flat, lookAlong, runsOf } from '../core/unlit';
import { TRACING, frameGaps } from '../services/trace';
import { useTheme } from '../theme';
import { Lamp } from './Lamp';
import { Figure } from './SmallSteps';

/** It is always night on an unlit road, whatever the app's colours; once lit it is day, or with the app dark, night with the lamps on. */
export const NIGHT = { ...lookOf('dark'), gold: '#FFC24A', goldInk: '#1C2B22', panel: '#0E2922', ink: '#F1F6EA' };
export const DAY = lookOf('gulf');
const DAY_ROAD = '#E53A19', LINE = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const xy = (q: { x: number; y: number }) => `${q.x.toFixed(1)} ${q.y.toFixed(1)}`;

/** Lines on the ground as they look from here, in three sizes: near, further, far. */
function drawn(list: number[][], v: Over): [string, string, string] {
  const out: [string, string, string] = ['', '', ''], size = (d: number) => (d > 0.8 ? 0 : d > 0.48 ? 1 : 2);
  for (const l of list) for (let i = 2; i < l.length; i += 2) {
    const [ax, ay, bx, by] = l.slice(i - 2, i + 2), n = Math.min(10, Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (v.deep / 6))));
    let was: Spot | null = null, pen = -1;
    for (let k = 0; k <= n; k++) {
      const q = v.at(ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n);
      if (q && was) { const b = size(q.d); out[b] += b === pen ? `L${xy(q)}` : `M${xy(was)}L${xy(q)}`; pen = b; } else pen = -1;
      was = q;
    }
  }
  return out;
}

const Land = memo(function Land({ pick, v, width, height, horizon, look, night }: { pick: Scene; v: Over; width: number; height: number; horizon: number; look: Look; night: boolean }) {
  const id = useId().replace(/\W/g, ''), dim = useMemo(() => drawn(pick.dim, v), [pick, v]), lit = useMemo(() => drawn(pick.lit, v), [pick, v]), u = Math.min(1, width / 390);
  return (
    <Svg width={width} height={height}>
      <Defs>
        <LinearGradient id={`k${id}`} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={look.sky[0]} /><Stop offset="0.55" stopColor={look.sky[1]} /><Stop offset="1" stopColor={look.sky[2]} /></LinearGradient>
        <LinearGradient id={`h${id}`} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={look.sky[2]} stopOpacity={0.95} /><Stop offset="1" stopColor={look.sky[2]} stopOpacity={0} /></LinearGradient>
      </Defs>
      <Rect x={0} y={horizon - 1} width={width} height={height - horizon + 1} fill={look.land} />
      {/* the streets around are only there to say where it is: quiet, so there is one thing to look at */}
      {dim.map((d, i) => (d ? <Path key={`d${i}`} d={d} stroke={night ? '#2B5447' : '#FFFAEE'} strokeWidth={[11, 6, 2.5][i] * u} {...LINE} /> : null))}
      {lit.map((d, i) => (d ? <Path key={`l${i}`} d={d} stroke={night ? NIGHT.gold : DAY_ROAD} strokeOpacity={night ? 0.5 : 0.35} strokeWidth={[7, 4, 2][i] * u} {...LINE} /> : null))}
      <Rect x={0} y={0} width={width} height={horizon} fill={`url(#k${id})`} />
      <Circle cx={width * (night ? 0.9 : 0.85)} cy={horizon * (night ? 0.14 : 0.9)} r={Math.min(width, horizon * 1.9) * (night ? 0.046 : 0.085)} fill={look.sun} fillOpacity={night ? 0.92 : 1} />
      {night ? STARS.map(([x, y, r], i) => <Circle key={i} cx={x * width} cy={y * horizon} r={r * u} fill="#F1F6EA" fillOpacity={0.55} />) : null}
      <Rect x={0} y={horizon - 1} width={width} height={(height - horizon) * 0.2} fill={`url(#h${id})`} />
    </Svg>
  );
});
const STARS = [[0.06, 0.1, 1.1], [0.2, 0.06, 0.9], [0.36, 0.12, 1.2], [0.52, 0.05, 0.9], [0.68, 0.15, 1.1], [0.93, 0.32, 1], [0.6, 0.86, 0.8], [0.95, 0.75, 1], [0.76, 0.66, 0.8]];

interface Laid { runs: (Spot & { m: number; foot: boolean })[][]; long: number; lamps: (Spot & { m: number; /** where it stands, beside the road, and which way it leans */ foot: { x: number; y: number; lean: 1 | -1 } })[]; wide: number; /** a lamp's height, in widths of the road */ tall: number }
/** The unlit road on the picture, in short steps so it narrows as it goes, with a street lamp every so often. */
function lay(pick: Scene, v: Over, width: number, small: boolean): Laid {
  let m = 0;
  const runs = runsOf(pick).map((r, n) => { const foot = pick.foot?.[n] ?? pick.mode === 'walk', o: (Spot & { m: number; foot: boolean })[] = []; for (let i = 0; i < r.length; i++) {
    const a = r[Math.max(0, i - 1)], b = r[i], n2 = i ? Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (v.deep / 40))) : 1;
    for (let k = i ? 1 : 0; k <= (i ? n2 : 0); k++) { const q = v.at(a[0] + ((b[0] - a[0]) * k) / n2, a[1] + ((b[1] - a[1]) * k) / n2); if (!q) continue; const w = o[o.length - 1]; if (w) m += Math.hypot(q.x - w.x, q.y - w.y); o.push({ ...q, m, foot }); }
  } return o; }).filter((r) => r.length > 1);
  if (pick.runs) { // a whole trip: a narrower road, and a few lamps along all of it, none standing on another
    const all = runs.flat(), few = Math.max(2, Math.min(8, Math.round(m / 90))), lamps: Laid['lamps'] = [], wide = width * 0.062;
    for (let i = 0; i < few; i++) { const at = (m * (i + 0.5)) / few, q = all.reduce((a, p) => (Math.abs(p.m - at) < Math.abs(a.m - at) ? p : a)); if (!lamps.some((l) => Math.hypot(l.x - q.x, l.y - q.y) < wide * 1.6)) { const foot = footBeside(runs, q, wide, i % 2 ? -1 : 1); if (foot) lamps.push({ ...q, foot }); } }
    return { runs, long: m, lamps: lamps.sort((a, b) => b.y - a.y), wide, tall: 2.6 };
  }
  const broad = width * (small ? 0.34 : 0.17), lamps = (small ? [0.4] : [0.22, 0.52, 0.84]).flatMap((f, i) => { const q = runs[0].reduce((a, p) => (Math.abs(p.m - runs[0][runs[0].length - 1].m * f) < Math.abs(a.m - runs[0][runs[0].length - 1].m * f) ? p : a)); const foot = footBeside(runs, q, broad, i % 2 ? -1 : 1); return foot ? [{ ...q, foot }] : []; });
  return { runs, long: m, lamps, wide: broad, tall: 1.55 };
}
/** A strip along the road up to `to`, `k` times as wide as the road. */
function strip(l: Laid, to: number, k: number, more = 0): string {
  let s = '';
  for (const r of l.runs) {
    const p: (Spot & { m: number })[] = [];
    for (let i = 0; i < r.length; i++) {
      if (r[i].m <= to) { p.push(r[i]); continue; }
      if (i && r[i - 1].m < to) { const a = r[i - 1], b = r[i], f = (to - a.m) / (b.m - a.m || 1); p.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, d: a.d + (b.d - a.d) * f, m: to }); }
      break;
    }
    if (p.length < 2) continue;
    const L: string[] = [], R: string[] = [];
    p.forEach((q, i) => {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], n = Math.hypot(b.x - a.x, b.y - a.y) || 1, w = (l.wide * q.d * k) / 2 + more, nx = -(b.y - a.y) / n, ny = (b.x - a.x) / n;
      L.push(`${(q.x + nx * w).toFixed(1)} ${(q.y + ny * w).toFixed(1)}`); R.unshift(`${(q.x - nx * w).toFixed(1)} ${(q.y - ny * w).toFixed(1)}`);
    });
    s += `M${[...L, ...R].join('L')}Z`;
  }
  return s;
}
const spotAt = (l: Laid, to: number, whole = false) => { const r = whole ? l.runs.flat() : l.runs[0]; for (let i = 1; i < r.length; i++) if (r[i].m >= to) { const a = r[i - 1], b = r[i], f = (to - a.m) / (b.m - a.m || 1); return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, d: a.d + (b.d - a.d) * f, foot: b.foot }; } return r[r.length - 1]; };

/** The road itself: dark between pale kerbs, then gold from their feet to the far end, the lamps coming on as it passes. */
/** Little footprints along the way they walked, left and right, smaller further off. */
function prints(l: Laid): { x: number; y: number; r: number; a: number }[] {
  const all = l.runs.flat(), out: { x: number; y: number; r: number; a: number }[] = [];
  for (let m = l.wide * 0.5, n = 0; m < l.long && n < 90; n++) {
    const p = spotAt(l, m, true), q = spotAt(l, Math.min(l.long, m + 2), true), d = Math.hypot(q.x - p.x, q.y - p.y) || 1, w = l.wide * p.d, s = n % 2 ? 1 : -1;
    if (p.foot && w > 3 && all.length > 1) out.push({ x: p.x - ((q.y - p.y) / d) * w * 0.17 * s, y: p.y + ((q.x - p.x) / d) * w * 0.17 * s, r: w * 0.13, a: (Math.atan2(q.x - p.x, p.y - q.y) * 180) / Math.PI });
    m += Math.max(3, w * 0.62);
  }
  return out;
}
const Road = memo(function Road({ l, width, height, k, day, feet, soft = 6 }: { l: Laid; width: number; height: number; k: number; day: boolean; /** end in footprints */ feet?: boolean; /** how many layers of glow */ soft?: number }) {
  const steps = useMemo(() => (feet ? prints(l) : []), [l, feet]);
  const all = useMemo(() => ({ kerb: strip(l, Infinity, 1, Math.max(1.4, l.wide * 0.05)), road: strip(l, Infinity, 1) }), [l]);
  const to = l.long * k, middle = l.runs.map((r) => `M${r.map(xy).join('L')}`).join(''), round = { strokeLinejoin: 'round' } as const;
  return (
    <Svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0 }}>
      <Path d={all.kerb} fill={day ? '#FFFFFF' : '#CFE6DA'} {...round} />
      <Path d={all.road} fill="#030D0B" {...round} />
      {k < 1 ? <Path d={middle} stroke="#6E8F82" strokeWidth={Math.max(1, l.wide * 0.03)} strokeDasharray={`${l.wide * 0.16} ${l.wide * 0.2}`} {...LINE} strokeLinecap="butt" /> : null}
      {k > 0 ? <G>
        {day ? null : (soft < 6 ? [2.4, 2, 1.65, 1.3] : [2.1, 1.9, 1.7, 1.52, 1.36, 1.2]).map((w) => <Path key={w} d={strip(l, to, w)} fill={NIGHT.gold} fillOpacity={0.54 / soft} />)}
        <Path d={strip(l, to, 1)} fill={day ? DAY_ROAD : NIGHT.gold} />
        {day ? null : <Path d={strip(l, to, 0.4)} fill="#FFF3CC" fillOpacity={0.85} />}
      </G> : null}
      {(day || k >= 1 ? steps : []).map((s, i) => <G key={`s${i}`} transform={`translate(${s.x.toFixed(1)} ${s.y.toFixed(1)}) rotate(${s.a.toFixed(0)})`}><Ellipse cx={0} cy={-s.r * 0.5} rx={s.r * 0.72} ry={s.r * 1.05} fill={day ? '#FFF6E2' : '#4A3208'} /><Circle cx={0} cy={s.r * 1.15} r={s.r * 0.52} fill={day ? '#FFF6E2' : '#4A3208'} /></G>)}
      {l.lamps.slice().reverse().map((p, i) => <Lamp key={i} x={p.foot.x} y={p.foot.y} h={l.wide * l.tall * p.d} lean={p.foot.lean} on={k > 0 ? (to - p.m) / (l.long * 0.05) + 0.25 : 0} day={day} />)}
    </Svg>
  );
}); // kept as it is while nothing about it changes: the day's road lies under the night's all the while the lamps come on

/** The switch: with the app dark, a road that has lit up stays at night, its lamps on. False gives everybody the daybreak. */
const DARK_APP_ENDS_AT_NIGHT = true;
export const useNightEnding = () => useTheme().dark && DARK_APP_ENDS_AT_NIGHT;

/**
 * Today's road from its near end, drawn from what was kept with it. `lit`: false is night with the road dark, true is day
 * with it lit, 'now' lights it from end to end as they go down it, and then the sun comes up (with less movement: straight
 * to the end). Nothing in it moves otherwise.
 */
export const UnlitScene = memo(function UnlitScene({ pick, width, height, horizon, base, lit, still, night, onLit, onDawn, figure }: { pick: Scene; width: number; height: number; horizon: number; /** where they stand, down the picture */ base: number; lit: boolean | 'now'; still?: boolean; /** stays night at the end, lamps on: no daybreak */ night?: boolean; onLit?: () => void; /** the sky is half way to day: words over it want dark ink from here */ onDawn?: () => void; /** how big they are at the front; none in a very small picture */ figure?: number }) {
  const v = useMemo(() => lookAlong(pick, width, horizon, base), [pick, width, horizon, base]), l = useMemo(() => lay(pick, v, width, !figure), [pick, v, width, figure]);
  const [k, setK] = useState(lit === true || (lit === 'now' && still) ? 1 : 0), sun = useRef(new Animated.Value(lit === true || (lit === 'now' && still) ? 1 : 0)).current, told = useRef(onLit), dawned = useRef(onDawn);
  const [up, setUp] = useState(lit === true || (lit === 'now' && !!still)), [going, setGoing] = useState(false);
  told.current = onLit; dawned.current = onDawn;
  useEffect(() => {
    if (lit !== 'now') { setK(lit ? 1 : 0); setUp(!!lit); setGoing(false); sun.setValue(lit ? 1 : 0); return; }
    if (still) { setK(1); setUp(true); if (!night) sun.setValue(1); told.current?.(); return; }
    setK(0); setUp(false); setGoing(true); sun.setValue(0);
    const long = pick.runs ? 4200 : 2800;
    const lights = lightClock(long); // a moment in the dark first
    let id = 0, rise: Animated.CompositeAnimation | null = null, half: ReturnType<typeof setTimeout> | undefined;
    const road = frameGaps('light-up'), dawn = frameGaps('daybreak');
    const tick = (t: number) => { dawn.frame(t); id = requestAnimationFrame(tick); };
    const step = (t: number) => {
      road.frame(t);
      const to = lights.at(t);
      setK(to);
      if (to < 1) { id = requestAnimationFrame(step); return; }
      setGoing(false); road.stop({ leap: Math.round(lights.leap() * 100) });
      if (night) { half = setTimeout(() => told.current?.(), 700); return; } // the lit road is the ending: a moment to look at it
      if (TRACING) id = requestAnimationFrame(tick);
      rise = Animated.timing(sun, { toValue: 1, duration: 1800, delay: 800, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
      half = setTimeout(() => dawned.current?.(), 800 + 750);
      rise.start(({ finished }) => { if (finished) { cancelAnimationFrame(id); dawn.stop(); setUp(true); told.current?.(); } });
    };
    id = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(id); clearTimeout(half); rise?.stop(); };
  }, [lit, still, night]);
  const walk = pick.mode === 'walk', trip = !!pick.runs, end = trip ? l.long : l.runs[0][l.runs[0].length - 1].m, at = trip ? k * end * 0.999 : (walk ? 0.12 : 0.14) * end + k * end * (walk ? 0.78 : 0.72), me = spotAt(l, at, trip), near = trip && k >= 1 ? at - 8 : at, a = near === at ? me : spotAt(l, near, trip), to = near === at ? spotAt(l, Math.min(end, at + (trip ? 8 : Math.max(6, end * 0.06))), trip) : me, size = (figure ?? 0) * Math.max(trip ? 0.6 : 0.36, me.d);
  const layer = { position: 'absolute', left: 0, top: 0 } as const, day = !night && (up || !!lit);
  return (
    <View style={{ width, height, overflow: 'hidden', backgroundColor: NIGHT.land }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden pointerEvents="none">
      {up && !night ? null : <View style={layer}><Land pick={pick} v={v} width={width} height={height} horizon={horizon} look={NIGHT} night /><Road l={l} width={width} height={height} k={k} day={false} soft={trip ? 4 : 6} feet={night && k >= 1 && (walk || trip) && !!figure} /></View>}
      {day ? <Animated.View style={[layer, { opacity: sun }]}><Land pick={pick} v={v} width={width} height={height} horizon={horizon} look={DAY} night={false} /><Road l={l} width={width} height={height} k={1} day feet={(walk || trip) && !!figure} /></Animated.View> : null}
      {figure ? <View style={{ position: 'absolute', left: me.x - size / 2, top: me.y - size / 2 }}><Figure walk={trip ? me.foot : walk} walking={going} size={size} heading={((Math.atan2(to.x - a.x, a.y - to.y) * 180) / Math.PI + 360) % 360} /></View> : null}
    </View>
  );
});
