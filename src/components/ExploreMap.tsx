import { Ionicons } from '@expo/vector-icons';
import { Camera, CameraRef, GeoJSONSource, Layer, Map, MapRef, Marker, OfflineManager, UserLocation } from '@maplibre/maplibre-react-native';
import React, { forwardRef, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { LonLat } from '../core/geo';
import { useExploredGeoJSON } from '../hooks/useExplored';
import { categoryOf } from '../services/discoveries';
import { onMapIdle } from '../services/roadPrefetch';
import { mapState, rememberView } from '../state/mapState';
import { useApp } from '../state/store';
import { MAP_STYLES, MAP_STYLE_FALLBACK, UNEXPLORED_GREEN, useTheme } from '../theme';

export interface MapPin { id: string; lonlat: LonLat; category: string; ring?: string; onPress?: () => void }

export interface ExploreMapHandle {
  flyTo(p: LonLat, zoom?: number): void;
  fitTo(points: LonLat[], padding?: { top: number; bottom: number; left: number; right: number }): void;
  zoom(): Promise<number>;
}

interface Props {
  pins?: MapPin[];
  highlight?: LonLat[][]; // suggestion / journey lines
  highlightColor?: string;
  route?: LonLat[] | null;
  altRoute?: LonLat[] | LonLat[][] | null; // dashed line(s)
  destination?: LonLat | null;
  track?: LonLat[] | null;
  follow?: boolean;
  onFollowChange?: (f: boolean) => void;
  onPress?: (p: LonLat) => void;
  onLongPress?: (p: LonLat) => void;
  showExplored?: boolean;
  interactive?: boolean;
  initial?: { center: LonLat; zoom: number };
  /** Download road data for the area in view once the map settles (main map only). */
  prefetchRoads?: boolean;
}

// Keep more of the basemap's vector tiles on the phone (MapLibre's default is 50 MB), so
// places you've looked at before draw instantly instead of downloading again.
let cacheConfigured = false;
function configureTileCache() {
  if (cacheConfigured) return;
  cacheConfigured = true;
  OfflineManager.setMaximumAmbientCacheSize(300 * 1024 * 1024).catch(() => {});
}

const emptyFC: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
const lines = (ls: LonLat[][]): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: ls.filter((l) => l.length >= 2).map((coordinates) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } })),
});

/**
 * The map: OpenFreeMap vector basemap, unexplored roads (green, from the basemap's own road
 * data), explored roads in each person's colour, plus routes, discoveries and live track.
 */
export const ExploreMap = forwardRef<ExploreMapHandle, Props>(function ExploreMap(p, ref) {
  const t = useTheme();
  configureTileCache();
  const mapRef = useRef<MapRef>(null);
  const camRef = useRef<CameraRef>(null);
  const showUnexplored = useApp((s) => s.showUnexplored);
  const explored = useExploredGeoJSON();
  const [styleFailed, setStyleFailed] = useState(false);
  const styleUrl = styleFailed ? (t.dark ? MAP_STYLE_FALLBACK : MAP_STYLES.light) : t.dark ? MAP_STYLES.dark : MAP_STYLES.light;

  useImperativeHandle(ref, () => ({
    flyTo: (c, zoom) => camRef.current?.flyTo({ center: c, zoom: zoom ?? 14, duration: 1200 }),
    fitTo: (pts, padding = { top: 160, bottom: 320, left: 50, right: 50 }) => {
      if (!pts.length) return;
      let w = 180, s = 90, e = -180, n = -90;
      for (const [x, y] of pts) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
      if (e - w < 0.002 && n - s < 0.002) return camRef.current?.flyTo({ center: [(w + e) / 2, (s + n) / 2], zoom: 15, duration: 1000 });
      camRef.current?.fitBounds([w, s, e, n], { padding, duration: 1000 });
    },
    zoom: async () => (await mapRef.current?.getZoom()) ?? mapState.zoom,
  }));

  const casing = t.dark ? '#0B0F0D' : '#FFFFFF';
  const routeFC = useMemo(() => (p.route ? lines([p.route]) : emptyFC), [p.route]);
  const altFC = useMemo(() => {
    const a = p.altRoute;
    if (!a || !a.length) return emptyFC;
    return Array.isArray(a[0][0]) ? lines(a as LonLat[][]) : lines([a as LonLat[]]);
  }, [p.altRoute]);
  const hlFC = useMemo(() => (p.highlight ? lines(p.highlight) : emptyFC), [p.highlight]);
  const trackFC = useMemo(() => (p.track && p.track.length > 1 ? lines([p.track]) : emptyFC), [p.track]);

  return (
    <Map
      ref={mapRef}
      style={{ flex: 1 }}
      mapStyle={styleUrl}
      logo={false}
      attribution
      attributionPosition={{ bottom: 8, left: 8 }}
      compass
      compassPosition={{ top: 130, right: 14 }}
      compassHiddenFacingNorth
      scaleBar={false}
      dragPan={p.interactive !== false}
      onDidFailLoadingMap={() => setStyleFailed(true)}
      onPress={(e) => p.onPress?.(e.nativeEvent.lngLat as LonLat)}
      onLongPress={(e) => p.onLongPress?.(e.nativeEvent.lngLat as LonLat)}
      onRegionWillChange={(e) => {
        if (e.nativeEvent.userInteraction && p.follow) p.onFollowChange?.(false);
      }}
      onRegionDidChange={(e) => {
        mapState.center = e.nativeEvent.center as LonLat;
        mapState.zoom = e.nativeEvent.zoom;
        mapState.bounds = e.nativeEvent.bounds as [number, number, number, number];
        rememberView();
        if (p.prefetchRoads !== false) onMapIdle(mapState.center, mapState.zoom, mapState.bounds);
      }}
    >
      <Camera
        ref={camRef}
        initialViewState={{ center: p.initial?.center ?? mapState.center, zoom: p.initial?.zoom ?? mapState.zoom }}
        trackUserLocation={p.follow ? 'course' : undefined}
        onTrackUserLocationChange={(e) => {
          if (!e.nativeEvent.trackUserLocation && p.follow) p.onFollowChange?.(false);
        }}
      />

      {showUnexplored && p.showExplored !== false ? (
        <Layer
          id="rlt-unexplored"
          type="line"
          source="openmaptiles"
          source-layer="transportation"
          minzoom={9}
          filter={['all', ['==', ['geometry-type'], 'LineString'], ['match', ['get', 'class'], ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'track'], true, false]] as any}
          layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{
            'line-color': UNEXPLORED_GREEN,
            'line-opacity': t.dark ? 0.45 : 0.5,
            'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.6, 12, 1.6, 15, 3.5, 18, 7] as any,
          }}
        />
      ) : null}

      <GeoJSONSource id="rlt-explored" data={p.showExplored === false ? emptyFC : (explored as any)} tolerance={0.3}>
        <Layer
          id="rlt-explored-casing"
          type="line"
          layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{
            'line-color': casing,
            'line-opacity': 0.9,
            'line-width': ['interpolate', ['linear'], ['zoom'], 6, 2.2, 10, 3.5, 14, 7, 18, 14] as any,
          }}
        />
        <Layer
          id="rlt-explored-line"
          type="line"
          layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{
            'line-color': ['get', 'color'] as any,
            'line-width': ['interpolate', ['linear'], ['zoom'], 6, 1.4, 10, 2.4, 14, 4.5, 18, 9] as any,
            'line-offset': ['interpolate', ['linear'], ['zoom'], 6, ['*', ['get', 'slot'], 1.2], 10, ['*', ['get', 'slot'], 2.2], 14, ['*', ['get', 'slot'], 4.2], 18, ['*', ['get', 'slot'], 8.5]] as any,
          }}
        />
      </GeoJSONSource>

      <GeoJSONSource id="rlt-alt-route" data={altFC}>
        <Layer id="rlt-alt-route-line" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{ 'line-color': t.muted, 'line-width': 4, 'line-opacity': 0.7, 'line-dasharray': [1.5, 1.5] }} />
      </GeoJSONSource>
      <GeoJSONSource id="rlt-route" data={routeFC}>
        <Layer id="rlt-route-casing" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': casing, 'line-width': 9 }} />
        <Layer id="rlt-route-line" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': t.accent, 'line-width': 5.5 }} />
      </GeoJSONSource>
      <GeoJSONSource id="rlt-highlight" data={hlFC}>
        <Layer id="rlt-highlight-glow" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{ 'line-color': p.highlightColor ?? t.accent, 'line-width': 14, 'line-opacity': 0.25, 'line-blur': 4 }} />
        <Layer id="rlt-highlight-line" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{ 'line-color': p.highlightColor ?? t.accent, 'line-width': 5 }} />
      </GeoJSONSource>
      <GeoJSONSource id="rlt-track" data={trackFC}>
        <Layer id="rlt-track-line" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{ 'line-color': t.record, 'line-width': 3, 'line-opacity': 0.8, 'line-dasharray': [2, 1.2] }} />
      </GeoJSONSource>

      {(p.pins ?? []).map((pin) => {
        const c = categoryOf(pin.category);
        return (
          <Marker key={pin.id} id={pin.id} lngLat={pin.lonlat} anchor="bottom" onPress={pin.onPress}>
            <View style={{ alignItems: 'center' }}>
              <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: c.color, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: pin.ring ?? '#fff' }}>
                <Ionicons name={c.icon as any} size={17} color="#fff" />
              </View>
              <View style={{ width: 0, height: 0, borderLeftWidth: 6, borderRightWidth: 6, borderTopWidth: 8, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: pin.ring ?? '#fff', marginTop: -1 }} />
            </View>
          </Marker>
        );
      })}

      {p.destination ? (
        <Marker id="rlt-destination" lngLat={p.destination} anchor="bottom">
          <Ionicons name="location" size={44} color={t.accent} />
        </Marker>
      ) : null}

      <UserLocation heading accuracy={false} />
    </Map>
  );
});
