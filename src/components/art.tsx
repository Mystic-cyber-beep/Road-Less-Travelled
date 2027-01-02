import React, { ReactNode, useMemo } from 'react';
import { View, StyleProp, ViewStyle } from 'react-native';
import Svg, { Circle, ClipPath, Defs, G, Line, LinearGradient, Path, Polygon, Rect, Stop } from 'react-native-svg';
import { LonLat } from '../core/geo';
import { NIGHT, mix } from '../core/posterMap';
import { useTheme } from '../theme';

/**
 * Original artwork for the app, drawn as vector shapes so it stays crisp at any size and needs
 * no licensed images: topographic contour textures, embroidered-patch badges for the Adventure
 * Passport, and route thumbnails for the journal.
 */

// ---------- deterministic randomness ----------
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return (s % 100000) / 100000;
  };
}

/** A closed, smooth, irregular ring around (cx, cy). */
function ringPath(cx: number, cy: number, r: number, wob: number[], n = 40): string {
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = 1 + wob[0] * Math.sin(2 * a + wob[1]) + wob[2] * Math.sin(3 * a + wob[3]) + wob[4] * Math.sin(5 * a + wob[5]);
    pts.push([cx + Math.cos(a) * r * k * 1.25, cy + Math.sin(a) * r * k]);
  }
  let d = '';
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    d += i === 0 ? `M${m[0].toFixed(1)},${m[1].toFixed(1)}` : '';
    const nx = pts[(i + 2) % n];
    const m2 = [(q[0] + nx[0]) / 2, (q[1] + nx[1]) / 2];
    d += ` Q${q[0].toFixed(1)},${q[1].toFixed(1)} ${m2[0].toFixed(1)},${m2[1].toFixed(1)}`;
  }
  return d + ' Z';
}

export function topoPaths(w: number, h: number, seed = 7, hills = 3, rings = 7): string[] {
  const r = rng(seed);
  const out: string[] = [];
  for (let k = 0; k < hills; k++) {
    const cx = w * (0.1 + r() * 0.8), cy = h * (0.15 + r() * 0.7);
    const wob = [0.08 + r() * 0.1, r() * 6, 0.05 + r() * 0.08, r() * 6, 0.02 + r() * 0.05, r() * 6];
    const step = Math.max(w, h) * (0.045 + r() * 0.03);
    for (let i = 1; i <= rings; i++) out.push(ringPath(cx, cy, step * i, wob.map((v, j) => (j % 2 ? v + i * 0.15 : v))));
  }
  return out;
}

/** Faint contour lines, like a topographic map. Fills its parent; put it first in a relative View. */
export function Topo({ width, height, seed = 7, color, opacity = 0.1, hills = 3, rings = 7 }: {
  width: number; height: number; seed?: number; color?: string; opacity?: number; hills?: number; rings?: number;
}) {
  const t = useTheme();
  const paths = useMemo(() => topoPaths(width, height, seed, hills, rings), [width, height, seed, hills, rings]);
  return (
    <Svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0 }} pointerEvents="none">
      <G opacity={opacity}>
        {paths.map((d, i) => <Path key={i} d={d} stroke={color ?? t.primary} strokeWidth={i % 7 === 4 ? 1.6 : 1} fill="none" />)}
      </G>
    </Svg>
  );
}

// ---------- route thumbnail ----------
export function RouteThumb({ segs, size = 84, color, seed = 1, style, children }: {
  segs: LonLat[][]; size?: number; color: string; seed?: number; style?: StyleProp<ViewStyle>; children?: ReactNode;
}) {
  const t = useTheme();
  const paper = t.dark ? t.cardAlt : '#E7EADF';
  const { paths, start, end } = useMemo(() => projectRoute(segs, size, 10), [segs, size]);
  return (
    <View style={[{ width: size, height: size, borderRadius: 16, overflow: 'hidden', backgroundColor: paper }, style]}>
      <Topo width={size} height={size} seed={seed} opacity={t.dark ? 0.18 : 0.16} hills={2} rings={6} color={t.dark ? '#8FB59F' : '#8E9A80'} />
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        {paths.map((d, i) => <Path key={'h' + i} d={d} stroke={t.dark ? '#000' : '#fff'} strokeOpacity={0.7} strokeWidth={6} fill="none" strokeLinecap="round" strokeLinejoin="round" />)}
        {paths.map((d, i) => <Path key={'p' + i} d={d} stroke={color} strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round" />)}
        {start ? <Circle cx={start[0]} cy={start[1]} r={4} fill="#fff" stroke={color} strokeWidth={2} /> : null}
        {end ? <Circle cx={end[0]} cy={end[1]} r={4.5} fill={color} stroke="#fff" strokeWidth={1.5} /> : null}
      </Svg>
      {children}
    </View>
  );
}

/** A day's map: every journey of the day in its own colour, on one shared projection. */
export function DayThumb({ trips, width, height, seed = 1, night, style, children }: {
  /** a night map, whatever the app's colours */ night?: boolean; trips: { segs: LonLat[][]; color: string }[]; width: number; height: number; seed?: number; style?: StyleProp<ViewStyle>; children?: ReactNode;
}) {
  const t = useTheme();
  const dark = night || t.dark, paper = night ? NIGHT.land : t.dark ? t.cardAlt : '#E7EADF';
  const drawn = useMemo(() => {
    const all = trips.flatMap((x) => x.segs);
    const box = Math.max(width, height);
    const { paths } = projectRoute(all, box, 14);
    // projectRoute centres within a square; shift into the wider frame
    const dx = (width - box) / 2, dy = (height - box) / 2;
    let i = 0;
    return trips.map((x) => ({ color: x.color, paths: x.segs.filter((s) => s.length >= 2).map(() => paths[i++]).filter(Boolean) })).map((g) => ({ ...g, dx, dy }));
  }, [trips, width, height]);
  return (
    <View style={[{ width, height, borderRadius: 18, overflow: 'hidden', backgroundColor: paper }, style]}>
      <Topo width={width} height={height} seed={seed} opacity={dark ? 0.18 : 0.16} hills={3} rings={7} color={dark ? '#8FB59F' : '#8E9A80'} />
      <Svg width={width} height={height} style={{ position: 'absolute' }}>
        {drawn.flatMap((g, gi) => g.paths.map((d, i) => <Path key={`h${gi}-${i}`} d={d} transform={`translate(${g.dx},${g.dy})`} stroke={dark ? '#000' : '#fff'} strokeOpacity={0.75} strokeWidth={6.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />))}
        {drawn.flatMap((g, gi) => g.paths.map((d, i) => <Path key={`p${gi}-${i}`} d={d} transform={`translate(${g.dx},${g.dy})`} stroke={g.color} strokeWidth={3.2} fill="none" strokeLinecap="round" strokeLinejoin="round" />))}
      </Svg>
      {children}
    </View>
  );
}

export function projectRoute(segs: LonLat[][], size: number, pad: number) {
  const all = segs.flat();
  if (all.length < 2) return { paths: [] as string[], start: null, end: null };
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const lat0 = all[0][1] * Math.PI / 180;
  const xy = (p: LonLat): [number, number] => [p[0] * Math.cos(lat0), -mercY(p[1])];
  for (const p of all) {
    const [x, y] = xy(p);
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  const span = Math.max(maxX - minX, maxY - minY, 1e-6);
  const k = (size - pad * 2) / span;
  const ox = pad + (size - pad * 2 - (maxX - minX) * k) / 2, oy = pad + (size - pad * 2 - (maxY - minY) * k) / 2;
  const pt = (p: LonLat): [number, number] => { const [x, y] = xy(p); return [ox + (x - minX) * k, oy + (y - minY) * k]; };
  const paths = segs.filter((s) => s.length >= 2).map((s) => s.map((p, i) => { const [x, y] = pt(p); return `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`; }).join(' '));
  const first = segs.find((s) => s.length)!, last = [...segs].reverse().find((s) => s.length)!;
  return { paths, start: pt(first[0]), end: pt(last[last.length - 1]) };
}
const mercY = (lat: number) => (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));

// ---------- embroidered patches ----------
export type Motif =
  | 'trailhead' | 'road' | 'hills' | 'peaks' | 'summit' | 'compass' | 'trophy' | 'horizon' | 'longroad'
  | 'signpost' | 'books' | 'map' | 'gravel' | 'dust' | 'night' | 'sunrise' | 'town' | 'country' | 'globe'
  | 'outback' | 'border' | 'gem' | 'chest' | 'leaf' | 'family' | 'heart' | 'coast' | 'waterfall' | 'camp' | 'picnic' | 'forest' | 'cafe';
export type PatchShape = 'circle' | 'shield' | 'hex' | 'arch';

export interface PatchPalette { sky: string; far: string; near: string; ground: string; accent: string; rim: string; thread: string }

export const PALETTES = {
  forest: { sky: '#F3D9A4', far: '#7FA88A', near: '#2F6B4F', ground: '#1E4A36', accent: '#F2A33A', rim: '#2F6B4F', thread: '#F6EBD2' },
  dusk: { sky: '#F0B27A', far: '#C2675A', near: '#6E3B5C', ground: '#3A2440', accent: '#FFE0A3', rim: '#6E3B5C', thread: '#FBE6C8' },
  ocean: { sky: '#BFE1E8', far: '#5FA3B8', near: '#2D6E8E', ground: '#1D4A63', accent: '#F4D58D', rim: '#2D6E8E', thread: '#EAF5F4' },
  desert: { sky: '#F6D7A6', far: '#E39A5C', near: '#B4522E', ground: '#7A3420', accent: '#FFF1C9', rim: '#B4522E', thread: '#FBEAD1' },
  night: { sky: '#1F2D4E', far: '#34507A', near: '#1A2640', ground: '#0F1828', accent: '#F5E6A8', rim: '#24365C', thread: '#D9E2F2' },
  meadow: { sky: '#D8EBC8', far: '#9CC07A', near: '#5D8C3E', ground: '#3A6127', accent: '#F7C948', rim: '#5D8C3E', thread: '#F3F7E6' },
  gold: { sky: '#FBE7B0', far: '#E3B04B', near: '#A8741A', ground: '#6B4A10', accent: '#FFF6D8', rim: '#A8741A', thread: '#FFF3D6' },
  berry: { sky: '#F6D3DA', far: '#D8798D', near: '#9B3550', ground: '#5E1F33', accent: '#FFE3A8', rim: '#9B3550', thread: '#FBE8EC' },
} satisfies Record<string, PatchPalette>;
export type PaletteName = keyof typeof PALETTES;
/** The same drawing after dark: its own colours with the light gone, a warm moon where the sun was. The one that is night already stays as it is. */
export const nightOf = (p: PatchPalette): PatchPalette => (p === PALETTES.night ? p : {
  sky: mix(p.near, '#03121A', 0.82), far: mix(p.far, '#0A1C22', 0.66), near: mix(p.near, '#08161C', 0.6), ground: mix(p.ground, '#050E12', 0.55), accent: '#F6E3B0', rim: mix(p.rim, '#08161C', 0.5), thread: mix(p.thread, '#0A1C22', 0.4),
});

const LOCKED_LIGHT: PatchPalette = { sky: '#E8E3D8', far: '#CFC8B8', near: '#B5AD9B', ground: '#9C9482', accent: '#E8E3D8', rim: '#B5AD9B', thread: '#F6F3EC' };
const LOCKED_DARK: PatchPalette = { sky: '#2B3530', far: '#36423B', near: '#43504A', ground: '#4E5C55', accent: '#3A4640', rim: '#3A4640', thread: '#5C6A62' };

function shapePath(shape: PatchShape, inset: number): string {
  const a = inset, b = 120 - inset;
  switch (shape) {
    case 'shield': return `M${a},${a + 8} Q60,${a - 4} ${b},${a + 8} L${b},${62} Q${b},${98 - inset / 2} 60,${b} Q${a},${98 - inset / 2} ${a},62 Z`;
    case 'hex': { const pts: string[] = []; for (let i = 0; i < 6; i++) { const ang = Math.PI / 6 + (i * Math.PI) / 3; pts.push(`${60 + Math.cos(ang) * (60 - inset)},${60 + Math.sin(ang) * (60 - inset)}`); } return 'M' + pts.join(' L') + ' Z'; }
    case 'arch': return `M${a},${b} L${a},${60} A${60 - a},${60 - a} 0 0 1 ${b},${60} L${b},${b} Z`;
    default: return `M60,${a} A${60 - a},${60 - a} 0 1 1 59.99,${a} Z`;
  }
}

/** The little scene inside a patch, in a 120×120 box. */
function Scene({ m, p }: { m: Motif; p: PatchPalette }) {
  const hills = (c1: string, c2: string, y = 78) => (
    <>
      <Path d={`M0,${y} Q25,${y - 22} 50,${y - 6} T100,${y - 12} T130,${y} V130 H0 Z`} fill={c1} />
      <Path d={`M0,${y + 14} Q35,${y - 4} 70,${y + 10} T130,${y + 6} V130 H0 Z`} fill={c2} />
    </>
  );
  const sun = (x = 82, y = 40, r = 11) => <Circle cx={x} cy={y} r={r} fill={p.accent} />;
  const stars = () => [[28, 26], [44, 40], [70, 22], [92, 36], [36, 52], [84, 56]].map(([x, y], i) => <Circle key={i} cx={x} cy={y} r={i % 2 ? 1.2 : 1.8} fill={p.accent} />);
  const road = (c = p.thread, y = 70) => (
    <>
      <Path d={`M48,130 Q58,${y + 20} 62,${y}`} stroke={p.ground} strokeWidth={16} fill="none" />
      <Path d={`M48,130 Q58,${y + 20} 62,${y}`} stroke={c} strokeWidth={2} strokeDasharray="5 5" fill="none" />
    </>
  );
  switch (m) {
    case 'trailhead': return <>{sun(40, 42)}{hills(p.far, p.near)}<Line x1={72} y1={86} x2={72} y2={44} stroke={p.thread} strokeWidth={3} /><Path d="M72,44 L96,52 L72,60 Z" fill={p.accent} /></>;
    case 'road': return <>{sun()}{hills(p.far, p.near, 72)}{road()}</>;
    case 'hills': return <>{sun(36, 44)}{hills(p.far, p.near, 70)}<Path d="M0,104 Q40,90 80,100 T130,96 V130 H0 Z" fill={p.ground} /></>;
    case 'peaks': return <>{sun(88, 38, 9)}<Polygon points="10,100 42,46 74,100" fill={p.far} /><Polygon points="42,100 78,36 114,100" fill={p.near} /><Polygon points="78,36 68,54 74,52 78,58 82,52 88,54" fill={p.thread} /><Rect x={0} y={96} width={120} height={30} fill={p.ground} /></>;
    case 'summit': return <><Polygon points="0,110 60,30 120,110" fill={p.near} /><Polygon points="60,30 48,48 56,46 60,54 64,46 72,48" fill={p.thread} /><Line x1={60} y1={30} x2={60} y2={14} stroke={p.thread} strokeWidth={2.5} /><Path d="M60,14 L76,19 L60,24 Z" fill={p.accent} /><Rect x={0} y={100} width={120} height={30} fill={p.ground} /></>;
    case 'compass': return <><Circle cx={60} cy={60} r={30} fill={p.near} /><Circle cx={60} cy={60} r={30} stroke={p.thread} strokeWidth={2} fill="none" strokeDasharray="2 4" /><Polygon points="60,32 67,60 60,88 53,60" fill={p.thread} /><Polygon points="60,32 67,60 53,60" fill={p.accent} /><Polygon points="32,60 60,54 88,60 60,66" fill={p.far} opacity={0.8} /></>;
    case 'trophy': return <>{hills(p.far, p.near, 86)}<Path d="M42,34 H78 V48 Q78,66 60,68 Q42,66 42,48 Z" fill={p.accent} /><Path d="M42,38 Q30,38 32,48 Q34,56 44,56 M78,38 Q90,38 88,48 Q86,56 76,56" stroke={p.accent} strokeWidth={4} fill="none" /><Rect x={55} y={66} width={10} height={10} fill={p.accent} /><Rect x={46} y={76} width={28} height={7} rx={2} fill={p.accent} /></>;
    case 'horizon': return <><Rect x={0} y={0} width={120} height={70} fill={p.sky} /><Circle cx={60} cy={70} r={22} fill={p.accent} /><Rect x={0} y={70} width={120} height={60} fill={p.near} />{road(p.accent, 70)}</>;
    case 'longroad': return <>{sun(60, 52, 16)}<Rect x={0} y={66} width={120} height={64} fill={p.far} /><Polygon points="54,66 66,66 104,130 16,130" fill={p.ground} /><Line x1={60} y1={70} x2={60} y2={130} stroke={p.thread} strokeWidth={2.5} strokeDasharray="7 6" /></>;
    case 'signpost': return <>{hills(p.far, p.near, 84)}<Rect x={57} y={34} width={6} height={64} fill={p.thread} /><Path d="M36,38 H80 L88,45 L80,52 H36 Z" fill={p.accent} /><Path d="M84,58 H40 L32,65 L40,72 H84 Z" fill={p.thread} /></>;
    case 'books': return <>{hills(p.far, p.near, 92)}<Rect x={30} y={44} width={14} height={46} fill={p.accent} /><Rect x={46} y={36} width={14} height={54} fill={p.thread} /><Rect x={62} y={48} width={12} height={42} fill={p.far} /><Rect x={74} y={40} width={14} height={50} fill={p.accent} transform="rotate(8 81 65)" /></>;
    case 'map': return <><Rect x={0} y={0} width={120} height={120} fill={p.sky} /><Polygon points="22,36 46,28 74,36 98,28 98,88 74,96 46,88 22,96" fill={p.thread} /><Line x1={46} y1={28} x2={46} y2={88} stroke={p.far} strokeWidth={1.5} /><Line x1={74} y1={36} x2={74} y2={96} stroke={p.far} strokeWidth={1.5} /><Path d="M30,78 Q44,56 58,66 T90,44" stroke={p.near} strokeWidth={3} strokeDasharray="4 4" fill="none" /><Path d="M86,40 l8,8 M94,40 l-8,8" stroke={p.accent} strokeWidth={3} /></>;
    case 'gravel': return <>{sun(84, 38)}{hills(p.far, p.near, 70)}<Path d="M40,130 Q56,96 64,72" stroke={p.accent} strokeWidth={18} fill="none" />{[[50, 110], [56, 98], [46, 120], [60, 88], [52, 104]].map(([x, y], i) => <Circle key={i} cx={x} cy={y} r={1.6} fill={p.ground} />)}</>;
    case 'dust': return <><Rect x={0} y={0} width={120} height={120} fill={p.sky} />{sun(80, 36, 12)}<Path d="M0,82 Q40,70 120,80 V130 H0 Z" fill={p.near} /><Circle cx={36} cy={74} r={12} fill={p.far} opacity={0.8} /><Circle cx={22} cy={78} r={9} fill={p.far} opacity={0.6} /><Rect x={44} y={66} width={26} height={12} rx={4} fill={p.ground} /><Circle cx={50} cy={80} r={4} fill={p.thread} /><Circle cx={65} cy={80} r={4} fill={p.thread} /></>;
    case 'night': return <><Rect x={0} y={0} width={120} height={120} fill={p.sky} />{stars()}<Circle cx={78} cy={40} r={14} fill={p.accent} /><Circle cx={84} cy={35} r={12} fill={p.sky} />{hills(p.far, p.near, 84)}</>;
    case 'sunrise': return <><Rect x={0} y={0} width={120} height={120} fill={p.sky} />{[0, 1, 2, 3, 4, 5, 6].map((i) => { const a = Math.PI + (i * Math.PI) / 6; return <Line key={i} x1={60 + Math.cos(a) * 26} y1={80 + Math.sin(a) * 26} x2={60 + Math.cos(a) * 40} y2={80 + Math.sin(a) * 40} stroke={p.accent} strokeWidth={3} strokeLinecap="round" />; })}<Circle cx={60} cy={80} r={20} fill={p.accent} />{hills(p.far, p.near, 82)}</>;
    case 'town': return <>{hills(p.far, p.near, 92)}{[[26, 62, 16], [46, 52, 20], [70, 58, 16], [88, 66, 14]].map(([x, y, w], i) => <G key={i}><Rect x={x} y={y} width={w} height={96 - y} fill={i % 2 ? p.thread : p.accent} /><Polygon points={`${x - 2},${y} ${x + w / 2},${y - 10} ${x + w + 2},${y}`} fill={p.ground} /></G>)}</>;
    case 'country': return <>{sun(30, 40, 10)}{hills(p.far, p.near, 76)}<Rect x={72} y={68} width={20} height={16} fill={p.thread} /><Polygon points="70,68 82,58 94,68" fill={p.accent} />{[[20, 96], [32, 100], [96, 98]].map(([x, y], i) => <Circle key={i} cx={x} cy={y} r={5} fill={p.ground} />)}</>;
    case 'globe': return <><Circle cx={60} cy={60} r={32} fill={p.far} /><Path d="M40,44 Q52,40 56,50 T50,66 Q42,70 40,60 Z M66,36 Q80,40 84,52 Q76,60 70,52 Z M64,70 Q76,68 80,78 Q70,88 62,80 Z" fill={p.near} /><Circle cx={60} cy={60} r={32} stroke={p.thread} strokeWidth={2} fill="none" /><Path d="M28,60 H92 M60,28 Q44,60 60,92 M60,28 Q76,60 60,92" stroke={p.thread} strokeWidth={1} opacity={0.6} fill="none" /></>;
    case 'outback': return <><Rect x={0} y={0} width={120} height={120} fill={p.sky} />{sun(86, 36, 12)}<Path d="M14,86 Q18,62 34,60 H86 Q102,62 106,86 Z" fill={p.near} /><Rect x={0} y={84} width={120} height={40} fill={p.far} /><Path d="M22,104 v-10 M22,98 l-5,-4 M22,100 l5,-5" stroke={p.ground} strokeWidth={2.5} /></>;
    case 'border': return <>{hills(p.far, p.near, 80)}<Line x1={60} y1={20} x2={60} y2={130} stroke={p.thread} strokeWidth={2.5} strokeDasharray="6 5" /><Rect x={30} y={40} width={22} height={14} rx={2} fill={p.accent} /><Rect x={68} y={40} width={22} height={14} rx={2} fill={p.thread} /></>;
    case 'gem': return <>{hills(p.far, p.near, 92)}<Polygon points="40,46 52,34 68,34 80,46 60,76" fill={p.accent} /><Polygon points="40,46 80,46 60,76" fill={p.thread} opacity={0.55} /><Path d="M52,34 L56,46 L60,76 M68,34 L64,46" stroke={p.near} strokeWidth={1} fill="none" /></>;
    case 'chest': return <>{hills(p.far, p.near, 92)}<Rect x={34} y={52} width={52} height={34} rx={3} fill={p.ground} /><Path d="M34,56 Q60,30 86,56 Z" fill={p.near} /><Rect x={34} y={58} width={52} height={5} fill={p.accent} /><Rect x={56} y={58} width={8} height={12} fill={p.accent} /><Path d="M58,42 l4,-8 l4,8" stroke={p.accent} strokeWidth={2} fill="none" /></>;
    case 'leaf': return <><Rect x={0} y={0} width={120} height={120} fill={p.sky} /><Path d="M60,96 Q20,70 40,32 Q72,30 82,58 Q86,82 60,96 Z" fill={p.near} /><Path d="M60,96 Q56,64 46,40" stroke={p.thread} strokeWidth={2} fill="none" /><Path d="M56,72 l-10,-6 M54,60 l-9,-4 M58,82 l12,-10 M57,68 l12,-10" stroke={p.thread} strokeWidth={1.4} /><Circle cx={88} cy={36} r={6} fill={p.accent} /></>;
    case 'family': return <>{sun(60, 40, 12)}{hills(p.far, p.near, 76)}{road(p.thread, 74)}<Circle cx={40} cy={84} r={5} fill={p.accent} /><Circle cx={80} cy={84} r={5} fill={p.thread} /><Circle cx={66} cy={96} r={4} fill={p.accent} /></>;
    case 'heart': return <>{hills(p.far, p.near, 88)}<Path d="M60,82 C30,62 36,36 52,40 Q58,42 60,50 Q62,42 68,40 C84,36 90,62 60,82 Z" fill={p.accent} /></>;
    case 'coast': return <><Rect x={0} y={0} width={120} height={120} fill={p.sky} />{sun(84, 36, 10)}<Path d="M0,70 Q20,62 40,70 T80,70 T120,70 V130 H0 Z" fill={p.far} /><Path d="M0,84 Q20,76 40,84 T80,84 T120,84 V130 H0 Z" fill={p.near} /><Path d="M60,130 Q80,100 120,96 V130 Z" fill={p.accent} /></>;
    case 'camp': return <><Rect x={0} y={0} width={120} height={120} fill={p.sky} />{stars()}{hills(p.far, p.near, 80)}<Polygon points="38,96 60,56 82,96" fill={p.accent} /><Polygon points="54,96 60,80 66,96" fill={p.ground} /><Path d="M88,96 l6,-10 l6,10 Z" fill={p.thread} /></>;
    case 'picnic': return <>{sun(30, 36, 10)}{hills(p.far, p.near, 80)}<Circle cx={84} cy={56} r={16} fill={p.ground} /><Rect x={82} y={66} width={4} height={24} fill={p.ground} /><Rect x={36} y={78} width={34} height={5} fill={p.thread} /><Path d="M40,83 l-4,12 M66,83 l4,12" stroke={p.thread} strokeWidth={3} /></>;
    case 'forest': return <><Rect x={0} y={0} width={120} height={120} fill={p.sky} />{sun(90, 32, 9)}{[[18, 96, 26], [40, 100, 34], [64, 96, 28], [86, 100, 36], [108, 98, 26]].map(([x, y, h], i) => <Polygon key={i} points={`${x - 11},${y} ${x},${y - h - 18} ${x + 11},${y}`} fill={i % 2 ? p.near : p.far} />)}<Rect x={0} y={96} width={120} height={30} fill={p.ground} /></>;
    case 'cafe': return <>{hills(p.far, p.near, 92)}<Path d="M38,50 H78 V70 Q78,86 58,86 Q38,86 38,70 Z" fill={p.thread} /><Path d="M78,56 Q92,56 90,66 Q88,74 78,72" stroke={p.thread} strokeWidth={4} fill="none" /><Path d="M50,44 q-4,-6 0,-12 M60,44 q-4,-6 0,-12 M70,44 q-4,-6 0,-12" stroke={p.accent} strokeWidth={2.5} fill="none" /></>;
    case 'waterfall': return <><Rect x={0} y={0} width={120} height={120} fill={p.sky} /><Path d="M0,40 H46 V100 H0 Z M74,40 H120 V100 H74 Z" fill={p.near} /><Rect x={46} y={40} width={28} height={60} fill={p.far} /><Path d="M52,40 V96 M60,40 V100 M68,40 V96" stroke={p.thread} strokeWidth={2} /><Rect x={0} y={96} width={120} height={30} fill={p.ground} /></>;
  }
}

/** Collectibles everywhere now render as single-ink passport stamps (the owner's brand direction). */
export function Patch({ motif, palette, size, locked, progress }: { motif: Motif; palette?: PaletteName; shape?: PatchShape; size?: number; locked?: boolean; progress?: number }) {
  return <Stamp motif={motif} palette={palette} size={size} locked={locked} progress={progress} seed={motif.length} />;
}

/** The earlier embroidered-patch look, kept for reference. `progress` (0–1) draws a ring around locked patches. */
export function EmbroideredPatch({ motif, palette = 'forest', shape = 'circle', size = 96, locked, progress }: {
  motif: Motif; palette?: PaletteName; shape?: PatchShape; size?: number; locked?: boolean; progress?: number;
}) {
  const t = useTheme();
  const p = locked ? (t.dark ? LOCKED_DARK : LOCKED_LIGHT) : PALETTES[palette];
  const id = `${motif}-${palette}-${shape}-${locked ? 1 : 0}`;
  const outer = shapePath(shape, 4), inner = shapePath(shape, 12), stitch = shapePath(shape, 8);
  const ring = locked && progress != null && progress > 0 ? Math.min(0.999, progress) : 0;
  return (
    <Svg width={size} height={size} viewBox="0 0 120 120">
      <Defs>
        <ClipPath id={'c' + id}><Path d={inner} /></ClipPath>
        <LinearGradient id={'g' + id} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#fff" stopOpacity={locked ? 0 : 0.22} />
          <Stop offset="0.55" stopColor="#fff" stopOpacity={0} />
          <Stop offset="1" stopColor="#000" stopOpacity={locked ? 0 : 0.18} />
        </LinearGradient>
      </Defs>
      {!locked ? <Path d={outer} fill="#000" opacity={0.18} transform="translate(0 2.5)" /> : null}
      <Path d={outer} fill={p.rim} />
      <G clipPath={`url(#c${id})`}>
        <Rect x={0} y={0} width={120} height={120} fill={p.sky} />
        <Scene m={motif} p={p} />
        <Rect x={0} y={0} width={120} height={120} fill={`url(#g${id})`} />
      </G>
      <Path d={stitch} stroke={p.thread} strokeWidth={2} strokeDasharray="3.2 2.6" fill="none" opacity={locked ? 0.7 : 0.95} />
      {ring ? (
        <Circle cx={60} cy={60} r={57} stroke={t.accent} strokeWidth={5} fill="none" strokeLinecap="round"
          strokeDasharray={`${(ring * 2 * Math.PI * 57).toFixed(1)} 400`} transform="rotate(-90 60 60)" />
      ) : null}
    </Svg>
  );
}

/**
 * A wide illustrated scene, used where a photo would go when there is no real photo: the whole
 * square scene in the middle, with its landscape continued out to both sides.
 */
export function SceneArt({ motif, palette = 'forest', width, height, style, crop }: { motif: Motif; palette?: PaletteName; width: number; height: number; style?: StyleProp<ViewStyle>; crop?: boolean }) {
  const t = useTheme();
  const p = t.dark ? nightOf(PALETTES[palette]) : PALETTES[palette];
  // crop: fill the box with the middle of the scene; otherwise show all of it, landscape extended
  const k = crop ? Math.max(width, height) / 120 : height / 120;
  const wu = width / k; // width in scene units
  const off = (wu - 120) / 2;
  const offY = crop ? Math.max(0, (120 - height / k) * 0.6) : 0; // keep a little more ground than sky
  const id = `sa-${motif}-${palette}`;
  const band = (y: number, amp: number, phase: number) => {
    let d = `M${-off},${y}`;
    for (let x = -off; x <= wu - off + 20; x += 20) d += ` Q${x + 10},${y - amp * Math.sin((x + phase) / 17)} ${x + 20},${y}`;
    return d + ` V130 H${-off} Z`;
  };
  return (
    <View style={[{ width, height, overflow: 'hidden', backgroundColor: p.sky }, style]}>
      <Svg width={width} height={height}>
        <Defs><ClipPath id={id}><Rect x={0} y={0} width={120} height={120} /></ClipPath></Defs>
        <G transform={`scale(${k}) translate(${off} ${-offY})`}>
          <Rect x={-off} y={0} width={wu} height={120} fill={p.sky} />
          {!crop && width > height * 1.1 ? (
            <>
              <Path d={band(78, 6, 3)} fill={p.far} />
              <Path d={band(92, 4, 11)} fill={p.near} />
            </>
          ) : null}
          <G clipPath={crop ? undefined : `url(#${id})`}><Scene m={motif} p={p} /></G>
          {!crop && width > height * 1.1 ? <Path d={band(104, 2, 5)} fill={p.ground} opacity={0.9} /> : null}
        </G>
      </Svg>
      <Topo width={width} height={height} seed={motif.length * 13} opacity={t.dark ? 0.12 : 0.1} color="#000" hills={2} rings={5} />
    </View>
  );
}

/** Stamp inks: muted, outdoor-brand tones, one per patch palette. */
const STAMP_INK: Record<PaletteName, string> = {
  forest: '#173B31', dusk: '#6B3F52', ocean: '#2D5A6B', desert: '#8A4A2A', night: '#2E3D5C', meadow: '#4E6B37', gold: '#8C6414', berry: '#7E3146',
};

/** The same inks after dark, lit, so a stamp keeps its colour instead of going grey. */
export const NIGHT_INK: Record<PaletteName, string> = {
  forest: '#8FD8AE', dusk: '#F3B3C6', ocean: '#8ED2E8', desert: '#F5A87A', night: '#AFC2F5', meadow: '#BCDD8F', gold: '#FFC24A', berry: '#F79DB6',
};

/**
 * A passport stamp: a single-ink, slightly rotated rubber-stamp of the patch's scene, inside a
 * double ring. Earned stamps are inked; not-yet ones are a faint dashed outline.
 */
export function Stamp({ motif, palette = 'forest', size = 72, locked, progress, seed = 0 }: {
  motif: Motif; palette?: PaletteName; size?: number; locked?: boolean; progress?: number; seed?: number;
}) {
  const t = useTheme();
  const ink = locked ? (t.dark ? '#5C6A62' : '#B5AD9B') : t.dark ? NIGHT_INK[palette] : STAMP_INK[palette];
  const paper = t.dark ? '#16211C' : '#FBF8F1';
  const mix = (a: number) => ink + Math.round(a * 255).toString(16).padStart(2, '0');
  const p: PatchPalette = { sky: paper, far: mix(0.32), near: mix(0.62), ground: ink, accent: mix(0.5), rim: ink, thread: paper };
  const id = `st-${motif}-${palette}-${locked ? 1 : 0}-${t.dark ? 1 : 0}`;
  const rot = ((seed * 37) % 13) - 6;
  const ring = locked && progress != null && progress > 0 ? Math.min(0.999, progress) : 0;
  return (
    <Svg width={size} height={size} viewBox="0 0 120 120">
      <Defs><ClipPath id={id}><Circle cx={60} cy={60} r={41} /></ClipPath></Defs>
      <G transform={`rotate(${rot} 60 60)`} opacity={locked ? 0.75 : 0.92}>
        <Circle cx={60} cy={60} r={55} stroke={ink} strokeWidth={locked ? 2 : 3.2} fill="none" strokeDasharray={locked ? '5 5' : undefined} />
        <Circle cx={60} cy={60} r={47} stroke={ink} strokeWidth={1.4} fill="none" strokeDasharray={locked ? '3 5' : undefined} />
        {!locked ? (
          <G clipPath={`url(#${id})`}>
            <Rect x={0} y={0} width={120} height={120} fill={paper} />
            <Scene m={motif} p={p} />
          </G>
        ) : <Circle cx={60} cy={60} r={6} fill={ink} opacity={0.5} />}
        {[0, 1, 2, 3].map((i) => { const a = (i * Math.PI) / 2 + Math.PI / 4; return <Circle key={i} cx={60 + Math.cos(a) * 51} cy={60 + Math.sin(a) * 51} r={1.6} fill={ink} />; })}
      </G>
      {ring ? (
        <Circle cx={60} cy={60} r={58} stroke={t.cta} strokeWidth={3.5} fill="none" strokeLinecap="round"
          strokeDasharray={`${(ring * 2 * Math.PI * 58).toFixed(1)} 400`} transform="rotate(-90 60 60)" />
      ) : null}
    </Svg>
  );
}
