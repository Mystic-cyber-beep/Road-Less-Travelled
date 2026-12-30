import { Camera, CameraRef, Images, Layer, Map, Marker } from '@maplibre/maplibre-react-native';
import { Image } from 'expo-image';
import { TRACING, mapFrames } from '../services/trace';
import { LinearGradient } from 'expo-linear-gradient';
import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, View, useWindowDimensions } from 'react-native';
import { Cam, ChasePath, TICK, behind, chaseCam, facing, isSmall, metresPerPx, onScreen, pathOf, photosNear, runAt, placeAt, unsureAt, unsureBands } from '../core/chase';
import { LonLat, haversine, simplify } from '../core/geo';
import { FIRST_NAME, FIRST_PLACE, FIRST_ROAD, mix } from '../core/posterMap';
import { Item, Mode, Play, Speed, Timeline, advance, followZoom, frameAt, splitAtDateLine, travelOf, viewOf } from '../core/tripStory';
import { STEPS } from '../data/markerArt';
import { useMapStyle } from '../services/mapStyle';
import type { Poster } from '../services/posterMap';
import { fmtShort } from '../theme';
import { MapSource } from './MapSource';
import { Mover, StopDot } from './TripMap';
import { T } from './ui';

type FC = GeoJSON.FeatureCollection;
const none: FC = { type: 'FeatureCollection', features: [] };
const fc = (features: GeoJSON.Feature[]): FC => (features.length ? { type: 'FeatureCollection', features } : none);
const lines = (l: LonLat[], properties: object): GeoJSON.Feature[] => (l.length > 1 ? splitAtDateLine(l).map((coordinates) => ({ type: 'Feature', properties: { icon: 'rlt-m-steps', ...properties }, geometry: { type: 'LineString', coordinates } })) : []);
const cap = { 'line-cap': 'round', 'line-join': 'round' } as const;
const CARD = { car: 92, walk: 84 };

interface Props {
  poster: Poster; tl: Timeline; index: number; play: Play; speed: Speed; mode: Mode;
  /** playing now (not paused, not at a stop) */
  on: boolean;
  /** the phone asks for less movement: the flat view, moved in steps */
  still: boolean;
  follow: boolean; caption: string;
  /** the band of sky at the top, and what the buttons cover at the bottom */
  sky: number; bottom: number; under: number; inset: number;
  onTouched: () => void; onTap: () => void;
}

/**
 * The chase view of a story, on a poster map. The map fills the space under a painted sky, so the middle of
 * the map is where the vehicle sits: the camera is told where to be four times a second and the phone's own
 * map glides between, the vehicle is an ordinary picture that never has to be placed on the map, and only the
 * last stretch of line is redrawn. A gap or a flight has no camera to follow and is shown flat, as before.
 */
export const PosterTripMap = memo(function PosterTripMap(p: Props) {
  const { look } = p.poster, { mapStyle } = useMapStyle(), { width, height } = useWindowDimensions();
  const cam = useRef<CameraRef>(null), at = useRef<Cam | null>(null), was = useRef({ pos: -1, index: -1, speed: p.speed, still: p.still, follow: p.follow });
  const box = { width, height: Math.max(160, height - p.sky - p.bottom) };
  const tight = box.height - p.under < 440; // a small phone, or large text: the caption never covers whoever is travelling
  const item = p.tl.items[p.index] as Item | undefined, move = item?.kind === 'move' && item.pts.length > 1 ? item : null;
  const path = useMemo(() => (move ? pathOf(move) : null), [move]), o = move ? p.play.pos - move.at : 0;
  const f = frameAt(p.tl, p.play.pos), here = f?.p ?? null;
  const chase = !!path && !p.still && p.follow, small = !!path && isSmall(path);
  const stepped = useRef(0);
  const [turned, setTurned] = useState(0); // which way the camera looks, for the vehicle's picture

  // ——— the camera
  useEffect(() => {
    const w = was.current, steady = w.index === p.index && w.speed === p.speed && w.follow === p.follow && w.still === p.still && p.play.pos >= w.pos && p.play.pos - w.pos < 1600 * p.speed;
    was.current = { pos: p.play.pos, index: p.index, speed: p.speed, still: p.still, follow: p.follow };
    if (!item || !p.follow) return;
    if (!path || p.still) { // flat, and north up: a flight, both ends of a gap, or somebody who asked for less movement
      at.current = null; setTurned(0);
      const both = item.kind === 'flight' ? item.line : item.kind === 'gap' ? [item.from, item.to].filter((x): x is LonLat => !!x) : null;
      const v = both ? (steady ? null : viewOf(both, { width: box.width, height: Math.max(160, box.height - 2 * Math.max(0, p.under - 18)) }, 56, 13)) : here && { center: here, zoom: followZoom(item, p.speed) };
      if (!v) return;
      const to = { center: v.center, zoom: v.zoom, bearing: 0, pitch: 0 };
      if (p.still) { if (steady && Date.now() - stepped.current < 3000) return; stepped.current = Date.now(); cam.current?.jumpTo(to); } else cam.current?.easeTo({ ...to, duration: 1200, easing: 'ease' });
      return;
    }
    // aim a moment ahead, along what was really recorded, so the glide never has to wait
    const next = p.on ? Math.min(path.item.len, advance(p.tl, p.play, TICK + 60, p.speed).pos - path.item.at) : o;
    const c = chaseCam(path, next, p.speed, box.width, steady ? at.current : null, p.on ? TICK : 0);
    if (steady && at.current && isSmall(path)) return; // seen whole: the map keeps still
    at.current = c; setTurned(c.bearing);
    if (steady) cam.current?.easeTo({ ...c, duration: p.on ? TICK + 60 : 200, easing: 'linear' });
    else if (w.index >= 0 && w.index !== p.index && p.on) cam.current?.easeTo({ ...c, duration: 700, easing: 'ease' });
    else cam.current?.jumpTo(c);
  }, [p.play, p.index, p.speed, p.on, p.still, p.follow, box.width, box.height]);

  // walkthrough builds only: how many frames a second the map managed while it played
  const meter = useRef(mapFrames('replay')).current;
  useEffect(() => { if (!TRACING || !p.on) return; meter.start(); return meter.stop; }, [p.on]);

  // ——— the lines
  const color = item ? look.travel[travelOf(item.leg.mode, item.leg.role)] : look.text, foot = move?.leg.mode === 'walk' ? 1 : 0;
  const before = useMemo(() => p.tl.items.slice(0, p.index).flatMap((i) => (i.kind === 'gap' ? [] : lines(i.kind === 'flight' ? i.line : pathOf2(i), { color: look.travel[travelOf(i.leg.mode, i.leg.role)], made: i.kind === 'flight' ? 1 : 0, foot: i.leg.mode === 'walk' ? 1 : 0 }))), [p.tl, p.index, look]);
  // drawn to where the camera will be in a moment: under the wheels, never out in front
  const tip = path && p.on ? Math.min(path.item.len, o + TICK * 0.7 * p.speed) : o;
  const b = path ? behind(path, tip) : null, cut = b?.cut ?? 0;
  const done = useMemo(() => fc([...before, ...(b?.done.length ? lines(b.done, { color, made: 0, foot }) : [])]), [before, cut, color, foot]);
  // the whole way, faintly, only where nothing is being followed (as the flat view always did)
  const all = useMemo(() => fc(p.tl.items.flatMap((i) => (i.kind === 'gap' ? [] : lines(i.kind === 'flight' ? i.line : pathOf2(i), { color: look.travel[travelOf(i.leg.mode, i.leg.role)], made: i.kind === 'flight' ? 1 : 0, foot: 0 })))), [p.tl, look]);
  const live = useMemo(() => {
    if (b) return fc(lines(b.live, { color, made: 0, foot }));
    if (item?.kind === 'flight' && here) return fc(lines([...item.line.slice(0, Math.floor(((p.play.pos - item.at) / item.len) * (item.line.length - 1)) + 1), here], { color, made: 1, foot: 0 }));
    return none;
  }, [path, tip, item, color]);
  const bands = useMemo(() => (path ? fc(unsureBands(path, tip).flatMap((x) => lines(x.line, { m: x.m }))) : none), [path, tip]);
  const unsure = path ? unsureAt(path, o) : null;
  const wide = (k: number) => ['interpolate', ['exponential', 2], ['zoom'], 9, ['*', ['get', 'm'], (2 * k) / metresPerPx(9, here?.[1] ?? 0)], 22, ['*', ['get', 'm'], (2 * k) / metresPerPx(22, here?.[1] ?? 0)]] as any;
  // the moving part's edge ends square, so no seam shows where it meets the finished part
  const strong = (id: string, ends: 'round' | 'butt') => [
    <Layer key="c" id={`${id}-casing`} type="line" beforeId={FIRST_PLACE} filter={['all', ['==', ['get', 'made'], 0], ['==', ['get', 'foot'], 0]] as any} layout={{ ...cap, 'line-cap': ends }} paint={{ 'line-color': look.travelEdge, 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 4.5, 10, 8.5, 13, 13, 17, 17] as any }} />,
    // on foot: a narrower ribbon with footsteps along it
    <Layer key="wc" id={`${id}-foot-casing`} type="line" beforeId={FIRST_PLACE} filter={['==', ['get', 'foot'], 1] as any} layout={{ ...cap, 'line-cap': ends }} paint={{ 'line-color': look.travelEdge, 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 4, 14, 8, 17, 15, 20, 19] as any }} />,
    <Layer key="l" id={`${id}-line`} type="line" beforeId={FIRST_PLACE} filter={['all', ['==', ['get', 'made'], 0], ['==', ['get', 'foot'], 0]] as any} layout={cap} paint={{ 'line-color': ['get', 'color'] as any, 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 2.5, 10, 5, 13, 8.5, 17, 11.5] as any }} />,
    <Layer key="w" id={`${id}-foot-line`} type="line" beforeId={FIRST_PLACE} filter={['==', ['get', 'foot'], 1] as any} layout={cap} paint={{ 'line-color': ['get', 'color'] as any, 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 2.5, 14, 5, 17, 10.5, 20, 14] as any }} />,
    <Layer key="s" id={`${id}-steps`} type="symbol" minzoom={15} beforeId={FIRST_PLACE} filter={['==', ['get', 'foot'], 1] as any}
      layout={{ 'symbol-placement': 'line', 'symbol-spacing': 26, 'icon-image': ['get', 'icon'] as any, 'icon-size': ['interpolate', ['linear'], ['zoom'], 15, 0.55, 18, 0.95] as any, 'icon-allow-overlap': true, 'icon-ignore-placement': true }} />,
    <Layer key="f" id={`${id}-flight`} type="line" beforeId={FIRST_PLACE} filter={['==', ['get', 'made'], 1] as any} layout={cap} paint={{ 'line-color': ['get', 'color'] as any, 'line-width': 4, 'line-dasharray': [1, 2.2] }} />,
  ];

  // ——— what stands on it
  const photos = useMemo(() => (chase ? photosNear(p.tl, p.play.pos) : []), [chase, p.tl, p.index, p.play.stop, p.play.next]);
  const near = (q: LonLat) => !here || !chase || haversine(here, q) < metresPerPx(at.current?.zoom ?? 14, here[1]) * 1600;
  const start = useMemo((): Cam => (path && !p.still ? chaseCam(path, 0, p.speed, box.width, null, 0) : { center: startOf(p.tl), zoom: 11, bearing: 0, pitch: 0 }), []);
  const rider = chase && here && !small;
  return (
    <View style={{ flex: 1, backgroundColor: look.land }}>
      <LinearGradient colors={look.sky} locations={[0, 0.5, 1]} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: p.sky + 2, overflow: 'hidden' }}>
        <View style={{ position: 'absolute', right: '13%', bottom: -20, width: 70, height: 70, borderRadius: 35, backgroundColor: look.sun }} />
      </LinearGradient>
      <View style={{ position: 'absolute', top: p.sky, left: 0, right: 0, bottom: p.bottom, overflow: 'hidden' }}>
        <Map style={{ flex: 1 }} mapStyle={mapStyle} logo={false} attribution attributionPosition={{ bottom: p.under + 6, left: 8 }} compass={false} scaleBar={false} touchRotate={false} touchPitch={false}
          {...(TRACING ? { onWillStartRenderingFrame: meter.frame } : {})} onPress={p.onTap} onRegionWillChange={(e) => { if (e.nativeEvent.userInteraction) p.onTouched(); }}>
          <Camera ref={cam} initialViewState={start} />
          <Images images={STEP_PICS} />
          <MapSource id="trip-unsure" data={bands}><Layer id="trip-unsure-ground" type="line" beforeId={FIRST_ROAD} layout={cap} paint={{ 'line-color': mix(look.land, color, 0.3), 'line-width': wide(1) }} /></MapSource>
          <MapSource id="trip-all" data={chase ? none : all}><Layer id="trip-all-line" type="line" beforeId={FIRST_NAME} filter={['==', ['get', 'made'], 0] as any} layout={cap} paint={{ 'line-color': ['get', 'color'] as any, 'line-opacity': 0.5, 'line-width': 4 }} />
            <Layer id="trip-all-flight" type="line" beforeId={FIRST_NAME} filter={['==', ['get', 'made'], 1] as any} layout={cap} paint={{ 'line-color': ['get', 'color'] as any, 'line-opacity': 0.5, 'line-width': 3.5, 'line-dasharray': [1, 2.2] }} /></MapSource>
          <MapSource id="trip-played" data={done}>{strong('trip-played', 'round')}</MapSource>
          <MapSource id="trip-now" data={live}>{strong('trip-now', 'butt')}</MapSource>
          {p.tl.stops.map((s, i) => (!s.stop.lonlat || !near(s.stop.lonlat) ? null : photos.includes(i)
            ? <Marker key={s.stop.id} id={`trip-photo-${i}`} lngLat={s.stop.lonlat} anchor="bottom"><Standing n={i + 1} uri={s.stop.media.find((m) => m.kind === 'photo' && m.uri != null && !m.missing)!.uri!} rim={look.night ? look.text : '#FFFFFF'} /></Marker>
            : <Marker key={s.stop.id} id={`trip-stop-${i}`} lngLat={s.stop.lonlat} anchor="center"><StopDot n={i + 1} on={p.play.stop === i} /></Marker>))}
          {here && !chase ? <Marker id="trip-me" lngLat={here} anchor="center"><Mover mode={p.mode} heading={f!.heading} walking={!!f?.moving && p.on && !p.still} /></Marker> : null}
        </Map>
        {/* the far edge of the map melts into the sky */}
        <LinearGradient pointerEvents="none" colors={[look.sky[2], `${look.sky[2]}B3`, `${look.sky[2]}00`]} locations={[0, 0.3, 1]} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: Math.round(box.height * 0.2) }} />
        {rider ? (
          <View pointerEvents="none" style={{ position: 'absolute', left: box.width / 2, top: box.height / 2 }}>
            <Rider mode={p.mode} heading={facing(f!.heading, turned)} walking={!!f?.moving && p.on} doubt={unsure ? unsure / metresPerPx(at.current?.zoom ?? 16, here![1]) : 0} lean={0.5} tint={color} />
          </View>
        ) : null}
        {chase && small && path && here ? <SmallWalk path={path} o={o} ahead={p.on ? Math.min(path.item.len, o + TICK * p.speed) : o} box={box} speed={p.speed} mode={p.mode} heading={f!.heading} walking={!!f?.moving && p.on} unsure={unsure} tint={color} /> : null}
      </View>
      {/* large and short: what a room full of people can read */}
      <View pointerEvents="none" style={{ position: 'absolute', left: Math.max(18, p.inset), right: 18, bottom: p.bottom + p.under + 30 }}>
        {p.caption ? <T cap={tight ? 1.1 : 1.3} numberOfLines={tight ? 1 : 2} color={look.text} style={{ fontFamily: 'Barlow_700Bold', fontSize: tight ? 24 : 34, lineHeight: tight ? 30 : 42, letterSpacing: -0.6, textShadowColor: look.halo, textShadowRadius: 10, textShadowOffset: { width: 0, height: 1 } }}>{p.caption}</T> : null}
        {unsure ? <T cap={1.4} color={look.text} style={{ fontWeight: '700', fontSize: 15, lineHeight: 20, textShadowColor: look.halo, textShadowRadius: 8 }}>{`Somewhere in the shaded part, give or take ${fmtShort(unsure)}`}</T> : null}
      </View>
    </View>
  );
});

const STEP_PICS = { 'rlt-m-steps': STEPS };
const startOf = (tl: Timeline): LonLat => { const i = tl.items.find((x) => x.kind !== 'gap'); return i?.kind === 'move' ? i.pts[0].p : i?.kind === 'flight' ? i.line[0] : tl.stops.find((s) => s.stop.lonlat)?.stop.lonlat ?? [138.6, -34.9]; };
const pathOf2 = (i: Item): LonLat[] => (i.kind !== 'move' ? [] : i.pts.length > 1 ? pathOf(i).line : simplify(i.pts.map((x) => x.p), 5));

/** Whoever is travelling, with the ground they might really be on when the phone wasn't sure. */
function Rider({ mode, heading, walking, doubt, lean, tint }: { mode: Mode; heading: number | null; walking: boolean; doubt: number; lean: number; tint: string }) {
  const size = mode === 'walk' ? CARD.walk : CARD.car, r = Math.min(190, doubt);
  return (
    <View style={{ width: 0, height: 0, alignItems: 'center', justifyContent: 'center' }}>
      {r > 12 ? <View style={{ position: 'absolute', width: r * 2, height: r * 2, borderRadius: r, backgroundColor: `${tint}33`, borderWidth: 2, borderColor: `${tint}AA`, transform: [{ scaleY: lean }] }} /> : null}
      <View style={{ position: 'absolute', transform: [{ translateY: mode === 'walk' ? -size * 0.21 : 0 }] }}><Mover mode={mode} heading={heading} walking={walking} size={size} /></View>
    </View>
  );
}

/** A short walk seen whole. The map stands still, so the phone can slide the walker along by itself, smoothly. */
function SmallWalk({ path, o, ahead, box, speed, mode, heading, walking, unsure, tint }: { path: ChasePath; o: number; ahead: number; box: { width: number; height: number }; speed: Speed; mode: Mode; heading: number | null; walking: boolean; unsure: number | null; tint: string }) {
  const cam = useMemo(() => chaseCam(path, 0, speed, box.width, null, 0), [path, speed, box.width]);
  const place = (x: number) => onScreen(cam, box.height, placeAt(path, runAt(path, x)));
  const xy = useRef(new Animated.ValueXY(place(o))).current, last = useRef(o);
  useEffect(() => {
    const jump = o < last.current || o - last.current > 1600 * speed; last.current = o;
    if (jump) xy.setValue(place(o));
    const a = Animated.timing(xy, { toValue: place(ahead), duration: ahead > o ? TICK : 80, easing: Easing.linear, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [o, ahead, cam, box.height]);
  return (
    <Animated.View pointerEvents="none" style={{ position: 'absolute', left: box.width / 2, top: box.height / 2, transform: [{ translateX: xy.x }, { translateY: xy.y }] }}>
      <Rider mode={mode} heading={heading} walking={walking} doubt={unsure ? unsure / metresPerPx(cam.zoom, cam.center[1]) : 0} lean={0.67} tint={tint} />
    </Animated.View>
  );
}

/** A photo standing on its spot, upright whichever way the map is turned. */
const Standing = memo(function Standing({ n, uri, rim }: { n: number; uri: string | number; rim: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <StopDot n={n} on={false} />; // no picture to show: the number, not an empty circle
  return (
    <View style={{ alignItems: 'center' }}>
      <View style={{ width: 76, height: 76, borderRadius: 38, borderWidth: 4, borderColor: rim, overflow: 'hidden', backgroundColor: rim }}><Image source={uri} style={{ flex: 1 }} contentFit="cover" onError={() => setFailed(true)} /></View>
      <View style={{ width: 5, height: 26, borderBottomLeftRadius: 3, borderBottomRightRadius: 3, backgroundColor: rim }} />
    </View>
  );
});
