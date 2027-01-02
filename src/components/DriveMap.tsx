import { Ionicons } from '@expo/vector-icons';
import { Camera, Images, Layer, Map, Marker } from '@maplibre/maplibre-react-native';
import React, { ReactNode, memo, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import type { LonLat } from '../core/geo';
import { DASH, DASHES, DASHES_EDGE, GOLD, MIDDLE, ONE, PRINTS } from '../core/litMap';
import { StandingLamp, standAlongSteps } from '../core/standingLamps';
import { viewOf } from '../core/tripStory';
import { useSteps } from '../services/longTrip';
import { UNDER_NAMES, UNDER_PLACES, useMapStyle } from '../services/mapStyle';
import { useApp } from '../state/store';
import { AHEAD, GUIDE } from './FollowLine';
import { MapSource } from './MapSource';
import { ReplayLamps } from './ReplayLamps';
import { MapCredit } from './Sky';

const z = (...stops: unknown[]) => ['interpolate', ['linear'], ['zoom'], ...stops] as any, NONE: StandingLamp[] = [], FEET = { 'rlt-m-prints': require('../../assets/markers/prints.png') as number };
/** Android's map only keeps hold of a finger where this is said. */
const LOOSE = { dragPan: true, touchZoom: true } as const, FIXED = { dragPan: false, touchZoom: false, doubleTapZoom: false } as const;

/** How a street that was driven looks here: golden by day and after dark, its paint in the colour of whoever is looking, and lit after dark. */
export function useStreet(night = false) {
  const { mapStyle, onDidFailLoadingMap, ink, poster } = useMapStyle(night || 'sun'), mine = useApp((s) => s.me.color);
  return { mapStyle, onDidFailLoadingMap, ink, lit: poster ? !!poster.lit : ink.night, mine };
}

/**
 * A shared drive on a map to look round on: the golden street of every other map, with arrows the way it goes, where it begins and where it ends.
 * The day's layers and the night's are always both there, and only shown or hidden, so turning from one to the other leaves nothing behind.
 * `plan`: a way nobody has been yet, so it is the golden street with its dark kerb, as the one ahead while following, and nothing on it is lit.
 */
export const DriveMap = memo(function DriveMap({ parts, width, height, label, plan, walk, night: dusk, view, still, children }: { parts: LonLat[][]; width: number; height: number; label: string; plan?: boolean; /** it was walked: footprints along it instead of paint and arrows */ walk?: boolean; /** after dark whatever the time, as the picture it was opened from */ night?: boolean; /** what to have on it at first, when that is more than the lines */ view?: LonLat[]; /** a picture of it: no finger moves it */ still?: boolean; /** more to stand on it */ children?: ReactNode }) {
  const { mapStyle, onDidFailLoadingMap, ink, lit, mine } = useStreet(dusk), flat = useMemo(() => parts.flat(), [parts]);
  const first = useRef(viewOf(view ?? flat, { width, height }, 34, walk ? 16.4 : 15) ?? { center: (view ?? flat)[0], zoom: 10 });
  const data = useMemo((): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: parts.map((coordinates) => ({ type: 'Feature', properties: walk ? { icon: 'rlt-m-prints', o: 1 } : {}, geometry: { type: 'LineString', coordinates } })) }), [parts, walk]);
  // the lamps stand at the edge of the road as it is seen from this height
  const [seen, see] = useState<{ zoom: number; sight: number[] | null }>({ zoom: first.current.zoom, sight: null });
  const lamps = useSteps(() => (plan ? null : standAlongSteps(parts, seen.zoom, seen.sight)), [parts, seen, plan], parts).is ?? NONE;
  const a = flat[0], b = flat[flat.length - 1], dot = (id: string, at: LonLat, icon: 'flag' | 'play') => (
    <Marker id={id} lngLat={at} anchor="center"><View style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: GUIDE.edge, borderWidth: 3, borderColor: '#FFFFFF' }}><Ionicons name={icon} size={13} color="#FFFFFF" /></View></Marker>
  );
  const shown = (on: boolean) => ({ 'line-cap': 'round', 'line-join': 'round', visibility: on ? 'visible' : 'none' }) as const, paintIn = z(ONE.marks, 0, 14, 1), paintOut = z(ONE.marks, 1, 14, 0);
  // the street itself is the same by day and after dark: the night adds its light, the day a kerb, and dashes from further off
  const gold = shown(!plan), night = shown(lit && !plan), day = shown(!lit && !plan), ahead = shown(!!plan), paint = shown(!plan && !walk), farPaint = shown(!lit && !plan && !walk);
  return (
    <View accessible accessibilityLabel={label} style={{ width, height, backgroundColor: ink.land }}>
      <Map testID="drive-map" style={{ flex: 1 }} mapStyle={mapStyle} onDidFailLoadingMap={onDidFailLoadingMap} logo={false} attribution={false} compass={false} scaleBar={false} touchRotate={false} touchPitch={false} {...(still ? FIXED : plan ? LOOSE : null)}
        onRegionDidChange={(e) => { const { zoom, bounds } = e.nativeEvent; if (e.nativeEvent.userInteraction) see({ zoom, sight: [...bounds] }); }}>
        <Camera initialViewState={first.current} />
        {walk ? <Images images={FEET} /> : null}
        <MapSource id="drive" data={data}>
          <Layer id="drive-glow" beforeId={UNDER_NAMES} type="line" layout={night} paint={ONE.glow as any} />
          <Layer id="drive-day-kerb" beforeId={UNDER_PLACES} type="line" layout={day} paint={{ 'line-color': GOLD.edge, 'line-width': ONE.street(1, ONE.kerb) }} />
          <Layer id="drive-street" beforeId={UNDER_PLACES} type="line" layout={gold} paint={{ 'line-color': GOLD.road, 'line-width': ONE.street() }} />
          <Layer id="drive-middle" beforeId={UNDER_PLACES} type="line" layout={gold} paint={{ ...ONE.middle, 'line-width': ONE.street(MIDDLE) } as any} />
          <Layer id="drive-day-far" beforeId={UNDER_PLACES} type="line" maxzoom={14} layout={farPaint} paint={{ 'line-color': mine, 'line-opacity': paintOut, 'line-width': ONE.far.width, 'line-dasharray': ONE.far.dashes }} />
          <Layer id="drive-paint-edge" beforeId={UNDER_PLACES} type="line" minzoom={ONE.marks} layout={paint} paint={{ 'line-color': GOLD.edge, 'line-opacity': paintIn, 'line-width': ONE.paint(DASH.edge), 'line-dasharray': DASHES_EDGE }} />
          <Layer id="drive-paint" beforeId={UNDER_PLACES} type="line" minzoom={ONE.marks} layout={paint} paint={{ 'line-color': mine, 'line-opacity': paintIn, 'line-width': ONE.paint(), 'line-dasharray': DASHES }} />
          <Layer id="drive-ahead-edge" beforeId={UNDER_PLACES} type="line" layout={ahead} paint={AHEAD.edge} />
          <Layer id="drive-ahead" beforeId={UNDER_PLACES} type="line" layout={ahead} paint={AHEAD.road} />
          {walk ? <Layer key="prints" id="drive-prints" beforeId={UNDER_PLACES} type="symbol" minzoom={DASH.from} layout={PRINTS.layout} paint={PRINTS.paint} />
            : <Layer key="way" id="drive-way" beforeId={UNDER_PLACES} type="symbol" layout={{ 'symbol-placement': 'line', 'symbol-spacing': 90, 'text-max-angle': 90, 'text-field': '>', 'text-font': ['Noto Sans Bold'], 'text-size': 14, 'text-keep-upright': false, 'text-allow-overlap': true, 'text-ignore-placement': true } as any} paint={{ 'text-color': GOLD.edge, 'text-halo-color': GOLD.middle, 'text-halo-width': 1.6 }} />}
        </MapSource>
        <ReplayLamps id="drive-lamps" lamps={lamps} night={ink.night} still />
        {plan || !flat.length ? null : <>{dot('drive-end', b, 'flag')}{dot('drive-start', a, 'play')}</>}{children}
      </Map>
      <MapCredit bottom={4} />
    </View>
  );
});
