import { Layer } from '@maplibre/maplibre-react-native';
import React, { memo, useMemo } from 'react';
import { Look, glowOf, quietRoads, roadEdge } from '../core/posterMap';
import { UNDER_NAMES } from '../services/mapStyle';
import { ROAD_COLORS } from '../theme';
import { GOLD_DAY, goldDayWidth, DASH, DASHES, DASHES_EDGE, GLOW_BLUR, GLOW_WIDTH, GOLD, MIDDLE, SOLID, paintIn, painted, wayMiddle, wayWidth } from '../core/litMap';
import { IS_TOWN, NOT_TOWN, POOLS, POOLS_DAY, TOWNS_DAY, POOLS_TO, TOWNS, TOWNS_TO } from '../core/farLights';
import { MapSource } from './MapSource';

// 'visible' is said out loud: a phone keeps the last thing it was told, so a layer once hidden (in Wander, or on the everyday map) would never come back
const cap = { 'line-cap': 'round', 'line-join': 'round', visibility: 'visible' } as const, hidden = { ...cap, visibility: 'none' } as const;
/** Light from far off: each road's ends meet instead of lying over each other, which would show as beads along it. */
const near = { ...cap, 'line-cap': ['step', ['zoom'], 'butt', 13, 'round'] as any } as const;
const z = (...stops: any[]) => ['interpolate', ['linear'], ['zoom'], ...stops] as any;
const hot = ['coalesce', ['get', 'hot'], 0] as any, byAge = (old: number, month: number, now: number) => ['match', hot, 2, now, 1, month, old] as any;
/** The lowest of the layers of their own roads, always there on the main map: light on the ground goes under it. */
export const ROADS = 'rlt-explored-glow';
const isHot = ['>=', hot, 1] as any, all = ['has', 'color'] as any;

/**
 * A road somebody has been down, as it lights up after a trip: gold, pale down its middle, with lamplight on the ground and the houses
 * either side, and from close by a dashed line down it in the person's own colour. Where the colours say whose road it is or what it
 * was for, the road is as golden, a little wider, and the dashes show from much further out. Every width and strength runs smoothly from one height to the next. The
 * light stays close to its road, so a suburb with every street lit is still streets with dark blocks between them, not a yellow blur.
 */
export function litPaint(road: any, k: number, whose: boolean) {
  const more = (n: number) => byAge(n, n + 0.05, n + 0.11), way = whose ? 1.4 : 1;
  // whose it is has to be told from a suburb away: there the dashes come in from further out, and side by side where several have been
  const wide = (by = 1) => (whose ? z(9, 1.3 * by, 12, 2 * by, 14, 3.1 * by, 16, 3.8 * by, 17, 6.8 * by, 18, 13.6 * by, 19, 27.2 * by) : painted(DASH.width * by));
  const side = whose ? z(...[[9, 1.3], [12, 2], [14, 3.4], [16, 5], [17, 10], [18, 20], [19, 40]].flatMap(([q, n]) => [q, ['*', ['get', 'slot'], n]])) : painted(3.4, ['get', 'slot']), dashIn = whose ? z(8, 0, 10, 1) : paintIn();
  return {
    light: { 'line-color': GOLD.glow, 'line-opacity': z(4, more(0.33), 10, more(0.2), 13, more(0.21), 15, more(0.32), 18, more(0.32)), 'line-blur': GLOW_BLUR, 'line-width': GLOW_WIDTH },
    halo: { 'line-color': GOLD.road, 'line-opacity': 1, 'line-blur': z(10, 0.4, 16, 0.8), 'line-width': wayWidth(way, k) },
    edge: wayMiddle(wayWidth(MIDDLE * way, k)),
    line: { 'line-color': GOLD.edge, 'line-opacity': whose ? z(12, 0, 14, 0.6, 15.5, 1) : dashIn, 'line-blur': 0, 'line-width': wide(DASH.edge), 'line-offset': side, 'line-dasharray': DASHES_EDGE },
    core: { 'line-color': road, 'line-opacity': dashIn, 'line-blur': 0, 'line-width': wide(), 'line-offset': side, 'line-dasharray': DASHES },
  };
}

/**
 * The same by day: their own roads gold on the pale map, held by a thin warm brown edge, with the person's own colour dashed down the
 * middle from close by. In Wander too, as at night: the roads never driven are the pink ones.
 */
export function goldDayPaint(road: any, whose: boolean) {
  const p = litPaint(road, 1, whose), way = whose ? 1.25 : 1;
  return {
    light: { 'line-color': GOLD_DAY.road, 'line-opacity': z(2, 0.5, 10, 0.42, 16, 0.4), 'line-blur': z(2, 4, 10, 8, 14, 11, 16, 22, 18, 50), 'line-width': z(2, 7, 10, 12, 14, 19, 16, 40, 18, 90) },
    halo: { 'line-color': GOLD_DAY.edge, 'line-opacity': 0.95, 'line-blur': 0.3, 'line-width': goldDayWidth(way, 2) },
    edge: { 'line-color': GOLD_DAY.road, 'line-opacity': 1, 'line-blur': 0, 'line-width': goldDayWidth(way) },
    line: p.line, core: p.core,
  };
}

const beside = z(6, ['*', ['get', 'slot'], 1.2], 10, ['*', ['get', 'slot'], 2.2], 14, ['*', ['get', 'slot'], 4.2], 18, ['*', ['get', 'slot'], 8.5]);
/**
 * The main map by day: the daytime map of version 1.0.169, which its owner drove with and loved, with the roads of other days quieter than they
 * were there: thinner, softened into the ground, and with an edge only from close by. The trip being recorded is the strongest line there is (MapPeople.tsx TrackLine).
 */
export function dayPaint(look: Look, land: string, bold: number, wander: boolean) {
  const light = look.travelEdge, road = quietRoads(look, ROAD_COLORS), k = Math.min(bold, 1.3);
  return {
    light: { 'line-color': light, 'line-opacity': look.night ? 0.3 : 0.55, 'line-blur': z(6, 3, 14, 8), 'line-width': z(6, 5, 10, 8, 14, 14, 18, 24) },
    edge: { 'line-color': wander ? land : roadEdge(look), 'line-opacity': wander ? 0.95 : z(13, 0, 15, 0.45), 'line-blur': 0, 'line-width': wander ? z(6, 2.6, 10, 5, 12, 11, 14, 17, 18, 30) : z(13, 4.5, 16, 7, 18, 12) },
    line: { 'line-color': road, 'line-opacity': 1, 'line-blur': 0, 'line-width': z(6, 1.1 * k, 10, 1.9 * k, 14, 3.2 * k, 16, 4.8, 18, 8.5), 'line-offset': beside, 'line-dasharray': SOLID },
    // (not shown by day, but said: a phone keeps what it was last told)
    halo: { 'line-color': light, 'line-opacity': 0, 'line-blur': 0, 'line-width': 1 },
    core: { 'line-color': road, 'line-opacity': 0, 'line-blur': 0, 'line-width': 1, 'line-offset': beside, 'line-dasharray': SOLID },
  };
}

/**
 * The roads somebody has driven. On a poster map they glow: a soft light on the ground around them and a bright middle, strongest on
 * the last few days out. It is all in how the map draws the lines, so there is nothing to run and nothing to redraw: only new roads,
 * another look or another colour change it. Kept apart from the map itself, so a position arriving never touches it.
 */
export const OwnRoads = memo(function OwnRoads({ data, look, road, edge, land, bold: k, wander, lit = false, day = false, whose = false }: {
  data: string; /** null: the everyday map */ look: Look | null; /** the colour of each road */ road: any; edge: string; land: string; bold: number; wander: boolean; /** the main map at dusk: their roads are lit, in Wander too. 'whose': their colours say whose they are, or what they were for */ lit?: false | 'mine' | 'whose'; /** the main map by day (dayPaint), or with their roads gold. Lit and gold are the same on the everyday map */ day?: boolean | 'gold'; /** gold by day: their colours say whose they are */ whose?: boolean;
}) {
  const paint = useMemo(() => {
    if (lit) return litPaint(road, k, lit === 'whose');
    if (day === 'gold') return goldDayPaint(['get', 'color'], whose);
    if (day && look) return dayPaint(look, land, k, wander);
    const g = look && glowOf(look), side = ['interpolate', ['linear'], ['zoom'], 6, ['*', ['get', 'slot'], 1.2], 10, ['*', ['get', 'slot'], 2.2], 14, ['*', ['get', 'slot'], 4.2], 18, ['*', ['get', 'slot'], 8.5]] as any;
    return {
      // light on the ground: every road a little, the newest a lot
      light: { 'line-color': g?.light ?? '#FFFFFF', 'line-opacity': byAge(0.55, 0.75, 0.95), 'line-blur': z(6, 4, 10, 8, 14, 14), 'line-width': z(6, 8, 10, 17, 14, 28, 18, 38) },
      halo: { 'line-color': g?.tint ?? road, 'line-opacity': byAge(0, g?.halo[0] ?? 0, g?.halo[1] ?? 0), 'line-blur': z(6, 7, 10, 13, 14, 18), 'line-width': z(6, 13 * k, 10, 25 * k, 14, 36, 18, 48) },
      edge: {
        // in Wander: the map's own land colour, so the pink beside your road simply disappears, and wider, so the
        // other half of a divided road (mapped as two lines) doesn't show pink beside it
        'line-color': wander ? land : look ? roadEdge(look) : edge, 'line-opacity': wander || !look ? 0.95 : z(8, 0.35, 12, 0.95), 'line-blur': 0,
        'line-width': wander ? z(6, 2.6, 10, 5, 12, 11, 14, 17, 18, 30) : look ? z(6, 2.2 * k, 10, 5 * k, 14, 8.5 * k, 18, 16) : z(6, 2.6, 10, 4.2, 14, 8.5, 18, 16),
      },
      line: { 'line-color': road, 'line-opacity': 1, 'line-blur': 0, 'line-width': z(6, 1.6 * k, 10, (look ? 3.8 : 2.8) * k, 14, 5.5 * k, 18, 10.5), 'line-offset': side, 'line-dasharray': SOLID },
      core: { 'line-color': g?.core ?? '#FFFFFF', 'line-opacity': byAge(0, 0.5, 0.95), 'line-blur': z(6, 0.4, 14, 1.2), 'line-width': z(6, 0.5 * k, 10, 1.1 * k, 14, 1.8 * k, 18, 3.4), 'line-offset': side, 'line-dasharray': SOLID },
    };
  }, [look, road, edge, land, k, wander, lit, day, whose]);
  const bright = lit || day === 'gold', glow = bright || (look && !wander) ? cap : hidden, newest = day && !bright ? hidden : glow;
  return (
    <MapSource id="rlt-explored" data={data} tolerance={0.3}>
      <Layer id="rlt-explored-glow" beforeId={UNDER_NAMES} type="line" layout={bright ? near : glow} paint={paint.light} />
      <Layer id="rlt-explored-halo" beforeId={UNDER_NAMES} type="line" filter={bright ? all : isHot} layout={newest} paint={paint.halo} />
      <Layer id="rlt-explored-casing" beforeId={UNDER_NAMES} type="line" layout={cap} paint={paint.edge} />
      <Layer id="rlt-explored-line" beforeId={UNDER_NAMES} type="line" layout={cap} paint={paint.line} />
      <Layer id="rlt-explored-core" beforeId={UNDER_NAMES} type="line" filter={bright ? all : isHot} layout={newest} paint={paint.core} />
    </MapSource>
  );
});

/**
 * Everywhere they have been, from so far up that a road is a hair: pools of gold on the night map (core/farLights.ts). Drawn over the
 * roads and under every name, and gone before the streets can be told apart. Nothing in it changes until their roads do.
 */
export const FarLights = memo(function FarLights({ data, on, day = false }: { data: string; on: boolean; /** gold on the pale map */ day?: boolean }) {
  const visibility = on ? 'visible' : 'none';
  return (
    <MapSource id="rlt-far" data={data}>
      <Layer id="rlt-far-pools" beforeId={UNDER_NAMES} type="heatmap" maxzoom={POOLS_TO} filter={NOT_TOWN} layout={{ visibility }} paint={day ? POOLS_DAY : POOLS} />
      <Layer id="rlt-far-towns" beforeId={UNDER_NAMES} type="circle" maxzoom={TOWNS_TO} filter={IS_TOWN} layout={{ visibility }} paint={day ? TOWNS_DAY : TOWNS} />
    </MapSource>
  );
});
