import { Images, Layer } from '@maplibre/maplibre-react-native';
import React, { memo, useEffect, useMemo, useState } from 'react';
import { bearingDiff } from '../core/geo';
import { RoadLamp } from '../core/lampsAhead';
import { watchLamps } from '../services/liveLamps';
import { UNDER_NAMES } from '../services/mapStyle';
import { useReduceMotion } from '../services/reduceMotion';
import { useEye } from '../state/mapState';
import { MapSource } from './MapSource';

const PICS = {
  'rlt-lamp-night-off-l': require('../../assets/markers/lamp-night-off-l.png') as number, 'rlt-lamp-night-off-r': require('../../assets/markers/lamp-night-off-r.png') as number,
  'rlt-lamp-night-lit-l': require('../../assets/markers/lamp-night-lit-l.png') as number, 'rlt-lamp-night-lit-r': require('../../assets/markers/lamp-night-lit-r.png') as number,
  'rlt-lamp-day-off-l': require('../../assets/markers/lamp-day-off-l.png') as number, 'rlt-lamp-day-off-r': require('../../assets/markers/lamp-day-off-r.png') as number,
  'rlt-lamp-day-lit-l': require('../../assets/markers/lamp-day-lit-l.png') as number, 'rlt-lamp-day-lit-r': require('../../assets/markers/lamp-day-lit-r.png') as number,
};
/**
 * Street lamps standing on a map, inside a <Map>. The map itself leaves one out wherever it would cover a name or crowd another,
 * and shows none from further out. They stand upright and lean over the road whichever way the map is turned.
 */
export const MapLamps = memo(function MapLamps({ id, lamps, night, bearing = 0, under = UNDER_NAMES, over = false }: { id: string; lamps: RoadLamp[]; night: boolean; /** how far the map is turned */ bearing?: number; under?: string; /** shown even where a name is, for a road already gone */ over?: boolean }) {
  // which way each leans on the screen: while the map turns, given to it again only when one really changes sides
  const sides = lamps.map((l) => (bearingDiff(l.over - bearing, 90) <= 90 ? 'r' : 'l')).join('');
  const data = useMemo((): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: lamps.map((l, i) => ({
    type: 'Feature', id: l.id, properties: { lit: l.lit ? 1 : 0, icon: `rlt-lamp-${night ? 'night' : 'day'}-${l.lit ? 'lit' : 'off'}-${sides[i]}` }, geometry: { type: 'Point', coordinates: l.p },
  })) }), [lamps, night, sides]);
  return (
    <>
      <Images images={PICS} />
      <MapSource id={id} data={data}>
        <Layer id={`${id}-icons`} type="symbol" minzoom={14} beforeId={under}
          layout={{ 'icon-image': ['get', 'icon'] as any, 'icon-anchor': 'bottom', 'icon-offset': [0, 3], 'icon-size': ['interpolate', ['linear'], ['zoom'], 14, 0.6, 16, 0.95, 18, 1.25] as any, 'icon-pitch-alignment': 'viewport', 'icon-rotation-alignment': 'viewport', 'icon-padding': 6, ...(over ? { 'icon-allow-overlap': true, 'icon-ignore-placement': true } : {}), 'symbol-sort-key': ['-', 1, ['get', 'lit']] as any }} />
      </MapSource>
    </>
  );
});

/** Along the trip being recorded: off ahead, coming on as they go by. Draws only itself, and only when a lamp changes. */
export const LiveLamps = memo(function LiveLamps({ night }: { night: boolean }) {
  const [lamps, setLamps] = useState<RoadLamp[]>([]), still = useReduceMotion(), eye = useEye();
  useEffect(() => watchLamps((r) => setLamps(r.lamps)), []);
  // less movement: nothing comes on, they simply are
  const shown = useMemo(() => (still ? lamps.map((l) => (l.lit ? l : { ...l, lit: true })) : lamps), [lamps, still]);
  return <MapLamps id="rlt-lamps" lamps={shown} night={night} bearing={eye.bearing} />;
});
