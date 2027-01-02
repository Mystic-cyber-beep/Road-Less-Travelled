import { Camera, CameraRef, Images, Layer, Map, Marker } from '@maplibre/maplibre-react-native';
import { router, useFocusEffect } from 'expo-router';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, Share, View } from 'react-native';
import Svg, { Circle as Dot, Path } from 'react-native-svg';
import { FIRST_WORDS, Moment, PastTrip, firstText, shareWords } from '../core/firsts';
import { LonLat, bearing, bboxOf } from '../core/geo';
import { WALK_PRINTS, walkPaint } from '../core/litMap';
import { WalkSpot, Area, along, footprints, ring, softArea, steady } from '../core/smallWalks';
import { markDay } from '../core/postcard';
import { viewOf } from '../core/tripStory';
import { MapLook, walkerOf } from '../core/vehicleMarkers';
import { closeMoment, firstMoment, momentShown, setFirsts } from '../services/smallSteps';
import { STEPS } from '../data/markerArt';
import { useLook } from '../services/mapLook';
import { useApp } from '../state/store';
import { cardShadow, deviceLocale, useTheme } from '../theme';
import { LittleScene } from './LittleScene';
import { MAP_FEET, MapFigure } from './MapFigure';
import { MapSource } from './MapSource';
import { PostmarkArt } from './PostcardArt';
import { BIG, Go, Quiet, Sky, usePage } from './PosterPage';
import { IconButton, T } from './ui';
import { MapCredit } from './Sky';

export { BIG };
const PRINT = { 'rlt-m-steps': STEPS };
const cap = { 'line-cap': 'round', 'line-join': 'round' } as const;

/** How far down the walker's picture its feet are. */
export const FEET = MAP_FEET;
/** The person's own little walker (or car), standing or mid-step. The middle of its box is the spot it stands on (see MapFigure). */
export function Figure({ walk = true, heading = null, walking = false, size = 84, map = 0, lean = 0 }: { walk?: boolean; heading?: number | null; walking?: boolean; size?: number; /** the way the map is turned */ map?: number; /** how far it leans back */ lean?: number }) {
  return <MapFigure marker={usualMarker(useLook(), walk)} heading={heading} bearing={map} walking={walking} size={size} lean={lean} />;
}
/** You on foot or in your vehicle, for places where a plain dot would say nothing. */
export const usualMarker = (look: MapLook, walk: boolean) => { const m = walk ? walkerOf(look) : look.drive; return m === 'dot' ? (walk ? 'walk' : 'car') : m; };

/** So many metres on the ground, as a line width at every zoom (never thinner than `least` on the screen). */
export const metresWide = (m: number, lat: number, least = 5) =>
  ['interpolate', ['linear'], ['zoom'], ...Array.from({ length: 21 }, (_, i) => i + 2).flatMap((z) => [z, Math.max(least, (m * 2 ** z) / (78_271.5 * Math.cos((lat * Math.PI) / 180)))])] as any;

const fc = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features });
/** Many faint circles, one inside another: soft at the edge, with no line to mistake for a boundary. */
const FADE = Array.from({ length: 14 }, (_, i) => 1.35 - i * 0.07);
export const areaShape = (a: Area, properties: Record<string, unknown> = {}): GeoJSON.Feature[] =>
  FADE.map((k) => ({ type: 'Feature', properties, geometry: { type: 'Polygon', coordinates: [ring(a, k)] } }));

/**
 * One walk on the real map, as close as a phone can honestly show it: a soft area for a garden with the walker's
 * last few steps, or the streets they walked, lit gold, with their footprints along them. `k` is how far through the walk (0 to 1).
 */
export const WalkMap = memo(function WalkMap({ pts, area, k, walking, width, height, bottom = 0, top = 0, still, pitch = 0 }: { pts: WalkSpot[]; area: Area | null; k: number; walking: boolean; width: number; height: number; bottom?: number; top?: number; still?: boolean; /** how far the map leans back */ pitch?: number }) {
  const poster = usePage(), c = poster, cam = useRef<CameraRef>(null);
  const path = useMemo(() => steady(pts, area ? 20_000 : 12_000), [pts, area]);
  const at = along(path, k), ink = c.line;
  const view = useMemo(() => viewOf(area ? ring(area, 2.1) : path.map((x) => x.p), { width, height: Math.max(120, height - top - bottom) }, 56, area ? 19 : 18), [path, area, width, height, top, bottom]);
  // the map runs on behind the words, so the walk is centred in what is left
  const center = useMemo((): LonLat | null => { if (!view) return null; const px = 360 / (512 * 2 ** view.zoom); return [view.center[0], view.center[1] - ((bottom - top) / 2) * px * Math.cos((view.center[1] * Math.PI) / 180)]; }, [view, bottom, top]);
  useEffect(() => { if (view && center) cam.current?.jumpTo({ center, zoom: view.zoom, pitch }); }, [view, center, pitch]);
  const ground = useMemo(() => (area ? fc(areaShape(area)) : fc([{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: path.map((x) => x.p) } }])), [area, path]);
  const behind = at ? path.slice(0, at.i + 1).map((x) => x.p) : [];
  const lit = useMemo(() => fc(at && !area ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [...behind, at.p] } }] : []), [at?.i, Math.round(k * 200), area, path]), gold = useMemo(() => walkPaint(c.look.night), [c.look.night]);
  const prints = useMemo(() => fc(at && area ? footprints(behind, at.p, 1.1, 9).map((f, i): GeoJSON.Feature => ({ type: 'Feature', properties: { o: 1 - i / 10 }, geometry: { type: 'Point', coordinates: f.p } })) : []), [at?.i, Math.round(k * 200), area]);
  if (!view || !center || !at) return <View style={{ width, height, backgroundColor: c.look.land }} />;
  const ahead = path[Math.min(path.length - 1, at.i + 4)].p, back = path[Math.max(0, at.i - 3)].p;
  return (
    <View style={{ width, height }} pointerEvents="none" accessible accessibilityRole="image" accessibilityLabel={area ? 'A map close up. A soft circle shows about where you walked, with your little walker in it.' : 'A map close up of the way you walked, with your little walker on it.'}>
      <Map style={{ flex: 1 }} mapStyle={poster.mapStyle} onDidFailLoadingMap={poster.onMapFail} logo={false} attribution={false} compass={false} scaleBar={false} touchRotate={false} touchPitch={false}>
        <Camera ref={cam} initialViewState={{ center, zoom: view.zoom, pitch }} />
        <MapSource id="small-ground" data={ground}>
          {area ? <Layer key="area" id="small-area" type="fill" paint={{ 'fill-color': ink, 'fill-opacity': 0.065, 'fill-antialias': false }} />
            : <Layer key="band" id="small-band" type="line" layout={cap} paint={gold.ahead} />}
        </MapSource>
        <Images images={PRINT} />
        <MapSource id="small-lit" data={lit}>
          <Layer id="small-light" type="line" layout={cap} paint={gold.light} />
          <Layer id="small-edge" type="line" layout={cap} paint={gold.edge} />
          <Layer id="small-gold" type="line" layout={cap} paint={gold.gold} />
          <Layer id="small-middle" type="line" layout={cap} paint={gold.middle} />
          <Layer id="small-steps" type="symbol" layout={WALK_PRINTS} paint={gold.prints} />
        </MapSource>
        <MapSource id="small-prints" data={prints}>
          <Layer id="small-print" type="circle" paint={{ 'circle-radius': 4, 'circle-color': c.look.text, 'circle-stroke-width': 1.5, 'circle-stroke-color': c.edge, 'circle-stroke-opacity': ['get', 'o'] as any, 'circle-opacity': ['get', 'o'] as any }} />
        </MapSource>
        <Marker id="small-me" lngLat={at.p} anchor="center"><Figure heading={walking || !area ? bearing(back, ahead) : null} walking={walking && !still} size={area ? 116 : 96} lean={pitch} /></Marker>
      </Map><MapCredit left bottom={bottom + 8} />
    </View>
  );
});

/** The same thing as a small picture with no map behind it: nothing in it says where. */
export function TripPicture({ line, walk, width, height, still = true }: { line: LonLat[]; walk: boolean; width: number; height: number; still?: boolean }) {
  const c = usePage(), ink = c.line;
  const area = useMemo(() => (walk ? softArea(line) : null), [line, walk]);
  const d = useMemo(() => {
    if (area || line.length < 2) return null;
    const b = bboxOf(line), kx = Math.cos((((b.minLat + b.maxLat) / 2) * Math.PI) / 180), w = Math.max(1e-6, (b.maxLon - b.minLon) * kx), h = Math.max(1e-6, b.maxLat - b.minLat);
    const s = Math.min((width - 120) / w, (height - 98) / h), ox = (width - w * s) / 2, oy = 74 + (height - 98 - h * s) / 2;
    const xy = line.map((p) => [ox + (p[0] - b.minLon) * kx * s, oy + (b.maxLat - p[1]) * s]);
    return { d: xy.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' '), end: xy[xy.length - 1] };
  }, [area, line, width, height]);
  const [x, y] = d ? d.end : [width / 2, height * 0.68], size = Math.min(84, height * 0.5), r = Math.min(height * 0.42, 74);
  return (
    <View style={{ width, height, overflow: 'hidden', backgroundColor: c.look.land }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Sky width={width} height={height * 0.62} />
      <Svg width={width} height={height} style={{ position: 'absolute' }}>
        {d ? <><Path d={d.d} stroke={c.edge} strokeWidth={13} fill="none" strokeLinecap="round" strokeLinejoin="round" /><Path d={d.d} stroke={ink} strokeWidth={8} strokeDasharray={walk ? '0.1 12' : undefined} fill="none" strokeLinecap="round" strokeLinejoin="round" /></>
          : FADE.map((k) => <Dot key={k} cx={x} cy={y} r={r * k} fill={ink} fillOpacity={0.065} />)}
      </Svg>
      <View style={{ position: 'absolute', left: x - size / 2, top: y - size * (walk ? FEET : 0.5) }}><Figure walk={walk} size={size} walking={!still} /></View>
    </View>
  );
}

/** Exactly what is sent is shown first: a few plain words, with no map, place, date or time in them. */
export function shareMoment(m: Moment) {
  const message = shareWords(m.kind);
  Alert.alert('Share these words?', `“${FIRST_WORDS[m.kind].share}”\n\nThat’s all that is sent. No map, place, date or time.`, [
    { text: 'Not now', style: 'cancel' }, { text: 'Choose who', onPress: () => { Share.share({ message }).catch(() => {}); } },
  ]);
}

/** One quiet card, said once, in the day it happened on. It goes when it is closed, or by itself after a day. */
export function FirstTimeCard({ day, width, onGo }: { /** when that day began */ day: number; width: number; onGo: () => void }) {
  const t = useTheme(), c = usePage(), look = useLook(), version = useApp((s) => s.dataVersion), recording = useApp((s) => !!s.recording);
  const [m, setM] = useState<{ moment: Moment; trip: PastTrip } | null>(null);
  useFocusEffect(useCallback(() => {
    let live = true;
    firstMoment().then((y) => { if (!live) return; const x = y && new Date(y.trip.start).toDateString() === new Date(day).toDateString() ? y : null; setM(x); if (x) momentShown(x.moment).catch(() => {}); }).catch(() => {});
    return () => { live = false; };
  }, [version, recording, day]));
  if (!m) return null;
  const w = FIRST_WORDS[m.moment.kind], W = width, H = Math.round(Math.min(W * 0.96, 420)), pic = W - 20;
  const marker = usualMarker(look, m.trip.walk);
  return (
    <View style={{ marginTop: 22, marginBottom: 4, gap: 14 }}>
      {/* a postcard to themselves: the words on the sky, the little figure on its road, and the shape of the trip for a stamp */}
      <View style={[{ width: W, height: H, padding: 10, borderRadius: 4, backgroundColor: '#FFFDF8', transform: [{ rotate: '-1.6deg' }] }, cardShadow(t)]}>
        <View style={{ width: pic, height: H - 20, overflow: 'hidden', borderRadius: 2 }}>
          <LittleScene width={pic} height={H - 20} horizon={0.6} feet={0.96} marker={marker} color={c.line} size={Math.min(pic * 0.52, 190)} />
          <View style={{ position: 'absolute', left: 16, right: 96, top: 14 }}><T cap={1.2} color={c.scene.skyText} style={BIG}>{w.title}</T></View>
          <Stamp line={m.trip.line} walk={m.trip.walk} />
          {/* the day it happened, postmarked across the stamp; no town */}
          <View style={{ position: 'absolute', right: 58, top: 78 }} accessible accessibilityLabel={`Postmarked ${new Date(m.trip.start).toLocaleDateString(deviceLocale(), { weekday: 'long', day: 'numeric', month: 'long' })}`}>
            <Svg width={66} height={66} viewBox="-100 -100 200 200" style={{ transform: [{ rotate: '-10deg' }] }}><PostmarkArt day={markDay(m.trip.start, deviceLocale())} red /></Svg>
          </View>
        </View>
        <IconButton icon="close" label="Close" size={48} bg="#FFFDF8" color="#33120A" style={{ position: 'absolute', right: -6, top: -14 }} onPress={() => { setM(null); closeMoment(m.moment).catch(() => {}); }} />
      </View>
      <T style={{ fontSize: 18, lineHeight: 25, fontWeight: '600', marginTop: 4 }}>{firstText(m.moment)}</T>
      <Go title="See it" icon="play" onPress={() => { onGo(); router.push(m.trip.walk ? `/walk/${m.trip.id}` : `/journey/${m.trip.id}`); }} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
        <Quiet title="Share the words" ink={t.text} onPress={() => shareMoment(m.moment)} />
        <Quiet title="Don’t show these" ink={t.text} onPress={() => { setM(null); setFirsts(false).catch(() => {}); }} />
      </View>
    </View>
  );
}

/** The shape of the trip on a little stamp: no map, so nothing says where. */
function Stamp({ line, walk }: { line: LonLat[]; walk: boolean }) {
  const c = usePage(), W = 74, H = 88, area = walk ? softArea(line) : null;
  const d = useMemo(() => {
    if (area || line.length < 2) return null;
    const b = bboxOf(line), kx = Math.cos((b.minLat * Math.PI) / 180), w = Math.max(1e-6, (b.maxLon - b.minLon) * kx), h = Math.max(1e-6, b.maxLat - b.minLat), s = Math.min(44 / w, 54 / h);
    return line.map((p, i) => `${i ? 'L' : 'M'}${(W / 2 - (w * s) / 2 + (p[0] - b.minLon) * kx * s).toFixed(1)} ${(H / 2 - (h * s) / 2 + (b.maxLat - p[1]) * s).toFixed(1)}`).join(' ');
  }, [line, area]);
  return (
    <View style={{ position: 'absolute', right: 14, top: 42, transform: [{ rotate: '4deg' }] }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Svg width={W} height={H}>
        <Path d={`M0 0H${W}V${H}H0Z`} fill="#FFFDF8" />
        {Array.from({ length: 8 }, (_, i) => [0, H].map((y) => <Dot key={`${i}${y}`} cx={4.6 + i * 9.25} cy={y} r={2.7} fill={c.look.sky[1]} />))}
        {Array.from({ length: 9 }, (_, i) => [0, W].map((x) => <Dot key={`s${i}${x}`} cx={x} cy={7 + i * 9.25} r={2.7} fill={c.look.sky[1]} />))}
        <Path d={`M8 8H${W - 8}V${H - 8}H8Z`} fill={c.look.sea} />
        {d ? <Path d={d} stroke="#FFF3D9" strokeWidth={5} fill="none" strokeLinecap="round" strokeLinejoin="round" /> : [20, 14, 8].map((r) => <Dot key={r} cx={W / 2} cy={H / 2} r={r} fill="#FFF3D9" fillOpacity={0.38} />)}
      </Svg>
    </View>
  );
}
