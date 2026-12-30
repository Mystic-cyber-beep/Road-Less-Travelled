import { Camera, CameraRef, Layer, Map, Marker } from '@maplibre/maplibre-react-native';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, LayoutChangeEvent, View } from 'react-native';
import { circle } from '../core/comeGetMe';
import { LonLat, haversine } from '../core/geo';
import { centreFor, viewOf } from '../core/tripStory';
import { useMapStyle } from '../services/mapStyle';
import { useTheme } from '../theme';
import { MapCredit } from './Sky';
import { MarkerBadge } from './LiveParts';
import { MapSource } from './MapSource';
import { useReduceMotion } from './TripMap';
import { T } from './ui';

const TALL = 64; // the person stands this much above their spot, in points
export interface Standing { p: LonLat; acc: number | null; color: string; marker: string; label: string; old: boolean }
export interface Coming { p: LonLat; color: string; marker: string; label: string; old: boolean }

/**
 * Come and get me, seen from above: the person standing at their spot, a circle for how exact that is, and
 * the car on its way. It frames both by itself and comes in to walking scale as they get close. The circle is
 * always drawn, so the little person is never mistaken for an exact point.
 */
export function ComeMap({ spot, car, top, bottom, onMove }: { spot: Standing; car: Coming | null; /** what covers the map, in points */ top: number; bottom: number; onMove?: (byHand: boolean) => void }) {
  const t = useTheme(), still = useReduceMotion(), cam = useRef<CameraRef>(null);
  const { mapStyle, onDidFailLoadingMap, ink } = useMapStyle();
  const [size, setSize] = useState({ width: 0, height: 0 }), [hand, setHand] = useState(false);
  const r = Math.max(5, spot.acc ?? 60), apart = car ? haversine(spot.p, car.p) : null;
  const view = useMemo(() => {
    if (!size.width) return null;
    const box = { width: size.width, height: Math.max(160, size.height - top - bottom - TALL) };
    // the circle always fits; closer than 200 m it is walking scale
    const pts = [...circle(spot.p, r * 1.3, 8), ...(car ? [car.p] : [])];
    const v = viewOf(pts, box, 58, 18.4);
    return v && { center: centreFor(v.center, v.zoom, (bottom - top - TALL) / 2), zoom: v.zoom };
  }, [size, top, bottom, spot.p[0], spot.p[1], Math.round(r / 3), car?.p[0], car?.p[1]]);
  const first = useRef<typeof view>(null);
  if (!first.current && view) first.current = view;
  useEffect(() => {
    if (!view || view === first.current || hand) return;
    if (still) cam.current?.jumpTo(view); else cam.current?.easeTo({ ...view, duration: 900, easing: 'ease' });
  }, [view, still, hand]);
  useEffect(() => { if (!hand) return; const id = setTimeout(() => setHand(false), 12_000); return () => clearTimeout(id); }, [hand]); // looked around: then back to the two of you
  const ring = useMemo((): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [circle(spot.p, r)] } }] }), [spot.p[0], spot.p[1], r]);
  const link = useMemo((): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: car ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [car.p, spot.p] } }] : [] }), [spot.p[0], spot.p[1], car?.p[0], car?.p[1]]);
  return (
    <View style={{ flex: 1, backgroundColor: t.cardAlt }} onLayout={(e: LayoutChangeEvent) => { const { width, height } = e.nativeEvent.layout; if (width !== size.width || height !== size.height) setSize({ width, height }); }}
      accessible accessibilityRole="image" accessibilityLabel={`Map. ${spot.label} ${car ? `and ${car.label}` : ''}`}>
      {first.current ? (
        <><Map style={{ flex: 1 }} mapStyle={mapStyle} logo={false} attribution={false} compass={false} scaleBar={false} touchRotate={false} touchPitch={false}
          onDidFailLoadingMap={onDidFailLoadingMap} onRegionWillChange={(e) => { if (e.nativeEvent.userInteraction) { setHand(true); onMove?.(true); } }}>
          <Camera ref={cam} initialViewState={first.current} />
          <MapSource id="come-ring" data={ring}>
            <Layer id="come-ring-fill" type="fill" paint={{ 'fill-color': spot.color, 'fill-opacity': spot.old ? 0.16 : 0.34 }} />
            <Layer id="come-ring-casing" type="line" paint={{ 'line-color': ink.night ? '#04120F' : '#0E3438', 'line-width': 6, 'line-opacity': spot.old ? 0.35 : 0.7 }} />
            <Layer id="come-ring-edge" type="line" paint={{ 'line-color': spot.color, 'line-width': 2.5, 'line-opacity': 0.9, ...(spot.old ? { 'line-dasharray': [2, 1.5] } : {}) }} />
          </MapSource>
          {apart != null && apart <= 400 ? <MapSource id="come-link" data={link}><Layer id="come-link-line" type="line" layout={{ 'line-cap': 'round' }} paint={{ 'line-color': ink.label, 'line-width': 3, 'line-opacity': 0.55, 'line-dasharray': [0.2, 2.2] }} /></MapSource> : null}
          {car ? <Marker id="come-car" lngLat={car.p} anchor="center"><Someone marker={car.marker} color={car.color} label={car.label} old={car.old} size={48} /></Marker> : null}
          <Marker id="come-spot" lngLat={spot.p} anchor="bottom"><Someone marker={spot.marker} color={spot.color} label={spot.label} old={spot.old} size={62} waves={!still && !spot.old} standing /></Marker>
        </Map>
        <MapCredit bottom={bottom + 4} /></>
      ) : null}
    </View>
  );
}

function Someone({ marker, color, label, old, size, waves, standing }: { marker: string; color: string; label: string; old: boolean; size: number; waves?: boolean; /** above the spot, on a stem, so the circle on the ground shows */ standing?: boolean }) {
  const w = useRef(new Animated.Value(0)).current, box = size + 14;
  useEffect(() => {
    if (!waves) { w.setValue(0); return; }
    const a = Animated.loop(Animated.timing(w, { toValue: 1, duration: 2200, easing: Easing.out(Easing.quad), useNativeDriver: true }));
    a.start();
    return () => a.stop();
  }, [waves]);
  const name = (
    <View style={{ maxWidth: 132, height: 24, borderRadius: 12, paddingHorizontal: 10, backgroundColor: '#14201A', justifyContent: 'center', ...(standing ? { marginBottom: -7, zIndex: 1 } : { marginTop: -7 }) }}>
      <T cap={1.2} numberOfLines={1} color="#FFFFFF" style={{ fontSize: 13, lineHeight: 17, fontWeight: '800' }}>{label}</T>
    </View>
  );
  return (
    // the car's name hangs below it, so there is as much room above: its middle is where it is
    <View style={{ width: 132, alignItems: 'center', paddingTop: standing ? 22 : 17, opacity: old ? 0.8 : 1 }}>
      {standing ? name : null}
      <View style={{ width: box, height: box, alignItems: 'center', justifyContent: 'center' }}>
        {waves ? <Animated.View style={{ position: 'absolute', width: box, height: box, borderRadius: box, borderWidth: 3, borderColor: color, opacity: w.interpolate({ inputRange: [0, 1], outputRange: [0.8, 0] }), transform: [{ scale: w.interpolate({ inputRange: [0, 1], outputRange: [1, 1.5] }) }] }} /> : null}
        <View style={{ width: box, height: box, borderRadius: box, backgroundColor: '#FBF9F3', borderWidth: 3, borderColor: color, alignItems: 'center', justifyContent: 'center' }}>
          <MarkerBadge marker={marker} color={color} size={size * 0.8} who={false} />
        </View>
      </View>
      {standing ? <View style={{ width: 4, height: 16, marginTop: -1, borderBottomLeftRadius: 2, borderBottomRightRadius: 2, backgroundColor: color }} /> : name}
    </View>
  );
}
