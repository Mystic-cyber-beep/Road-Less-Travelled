import { Camera, Layer, Map } from '@maplibre/maplibre-react-native';
import { MapSource } from './MapSource';
import React, { useMemo, useRef } from 'react';
import { View } from 'react-native';
import { PLACE_KINDS } from '../core/places';
import { Pin } from '../core/pins';
import { useMapStyle } from '../services/mapStyle';
import { radius, useTheme } from '../theme';
import { MapCredit } from './Sky';

/**
 * Every pin on the real map (worldwide basemap), fitted to where they are: Adelaide and Bali on
 * the same map if that's where your boards are. Press a pin to open it.
 */
export function PinsMap({ pins, width, height = Math.round(width * 1.05), onOpen }: { pins: Pin[]; width: number; height?: number; onOpen: (p: Pin) => void }) {
  // the map may keep an older press handler: always look at the latest pins
  const now = useRef({ pins, onOpen }); now.current = { pins, onOpen };
  const t = useTheme();
  const { mapStyle, onDidFailLoadingMap } = useMapStyle();
  const fc = useMemo((): GeoJSON.FeatureCollection => ({
    type: 'FeatureCollection',
    features: pins.map((p) => ({ type: 'Feature', properties: { id: p.id, color: p.place.kind in PLACE_KINDS ? PLACE_KINDS[p.place.kind as keyof typeof PLACE_KINDS].color : t.primary }, geometry: { type: 'Point', coordinates: p.place.lonlat } })),
  }), [pins]);
  const bounds = useMemo(() => {
    const xs = pins.map((p) => p.place.lonlat[0]), ys = pins.map((p) => p.place.lonlat[1]);
    const pad = 0.05;
    return [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad] as [number, number, number, number];
  }, [pins]);
  if (!pins.length) return null;
  return (
    <View style={{ width, height, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: t.cardAlt }} accessibilityLabel={`Map of your ${pins.length} pins`}>
      <Map style={{ flex: 1 }} mapStyle={mapStyle} onDidFailLoadingMap={onDidFailLoadingMap} logo={false} attribution={false} scaleBar={false} compass={false}>
        <Camera initialViewState={{ bounds, padding: { top: 40, bottom: 40, left: 40, right: 40 } }} />
        <MapSource id="rlt-pins" data={fc} cluster clusterRadius={36} clusterMaxZoom={11} hitbox={{ top: 12, bottom: 12, left: 12, right: 12 }}
          onPress={(e) => {
            const f: any = e.nativeEvent.features?.[0];
            if (!f || f.properties?.cluster) return;
            const p = now.current.pins.find((x) => x.id === f.properties?.id);
            if (p) now.current.onOpen(p);
          }}>
          <Layer id="rlt-pins-cluster" type="circle" filter={['has', 'point_count'] as any}
            paint={{ 'circle-color': t.primary, 'circle-radius': ['step', ['get', 'point_count'], 15, 10, 19, 30, 24] as any, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 }} />
          <Layer id="rlt-pins-count" type="symbol" filter={['has', 'point_count'] as any}
            layout={{ 'text-field': ['get', 'point_count_abbreviated'] as any, 'text-size': 13, 'text-font': ['Noto Sans Bold'] }} paint={{ 'text-color': t.primaryText }} />
          <Layer id="rlt-pins-dot" type="circle" filter={['!', ['has', 'point_count']] as any}
            paint={{ 'circle-color': ['get', 'color'] as any, 'circle-radius': 10, 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 }} />
        </MapSource>
      </Map><MapCredit left bottom={6} />
    </View>
  );
}
