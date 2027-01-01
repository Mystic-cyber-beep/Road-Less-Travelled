import { Ionicons } from '@expo/vector-icons';
import { Camera, Layer, Map, Marker } from '@maplibre/maplibre-react-native';
import React, { memo, useMemo, useRef } from 'react';
import { View } from 'react-native';
import type { LonLat } from '../core/geo';
import { viewOf } from '../core/tripStory';
import { useMapStyle } from '../services/mapStyle';
import { GUIDE } from './FollowLine';
import { MapSource } from './MapSource';
import { MapCredit } from './Sky';

/** A shared drive on a map to look round on: the same white line as when it is followed, with arrows the way it goes, where it begins and where it ends. */
export const DriveMap = memo(function DriveMap({ parts, width, height, label }: { parts: LonLat[][]; width: number; height: number; label: string }) {
  const { mapStyle, onDidFailLoadingMap, ink } = useMapStyle('sun'), flat = useMemo(() => parts.flat(), [parts]);
  const first = useRef(viewOf(flat, { width, height }, 34, 15) ?? { center: flat[0], zoom: 10 });
  const data = useMemo((): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: parts.map((coordinates) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } })) }), [parts]);
  const a = flat[0], b = flat[flat.length - 1], dot = (id: string, at: LonLat, icon: 'flag' | 'play') => (
    <Marker id={id} lngLat={at} anchor="center"><View style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: GUIDE.edge, borderWidth: 3, borderColor: '#FFFFFF' }}><Ionicons name={icon} size={13} color="#FFFFFF" /></View></Marker>
  );
  return (
    <View accessible accessibilityLabel={label} style={{ width, height, backgroundColor: ink.land }}>
      <Map testID="drive-map" style={{ flex: 1 }} mapStyle={mapStyle} onDidFailLoadingMap={onDidFailLoadingMap} logo={false} attribution={false} compass={false} scaleBar={false} touchRotate={false} touchPitch={false}>
        <Camera initialViewState={first.current} />
        <MapSource id="drive" data={data}>
          <Layer id="drive-edge" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': GUIDE.edge, 'line-width': 9 }} />
          <Layer id="drive-line" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': GUIDE.line, 'line-width': 5 }} />
          <Layer id="drive-way" type="symbol" layout={{ 'symbol-placement': 'line', 'symbol-spacing': 60, 'text-max-angle': 90, 'text-field': '>', 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-keep-upright': false, 'text-allow-overlap': true, 'text-ignore-placement': true } as any} paint={{ 'text-color': GUIDE.edge }} />
        </MapSource>
        {dot('drive-end', b, 'flag')}{dot('drive-start', a, 'play')}
      </Map>
      <MapCredit bottom={4} />
    </View>
  );
});
