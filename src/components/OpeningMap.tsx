import { Camera, CameraRef, Layer, Map, Marker } from '@maplibre/maplibre-react-native';
import { Image } from 'expo-image';
import React, { memo, useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
import { circle } from '../core/comeGetMe';
import { LonLat, haversine } from '../core/geo';
import { centreFor, viewOf } from '../core/tripStory';
import type { Fits } from '../services/howLong';
import { useLook } from '../services/mapLook';
import { useMapStyle } from '../services/mapStyle';
import { useTheme } from '../theme';
import { walkerOf } from '../core/vehicleMarkers';
import { MapFigure } from './MapFigure';
import { MapSource } from './MapSource';
import { MapCredit } from './Sky';
import { useReduceMotion } from './TripMap';

/** The photos to stand on the map: the best first, none on top of another, and always the furthest one, so the edge has something to go for. */
export function photosFor(list: Fits[], km: number, most = 9): Fits[] {
  const far = list.filter((f) => f.photo).sort((a, b) => b.gem.km - a.gem.km)[0], out = far ? [far] : [];
  for (const f of list) if (out.length < most && f.photo && out.every((o) => haversine(o.gem.place.lonlat, f.gem.place.lonlat) > km * 210)) out.push(f);
  return out;
}

function Me({ m }: { m: ReturnType<typeof walkerOf> }) { const t = useTheme(); return m === 'dot' ? <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 4, borderColor: '#fff', backgroundColor: t.primary }} /> : <MapFigure marker={m} heading={null} size={64} />; }

/** How far this much time reaches: a circle round you that grows with the bar, and the places inside it by their photos. */
export const OpeningMap = memo(function OpeningMap({ here, km, list, picked, width, height, top, bottom, onPick, onLost }: {
  here: LonLat; km: number; list: Fits[]; picked?: string; width: number; height: number; /** covered by other things */ top: number; bottom: number; onPick: (f: Fits) => void; /** its photo wouldn't load */ onLost: (f: Fits) => void;
}) {
  const t = useTheme(), still = useReduceMotion(), cam = useRef<CameraRef>(null), look = useLook(), { mapStyle, onDidFailLoadingMap } = useMapStyle();
  const view = useMemo(() => {
    const v = viewOf(circle(here, Math.max(0.6, km) * 1000, 24), { width, height: height - top - bottom }, 26, 15)!;
    return { center: centreFor(v.center, v.zoom, (bottom - top) / 2), zoom: v.zoom };
  }, [here, km, width, height, top, bottom]);
  const first = useRef(view);
  useEffect(() => { if (view === first.current) return; if (still) cam.current?.jumpTo(view); else cam.current?.easeTo({ ...view, duration: 450, easing: 'ease' }); }, [view, still]);
  const ring = useMemo((): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [circle(here, Math.max(0.3, km) * 1000)] } }] }), [here, km]);
  return (
    <View style={{ width, height, backgroundColor: t.cardAlt }} accessibilityLabel={`Map of how far you could go: about ${Math.round(km)} kilometres`}>
      <Map style={{ flex: 1 }} mapStyle={mapStyle} onDidFailLoadingMap={onDidFailLoadingMap} logo={false} attribution={false} compass={false} scaleBar={false} dragPan={false} touchZoom={false} doubleTapZoom={false} touchRotate={false} touchPitch={false}>
        <Camera ref={cam} initialViewState={first.current} />
        <MapSource id="reach" data={ring}>
          <Layer id="reach-fill" type="fill" paint={{ 'fill-color': t.cta, 'fill-opacity': 0.2 }} />
          <Layer id="reach-edge" type="line" paint={{ 'line-color': t.cta, 'line-width': 4 }} />
        </MapSource>
        <Marker id="reach-me" lngLat={here} anchor="center"><Me m={walkerOf(look)} /></Marker>
        {photosFor(list, km).sort((a, b) => Number(a.gem.place.id === picked) - Number(b.gem.place.id === picked)).map((f) => {
          const on = f.gem.place.id === picked, s = on ? 72 : 48;
          return (
            <Marker key={f.gem.place.id} accessibilityLabel={f.gem.place.name ?? undefined} id={`reach-${f.gem.place.id}`} lngLat={f.gem.place.lonlat} anchor="center" onPress={() => onPick(f)}>
              <View style={{ width: s, height: s, borderRadius: 14, overflow: 'hidden', borderWidth: 3, borderColor: on ? t.cta : '#fff', backgroundColor: '#fff', transform: [{ rotate: on ? '0deg' : `${(f.gem.place.id.length % 5) * 3 - 6}deg` }] }}>
                <Image source={f.photo!.asset ?? { uri: f.photo!.uri }} style={{ flex: 1 }} contentFit="cover" cachePolicy="disk" onError={() => onLost(f)} />
              </View>
            </Marker>
          );
        })}
      </Map>
      <MapCredit bottom={bottom + 4} />
    </View>
  );
});
