import { Layer } from '@maplibre/maplibre-react-native';
import React, { memo, useMemo } from 'react';
import { Look, glowOf, roadEdge } from '../core/posterMap';
import { UNDER_NAMES } from '../services/mapStyle';
import { MapSource } from './MapSource';

const cap = { 'line-cap': 'round', 'line-join': 'round' } as const, hidden = { ...cap, visibility: 'none' } as const;
const z = (...stops: any[]) => ['interpolate', ['linear'], ['zoom'], ...stops] as any;
const hot = ['coalesce', ['get', 'hot'], 0] as any, byAge = (old: number, month: number, now: number) => ['match', hot, 2, now, 1, month, old] as any;
const isHot = ['>=', hot, 1] as any;

/**
 * The roads somebody has driven. On a poster map they glow: a soft light on the ground around them and a bright middle, strongest on
 * the last few days out. It is all in how the map draws the lines, so there is nothing to run and nothing to redraw: only new roads,
 * another look or another colour change it. Kept apart from the map itself, so a position arriving never touches it.
 */
export const OwnRoads = memo(function OwnRoads({ data, look, road, edge, land, bold: k, wander }: {
  data: string; /** null: the everyday map */ look: Look | null; /** the colour of each road */ road: any; edge: string; land: string; bold: number; wander: boolean;
}) {
  const paint = useMemo(() => {
    const g = look && glowOf(look), side = ['interpolate', ['linear'], ['zoom'], 6, ['*', ['get', 'slot'], 1.2], 10, ['*', ['get', 'slot'], 2.2], 14, ['*', ['get', 'slot'], 4.2], 18, ['*', ['get', 'slot'], 8.5]] as any;
    return {
      // light on the ground: every road a little, the newest a lot
      light: { 'line-color': g?.light ?? '#FFFFFF', 'line-opacity': byAge(0.55, 0.75, 0.95), 'line-blur': z(6, 4, 10, 8, 14, 14), 'line-width': z(6, 8, 10, 17, 14, 28, 18, 38) },
      halo: { 'line-color': g?.tint ?? road, 'line-opacity': byAge(0, g?.halo[0] ?? 0, g?.halo[1] ?? 0), 'line-blur': z(6, 7, 10, 13, 14, 18), 'line-width': z(6, 13 * k, 10, 25 * k, 14, 36, 18, 48) },
      edge: {
        // in Wander: the map's own land colour, so the amber beside your road simply disappears, and wider, so the
        // other half of a divided road (mapped as two lines) doesn't show amber beside it
        'line-color': wander ? land : look ? roadEdge(look) : edge, 'line-opacity': wander || !look ? 0.95 : z(8, 0.35, 12, 0.95),
        'line-width': wander ? z(6, 2.6, 10, 5, 12, 11, 14, 17, 18, 30) : look ? z(6, 2.2 * k, 10, 5 * k, 14, 8.5 * k, 18, 16) : z(6, 2.6, 10, 4.2, 14, 8.5, 18, 16),
      },
      line: { 'line-color': road, 'line-width': z(6, 1.6 * k, 10, (look ? 3.8 : 2.8) * k, 14, 5.5 * k, 18, 10.5), 'line-offset': side },
      core: { 'line-color': g?.core ?? '#FFFFFF', 'line-opacity': byAge(0, 0.5, 0.95), 'line-blur': z(6, 0.4, 14, 1.2), 'line-width': z(6, 0.5 * k, 10, 1.1 * k, 14, 1.8 * k, 18, 3.4), 'line-offset': side },
    };
  }, [look, road, edge, land, k, wander]);
  const glow = look && !wander ? cap : hidden;
  return (
    <MapSource id="rlt-explored" data={data} tolerance={0.3}>
      <Layer id="rlt-explored-glow" beforeId={UNDER_NAMES} type="line" layout={glow} paint={paint.light} />
      <Layer id="rlt-explored-halo" beforeId={UNDER_NAMES} type="line" filter={isHot} layout={glow} paint={paint.halo} />
      <Layer id="rlt-explored-casing" beforeId={UNDER_NAMES} type="line" layout={cap} paint={paint.edge} />
      <Layer id="rlt-explored-line" beforeId={UNDER_NAMES} type="line" layout={cap} paint={paint.line} />
      <Layer id="rlt-explored-core" beforeId={UNDER_NAMES} type="line" filter={isHot} layout={glow} paint={paint.core} />
    </MapSource>
  );
});
