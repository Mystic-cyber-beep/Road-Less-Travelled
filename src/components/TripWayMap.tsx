import { Layer, Marker } from '@maplibre/maplibre-react-native';
import React, { useMemo } from 'react';
import { View } from 'react-native';
import type { TripDay } from '../core/bigTrip';
import { GOLD } from '../core/litMap';
import { UNDER_PLACES } from '../services/mapStyle';
import type { Leg, Way } from '../services/trips';
import { DriveMap } from './DriveMap';
import { MapSource } from './MapSource';
import { T } from './ui';

const ROUND = { 'line-cap': 'round', 'line-join': 'round' } as const;
/**
 * The whole way of a trip, on the same map as a drive (DriveMap): the days by their numbers, and the roads between them golden but not
 * lit, because nobody has been there yet. Where the road isn't known it is dots, never a made-up road.
 */
export function TripWayMap({ days, legs, way, width, height, quiet }: { days: Pick<TripDay, 'pins'>[]; legs: Leg[]; way: Way; width: number; height: number; /** a picture of it, on a page that scrolls */ quiet?: boolean }) {
  const view = useMemo(() => legs.flat(), [legs]), parts = useMemo(() => way.lines.flatMap((l) => (l && l.length > 1 ? [l] : [])), [way.lines]);
  const dots = useMemo((): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: legs.flatMap((l, i) => (way.lines[i] ? [] : [{ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: l } }])) }), [legs, way.lines]);
  if (!view.length) return null;
  return (
    <DriveMap key={`${width}|${view.join()}`} plan still={quiet} parts={parts} view={view} width={width} height={height} label="Map of the whole way">
      <MapSource id="trip-dots" data={dots}>
        <Layer id="trip-dots-edge" beforeId={UNDER_PLACES} type="line" layout={ROUND} paint={{ 'line-color': GOLD.edge, 'line-width': 7, 'line-dasharray': [0.01, 1.9] }} />
        <Layer id="trip-dots-line" beforeId={UNDER_PLACES} type="line" layout={ROUND} paint={{ 'line-color': GOLD.road, 'line-width': 4.4, 'line-dasharray': [0.01, 3.02] }} />
      </MapSource>
      {days.map((d, i) => { const p = d.pins[d.pins.length - 1]; return p ? <Marker key={`trip-day-${i + 1}`} id={`trip-day-${i + 1}`} lngLat={p.place.lonlat} anchor="center"><View pointerEvents="none"><DayDot n={i + 1} /></View></Marker> : null; })}
    </DriveMap>
  );
}
export function DayDot({ n }: { n: number }) {
  return <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: '#FFFDF8', borderWidth: 3, borderColor: '#0A7480', alignItems: 'center', justifyContent: 'center' }}><T cap={1.1} color="#0C2B31" style={{ fontSize: 14, lineHeight: 18, fontWeight: '800' }}>{String(n)}</T></View>;
}
