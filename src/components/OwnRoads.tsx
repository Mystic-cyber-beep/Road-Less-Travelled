import { Layer } from '@maplibre/maplibre-react-native';
import React, { memo, useMemo } from 'react';
import { Look, glowOf, roadEdge } from '../core/posterMap';
import { UNDER_NAMES } from '../services/mapStyle';
import { DASH, GOLD } from '../core/litMap';
import { MapSource } from './MapSource';

const cap = { 'line-cap': 'round', 'line-join': 'round' } as const, hidden = { ...cap, visibility: 'none' } as const;
const z = (...stops: any[]) => ['interpolate', ['linear'], ['zoom'], ...stops] as any;
const hot = ['coalesce', ['get', 'hot'], 0] as any, byAge = (old: number, month: number, now: number) => ['match', hot, 2, now, 1, month, old] as any;
/** The lowest of the layers of their own roads, always there on the main map: light on the ground goes under it. */
export const ROADS = 'rlt-explored-glow';
const isHot = ['>=', hot, 1] as any, all = ['has', 'color'] as any;

/** The width at zoom 16, doubling with every step closer: what is painted on the ground grows as the ground does. */
const painted = (at16: number, by?: any) => ['interpolate', ['exponential', 2], ['zoom'], ...[14, 19].flatMap((q) => [q, by ? ['*', by, at16 * 2 ** (q - 16)] : at16 * 2 ** (q - 16)])] as any;
const dashIn = z(DASH.from, 0, DASH.full, 1), SOLID = [1, 0];
/**
 * A road somebody has been down, as it lights up after a trip: gold, pale down its middle, with lamplight on the ground and the houses
 * either side, and from close by a dashed line down it in the person's own colour. Where the colours say whose road it is or what it
 * was for, its middle is that colour from further out too. Every width and strength runs smoothly from one height to the next. The
 * light stays close to its road, so a suburb with every street lit is still streets with dark blocks between them, not a yellow blur.
 */
function litPaint(road: any, k: number, whose: boolean) {
  const w = (n: number) => z(4, 0.9 * n, 6, 1.4 * k * n, 10, 2 * k * n, 12, 2.6 * n, 14, 5 * n, 16, 11 * n, 18, 30 * n, 19, 48 * n), more = (n: number) => byAge(n, n + 0.05, n + 0.11), side = painted(3.4, ['get', 'slot']);
  return {
    light: { 'line-color': GOLD.glow, 'line-opacity': z(4, more(0.27), 10, more(0.2), 13, more(0.21), 15, more(0.32), 18, more(0.32)), 'line-blur': z(4, 4, 10, 8, 13, 10, 15, 22, 16, 34, 18, 80), 'line-width': z(4, 6, 10, 13, 13, 17, 15, 36, 16, 58, 18, 140) },
    halo: { 'line-color': GOLD.road, 'line-opacity': 1, 'line-blur': z(10, 0.4, 16, 0.8), 'line-width': w(1) },
    edge: { 'line-color': whose ? z(14.6, road, 15.6, GOLD.middle) : GOLD.middle, 'line-opacity': whose ? z(14.6, 0.95, 15.6, 0.6) : z(4, 0.6, 14, 0.75), 'line-blur': z(6, 0.3, 14, 1, 16, 3, 18, 9), 'line-width': w(whose ? 0.6 : 0.5) },
    line: { 'line-color': GOLD.edge, 'line-opacity': dashIn, 'line-blur': 0, 'line-width': painted(DASH.width * DASH.edge), 'line-offset': side, 'line-dasharray': [DASH.on / DASH.edge, DASH.off / DASH.edge] },
    core: { 'line-color': road, 'line-opacity': dashIn, 'line-blur': 0, 'line-width': painted(DASH.width), 'line-offset': side, 'line-dasharray': [DASH.on, DASH.off] },
  };
}

/**
 * The roads somebody has driven. On a poster map they glow: a soft light on the ground around them and a bright middle, strongest on
 * the last few days out. It is all in how the map draws the lines, so there is nothing to run and nothing to redraw: only new roads,
 * another look or another colour change it. Kept apart from the map itself, so a position arriving never touches it.
 */
export const OwnRoads = memo(function OwnRoads({ data, look, road, edge, land, bold: k, wander, lit = false }: {
  data: string; /** null: the everyday map */ look: Look | null; /** the colour of each road */ road: any; edge: string; land: string; bold: number; wander: boolean; /** the main map at dusk: their roads are lit. 'whose': their colours say whose they are, or what they were for */ lit?: false | 'mine' | 'whose';
}) {
  const paint = useMemo(() => {
    if (lit && look && !wander) return litPaint(road, k, lit === 'whose');
    const g = look && glowOf(look), side = ['interpolate', ['linear'], ['zoom'], 6, ['*', ['get', 'slot'], 1.2], 10, ['*', ['get', 'slot'], 2.2], 14, ['*', ['get', 'slot'], 4.2], 18, ['*', ['get', 'slot'], 8.5]] as any;
    return {
      // light on the ground: every road a little, the newest a lot
      light: { 'line-color': g?.light ?? '#FFFFFF', 'line-opacity': byAge(0.55, 0.75, 0.95), 'line-blur': z(6, 4, 10, 8, 14, 14), 'line-width': z(6, 8, 10, 17, 14, 28, 18, 38) },
      halo: { 'line-color': g?.tint ?? road, 'line-opacity': byAge(0, g?.halo[0] ?? 0, g?.halo[1] ?? 0), 'line-blur': z(6, 7, 10, 13, 14, 18), 'line-width': z(6, 13 * k, 10, 25 * k, 14, 36, 18, 48) },
      edge: {
        // in Wander: the map's own land colour, so the amber beside your road simply disappears, and wider, so the
        // other half of a divided road (mapped as two lines) doesn't show amber beside it
        'line-color': wander ? land : look ? roadEdge(look) : edge, 'line-opacity': wander || !look ? 0.95 : z(8, 0.35, 12, 0.95), 'line-blur': 0,
        'line-width': wander ? z(6, 2.6, 10, 5, 12, 11, 14, 17, 18, 30) : look ? z(6, 2.2 * k, 10, 5 * k, 14, 8.5 * k, 18, 16) : z(6, 2.6, 10, 4.2, 14, 8.5, 18, 16),
      },
      line: { 'line-color': road, 'line-opacity': 1, 'line-blur': 0, 'line-width': z(6, 1.6 * k, 10, (look ? 3.8 : 2.8) * k, 14, 5.5 * k, 18, 10.5), 'line-offset': side, 'line-dasharray': SOLID },
      core: { 'line-color': g?.core ?? '#FFFFFF', 'line-opacity': byAge(0, 0.5, 0.95), 'line-blur': z(6, 0.4, 14, 1.2), 'line-width': z(6, 0.5 * k, 10, 1.1 * k, 14, 1.8 * k, 18, 3.4), 'line-offset': side, 'line-dasharray': SOLID },
    };
  }, [look, road, edge, land, k, wander, lit]);
  const glow = look && !wander ? cap : hidden;
  return (
    <MapSource id="rlt-explored" data={data} tolerance={0.3}>
      <Layer id="rlt-explored-glow" beforeId={UNDER_NAMES} type="line" layout={glow} paint={paint.light} />
      <Layer id="rlt-explored-halo" beforeId={UNDER_NAMES} type="line" filter={lit ? all : isHot} layout={glow} paint={paint.halo} />
      <Layer id="rlt-explored-casing" beforeId={UNDER_NAMES} type="line" layout={cap} paint={paint.edge} />
      <Layer id="rlt-explored-line" beforeId={UNDER_NAMES} type="line" layout={cap} paint={paint.line} />
      <Layer id="rlt-explored-core" beforeId={UNDER_NAMES} type="line" filter={lit ? all : isHot} layout={glow} paint={paint.core} />
    </MapSource>
  );
});
