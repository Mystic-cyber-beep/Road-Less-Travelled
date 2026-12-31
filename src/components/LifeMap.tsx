import { Camera, CameraRef, Layer, Map, Marker } from '@maplibre/maplibre-react-native';
import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Image, View } from 'react-native';
import { LonLat } from '../core/geo';
import { PhotoPin } from '../core/today';
import { WALK_COLOR } from '../core/walk';
import { LifeDay, LifeRoute } from '../services/today';
import { UNDER_PLACES, useMapStyle } from '../services/mapStyle';
import { useTheme } from '../theme';
import { MapCredit } from './Sky';
import { MapSource } from './MapSource';
import { TRAVEL_COLOR } from './TripMap';
import { T } from './ui';

export const DRIVE_COLOR = TRAVEL_COLOR.driving;
type FC = GeoJSON.FeatureCollection;
const line = (coordinates: LonLat[], properties: object): GeoJSON.Feature => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates } });
const cap = { 'line-cap': 'round', 'line-join': 'round' } as const;
const wide = (a: number, b: number, c: number) => ['interpolate', ['linear'], ['zoom'], 4, a, 11, b, 16, c] as any;

/**
 * The picture on the Today page: the map so far, faint, and this stretch bright on top. It is a picture:
 * it can't be panned (so the page can be swiped), never shows where you are now and never asks for GPS.
 * The history is handed over once; moving between days only changes which part of it is shown.
 */
export const LifeMap = memo(function LifeMap({ routes, day, fresh, start, end, isDay, still, view, pins }: {
  routes: LifeRoute[]; day: LifeDay | null; fresh: LonLat[][] | null; start: number; end: number; isDay: boolean; still: boolean;
  view: { center: LonLat; zoom: number }; pins: PhotoPin[];
}) {
  const t = useTheme(), cam = useRef<CameraRef>(null);
  const { mapStyle, onDidFailLoadingMap, ink, poster } = useMapStyle();
  // on a poster the lines are the poster's own: strong on its ground, day or night
  const drive = poster?.look.travel.driving ?? DRIVE_COLOR, walk = poster?.look.travel.walking ?? WALK_COLOR, past = poster ? (poster.look.night ? poster.look.edge : poster.look.text) : ink.night ? '#F5F0E6' : t.primary;
  const first = useRef(view).current;
  useEffect(() => {
    if (view === first) return;
    if (still) cam.current?.jumpTo(view); else cam.current?.easeTo({ ...view, duration: 700, easing: 'ease' });
  }, [view.center[0], view.center[1], view.zoom, still]);

  const all = useMemo((): FC => ({ type: 'FeatureCollection', features: routes.flatMap((r) => r.lines.map((l) => line(l, { at: r.at, color: r.walk ? walk : drive }))) }), [routes, drive, walk]);
  const now = useMemo((): FC => ({ type: 'FeatureCollection', features: (isDay && day ? day.tracks : []).flatMap((x) => x.lines.map((l) => line(l, { color: x.walk ? walk : drive }))) }), [isDay, day, drive, walk]);
  const neu = useMemo((): FC => ({ type: 'FeatureCollection', features: fresh?.length ? [{ type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: fresh } }] : [] }), [fresh]);

  // a week, month or year draws itself in the order it was travelled, once
  const [cut, setCut] = useState(end);
  useEffect(() => {
    if (isDay || still || !routes.length) { setCut(end); return; }
    const mine = routes.filter((r) => r.at >= start && r.at < end).map((r) => r.at);
    if (mine.length < 2) { setCut(end); return; }
    let k = 0;
    const steps = Math.min(12, mine.length);
    setCut(start);
    const id = setInterval(() => { k++; if (k >= steps) { setCut(end); clearInterval(id); } else setCut(mine[Math.floor((k / steps) * mine.length)]); }, 130);
    return () => clearInterval(id);
  }, [start, end, isDay, still, routes]);

  const casing = poster?.look.travelEdge ?? ink.casing;
  const mine = ['all', ['>=', ['get', 'at'], start], ['<', ['get', 'at'], isDay ? start : cut]] as any;
  return (
    <><Map style={{ flex: 1 }} mapStyle={mapStyle} logo={false} attribution={false} compass={false} scaleBar={false}
      dragPan={false} touchZoom={false} doubleTapZoom={false} touchRotate={false} touchPitch={false} onDidFailLoadingMap={onDidFailLoadingMap}>
      <Camera ref={cam} initialViewState={first} />
      <MapSource id="life-new" data={neu}>
        <Layer id="life-new-glow" beforeId={UNDER_PLACES} type="line" layout={cap} paint={{ 'line-color': t.accent, 'line-opacity': cut === end ? 0.55 : 0, 'line-width': wide(12, 17, 26), 'line-blur': 2 }} />
      </MapSource>
      <MapSource id="life-all" data={all}>
        <Layer id="life-before" beforeId={UNDER_PLACES} type="line" filter={['<', ['get', 'at'], start] as any} layout={cap} paint={{ 'line-color': past, 'line-opacity': 0.34, 'line-width': wide(1.2, 2.2, 4) }} />
        <Layer id="life-in-casing" beforeId={UNDER_PLACES} type="line" filter={mine} layout={cap} paint={{ 'line-color': casing, 'line-opacity': 0.95, 'line-width': wide(4, 7, 11) }} />
        <Layer id="life-in" beforeId={UNDER_PLACES} type="line" filter={mine} layout={cap} paint={{ 'line-color': ['get', 'color'] as any, 'line-width': wide(2.5, 4.2, 7) }} />
      </MapSource>
      <MapSource id="life-day" data={now}>
        <Layer id="life-day-casing" beforeId={UNDER_PLACES} type="line" layout={cap} paint={{ 'line-color': casing, 'line-width': wide(5, 9, 13) }} />
        <Layer id="life-day-line" beforeId={UNDER_PLACES} type="line" layout={cap} paint={{ 'line-color': ['get', 'color'] as any, 'line-width': wide(3, 5.5, 8.5) }} />
      </MapSource>
      {isDay ? day?.stops.map((s, i) => (s.lonlat && !pins.some((p) => p.lonlat[0] === s.lonlat![0] && p.lonlat[1] === s.lonlat![1]) ? (
        <Marker key={`${s.at}-${i}`} id={`life-stop-${i}`} lngLat={s.lonlat} anchor="center"><View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: 4, borderColor: '#FFF1DC', backgroundColor: t.text }} /></Marker>
      ) : null)) : null}
      {pins.map((p) => <Marker key={p.id} id={`life-photo-${p.id}`} lngLat={p.lonlat} anchor="bottom"><Pin p={p} /></Marker>)}
    </Map><MapCredit bottom={2} /></>
  );
});

function Pin({ p }: { p: PhotoPin }) {
  return (
    <View style={{ alignItems: 'center' }}>
      <View style={{ width: 66, height: 66, borderRadius: 33, borderWidth: 4, borderColor: '#FFF1DC', overflow: 'hidden', backgroundColor: '#FFF1DC' }}>
        <Image source={{ uri: p.uri }} fadeDuration={0} style={{ width: 58, height: 58 }} />
      </View>
      <View style={{ width: 4, height: 12, backgroundColor: '#FFF1DC' }} />
      {p.n > 1 ? <View style={{ position: 'absolute', right: -2, top: -2, minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 6, backgroundColor: '#FFF1DC', alignItems: 'center', justifyContent: 'center' }}><T cap={1} style={{ fontSize: 13, lineHeight: 16, fontWeight: '800' }} color="#25332D">{p.n}</T></View> : null}
    </View>
  );
}
