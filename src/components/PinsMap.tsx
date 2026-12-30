import { Camera, Layer, Map } from '@maplibre/maplibre-react-native';
import { MapSource } from './MapSource';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { PLACE_KINDS } from '../core/places';
import { Pin } from '../core/pins';
import { usePins } from '../services/pins';
import { useMapStyle } from '../services/mapStyle';
import { radius, useTheme } from '../theme';
import { T } from './ui';

/**
 * Every pin on the real map (worldwide basemap), fitted to where they are: Adelaide and Bali on
 * the same map if that's where your boards are. Tap a pin to see it and open its board.
 */
export function PinsMap({ pins, width }: { pins: Pin[]; width: number }) {
  const t = useTheme();
  const s = usePins();
  const { mapStyle, onDidFailLoadingMap } = useMapStyle();
  const [sel, setSel] = useState<Pin | null>(null);
  const fc = useMemo((): GeoJSON.FeatureCollection => ({
    type: 'FeatureCollection',
    features: pins.map((p) => ({ type: 'Feature', properties: { id: p.id, color: p.place.kind in PLACE_KINDS ? PLACE_KINDS[p.place.kind as keyof typeof PLACE_KINDS].color : t.primary }, geometry: { type: 'Point', coordinates: p.place.lonlat } })),
  }), [pins]);
  const bounds = useMemo(() => {
    const xs = pins.map((p) => p.place.lonlat[0]), ys = pins.map((p) => p.place.lonlat[1]);
    const pad = 0.05;
    return [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad] as [number, number, number, number];
  }, [pins]);
  const boardOf = (pin: Pin) => s.entries.find((e) => e.pinId === pin.id)?.boardId;
  if (!pins.length) return null;
  return (
    <View style={{ width, height: Math.round(width * 1.05), borderRadius: radius.lg, overflow: 'hidden', backgroundColor: t.cardAlt }} accessibilityLabel={`Map of your ${pins.length} pins`}>
      <Map style={{ flex: 1 }} mapStyle={mapStyle} onDidFailLoadingMap={onDidFailLoadingMap} logo={false} attribution attributionPosition={{ bottom: 6, left: 6 }} scaleBar={false} compass={false}
        onPress={() => setSel(null)}>
        <Camera initialViewState={{ bounds, padding: { top: 40, bottom: 40, left: 40, right: 40 } }} />
        <MapSource id="rlt-pins" data={fc} cluster clusterRadius={36} clusterMaxZoom={11} hitbox={{ top: 12, bottom: 12, left: 12, right: 12 }}
          onPress={(e) => {
            const f: any = e.nativeEvent.features?.[0];
            if (!f || f.properties?.cluster) return;
            setSel(pins.find((p) => p.id === f.properties?.id) ?? null);
          }}>
          <Layer id="rlt-pins-cluster" type="circle" filter={['has', 'point_count'] as any}
            paint={{ 'circle-color': t.primary, 'circle-radius': ['step', ['get', 'point_count'], 15, 10, 19, 30, 24] as any, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 }} />
          <Layer id="rlt-pins-count" type="symbol" filter={['has', 'point_count'] as any}
            layout={{ 'text-field': ['get', 'point_count_abbreviated'] as any, 'text-size': 13, 'text-font': ['Noto Sans Bold'] }} paint={{ 'text-color': t.primaryText }} />
          <Layer id="rlt-pins-dot" type="circle" filter={['!', ['has', 'point_count']] as any}
            paint={{ 'circle-color': ['get', 'color'] as any, 'circle-radius': 8, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.5 }} />
        </MapSource>
      </Map>
      {sel ? (
        <Pressable onPress={() => { const b = boardOf(sel); if (b) router.push(`/pins/${b}`); }} accessibilityRole="button" accessibilityLabel={`${sel.place.name}. Open its board`}
          style={{ position: 'absolute', left: 10, right: 10, bottom: 10, backgroundColor: t.overlay, borderRadius: radius.md, padding: 12, borderWidth: 1, borderColor: t.border }}>
          <T style={{ fontWeight: '800' }} numberOfLines={1}>{sel.place.name}</T>
          <T variant="small" color={t.primary}>{`Open ${s.boards.find((b) => b.id === boardOf(sel))?.name ?? 'its board'}`}</T>
        </Pressable>
      ) : null}
    </View>
  );
}
