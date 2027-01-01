import { Ionicons } from '@expo/vector-icons';
import { Camera, Layer, Map, Marker } from '@maplibre/maplibre-react-native';
import React, { memo, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import type { LonLat } from '../core/geo';
import { DASH, DASHES, DASHES_EDGE, GOLD, MIDDLE, ONE } from '../core/litMap';
import { roadColor } from '../core/posterMap';
import { StandingLamp, standAlongSteps } from '../core/standingLamps';
import { viewOf } from '../core/tripStory';
import { useSteps } from '../services/longTrip';
import { UNDER_NAMES, UNDER_PLACES, useMapStyle } from '../services/mapStyle';
import { useApp } from '../state/store';
import { GUIDE } from './FollowLine';
import { MapSource } from './MapSource';
import { ReplayLamps } from './ReplayLamps';
import { MapCredit } from './Sky';

const z = (...stops: unknown[]) => ['interpolate', ['linear'], ['zoom'], ...stops] as any, NONE: StandingLamp[] = [];
const byDay = (more: number) => z(...ONE.day.map((v, i) => (i % 2 ? v + more : v)));

/** How a street that was driven looks here, in the colour of whoever is looking: by day on its strip, after dark golden and lit, as on the trip's own map. */
export function useStreet() {
  const { mapStyle, onDidFailLoadingMap, ink, poster } = useMapStyle('sun'), mine = useApp((s) => s.me.color), look = poster?.look;
  const own = look ? roadColor(look, mine) : mine, edge = look && own === look.travel.driving ? look.travelEdge : look?.edge ?? ink.casing;
  return { mapStyle, onDidFailLoadingMap, ink, lit: poster ? !!poster.lit : ink.night, mine, own, edge };
}

/**
 * A shared drive on a map to look round on: the golden street of every other map, with arrows the way it goes, where it begins and where it ends.
 * The day's layers and the night's are always both there, and only shown or hidden, so turning from one to the other leaves nothing behind.
 */
export const DriveMap = memo(function DriveMap({ parts, width, height, label }: { parts: LonLat[][]; width: number; height: number; label: string }) {
  const { mapStyle, onDidFailLoadingMap, ink, lit, mine, own, edge } = useStreet(), flat = useMemo(() => parts.flat(), [parts]);
  const first = useRef(viewOf(flat, { width, height }, 34, 15) ?? { center: flat[0], zoom: 10 });
  const data = useMemo((): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: parts.map((coordinates) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } })) }), [parts]);
  // the lamps stand at the edge of the road as it is seen from this height
  const [seen, see] = useState<{ zoom: number; sight: number[] | null }>({ zoom: first.current.zoom, sight: null });
  const lamps = useSteps(() => standAlongSteps(parts, seen.zoom, seen.sight), [parts, seen], parts).is ?? NONE;
  const a = flat[0], b = flat[flat.length - 1], dot = (id: string, at: LonLat, icon: 'flag' | 'play') => (
    <Marker id={id} lngLat={at} anchor="center"><View style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: GUIDE.edge, borderWidth: 3, borderColor: '#FFFFFF' }}><Ionicons name={icon} size={13} color="#FFFFFF" /></View></Marker>
  );
  const night = { 'line-cap': 'round', 'line-join': 'round', visibility: lit ? 'visible' : 'none' } as const, day = { ...night, visibility: lit ? 'none' : 'visible' } as const, paintIn = z(ONE.marks, 0, 14, 1);
  return (
    <View accessible accessibilityLabel={label} style={{ width, height, backgroundColor: ink.land }}>
      <Map testID="drive-map" style={{ flex: 1 }} mapStyle={mapStyle} onDidFailLoadingMap={onDidFailLoadingMap} logo={false} attribution={false} compass={false} scaleBar={false} touchRotate={false} touchPitch={false}
        onRegionDidChange={(e) => { const { zoom, bounds } = e.nativeEvent; if (e.nativeEvent.userInteraction) see({ zoom, sight: [...bounds] }); }}>
        <Camera initialViewState={first.current} />
        <MapSource id="drive" data={data}>
          <Layer id="drive-glow" beforeId={UNDER_NAMES} type="line" layout={night} paint={ONE.glow as any} />
          <Layer id="drive-day-strip" beforeId={UNDER_PLACES} type="line" layout={day} paint={{ 'line-color': edge, 'line-width': byDay(ONE.strip) }} />
          <Layer id="drive-day" beforeId={UNDER_PLACES} type="line" layout={day} paint={{ 'line-color': own, 'line-width': byDay(0), 'line-dasharray': ONE.dashes }} />
          <Layer id="drive-street" beforeId={UNDER_PLACES} type="line" layout={night} paint={{ 'line-color': GOLD.road, 'line-width': ONE.street() }} />
          <Layer id="drive-middle" beforeId={UNDER_PLACES} type="line" layout={night} paint={{ ...ONE.middle, 'line-width': ONE.street(MIDDLE) } as any} />
          <Layer id="drive-paint-edge" beforeId={UNDER_PLACES} type="line" minzoom={ONE.marks} layout={night} paint={{ 'line-color': GOLD.edge, 'line-opacity': paintIn, 'line-width': ONE.paint(DASH.edge), 'line-dasharray': DASHES_EDGE }} />
          <Layer id="drive-paint" beforeId={UNDER_PLACES} type="line" minzoom={ONE.marks} layout={night} paint={{ 'line-color': mine, 'line-opacity': paintIn, 'line-width': ONE.paint(), 'line-dasharray': DASHES }} />
          <Layer id="drive-way" beforeId={UNDER_PLACES} type="symbol" layout={{ 'symbol-placement': 'line', 'symbol-spacing': 90, 'text-max-angle': 90, 'text-field': '>', 'text-font': ['Noto Sans Bold'], 'text-size': 14, 'text-keep-upright': false, 'text-allow-overlap': true, 'text-ignore-placement': true } as any} paint={{ 'text-color': lit ? GOLD.edge : GUIDE.edge, 'text-halo-color': lit ? GOLD.middle : '#FFFFFF', 'text-halo-width': 1.6 }} />
        </MapSource>
        <ReplayLamps id="drive-lamps" lamps={lamps} night={ink.night} still />
        {dot('drive-end', b, 'flag')}{dot('drive-start', a, 'play')}
      </Map>
      <MapCredit bottom={4} />
    </View>
  );
});
