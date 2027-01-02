import { Camera, CameraRef, Layer, Map, Marker } from '@maplibre/maplibre-react-native';
import { Ionicons } from '@expo/vector-icons';
import React, { memo, useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
import { circle } from '../core/comeGetMe';
import { LonLat, haversine } from '../core/geo';
import type { Area } from '../core/somewhere';
import { viewOf } from '../core/tripStory';
import { useMapStyle } from '../services/mapStyle';
import { useMapVeil } from './MapVeil';
import { useTheme } from '../theme';
import { MapSource } from './MapSource';
import { MapCredit } from './Sky';
import { useReduceMotion } from './TripMap';
import { PlacePin } from './discover/parts';

const shape = (a: Area): GeoJSON.Feature => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [circle(a.center, a.km * 1000, 72)] } });
const NONE: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

/** One map to tap: where they start, where they finish, and the circle round the pin. With no pin, a thin dotted ring shows how far the time goes. */
export const AreaMap = memo(function AreaMap({ start, finish, area, reach, width, height, onTap }: {
  start: LonLat | null; finish: LonLat | null; area: Area | null; /** how far the time could go */ reach: Area | null; width: number; height: number; onTap: (at: LonLat) => void;
}) {
  const t = useTheme(), still = useReduceMotion(), cam = useRef<CameraRef>(null), { mapStyle, onDidFailLoadingMap, ink } = useMapStyle(true), veil = useMapVeil(ink.land, ink.night);
  const view = useMemo(() => {
    const ring = area ?? reach, pts: LonLat[] = ring ? circle(ring.center, ring.km * 1000, 24) : [];
    // where they start stays in sight, unless the area is a long way from it
    if (start && (!area || haversine(start, area.center) < Math.max(60, area.km * 4) * 1000)) pts.push(start);
    if (finish && !area) pts.push(finish);
    return pts.length ? viewOf(pts, { width, height }, 26, 12) : null;
  }, [start, finish, area, reach, width, height]);
  const first = useRef(view ?? { center: [134, -27] as LonLat, zoom: 2.6 });
  useEffect(() => { if (!view || view === first.current) return; if (still) cam.current?.jumpTo(view); else cam.current?.easeTo({ ...view, duration: 450, easing: 'ease' }); }, [view, still]);
  const ring = useMemo((): GeoJSON.FeatureCollection => (area ? { type: 'FeatureCollection', features: [shape(area)] } : NONE), [area]);
  const far = useMemo((): GeoJSON.FeatureCollection => (!area && reach ? { type: 'FeatureCollection', features: [shape(reach)] } : NONE), [area, reach]);
  const end = (id: string, at: LonLat, icon: 'navigate' | 'flag') => (
    <Marker id={id} lngLat={at} anchor="center"><View accessible accessibilityLabel={icon === 'flag' ? 'Your finish' : 'Your start'} style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: t.primary, borderWidth: 3, borderColor: '#FFFFFF' }}><Ionicons name={icon} size={14} color={t.primaryText} /></View></Marker>
  );
  return (
    <View style={{ width, height, backgroundColor: ink.land }} accessibilityLabel={area ? `Map with a circle ${Math.round(area.km)} kilometres out from your pin` : 'Map. Tap it to put a pin'}>
      <Map testID="find-map" style={{ flex: 1 }} mapStyle={mapStyle} onDidFailLoadingMap={onDidFailLoadingMap} onDidFinishLoadingMap={veil.came} logo={false} attribution={false} compass={false} scaleBar={false} touchRotate={false} touchPitch={false} onPress={(e) => onTap(e.nativeEvent.lngLat as LonLat)}>
        <Camera ref={cam} initialViewState={first.current} />
        <MapSource id="find-far" data={far}><Layer id="find-far-edge" type="line" paint={{ 'line-color': '#FFFFFF', 'line-opacity': 0.8, 'line-width': 2, 'line-dasharray': [2, 2] }} /></MapSource>
        <MapSource id="find-area" data={ring}>
          <Layer id="find-area-fill" type="fill" paint={{ 'fill-color': t.cta, 'fill-opacity': 0.16 }} />
          <Layer id="find-area-under" type="line" paint={{ 'line-color': ink.casing, 'line-width': 7, 'line-opacity': 0.5 }} />
          <Layer id="find-area-edge" type="line" paint={{ 'line-color': t.cta, 'line-width': 4 }} />
        </MapSource>
        {finish ? end('find-finish', finish, 'flag') : null}
        {start ? end('find-start', start, 'navigate') : null}
        {area ? <Marker id="find-pin" lngLat={area.center} anchor="bottom"><PlacePin size={44} color={t.cta} /></Marker> : null}
      </Map>{veil.over}
      <MapCredit bottom={4} />
    </View>
  );
});
