import { Camera, CameraRef, Layer, Map, Marker } from '@maplibre/maplibre-react-native';
import { Image } from 'expo-image';
import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { circle } from '../core/comeGetMe';
import { LonLat, haversine } from '../core/geo';
import { spread } from '../core/pinSpread';
import { centreFor, viewOf } from '../core/tripStory';
import { walkerOf } from '../core/vehicleMarkers';
import type { Fits } from '../services/howLong';
import { useLook } from '../services/mapLook';
import { useMapStyle } from '../services/mapStyle';
import { useMapVeil } from './MapVeil';
import { useTheme } from '../theme';
import { MapFigure } from './MapFigure';
import { MapSource } from './MapSource';
import { MapCredit } from './Sky';
import { useReduceMotion } from './TripMap';

/** How many photos stand on the map: a few to choose from, not a crowd. */
const MOST = 4, SMALL = 50, BIG = 70;
const NOTHING: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
/** The first few postcards that aren't next door to each other, and whichever is in front. */
export function photosFor(list: Fits[], km: number, picked?: string): Fits[] {
  const some = list.filter((f) => f.photo), out: Fits[] = [];
  for (const apart of [0.3, 0.12]) for (const f of some) if (out.length < MOST && !out.includes(f) && out.every((o) => haversine(o.gem.place.lonlat, f.gem.place.lonlat) > km * 1000 * apart)) out.push(f);
  const on = some.find((f) => f.gem.place.id === picked);
  return on && !out.includes(on) ? [...out.slice(0, MOST - 1), on] : out;
}

function Me() {
  const t = useTheme(), m = walkerOf(useLook());
  return m === 'dot' ? <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 4, borderColor: '#fff', backgroundColor: t.primary }} /> : <MapFigure marker={m} heading={null} size={64} />;
}

/** How far this much time reaches: a circle round you that grows with the bar, and the places inside it by their photos. */
export const OpeningMap = memo(function OpeningMap({ here, km, list, picked, width, height, top, bottom, onPick, onLost }: {
  here: LonLat; km: number; list: Fits[]; picked?: string; width: number; height: number; /** covered by other things */ top: number; bottom: number; onPick: (f: Fits) => void; /** its photo wouldn't load */ onLost: (f: Fits) => void;
}) {
  const t = useTheme(), still = useReduceMotion(), cam = useRef<CameraRef>(null), { mapStyle, onDidFailLoadingMap, ink } = useMapStyle(), veil = useMapVeil(ink.land, ink.night);
  const view = useMemo(() => {
    const v = viewOf(circle(here, Math.max(0.6, km) * 1000, 24), { width, height: height - top - bottom }, 22, 15)!;
    return { center: centreFor(v.center, v.zoom, (bottom - top) / 2), zoom: v.zoom };
  }, [here, km, width, height, top, bottom]);
  const first = useRef(view);
  useEffect(() => { if (view === first.current) return; if (still) cam.current?.jumpTo(view); else cam.current?.easeTo({ ...view, duration: 450, easing: 'ease' }); }, [view, still]);
  // while the bar moves only the photo in front stays up; the others come back once the map has come to rest
  const [rested, setRested] = useState(view), calm = rested === view;
  useEffect(() => { if (calm) return; const at = setTimeout(() => setRested(view), 550); return () => clearTimeout(at); }, [view, calm]);
  const ring = useMemo((): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [circle(here, Math.max(0.3, km) * 1000)] } }] }), [here, km]);
  const { pins, ways } = useMemo(() => {
    const chosen = photosFor(list, km, picked), k = Math.cos((here[1] * Math.PI) / 180), px = (512 * 2 ** view.zoom) / 360; // points for one degree of longitude
    const at = spread(chosen.map((f) => ({ x: (f.gem.place.lonlat[0] - here[0]) * px, y: (-(f.gem.place.lonlat[1] - here[1]) * px) / k, size: BIG })), { width: width - 16, height: height - top - bottom - 40 });
    const all = chosen.map((f, i) => ({ f, size: f.gem.place.id === picked ? BIG : SMALL, p: [here[0] + at[i].x / px, here[1] - (at[i].y * k) / px] as LonLat }));
    const line = (coordinates: LonLat[], on: boolean) => ({ type: 'Feature' as const, properties: { on }, geometry: { type: 'LineString' as const, coordinates } }), dot = (coordinates: LonLat, on: boolean) => ({ type: 'Feature' as const, properties: { on }, geometry: { type: 'Point' as const, coordinates } });
    return { pins: all, ways: { type: 'FeatureCollection', features: all.flatMap(({ f, p, size }) => [line([f.gem.place.lonlat, p], size === BIG), dot(f.gem.place.lonlat, size === BIG)]) } as GeoJSON.FeatureCollection };
  }, [list, picked, km, here, view, width, height, top, bottom]);
  return (
    <View style={{ width, height, backgroundColor: t.cardAlt }} accessibilityLabel={`Map of how far you could go: about ${Math.round(km)} kilometres`}>
      <Map style={{ flex: 1 }} mapStyle={mapStyle} onDidFailLoadingMap={onDidFailLoadingMap} onDidFinishLoadingMap={veil.came} logo={false} attribution={false} compass={false} scaleBar={false} dragPan={false} touchZoom={false} doubleTapZoom={false} touchRotate={false} touchPitch={false}>
        <Camera ref={cam} initialViewState={first.current} />
        <MapSource id="reach" data={ring}>
          <Layer id="reach-fill" type="fill" paint={{ 'fill-color': t.cta, 'fill-opacity': 0.2 }} />
          <Layer id="reach-edge" type="line" paint={{ 'line-color': t.cta, 'line-width': 4 }} />
        </MapSource>
        <MapSource id="reach-ways" data={calm ? ways : NOTHING}>
          <Layer id="reach-way" type="line" paint={{ 'line-color': ['case', ['get', 'on'], t.cta, '#FFFFFF'], 'line-width': ['case', ['get', 'on'], 4, 2] }} />
          <Layer id="reach-spot" type="circle" filter={['==', ['geometry-type'], 'Point']} paint={{ 'circle-radius': ['case', ['get', 'on'], 6, 4], 'circle-color': ['case', ['get', 'on'], t.cta, '#5B6B6B'], 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 2 }} />
        </MapSource>
        <Marker id="reach-me" lngLat={here} anchor="center"><Me /></Marker>
        {pins.filter((x) => calm || x.size === BIG).sort((a, b) => a.size - b.size).map(({ f, p, size }) => (
          <Marker key={f.gem.place.id} accessibilityLabel={f.gem.place.name ?? undefined} id={`reach-${f.gem.place.id}`} lngLat={p} anchor="center" onPress={() => onPick(f)}>
            <View style={{ width: size, height: size, borderRadius: 12, overflow: 'hidden', borderWidth: size === BIG ? 4 : 2, borderColor: size === BIG ? t.cta : '#fff', backgroundColor: '#fff', opacity: size === BIG ? 1 : 0.92 }}>
              <Image source={f.photo!.asset ?? { uri: f.photo!.uri }} style={{ flex: 1 }} contentFit="cover" cachePolicy="disk" onError={() => onLost(f)} />
            </View>
          </Marker>
        ))}
      </Map>{veil.over}
      <MapCredit bottom={bottom + 4} />
    </View>
  );
});
