import { WALK_COLOR } from '../core/walk';
import { Ionicons } from '@expo/vector-icons';
import { Camera, CameraRef, Layer, Map, MapRef, Marker, OfflineManager } from '@maplibre/maplibre-react-native';
import { MapSource } from './MapSource';
import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { LonLat } from '../core/geo';
import { PLACE_KINDS, Place, placeLabel } from '../core/places';
import { LiveMember, LiveSession } from '../core/live';
import { MarkerImages, MeMarker, PeopleLayers } from './MapPeople';
import { useExploredGeoJSON, useWalksGeoJSON } from '../hooks/useExplored';
import { categoryOf } from '../services/discoveries';
import { onMapIdle } from '../services/roadPrefetch';
import { usePoster } from '../services/posterMap';
import { mapState, rememberView, setEye } from '../state/mapState';
import { useApp } from '../state/store';
import { useReduceMotion } from './TripMap';
import { MAP_STYLES, MAP_STYLE_FALLBACK, UNEXPLORED_GREEN, WANDER_AMBER, useTheme } from '../theme';

export interface MapPin { id: string; lonlat: LonLat; category: string; ring?: string; onPress?: () => void }

export interface ExploreMapHandle {
  flyTo(p: LonLat, zoom?: number): void;
  fitTo(points: LonLat[], padding?: { top: number; bottom: number; left: number; right: number }): void;
  zoom(): Promise<number>;
}

interface Props {
  /** space kept clear at the bottom (the floating tab bar), so the map credit stays visible */
  bottomInset?: number;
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
  /** Only the routes recorded in a chosen day or period (replaces the lifetime roads while set). */
  rangeLines?: GeoJSON.FeatureCollection | null;
  /** Zoomed out (below 8): real coverage regions and your pin areas; tap to fly there. */
  world?: GeoJSON.FeatureCollection | null;
  onWorldPress?: (bbox: [number, number, number, number]) => void;
  interactive?: boolean;
  initial?: { center: LonLat; zoom: number };
  /** Download road data for the area in view once the map settles (main map only). */
  prefetchRoads?: boolean;
  /** Wander mode: unfamiliar roads stand out in warm amber at junction-level zoom. */
  wander?: boolean;
  /** Places worth exploring, drawn as clustered category pins. */
  places?: Place[];
  onPlacePress?: (p: Place) => void;
  /** People sharing with you right now (live sharing). */
  people?: { sessions: LiveSession[]; now: number; onPress?: (s: LiveSession, m: LiveMember) => void } | null;
  /** Called when the map settles after moving: [west, south, east, north] and zoom. */
  onRegionIdle?: (bounds: [number, number, number, number], zoom: number) => void;
}

// Keep more of the basemap's vector tiles on the phone (MapLibre's default is 50 MB), so
// places you've looked at before draw instantly instead of downloading again.
let cacheConfigured = false;
function configureTileCache() {
  if (cacheConfigured) return;
  cacheConfigured = true;
  OfflineManager.setMaximumAmbientCacheSize(300 * 1024 * 1024).catch(() => {});
}

/** How far the main map leans back on a poster map, in degrees: enough to feel like looking out over it, not enough to lose the names. */
const POSTER_LEAN = 35;
const NOBODY: LiveSession[] = [];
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
  const walks = useWalksGeoJSON();
  const [styleFailed, setStyleFailed] = useState(false);
  const poster = usePoster(), ink = poster?.ink, still = useReduceMotion();
  // the main map leans back a little on a poster map; flat for anyone who asked for less movement
  const lean = poster && !still && p.prefetchRoads !== false && p.interactive !== false ? POSTER_LEAN : 0, leant = useRef(lean);
  useEffect(() => { if (leant.current === lean) return; leant.current = lean; camRef.current?.easeTo({ center: mapState.center, zoom: mapState.zoom, pitch: lean, duration: 600 }); }, [lean]);
  const styleUrl = poster ? poster.mapStyle : styleFailed ? (t.dark ? MAP_STYLE_FALLBACK : MAP_STYLES.light) : t.dark ? MAP_STYLES.dark : MAP_STYLES.light;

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

  const casing = ink?.casing ?? (t.dark ? '#0B0F0D' : '#FFFFFF');
  const routeFC = useMemo(() => (p.route ? lines([p.route]) : emptyFC), [p.route]);
  const altFC = useMemo(() => {
    const a = p.altRoute;
    if (!a || !a.length) return emptyFC;
    return Array.isArray(a[0][0]) ? lines(a as LonLat[][]) : lines([a as LonLat[]]);
  }, [p.altRoute]);
  const hlFC = useMemo(() => (p.highlight ? lines(p.highlight) : emptyFC), [p.highlight]);
  const trackFC = useMemo(() => (p.track && p.track.length > 1 ? lines([p.track]) : emptyFC), [p.track]);
  const placeById = useMemo(() => new globalThis.Map((p.places ?? []).map((x) => [x.id, x])), [p.places]);
  const placesFC = useMemo((): GeoJSON.FeatureCollection => ({
    type: 'FeatureCollection',
    features: (p.places ?? []).map((x) => ({
      type: 'Feature', id: x.id,
      properties: { id: x.id, color: PLACE_KINDS[x.kind].color, label: placeLabel(x), named: x.name ? 1 : 0 },
      geometry: { type: 'Point', coordinates: x.lonlat },
    })),
  }), [p.places]);
  const showRoadsToExplore = (showUnexplored || !!p.wander) && p.showExplored !== false;
  const placeHalo = ink?.halo ?? (t.dark ? '#1B2620' : '#FBF7EE');

  return (
    <Map
      ref={mapRef}
      style={{ flex: 1 }}
      mapStyle={styleUrl}
      logo={false}
      attribution
      attributionPosition={{ bottom: (p.bottomInset ?? 0) + 8, left: 8 }}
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
        setEye(mapState.zoom, e.nativeEvent.bearing);
        rememberView();
        if (p.prefetchRoads !== false) onMapIdle(mapState.center, mapState.zoom, mapState.bounds);
        p.onRegionIdle?.(mapState.bounds, mapState.zoom);
      }}
    >
      <Camera
        ref={camRef}
        initialViewState={{ center: p.initial?.center ?? mapState.center, zoom: p.initial?.zoom ?? mapState.zoom, ...(lean ? { pitch: lean } : {}) }}
        trackUserLocation={p.follow ? 'course' : undefined}
        onTrackUserLocationChange={(e) => {
          if (!e.nativeEvent.trackUserLocation && p.follow) p.onFollowChange?.(false);
        }}
      />

      {/* Always mounted, shown or hidden by visibility: a layer added later (e.g. on turning Wander
          on) would be drawn on top of your explored roads, covering them in amber */}
      {(
        <Layer
          id="rlt-unexplored-glow"
          type="line"
          source="openmaptiles"
          source-layer="transportation"
          minzoom={11}
          filter={['all', ['==', ['geometry-type'], 'LineString'], ['match', ['get', 'class'], ['primary', 'secondary', 'tertiary'], true, false]] as any}
          layout={{ 'line-cap': 'round', 'line-join': 'round', visibility: showRoadsToExplore && p.wander ? 'visible' : 'none' }}
          paint={{
            // a soft halo on the bigger unfamiliar roads only, so dense suburbs stay readable
            'line-color': WANDER_AMBER,
            'line-opacity': t.dark ? 0.18 : 0.14,
            'line-blur': 3,
            'line-width': ['interpolate', ['linear'], ['zoom'], 11, 3, 14, 7, 17, 12] as any,
          }}
        />
      )}
      {(
        <Layer
          id="rlt-unexplored"
          type="line"
          source="openmaptiles"
          source-layer="transportation"
          // Wander's amber starts at suburb level: zoomed out it crowded the explored roads
          minzoom={p.wander ? 11.5 : 9}
          filter={['all', ['==', ['geometry-type'], 'LineString'], ['match', ['get', 'class'], ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'track'], true, false]] as any}
          layout={{ 'line-cap': 'round', 'line-join': 'round', visibility: showRoadsToExplore ? 'visible' : 'none' }}
          paint={{
            'line-color': p.wander ? WANDER_AMBER : ink?.toExplore ?? UNEXPLORED_GREEN,
            // Wander: main roads stand out, side streets are a quieter amber so junctions stay readable
            'line-opacity': (p.wander
              ? ['match', ['get', 'class'], ['minor', 'track'], t.dark ? 0.6 : 0.55, t.dark ? 0.85 : 0.8]
              : t.dark ? 0.45 : 0.5) as any,
            'line-width': (p.wander
              ? ['interpolate', ['linear'], ['zoom'],
                9, 0.6,
                12, ['match', ['get', 'class'], ['minor', 'track'], 1.0, 2.0],
                15, ['match', ['get', 'class'], ['minor', 'track'], 2.0, 3.6],
                18, ['match', ['get', 'class'], ['minor', 'track'], 4.0, 7]]
              : ['interpolate', ['linear'], ['zoom'], 9, 0.6, 12, 1.6, 15, 3.5, 18, 7]) as any,
          }}
        />
      )}

      <MapSource id="rlt-walks" data={p.showExplored === false ? emptyFC : walks} tolerance={0.5}>
        <Layer id="rlt-walks-casing" type="line" minzoom={11} layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{ 'line-color': casing, 'line-opacity': 0.9, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 3, 15, 6, 18, 9] as any }} />
        <Layer id="rlt-walks-line" type="line" minzoom={11} layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{ 'line-color': WALK_COLOR, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.6, 15, 3.4, 18, 5.5] as any, 'line-dasharray': [1.2, 1.4] }} />
      </MapSource>

      <MapSource id="rlt-explored" data={p.showExplored === false ? emptyFC : explored} tolerance={0.3}>
        <Layer
          id="rlt-explored-casing"
          type="line"
          layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{
            // in Wander: the map's own land colour, so the amber beside your road simply disappears
            'line-color': p.wander ? ink?.land ?? (t.dark ? '#1C211E' : '#F3EFE7') : casing,
            'line-opacity': 0.95,
            // your own roads are the strongest thing on the map. In Wander the edge is wider, so the
            // other half of a divided road (mapped as two lines) doesn't show amber beside your road
            'line-width': (p.wander
              ? ['interpolate', ['linear'], ['zoom'], 6, 2.6, 10, 5, 12, 11, 14, 17, 18, 30]
              : ['interpolate', ['linear'], ['zoom'], 6, 2.6, 10, 4.2, 14, 8.5, 18, 16]) as any,
          }}
        />
        <Layer
          id="rlt-explored-line"
          type="line"
          layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{
            'line-color': ink?.road ?? (['get', 'color'] as any),
            'line-width': ['interpolate', ['linear'], ['zoom'], 6, 1.6, 10, 2.8, 14, 5.5, 18, 10.5] as any,
            'line-offset': ['interpolate', ['linear'], ['zoom'], 6, ['*', ['get', 'slot'], 1.2], 10, ['*', ['get', 'slot'], 2.2], 14, ['*', ['get', 'slot'], 4.2], 18, ['*', ['get', 'slot'], 8.5]] as any,
          }}
        />
      </MapSource>

      <MapSource id="rlt-range" data={p.rangeLines ?? emptyFC} tolerance={0.4}>
        <Layer id="rlt-range-casing" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{ 'line-color': casing, 'line-opacity': 0.95, 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 3, 10, 5, 14, 9, 18, 16] as any }} />
        <Layer id="rlt-range-drive" type="line" filter={['==', ['get', 'walk'], 0] as any} layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{ 'line-color': ink?.road ?? (['get', 'color'] as any), 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 2, 10, 3.2, 14, 6, 18, 11] as any }} />
        <Layer id="rlt-range-walk" type="line" filter={['==', ['get', 'walk'], 1] as any} layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{ 'line-color': ink?.road ?? (['get', 'color'] as any), 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 1.8, 14, 4, 18, 6] as any, 'line-dasharray': [1.2, 1.4] }} />
      </MapSource>

      <MapSource id="rlt-alt-route" data={altFC}>
        <Layer id="rlt-alt-route-line" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{ 'line-color': ink?.quiet ?? t.muted, 'line-width': 4, 'line-opacity': 0.7, 'line-dasharray': [1.5, 1.5] }} />
      </MapSource>
      <MapSource id="rlt-route" data={routeFC}>
        <Layer id="rlt-route-casing" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': casing, 'line-width': 9 }} />
        <Layer id="rlt-route-line" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': t.accent, 'line-width': 5.5 }} />
      </MapSource>
      <MapSource id="rlt-highlight" data={hlFC}>
        <Layer id="rlt-highlight-glow" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{ 'line-color': p.highlightColor ?? t.accent, 'line-width': 14, 'line-opacity': 0.25, 'line-blur': 4 }} />
        <Layer id="rlt-highlight-line" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{ 'line-color': p.highlightColor ?? t.accent, 'line-width': 5 }} />
      </MapSource>
      <MapSource id="rlt-track" data={trackFC}>
        <Layer id="rlt-track-line" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{ 'line-color': t.record, 'line-width': 3, 'line-opacity': 0.8, 'line-dasharray': [2, 1.2] }} />
      </MapSource>

      <MapSource id="rlt-world" data={p.world ?? emptyFC} hitbox={{ top: 16, bottom: 16, left: 16, right: 16 }}
        onPress={(e) => {
          const f: any = e.nativeEvent.features?.[0];
          const b = String(f?.properties?.bbox ?? '').split(',').map(Number);
          if (b.length === 4 && b.every(Number.isFinite)) p.onWorldPress?.(b as [number, number, number, number]);
        }}>
        <Layer id="rlt-world-region" type="circle" maxzoom={8} filter={['==', ['get', 'kind'], 'region'] as any}
          paint={{ 'circle-color': t.primary, 'circle-opacity': 0.9, 'circle-radius': ['interpolate', ['linear'], ['get', 'n'], 0, 9, 40, 16, 120, 22] as any, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 }} />
        <Layer id="rlt-world-pins" type="circle" maxzoom={8} filter={['==', ['get', 'kind'], 'pins'] as any}
          paint={{ 'circle-color': t.cta, 'circle-radius': 11, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2, 'circle-translate': [14, -14] }} />
        <Layer id="rlt-world-label" type="symbol" minzoom={3.5} maxzoom={8}
          layout={{ 'text-field': ['get', 'label'] as any, 'text-size': 11.5, 'text-font': ['Noto Sans Bold'], 'text-offset': [0, 1.6], 'text-anchor': 'top', 'text-max-width': 12, 'text-optional': true }}
          paint={{ 'text-color': ink?.label ?? t.text, 'text-halo-color': placeHalo, 'text-halo-width': 1.6 }} />
      </MapSource>

      <MapSource
        id="rlt-places"
        data={placesFC}
        cluster
        clusterRadius={44}
        clusterMaxZoom={12}
        hitbox={{ top: 12, bottom: 12, left: 12, right: 12 }}
        onPress={(e) => {
          const f = e.nativeEvent.features?.[0];
          if (!f) return;
          const props: any = f.properties ?? {};
          if (props.cluster) {
            const c = (f.geometry as GeoJSON.Point).coordinates as LonLat;
            mapRef.current?.getZoom().then((z) => camRef.current?.flyTo({ center: c, zoom: Math.min(15, z + 2), duration: 700 }));
            return;
          }
          const place = placeById.get(props.id);
          if (place) p.onPlacePress?.(place);
        }}
      >
        <Layer id="rlt-places-cluster" type="circle" filter={['has', 'point_count'] as any}
          paint={{
            'circle-color': t.primary,
            'circle-opacity': 0.92,
            'circle-stroke-color': placeHalo,
            'circle-stroke-width': 2.5,
            'circle-radius': ['step', ['get', 'point_count'], 13, 10, 16, 40, 20] as any,
          }} />
        <Layer id="rlt-places-cluster-count" type="symbol" filter={['has', 'point_count'] as any}
          layout={{ 'text-field': ['get', 'point_count_abbreviated'] as any, 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-allow-overlap': true }}
          paint={{ 'text-color': t.primaryText }} />
        <Layer id="rlt-places-halo" type="circle" filter={['!', ['has', 'point_count']] as any}
          paint={{
            'circle-color': placeHalo, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 8, 14, 14, 17, 17] as any,
            'circle-stroke-color': t.dark ? '#000' : '#3B3326', 'circle-stroke-opacity': 0.18, 'circle-stroke-width': 1,
          }} />
        <Layer id="rlt-places-dot" type="circle" filter={['!', ['has', 'point_count']] as any}
          paint={{ 'circle-color': ['get', 'color'] as any, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 5.5, 14, 10.5, 17, 13] as any }} />
        <Layer id="rlt-places-core" type="circle" filter={['!', ['has', 'point_count']] as any}
          paint={{ 'circle-color': placeHalo, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 1.5, 14, 3.5, 17, 4.5] as any }} />
        <Layer id="rlt-places-label" type="symbol" minzoom={12.5} filter={['all', ['!', ['has', 'point_count']], ['==', ['get', 'named'], 1]] as any}
          layout={{
            'text-field': ['get', 'label'] as any, 'text-font': ['Noto Sans Regular'], 'text-size': 11.5,
            'text-anchor': 'top', 'text-offset': [0, 1.1], 'text-max-width': 9, 'text-optional': true,
          }}
          paint={{ 'text-color': ink?.label ?? (t.dark ? '#E9E2D0' : '#3B3326'), 'text-halo-color': placeHalo, 'text-halo-width': 1.6 }} />
      </MapSource>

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

      <MarkerImages sessions={p.people?.sessions ?? NOBODY} />
      <PeopleLayers sessions={p.people?.sessions ?? NOBODY} now={p.people?.now ?? 0} onPress={p.people?.onPress} />
      <MeMarker />
    </Map>
  );
});
