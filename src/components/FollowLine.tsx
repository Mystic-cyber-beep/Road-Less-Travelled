import { Layer } from '@maplibre/maplibre-react-native';
import React, { useMemo } from 'react';
import { between } from '../core/followLine';
import { LonLat } from '../core/geo';
import { useFollowDrive } from '../services/followDrive';
import { UNDER_NAMES } from '../services/mapStyle';
import { MapSource } from './MapSource';

const NONE: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
const lines = (ls: LonLat[][], properties = {}): GeoJSON.Feature[] => ls.map((coordinates) => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates } }));
const ROUND = { 'line-cap': 'round', 'line-join': 'round' } as const;
/** White with a dark edge and arrows the way it goes: on the day map and the night one, like no road, and like nobody's own trail. */
export const GUIDE = { line: '#FFFFFF', edge: '#123A5E', back: '#FFFFFF' } as const;
const W = (a: number, b: number, c: number) => ['interpolate', ['linear'], ['zoom'], 8, a, 14, b, 18, c] as any;

/**
 * The drive being followed, on the main map and under their own trail, which draws over it as they go. All of this layer set is here; the map only
 * has a place for it. What is done is taken off, and off the line a dotted way points back to it. It never asks the map anything.
 */
export function FollowLine() {
  const f = useFollowDrive(), along = f ? Math.floor(f.is.along / 20) * 20 : 0, back = f?.view.back, here = f?.here;
  const ahead = useMemo((): GeoJSON.FeatureCollection => (f ? { type: 'FeatureCollection', features: lines(between(f.way, along, f.way.total)) } : NONE), [f?.way, along]);
  const to = useMemo((): GeoJSON.FeatureCollection => (here && back && back.away > 30 && back.away < 30_000 ? { type: 'FeatureCollection', features: lines([[here, back.at]]) } : NONE), [here, back]);
  const end = useMemo((): GeoJSON.FeatureCollection => (f ? { type: 'FeatureCollection', features: f.way.parts.map((p) => between(f.way, Math.max(p.from, p.to - 5), p.to)[0]?.at(-1)).filter((p): p is LonLat => !!p).map((coordinates, i, a) => ({ type: 'Feature', properties: { last: i === a.length - 1 ? 1 : 0 }, geometry: { type: 'Point', coordinates } })) } : NONE), [f?.way]);
  const on = { ...ROUND, visibility: f ? 'visible' : 'none' } as const; // a map pays for every layer it shows
  return (
    <>
      <MapSource id="rlt-follow" data={ahead}>
        <Layer id="rlt-follow-edge" beforeId={UNDER_NAMES} type="line" layout={on} paint={{ 'line-color': GUIDE.edge, 'line-opacity': 0.9, 'line-width': W(6, 15, 34) }} />
        <Layer id="rlt-follow-line" beforeId={UNDER_NAMES} type="line" layout={on} paint={{ 'line-color': GUIDE.line, 'line-width': W(3, 9.5, 25) }} />
        <Layer id="rlt-follow-way" beforeId={UNDER_NAMES} type="symbol" minzoom={10.5} layout={{ 'symbol-placement': 'line', 'symbol-spacing': 70, 'text-max-angle': 90, 'text-field': '>', 'text-font': ['Noto Sans Bold'], 'text-size': W(10, 15, 30), 'text-keep-upright': false, 'text-allow-overlap': true, 'text-ignore-placement': true, 'text-rotation-alignment': 'map', 'text-pitch-alignment': 'map', visibility: on.visibility } as any} paint={{ 'text-color': GUIDE.edge }} />
      </MapSource>
      <MapSource id="rlt-follow-back" data={to}>
        <Layer id="rlt-follow-back-edge" beforeId={UNDER_NAMES} type="line" layout={on} paint={{ 'line-color': GUIDE.edge, 'line-width': 8, 'line-dasharray': [0.01, 1.9] }} />
        <Layer id="rlt-follow-back-line" beforeId={UNDER_NAMES} type="line" layout={on} paint={{ 'line-color': GUIDE.back, 'line-width': 5, 'line-dasharray': [0.01, 3.04] }} />
      </MapSource>
      <MapSource id="rlt-follow-end" data={end}>
        <Layer id="rlt-follow-end-dot" beforeId={UNDER_NAMES} type="circle" layout={{ visibility: on.visibility }} filter={['==', ['get', 'last'], 1] as any} paint={{ 'circle-color': GUIDE.edge, 'circle-radius': 9, 'circle-stroke-color': GUIDE.line, 'circle-stroke-width': 4 }} />
      </MapSource>
    </>
  );
}
