import { Images, Layer } from '@maplibre/maplibre-react-native';
import React, { memo, useEffect, useMemo, useState } from 'react';
import { metresPerPx } from '../core/chase';
import { bearingDiff } from '../core/geo';
import { LampRun, RoadLamp, newRun, standClear } from '../core/lampsAhead';
import { recent } from '../core/tripLine';
import { store } from '../state/store';
import { LAMP_PICS } from '../data/lampArt';
import { watchLamps } from '../services/liveLamps';
import { watchResting } from '../services/mapLamps';
import { poolPaint } from '../core/litMap';
import { LAMPS_IN } from '../core/mapLamps';
import { UNDER_NAMES, UNDER_PLACES } from '../services/mapStyle';
import { useReduceMotion } from '../services/reduceMotion';
import { useEye } from '../state/mapState';
import { ROADS } from './OwnRoads';
import { MapSource } from './MapSource';

const times = (n: number) => ['*', ['get', 'k'], n];
/**
 * Street lamps standing on a map, inside a <Map>. They stand in front of any line of a trip put on the map before them, and beneath the names of places, and never push one away; there are fewer from
 * further out, and none from far off. (Left to the map to fit in, the names along a street would hide nearly every one.) They stand upright and lean over the road whichever way the map is turned.
 */
export const MapLamps = memo(function MapLamps({ id, lamps, night, bearing = 0, under = UNDER_PLACES, from = 14, far = false, pools, blue = false }: { id: string; lamps: RoadLamp[]; night: boolean; /** how far the map is turned */ bearing?: number; under?: string; /** shown from this close, the fewest there (from further out than usual: a replay, where they are smaller than close up but still plainly lamps) */ from?: number; /** the whole of somebody's map: smaller from far out */ far?: boolean; /** the main map: each lit one throws a pool of light on the ground while it is dusk there, under the roads so their paint stays clear */ pools?: boolean; /** the main map: by day a lit one is blue */ blue?: boolean }) {
  const time = night ? 'night' : 'day', lit = !night && blue ? 'blue-lit' : `${time}-lit`;
  // which way each leans on the screen: while the map turns, given to it again only when one really changes sides
  const sides = lamps.map((l) => (bearingDiff(l.over - bearing, 90) <= 90 ? 'r' : 'l')).join('');
  const data = useMemo((): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: lamps.map((l, i) => ({
    type: 'Feature', id: l.id, properties: { rank: l.rank, lit: l.lit ? 1 : 0, k: l.small ? 0.8 : 1, o: l.small ? 0.8 : 1, icon: `rlt-lamp-${l.lit ? lit : `${time}-off`}-${sides[i]}` }, geometry: { type: 'Point', coordinates: l.p },
  })) }), [lamps, time, lit, sides]);
  return (
    <>
      <Images images={LAMP_PICS} />
      <MapSource id={id} data={data}>
        {pools == null ? null : <Layer id={`${id}-pools`} type="circle" minzoom={from} beforeId={ROADS} filter={['==', ['get', 'lit'], 1] as any} layout={{ visibility: pools ? 'visible' : 'none' }}
          paint={poolPaint(from)} />}
        <Layer id={`${id}-icons`} type="symbol" minzoom={from} beforeId={under}
          filter={['step', ['zoom'], ['==', ['get', 'rank'], 0], from + 1, ['<=', ['get', 'rank'], 1], from + 2, true] as any}
          layout={{ 'icon-image': ['get', 'icon'] as any, 'icon-anchor': 'bottom', 'icon-offset': [0, 3], 'icon-size': ['interpolate', ['linear'], ['zoom'], ...(from >= 14 ? [14, 0.6] : far ? [from, times(0.5), 12, times(0.62), 14, times(0.78)] : [from, 0.8, 14, 0.85]), 16, times(0.95), 18, times(1.25)] as any, 'icon-pitch-alignment': 'viewport', 'icon-rotation-alignment': 'viewport', 'icon-allow-overlap': true, 'icon-ignore-placement': true }} paint={{ 'icon-opacity': ['get', 'o'] as any }} />
      </MapSource>
    </>
  );
});

/** Along the trip being recorded: off ahead, coming on as they go by. Draws only itself, and only when a lamp changes. */
export const LiveLamps = memo(function LiveLamps({ night, pools, blue }: { night: boolean; pools?: boolean; blue?: boolean }) {
  const [run, setRun] = useState<LampRun>(newRun), still = useReduceMotion(), eye = useEye();
  useEffect(() => watchLamps(setRun), []);
  // beside the way at this height, whatever bends it has taken since: worked out only when a lamp changes, or the view comes closer
  const lamps = useMemo(() => standClear(run.lamps, [recent(store.get().live.track, 6000), run.line ?? []], metresPerPx(eye.zoom - 0.5, run.at?.[1] ?? 0)), [run.lamps, eye.zoom]);
  // less movement: nothing comes on, they simply are
  const shown = useMemo(() => (still ? lamps.map((l) => (l.lit ? l : { ...l, lit: true })) : lamps), [lamps, still]);
  return <MapLamps id="rlt-lamps" lamps={shown} night={night} bearing={eye.bearing} pools={pools} blue={blue} />;
});

/** On your own map: lit where you have been, off on the streets close by where you haven't. Draws only itself, and only once the map is still. The names of streets are written over them: there are many, and a name can be read. */
export const RestingLamps = memo(function RestingLamps({ night, pools, blue }: { night: boolean; pools?: boolean; blue?: boolean }) {
  const [lamps, setLamps] = useState<RoadLamp[]>([]), eye = useEye();
  useEffect(() => watchResting(setLamps), []);
  return <MapLamps id="rlt-rest-lamps" lamps={lamps} night={night} bearing={eye.bearing} under={UNDER_NAMES} from={LAMPS_IN} far pools={pools} blue={blue} />;
});
