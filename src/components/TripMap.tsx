import { Ionicons } from '@expo/vector-icons';
import { Camera, CameraRef, Layer, Map, Marker } from '@maplibre/maplibre-react-native';
import React, { forwardRef, memo, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Image, View } from 'react-native';
import { LonLat, simplify } from '../core/geo';
import { Item, MODE_INFO, Mode, Timeline, playedOf, splitAtDateLine, travelOf } from '../core/tripStory';
import { spriteOf, walkerOf } from '../core/vehicleMarkers';
import { WALK_COLOR } from '../core/walk';
import { artOf, useFigures } from '../services/figures';
import { useLook } from '../services/mapLook';
import { useMapStyle } from '../services/mapStyle';
import { useTheme } from '../theme';
import { MapSource } from './MapSource';
import { T } from './ui';

/** The phone's "reduce motion" setting. */
export function useReduceMotion(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => { if (live) setOn(v); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setOn);
    return () => { live = false; sub.remove(); };
  }, []);
  return on;
}

/** The line's colour: rides on rails and water have their own. */
export const lineColor = (mode: Mode, role: 'driver' | 'passenger'): string => (mode === 'train' ? '#6A4C93' : mode === 'ferry' ? '#1D8A99' : TRAVEL_COLOR[travelOf(mode, role)]);
export const TRAVEL_COLOR = { driving: '#D9622B', passenger: '#3F7FA6', walking: WALK_COLOR, cycling: '#7A5C99', flying: '#6E7391' } as const;
type FC = GeoJSON.FeatureCollection;
const none: FC = { type: 'FeatureCollection', features: [] };
const feature = (item: Item, line: LonLat[]): GeoJSON.Feature[] => splitAtDateLine(line).map((coordinates) => ({
  type: 'Feature', properties: { color: lineColor(item.leg.mode, item.leg.role), made: item.kind === 'flight' ? 1 : 0 }, geometry: { type: 'LineString', coordinates },
}));
const lineOf = (i: Item): LonLat[] => (i.kind === 'flight' ? i.line : i.kind === 'move' ? simplify(i.pts.map((p) => p.p), 6) : []);

export interface TripMapHandle { look(center: LonLat, zoom: number, ms: number, jump?: boolean): void }
interface Props {
  tl: Timeline;
  /** the item now playing, and where in it (null in a gap: nobody knows) */
  index: number; pos: number; here: { p: LonLat; heading: number | null; moving: boolean } | null; mode: Mode;
  still: boolean; stopNow: number | null; bottom: number;
  onTouched: () => void; onTap: () => void;
}
const LINE = ['interpolate', ['linear'], ['zoom'], 4, 2.5, 10, 4, 15, 7] as any;

/**
 * The map a story is played on. Its own map, not Home's: it never shows where you are now, never
 * asks for GPS, and leaves Home's view where it was. Lines come only from recorded points; a flight is dashed.
 */
export const TripMap = memo(forwardRef<TripMapHandle, Props>(function TripMap(p, ref) {
  const { mapStyle, onDidFailLoadingMap, ink } = useMapStyle();
  const cam = useRef<CameraRef>(null);
  useImperativeHandle(ref, () => ({
    look: (center, zoom, ms, jump) => (jump ? cam.current?.jumpTo({ center, zoom }) : cam.current?.easeTo({ center, zoom, duration: ms, easing: ms > 1000 ? 'ease' : 'linear' })),
  }));
  const all = useMemo((): FC => ({ type: 'FeatureCollection', features: p.tl.items.flatMap((i) => feature(i, lineOf(i))) }), [p.tl]);
  const done = useMemo((): GeoJSON.Feature[] => p.tl.items.slice(0, p.index).flatMap((i) => feature(i, lineOf(i))), [p.tl, p.index]);
  // the part being travelled is redrawn twice a second, which is enough beside a moving marker
  const item = p.tl.items[p.index], tick = Math.floor(Date.now() / 500);
  const now = useMemo((): FC => {
    if (!item || !p.here) return none;
    const line = item.kind === 'move' ? simplify(playedOf(item, p.pos, p.here.p), 4) : item.kind === 'flight' ? [...item.line.slice(0, Math.floor(((p.pos - item.at) / item.len) * (item.line.length - 1)) + 1), p.here.p] : [];
    return { type: 'FeatureCollection', features: line.length > 1 ? feature(item, line) : [] };
  }, [item, tick, p.stopNow]);
  const played = useMemo((): FC => ({ type: 'FeatureCollection', features: done }), [done]);
  const first = p.tl.items.find((i) => i.kind !== 'gap'), start = first?.kind === 'move' ? first.pts[0].p : first?.kind === 'flight' ? first.line[0] : ([138.6, -34.9] as LonLat);
  const cap = { 'line-cap': 'round', 'line-join': 'round' } as const, casing = ink.casing;
  const layers = (id: string, strong: boolean) => [
    <Layer key="c" id={`${id}-casing`} type="line" filter={['==', ['get', 'made'], 0] as any} layout={cap} paint={{ 'line-color': casing, 'line-opacity': strong ? 0.95 : 0.6, 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 4, 10, 7, 15, 11] as any }} />,
    <Layer key="l" id={`${id}-line`} type="line" filter={['==', ['get', 'made'], 0] as any} layout={cap} paint={{ 'line-color': ['get', 'color'] as any, 'line-opacity': strong ? 1 : 0.4, 'line-width': LINE }} />,
    <Layer key="f" id={`${id}-flight`} type="line" filter={['==', ['get', 'made'], 1] as any} layout={cap} paint={{ 'line-color': ['get', 'color'] as any, 'line-opacity': strong ? 1 : 0.45, 'line-width': 3.5, 'line-dasharray': [1, 2.2] }} />,
  ];
  return (
    <Map style={{ flex: 1 }} mapStyle={mapStyle} logo={false} attribution attributionPosition={{ bottom: p.bottom + 6, left: 8 }} compass={false} scaleBar={false}
      touchRotate={false} touchPitch={false} onDidFailLoadingMap={onDidFailLoadingMap} onPress={p.onTap} onRegionWillChange={(e) => { if (e.nativeEvent.userInteraction) p.onTouched(); }}>
      <Camera ref={cam} initialViewState={{ center: start, zoom: 11 }} />
      <MapSource id="trip-all" data={all}>{layers('trip-all', false)}</MapSource>
      <MapSource id="trip-played" data={played}>{layers('trip-played', true)}</MapSource>
      <MapSource id="trip-now" data={now}>{layers('trip-now', true)}</MapSource>
      {p.tl.stops.map((s, i) => (s.stop.lonlat ? <Marker key={s.stop.id} id={`trip-stop-${i}`} lngLat={s.stop.lonlat} anchor="center"><StopDot n={i + 1} on={p.stopNow === i} /></Marker> : null))}
      {p.here ? <Marker id="trip-me" lngLat={p.here.p} anchor="center"><Mover mode={p.mode} heading={p.here.heading} walking={p.here.moving && !p.still} /></Marker> : null}
    </Map>
  );
}));

const StopDot = memo(function StopDot({ n, on }: { n: number; on: boolean }) {
  const t = useTheme();
  return <View style={{ width: on ? 34 : 26, height: on ? 34 : 26, borderRadius: 17, borderWidth: 3, borderColor: '#fff', backgroundColor: on ? t.cta : t.primary, alignItems: 'center', justifyContent: 'center' }}><T cap={1} style={{ fontSize: 12, lineHeight: 15, fontWeight: '800' }} color={on ? t.ctaText : t.primaryText}>{n}</T></View>;
});

/** The miniature for how this leg was travelled; a plane is an icon on a disc. */
export function Mover({ mode, heading, walking = false, size = 58 }: { mode: Mode; heading: number | null; walking?: boolean; size?: number }) {
  const t = useTheme();
  const { sprite: kind, icon } = MODE_INFO[mode], me = walkerOf(useLook()), sprite = kind === 'walk' && me !== 'dot' ? me : kind; // on foot it is you, as you look on the map
  useFigures(sprite);
  const last = useRef<number | null>(null);
  if (heading != null) last.current = heading;
  const h = heading ?? last.current;
  const [step, setStep] = useState(false);
  const steps = walking && mode === 'walk';
  useEffect(() => { if (!steps) return; const id = setInterval(() => setStep((x) => !x), 420); return () => clearInterval(id); }, [steps]);
  if (!sprite) return (
    <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: t.primary, borderWidth: 3, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={icon as any} size={24} color={t.primaryText} style={mode === 'flight' ? { transform: [{ rotate: `${h ?? 0}deg` }] } : undefined} />
    </View>
  );
  const pic = spriteOf(sprite, h, 0, steps ? (step ? 1 : 2) : 0);
  return <Image source={artOf(sprite)[pic.n]} resizeMode="contain" fadeDuration={0} style={{ width: size, height: size, transform: [{ rotate: `${pic.turn}deg` }] }} />;
}
