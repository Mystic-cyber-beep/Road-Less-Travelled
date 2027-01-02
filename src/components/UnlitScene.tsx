import React, { memo, useEffect, useId, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { footBeside } from '../core/lampClear';
import { lightClock } from '../core/lightClock';
import { Mark, OnWay, band, footprints, roadPaint, smoothWay, spotOn } from '../core/litStreet';
import { lookOf } from '../core/posterMap';
import { GOLD } from '../core/litMap';
import { Scene, Spot, View as Over, flat, lookAlong, runsOf } from '../core/unlit';
import { frameGaps } from '../services/trace';
import { useApp } from '../state/store';
import { Lamp } from './Lamp';
import { Figure } from './SmallSteps';

/** It is always night here, whatever the app's colours and before and after the lights: gold is what shows where they have been. */
export const NIGHT = { ...lookOf('dark'), gold: GOLD.road, goldInk: '#1C2B22', panel: '#0E2922', ink: '#F1F6EA' };
const LINE = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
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

const Land = memo(function Land({ pick, v, width, height, horizon }: { pick: Scene; v: Over; width: number; height: number; horizon: number }) {
  const id = useId().replace(/\W/g, ''), dim = useMemo(() => drawn(pick.dim, v), [pick, v]), lit = useMemo(() => drawn(pick.lit, v), [pick, v]), u = Math.min(1, width / 390);
  return (
    <Svg width={width} height={height}>
      <Defs>
        <LinearGradient id={`k${id}`} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={NIGHT.sky[0]} /><Stop offset="0.55" stopColor={NIGHT.sky[1]} /><Stop offset="1" stopColor={NIGHT.sky[2]} /></LinearGradient>
        <LinearGradient id={`h${id}`} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={NIGHT.sky[2]} stopOpacity={0.95} /><Stop offset="1" stopColor={NIGHT.sky[2]} stopOpacity={0} /></LinearGradient>
      </Defs>
      <Rect x={0} y={horizon - 1} width={width} height={height - horizon + 1} fill={NIGHT.land} />
      {/* the streets around are only there to say where it is: quiet, so there is one thing to look at */}
      {dim.map((d, i) => (d ? <Path key={`d${i}`} d={d} stroke="#2B5447" strokeWidth={[11, 6, 2.5][i] * u} {...LINE} /> : null))}
      {lit.map((d, i) => (d ? <Path key={`l${i}`} d={d} stroke={NIGHT.gold} strokeOpacity={0.5} strokeWidth={[7, 4, 2][i] * u} {...LINE} /> : null))}
      <Rect x={0} y={0} width={width} height={horizon} fill={`url(#k${id})`} />
      <Circle cx={width * 0.9} cy={horizon * 0.14} r={Math.min(width, horizon * 1.9) * 0.046} fill={NIGHT.sun} fillOpacity={0.92} />
      {STARS.map(([x, y, r], i) => <Circle key={i} cx={x * width} cy={y * horizon} r={r * u} fill="#F1F6EA" fillOpacity={0.55} />)}
      <Rect x={0} y={horizon - 1} width={width} height={(height - horizon) * 0.2} fill={`url(#h${id})`} />
    </Svg>
  );
});
const STARS = [[0.06, 0.1, 1.1], [0.2, 0.06, 0.9], [0.36, 0.12, 1.2], [0.52, 0.05, 0.9], [0.68, 0.15, 1.1], [0.93, 0.32, 1], [0.6, 0.86, 0.8], [0.95, 0.75, 1], [0.76, 0.66, 0.8]];

interface Laid { runs: OnWay[][]; long: number; lamps: (Spot & { m: number; /** where it stands, beside the road, and which way it leans */ foot: { x: number; y: number; lean: 1 | -1 } })[]; wide: number; /** a lamp's height, in widths of the road */ tall: number }
/** A lamp by spot `q`, or a few steps before or after it where from there it would be drawn over the road; as it was asked for if that can't be helped. */
function stand(runs: OnWay[][], all: OnWay[], q: OnWay, wide: number, side: 1 | -1, tall: number): (Spot & { m: number; foot: NonNullable<ReturnType<typeof footBeside>> }) | null {
  const n = all.indexOf(q), reach = Math.round(all.length * 0.07);
  for (let k = 0; k <= reach; k++) for (const i of k ? [n + k, n - k] : [n]) { const at = all[i], foot = at && footBeside(runs, at, wide, side, tall); if (foot) return { ...at, foot }; }
  const foot = footBeside(runs, q, wide, side); return foot && { ...q, foot };
}
/** The unlit road on the picture, in short steps so it narrows as it goes, with a street lamp every so often. */
function lay(pick: Scene, v: Over, width: number, small: boolean): Laid {
  const parts = runsOf(pick).map((r, n) => { const foot = pick.foot?.[n] ?? pick.mode === 'walk', o: (Spot & { foot: boolean })[] = []; for (let i = 0; i < r.length; i++) {
    const a = r[Math.max(0, i - 1)], b = r[i], n2 = i ? Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (v.deep / 40))) : 1;
    for (let k = i ? 1 : 0; k <= (i ? n2 : 0); k++) { const q = v.at(a[0] + ((b[0] - a[0]) * k) / n2, a[1] + ((b[1] - a[1]) * k) / n2); if (q) o.push({ ...q, foot }); }
  } return o; });
  const across = pick.runs ? width * 0.072 : width * (small ? 0.34 : 0.17), runs = smoothWay(parts, across, !!pick.runs), end = runs[runs.length - 1], m = end[end.length - 1].m;
  if (pick.runs) { // a whole trip: a narrower road, and a few lamps along all of it, none standing on another
    const all = runs.flat(), few = Math.max(2, Math.min(10, Math.round(m / 80))), lamps: Laid['lamps'] = [], wide = across;
    for (let i = 0; i < few; i++) { const at = (m * (i + 0.5)) / few, q = all.reduce((a, p) => (Math.abs(p.m - at) < Math.abs(a.m - at) ? p : a)); if (!lamps.some((l) => Math.hypot(l.x - q.x, l.y - q.y) < wide * 1.6)) { const at2 = stand(runs, all, q, wide, i % 2 ? -1 : 1, wide * 2.6); if (at2) lamps.push(at2); } }
    return { runs, long: m, lamps: lamps.sort((a, b) => b.y - a.y), wide, tall: 2.6 };
  }
  const broad = across, lamps = (small ? [0.4] : [0.22, 0.52, 0.84]).flatMap((f, i) => { const q = runs[0].reduce((a, p) => (Math.abs(p.m - runs[0][runs[0].length - 1].m * f) < Math.abs(a.m - runs[0][runs[0].length - 1].m * f) ? p : a)); const at2 = stand(runs, runs[0], q, broad, i % 2 ? -1 : 1, broad * 1.55); return at2 ? [at2] : []; });
  return { runs, long: m, lamps, wide: broad, tall: 1.55 };
}
/** Marks in lots of ten: the lots already lit stay as they are while the next is being drawn. */
const lots = (marks: Mark[]) => Array.from({ length: Math.ceil(marks.length / 10) }, (_, i) => marks.slice(i * 10, i * 10 + 10));
/**
 * The road itself: dark between pale kerbs, then gold from their feet to the far end, the lamps coming on as it passes. On the gold, footprints
 * where they walked and a road's own dashed line, in `paint`, where they drove.
 */
const Road = memo(function Road({ l, width, height, k, paint, soft = 6 }: { l: Laid; width: number; height: number; k: number; /** their own colour */ paint: string; /** how many layers of glow */ soft?: number }) {
  const all = useMemo(() => ({ kerb: band(l.runs, 0, Infinity, (d) => (l.wide * d) / 2 + Math.max(1.4, l.wide * 0.05)), road: band(l.runs, 0, Infinity, (d) => (l.wide * d) / 2), dark: roadPaint(l.runs, l.wide, true).map((x) => x.d).join('') }), [l]);
  const steps = useMemo(() => lots(footprints(l.runs, l.wide)), [l]), dashes = useMemo(() => lots(roadPaint(l.runs, l.wide)), [l]);
  const to = l.long * k, gold = (w: number) => band(l.runs, 0, to, (d) => (l.wide * d * w) / 2), so = (x: Mark[], what: 'd' | 'edge' = 'd') => x.map((p) => (p.m <= to + 0.1 ? p[what] : '')).join('');
  return (
    <Svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0 }}>
      <Path d={all.kerb} fill="#CFE6DA" />
      <Path d={all.road} fill="#030D0B" />
      {k < 1 ? <Path d={all.dark} fill="#6E8F82" /> : null}
      {k > 0 ? <G>
        {(soft < 6 ? [2.4, 2, 1.65, 1.3] : [2.1, 1.9, 1.7, 1.52, 1.36, 1.2]).map((w) => <Path key={w} d={gold(w)} fill={GOLD.glow} fillOpacity={0.54 / soft} />)}
        <Path d={gold(1)} fill={NIGHT.gold} />
        <Path d={gold(0.5)} fill={GOLD.middle} fillOpacity={0.75} />
        {dashes.map((x, i) => <Path key={`e${i}`} d={so(x, 'edge')} fill={GOLD.edge} />)}
        {dashes.map((x, i) => <Path key={`p${i}`} d={so(x)} fill={paint} />)}
        {steps.map((x, i) => <Path key={`s${i}`} d={so(x)} fill={GOLD.foot} />)}
      </G> : null}
      {l.lamps.slice().reverse().map((p, i) => <Lamp key={i} x={p.foot.x} y={p.foot.y} h={l.wide * l.tall * p.d} as={l.wide * l.tall * p.d < 64 ? 'mid' : 'big'} lean={p.foot.lean} on={k > 0 ? Math.min(1, Math.max(0, (to - p.m) / (l.long * 0.05) + 0.25)) : 0} day={false} />)}
    </Svg>
  );
});

/**
 * Today's road from its near end, drawn from what was kept with it, always at night. `lit`: false is the road dark, true is it lit, 'now'
 * lights it from end to end as they go down it (with less movement: straight to the end). Nothing in it moves otherwise.
 */
export const UnlitScene = memo(function UnlitScene({ pick, width, height, horizon, base, lit, still, onLit, figure }: { pick: Scene; width: number; height: number; horizon: number; /** where they stand, down the picture */ base: number; lit: boolean | 'now'; still?: boolean; onLit?: () => void; /** how big they are at the front; none in a very small picture */ figure?: number }) {
  const v = useMemo(() => lookAlong(pick, width, horizon, base), [pick, width, horizon, base]), l = useMemo(() => lay(pick, v, width, !figure), [pick, v, width, figure]), paint = useApp((s) => s.me.color);
  const [k, setK] = useState(lit === true || (lit === 'now' && still) ? 1 : 0), [going, setGoing] = useState(false), told = useRef(onLit);
  told.current = onLit;
  useEffect(() => {
    if (lit !== 'now') { setK(lit ? 1 : 0); setGoing(false); return; }
    if (still) { setK(1); told.current?.(); return; }
    setK(0); setGoing(true);
    const lights = lightClock(pick.runs ? 4200 : 2800), road = frameGaps('light-up'); // a moment in the dark first
    let id = 0, end: ReturnType<typeof setTimeout> | undefined;
    const step = (t: number) => {
      road.frame(t);
      const to = lights.at(t);
      setK(to);
      if (to < 1) { id = requestAnimationFrame(step); return; }
      setGoing(false); road.stop();
      end = setTimeout(() => told.current?.(), 700); // the lit road is the ending: a moment to look at it
    };
    id = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(id); clearTimeout(end); };
  }, [lit, still]);
  const walk = pick.mode === 'walk', trip = !!pick.runs, on = trip ? l.runs : [l.runs[0]], end = trip ? l.long : l.runs[0][l.runs[0].length - 1].m, at = trip ? k * end * 0.999 : (walk ? 0.12 : 0.14) * end + k * end * (walk ? 0.78 : 0.72), me = spotOn(on, at), near = trip && k >= 1 ? at - 8 : at, a = near === at ? me : spotOn(on, near), to = near === at ? spotOn(on, Math.min(end, at + (trip ? 8 : Math.max(6, end * 0.06)))) : me, size = (figure ?? 0) * Math.max(trip ? 0.6 : 0.36, me.d);
  return (
    <View style={{ width, height, overflow: 'hidden', backgroundColor: NIGHT.land }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden pointerEvents="none">
      <Land pick={pick} v={v} width={width} height={height} horizon={horizon} /><Road l={l} width={width} height={height} k={k} paint={paint} soft={trip ? 4 : 6} />
      {figure ? <View style={{ position: 'absolute', left: me.x - size / 2, top: me.y - size / 2 }}><Figure walk={trip ? me.foot : walk} walking={going} size={size} heading={((Math.atan2(to.x - a.x, a.y - to.y) * 180) / Math.PI + 360) % 360} /></View> : null}
    </View>
  );
});
