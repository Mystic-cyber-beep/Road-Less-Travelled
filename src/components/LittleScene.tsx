import React, { useEffect, useId, useMemo, useState } from 'react';
import { AccessibilityInfo, AppState, View } from 'react-native';
import { Image } from 'expo-image';
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { NIGHT, RED_NIGHT as RED, SUNDOWN } from '../core/posterMap';
import { GOLD } from '../core/litMap';
import { Marker, onFoot } from '../core/vehicleMarkers';
import { bigOf, useBigFigure } from '../services/figures';
import { useApp } from '../state/store';
import { useTheme } from '../theme';
import { Lamp } from './Lamp';

/** The approved poster looks, for the drawing: Gulf, and Red Earth or After dark for people who picked those colours. When the app is dark it is night in them too. */
export const POSTER = {
  gulf: { sky: ['#5FBDBE', '#A9D9CE', '#FFEFC9'], sun: '#FFFFFF', land: '#F3E2BD', block: '#A3CCA6', sea: '#0B7F8C', street: '#E0AC58', edge: '#0B2F34', ink: '#0E3438', panel: '#FFF8E8', soft: '#F1E6CB', go: '#C93012', goInk: '#FFFFFF', onSky: '#0B2F34', glow: '#FFF8E8B3' },
  red: { sky: ['#0F3B47', '#6E5F5B', '#F5B183'], sun: '#FFEBC4', land: '#BF4128', block: '#A3351F', sea: '#0F3B47', street: '#E08A66', edge: '#FFF3D9', ink: '#33120A', panel: '#FFF1DC', soft: '#F3D9B8', go: '#A8321A', goInk: '#FFF6E6', onSky: '#FFF3DE', glow: '#0A1C2299' },
  redNight: { sky: RED.sky, sun: '#FFEBC4', land: RED.land, block: RED.park, sea: RED.sea, street: RED.minor, edge: '#1C0804', ink: '#FFF1DC', panel: '#2D201B', soft: '#3D2C25', go: '#C9482C', goInk: '#FFFFFF', onSky: '#FFF3DE', glow: '#0A1C2299' },
  night: { sky: NIGHT.sky, sun: NIGHT.sun, land: NIGHT.land, block: NIGHT.park, sea: NIGHT.sea, street: NIGHT.minor, edge: NIGHT.edge, ink: '#FFF8E8', panel: '#163548', soft: '#20475C', go: '#FFC94D', goInk: '#0E3438', onSky: NIGHT.skyText, glow: '#0A1C2299' },
  dark: { sky: ['#03121A', '#0F2F2C', '#3D7762'], sun: '#F6EBC8', land: '#14332B', block: '#0F2A24', sea: '#0E4F6E', street: '#4E7F6F', edge: '#04120F', ink: '#F1F6EA', panel: '#0E2922', soft: '#1D4438', go: '#FFC24A', goInk: '#2A1A00', onSky: '#F1F6EA', glow: '#0A1C2299' },
} as const;
/** The same town on the one night, with the last of the sun on the horizon (the words stand higher up, in the blue): where the street lights come on. */
export const DUSK = { sky: [NIGHT.sky[0], NIGHT.sky[1], SUNDOWN], land: NIGHT.land, block: NIGHT.park, sea: NIGHT.sea, street: NIGHT.minor, edge: NIGHT.edge, onSky: NIGHT.skyText, glow: '#0A1C2266' } as const;
type Drawing = (typeof POSTER)[keyof typeof POSTER];
/** The drawing's colours, with the page around it (paper, words, buttons) in the app's own, so a page never mixes two sets. */
export type Poster = Omit<Drawing, 'sky' | 'panel' | 'ink' | 'soft' | 'go' | 'goInk'> & { sky: readonly [string, string, string] } & Record<'panel' | 'ink' | 'soft' | 'go' | 'goInk', string>;
export function usePoster(): Poster {
  const t = useTheme(), palette = useApp((s) => s.palette);
  return useMemo(() => ({ ...(palette === 'earth' ? (t.dark ? POSTER.redNight : POSTER.red) : palette === 'afterdark' ? POSTER.dark : t.dark ? POSTER.night : POSTER.gulf), panel: t.bg, ink: t.text, soft: t.cardAlt, go: t.cta, goInk: t.ctaText }), [t, palette]);
}

/** The phone's "reduce motion" setting. */
export function useStill(): boolean {
  const [still, setStill] = useState(false);
  useEffect(() => {
    let on = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => { if (on) setStill(v); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setStill);
    return () => { on = false; sub?.remove(); };
  }, []);
  return still;
}

/** Your little person or vehicle, big. People take a few steps when they appear, then stand. */
export function BigFigure({ marker, size, steps = 0 }: { marker: Marker; size: number; /** how many steps to take */ steps?: number }) {
  const still = useStill();
  const [n, setN] = useState(0);
  const walks = marker !== 'dot' && onFoot(marker);
  useEffect(() => {
    setN(0);
    if (!walks || !steps || still) return;
    let k = 0;
    const timer = setInterval(() => { k++; setN(k >= steps ? 0 : k); if (k >= steps || AppState.currentState === 'background') clearInterval(timer); }, 300);
    return () => clearInterval(timer);
  }, [marker, steps, walks, still]);
  useBigFigure(marker);
  if (marker === 'dot') return null;
  const art = bigOf(marker);
  // both steps stay mounted, so changing feet never flashes
  return (
    <View style={{ width: size, height: size }}>
      {art?.map((src, i) => <Image key={i} source={src} contentFit="contain" style={{ position: 'absolute', width: size, height: size, opacity: i === (n ? 1 + (n % 2) : 0) ? 1 : 0 }} />)}
    </View>
  );
}

/** How far down a person's picture their feet are. */
export const FEET = 0.85;

type P = [number, number]; // a made-up town, seen from the footpath: across, and how far away
const wind = (z: number) => 0.62 * Math.sin((z - 1) * 0.75) * Math.min(1, z / 2.2);
const ROAD: P[] = Array.from({ length: 61 }, (_, i) => { const z = 0.45 * (40 / 0.45) ** (i / 60); return [wind(z), z]; });
const STREETS: P[][] = [
  [[-9, 1.75], [-2, 1.62], [2.5, 1.7], [9, 1.55]], [[-9, 2.9], [0, 2.7], [9, 2.95]], [[-14, 4.6], [0, 4.4], [14, 4.8]], [[-22, 7.4], [22, 7.2]], [[-40, 13], [40, 12.4]],
  [[-1.5, 0.5], [-1.7, 2], [-2.4, 5], [-3, 20]], [[1.6, 0.5], [1.9, 3], [3.4, 7], [6, 24]], [[-4.2, 1.6], [-5.5, 6], [-9, 24]], [[4.4, 1.6], [6.5, 6], [14, 24]],
];
const BLOCKS: P[][] = [[[0.75, 1.75], [1.75, 1.75], [2.1, 2.75], [0.95, 2.72]], [[-5, 3], [-2.2, 2.9], [-2.7, 4.4], [-5.6, 4.6]], [[2.9, 4.6], [6.2, 4.7], [7.6, 7.1], [3.6, 7.1]]];

/** Where the street lights of that town stand: how far away, and how far to the side of the road. The nearest first. */
const LAMPS: [number, number][] = [[1.3, 0.52], [1.75, -0.85], [2.9, 0.6], [4.4, -0.75]];
/** The paint down the middle of the road, as far as it can be told from the road. */
const PAINTED: P[][] = Array.from({ length: 17 }, (_, i) => { const from = 0.5 + i * 0.62; return Array.from({ length: 5 }, (_, k): P => { const z = from + (k * 0.34) / 4; return [wind(z), z]; }); });

/**
 * A little poster of a town at your feet: the road behind you lit in your own colour, streets you
 * haven't been down either side. Drawn, not a map of anywhere.
 */
export function LittleScene({ width, height, marker, color, horizon = 0.42, size, steps = 6, feet = 0.93, lit = true, lamps }: {
  width: number; height: number; /** null: an empty road, to stand people on yourself */ marker: Marker | null; color: string;
  /** how far down the picture the land begins */ horizon?: number; size?: number; steps?: number; /** how far down the figure stands */ feet?: number; lit?: boolean;
  /** at dusk on the golden street of the lit map, with their own colour down the middle, and this many of its street lights on already */ lamps?: number;
}) {
  const own = usePoster(), dusk = lamps != null, c = dusk ? { ...own, ...DUSK } : own, key = useId().replace(/\W/g, '');
  const art = useMemo(() => {
    const hor = height * horizon, k = height * feet - hor, cx = width / 2, s = Math.max(120, Math.min(width, 460) * 0.42);
    const at = ([x, z]: P): string => `${(cx + (x * s) / z).toFixed(1)},${(hor + k / z).toFixed(1)}`;
    const ribbon = (line: P[], w: number) => `M${line.map(([x, z]) => at([x - w, z])).join('L')}L${[...line].reverse().map(([x, z]) => at([x + w, z])).join('L')}Z`;
    // a cross street is level with you, so its width runs away from you instead of sideways
    const across = (line: P[], w: number) => `M${line.map(([x, z]) => at([x, z * (1 - w)])).join('L')}L${[...line].reverse().map(([x, z]) => at([x, z * (1 + w)])).join('L')}Z`;
    return {
      hor, streets: STREETS.map((l) => (Math.abs(l[0][0] - l[l.length - 1][0]) > 12 ? across(l, 0.028) : ribbon(l, 0.045))), blocks: BLOCKS.map((b) => `M${b.map(at).join('L')}Z`),
      sea: `M${[[-60, 40], [-7, 40], [-6.4, 9], [-60, 9]].map((p) => at(p as P)).join('L')}Z`, edge: ribbon(ROAD, 0.27), road: ribbon(ROAD, 0.2), glow: [0.5, 0.43, 0.36, 0.29, 0.24].map((w) => ribbon(ROAD, w)), middle: ribbon(ROAD, 0.1), paint: PAINTED.map((l) => ribbon(l, 0.026)).join(''), paintEdge: PAINTED.map((l) => ribbon(l, 0.042)).join(''),
      lamps: LAMPS.map(([z, side]) => ({ x: cx + ((wind(z) + side) * s) / z, y: hor + k / z, h: (s * 0.9) / z, lean: (side > 0 ? -1 : 1) as 1 | -1 })),
    };
  }, [width, height, horizon, feet]);
  const big = size ?? Math.min(height * 0.62, width * 0.72);
  const foot = !marker || marker === 'dot' ? 0.5 : onFoot(marker) ? FEET : 0.77; // where the feet or wheels are in the picture
  return (
    <View style={{ width, height, overflow: 'hidden', backgroundColor: c.land }} accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id={`sky${key}`} x1="0" y1="0" x2="0" y2="1">{c.sky.map((x, i) => <Stop key={x} offset={[0, 0.5, 1][i]} stopColor={x} />)}</LinearGradient>
          <LinearGradient id={`far${key}`} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={c.sky[2]} stopOpacity="0.85" /><Stop offset="1" stopColor={c.sky[2]} stopOpacity="0" /></LinearGradient>
          <RadialGradient id={`sun${key}`} cx="0.8" cy="1" rx="0.5" ry="0.9"><Stop offset="0" stopColor="#FFE3B0" stopOpacity="0.95" /><Stop offset="0.3" stopColor="#FFC48A" stopOpacity="0.5" /><Stop offset="1" stopColor="#FFB07A" stopOpacity="0" /></RadialGradient>
        </Defs>
        <Rect x="0" y="0" width={width} height={art.hor + 1} fill={`url(#sky${key})`} />
        {dusk ? <Rect x="0" y={art.hor - height * 0.34} width={width} height={height * 0.34} fill={`url(#sun${key})`} /> : <Circle cx={width * 0.83} cy={art.hor - 6} r={Math.min(34, width * 0.085)} fill={c.sun} />}
        <Rect x="0" y={art.hor} width={width} height={height - art.hor} fill={c.land} />
        <G><Path d={art.sea} fill={c.sea} />{art.blocks.map((d) => <Path key={d} d={d} fill={c.block} />)}{art.streets.map((d) => <Path key={d} d={d} fill={c.street} />)}</G>
        {dusk ? <>{art.glow.map((d, i) => <Path key={d} d={d} fill={GOLD.glow} fillOpacity={[0.05, 0.07, 0.1, 0.14, 0.2][i]} />)}<Path d={art.road} fill={GOLD.road} /><Path d={art.middle} fill={GOLD.middle} fillOpacity={0.55} /><Path d={art.paintEdge} fill={GOLD.edge} fillOpacity={0.8} /><Path d={art.paint} fill={color} /></>
          : <><Path d={art.edge} fill={c.edge} /><Path d={art.road} fill={lit ? color : c.street} /></>}
        <Rect x="0" y={art.hor} width={width} height={(height - art.hor) * 0.3} fill={`url(#far${key})`} />
        {dusk ? art.lamps.map((l, i) => <Lamp key={i} {...l} on={i < lamps ? 1 : 0} />).reverse() : null}
      </Svg>
      {marker ? <View style={{ position: 'absolute', left: width / 2 - big / 2, top: height * feet - big * foot }}><BigFigure marker={marker} size={big} steps={steps} /></View> : null}
    </View>
  );
}
