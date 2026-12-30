import { Camera, CameraRef, Layer, Map, Marker } from '@maplibre/maplibre-react-native';
import { router, useFocusEffect } from 'expo-router';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Image, Pressable, Share, View } from 'react-native';
import Svg, { Circle as Dot, Path } from 'react-native-svg';
import { FIRST_WORDS, Moment, PastTrip, firstText, shareWords } from '../core/firsts';
import { LonLat, bearing, bboxOf } from '../core/geo';
import { WalkSpot, Area, along, footprints, ring, softArea, steady } from '../core/smallWalks';
import { viewOf } from '../core/tripStory';
import { onFoot, spriteOf } from '../core/vehicleMarkers';
import { WALK_COLOR } from '../core/walk';
import { ART } from '../data/markerArt';
import { closeMoment, firstMoment, momentShown, setFirsts } from '../services/smallSteps';
import { useLook } from '../services/mapLook';
import { useApp } from '../state/store';
import { MAP_STYLES, MAP_STYLE_FALLBACK, cardShadow, useTheme } from '../theme';
import { MapSource } from './MapSource';
import { Topo } from './art';
import { Button, IconButton, Row, T } from './ui';

/** Big, plain words. */
export const BIG = { fontFamily: 'Barlow_700Bold', fontSize: 40, lineHeight: 43, letterSpacing: -1 } as const;
const cap = { 'line-cap': 'round', 'line-join': 'round' } as const;
export const walkInk = (dark: boolean) => (dark ? '#6FE3BF' : WALK_COLOR);

/** The person's own little walker (or car), standing or mid-step. */
export function Figure({ walk = true, heading = null, walking = false, size = 84 }: { walk?: boolean; heading?: number | null; walking?: boolean; size?: number }) {
  const look = useLook(), [step, setStep] = useState(false);
  useEffect(() => { if (!walking || !walk) return; const id = setInterval(() => setStep((x) => !x), 380); return () => clearInterval(id); }, [walking, walk]);
  const m = walk ? (look.walk === 'dot' ? 'walk' : look.walk) : look.drive === 'dot' ? 'car' : look.drive;
  const pic = spriteOf(m, heading, 0, walking && onFoot(m) ? (step ? 1 : 2) : 0);
  return <Image source={ART[m === '4wd' ? 'fourwd' : m][pic.n]} resizeMode="contain" fadeDuration={0} style={{ width: size, height: size, transform: [{ rotate: `${pic.turn}deg` }] }} />;
}

/** So many metres on the ground, as a line width at every zoom (never thinner than `least` on the screen). */
export const metresWide = (m: number, lat: number, least = 5) =>
  ['interpolate', ['linear'], ['zoom'], ...Array.from({ length: 21 }, (_, i) => i + 2).flatMap((z) => [z, Math.max(least, (m * 2 ** z) / (78_271.5 * Math.cos((lat * Math.PI) / 180)))])] as any;

const fc = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features });
/** Many faint circles, one inside another: soft at the edge, with no line to mistake for a boundary. */
const FADE = Array.from({ length: 14 }, (_, i) => 1.35 - i * 0.07);
export const areaShape = (a: Area, properties: Record<string, unknown> = {}): GeoJSON.Feature[] =>
  FADE.map((k) => ({ type: 'Feature', properties, geometry: { type: 'Polygon', coordinates: [ring(a, k)] } }));

/**
 * One walk on the real map, as close as a phone can honestly show it: a soft area for a garden, a wide soft
 * band for a street, and the walker's last few steps. `k` is how far through the walk (0 to 1).
 */
export const WalkMap = memo(function WalkMap({ pts, area, k, walking, width, height, bottom = 0, top = 0, still }: { pts: WalkSpot[]; area: Area | null; k: number; walking: boolean; width: number; height: number; bottom?: number; top?: number; still?: boolean }) {
  const t = useTheme(), cam = useRef<CameraRef>(null), [failed, setFailed] = useState(false);
  const path = useMemo(() => steady(pts, area ? 20_000 : 12_000), [pts, area]);
  const at = along(path, k), ink = walkInk(t.dark);
  const view = useMemo(() => viewOf(area ? ring(area, 2.1) : path.map((x) => x.p), { width, height: Math.max(120, height - top - bottom) }, 56, area ? 19 : 18), [path, area, width, height, top, bottom]);
  // the map runs on behind the words, so the walk is centred in what is left
  const center = useMemo((): LonLat | null => { if (!view) return null; const px = 360 / (512 * 2 ** view.zoom); return [view.center[0], view.center[1] - ((bottom - top) / 2) * px * Math.cos((view.center[1] * Math.PI) / 180)]; }, [view, bottom, top]);
  useEffect(() => { if (view && center) cam.current?.jumpTo({ center, zoom: view.zoom }); }, [view, center]);
  const ground = useMemo(() => (area ? fc(areaShape(area)) : fc([{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: path.map((x) => x.p) } }])), [area, path]);
  const behind = at ? path.slice(0, at.i + 1).map((x) => x.p) : [];
  const prints = useMemo(() => fc(at ? footprints(behind, at.p, area ? 1.1 : 2.4, area ? 9 : 400).map((f, i): GeoJSON.Feature => ({ type: 'Feature', properties: { o: area ? 1 - i / 10 : 0.95 }, geometry: { type: 'Point', coordinates: f.p } })) : []), [at?.i, Math.round(k * 200), area]);
  if (!view || !center || !at) return <View style={{ width, height, backgroundColor: t.cardAlt }} />;
  const ahead = path[Math.min(path.length - 1, at.i + 4)].p, back = path[Math.max(0, at.i - 3)].p;
  return (
    <View style={{ width, height }} pointerEvents="none" accessible accessibilityRole="image" accessibilityLabel={area ? 'A map close up. A soft circle shows about where you walked, with your little walker in it.' : 'A map close up of the way you walked, with your little walker on it.'}>
      <Map style={{ flex: 1 }} mapStyle={failed ? MAP_STYLE_FALLBACK : t.dark ? MAP_STYLES.dark : MAP_STYLES.light} logo={false} attribution attributionPosition={{ bottom: bottom + 8, left: 8 }} compass={false} scaleBar={false} touchRotate={false} touchPitch={false} onDidFailLoadingMap={() => setFailed(true)}>
        <Camera ref={cam} initialViewState={{ center, zoom: view.zoom }} />
        <MapSource id="small-ground" data={ground}>
          {area ? <Layer id="small-area" type="fill" paint={{ 'fill-color': ink, 'fill-opacity': 0.065, 'fill-antialias': false }} />
            : <Layer id="small-band" type="line" layout={cap} paint={{ 'line-color': ink, 'line-opacity': 0.42, 'line-width': metresWide(11, center[1], 14), 'line-blur': 5 }} />}
        </MapSource>
        <MapSource id="small-prints" data={prints}>
          <Layer id="small-print" type="circle" paint={{ 'circle-radius': area ? 4 : 3, 'circle-color': t.dark ? '#FFFFFF' : '#0E3B30', 'circle-opacity': ['get', 'o'] as any }} />
        </MapSource>
        <Marker id="small-me" lngLat={at.p} anchor="bottom"><Figure heading={walking || !area ? bearing(back, ahead) : null} walking={walking && !still} size={area ? 104 : 84} /></Marker>
      </Map>
    </View>
  );
});

/** The same thing as a small picture with no map behind it: nothing in it says where. */
export function TripPicture({ line, walk, width, height, still = true }: { line: LonLat[]; walk: boolean; width: number; height: number; still?: boolean }) {
  const t = useTheme(), ink = walk ? walkInk(t.dark) : t.accent;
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
    <View style={{ width, height, overflow: 'hidden', backgroundColor: t.dark ? '#16382E' : '#CFE9DC' }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Topo width={width} height={height} seed={17} opacity={0.22} color={t.dark ? '#7FD1B4' : '#2C7A62'} />
      <Svg width={width} height={height} style={{ position: 'absolute' }}>
        {d ? <><Path d={d.d} stroke={ink} strokeOpacity={0.4} strokeWidth={24} fill="none" strokeLinecap="round" strokeLinejoin="round" /><Path d={d.d} stroke={t.dark ? '#FFFFFF' : '#0E3B30'} strokeWidth={5} strokeDasharray={walk ? '0.1 11' : undefined} fill="none" strokeLinecap="round" strokeLinejoin="round" /></>
          : FADE.map((k) => <Dot key={k} cx={x} cy={y} r={r * k} fill={ink} fillOpacity={0.065} />)}
      </Svg>
      <View style={{ position: 'absolute', left: x - size / 2, top: y - size * (walk ? 0.92 : 0.5) }}><Figure walk={walk} size={size} walking={!still} /></View>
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

/** One quiet card, said once. It goes when it is closed, or by itself after a day. */
export function FirstTimeCard({ width }: { width: number }) {
  const t = useTheme(), version = useApp((s) => s.dataVersion), recording = useApp((s) => !!s.recording);
  const [m, setM] = useState<{ moment: Moment; trip: PastTrip } | null>(null);
  useFocusEffect(useCallback(() => {
    let live = true;
    firstMoment().then((x) => { if (!live) return; setM(x); if (x) momentShown(x.moment).catch(() => {}); }).catch(() => {});
    return () => { live = false; };
  }, [version, recording]));
  if (!m) return null;
  const w = FIRST_WORDS[m.moment.kind], text = firstText(m.moment);
  const link = (title: string, on: () => void) => (
    <Pressable onPress={on} accessibilityRole="button" accessibilityLabel={title} style={({ pressed }) => ({ minHeight: 48, justifyContent: 'center', paddingHorizontal: 8, opacity: pressed ? 0.6 : 1 })}>
      <T style={{ fontWeight: '700' }} color={t.headerText}>{title}</T>
    </Pressable>
  );
  return (
    <View style={[{ marginHorizontal: 16, marginTop: 14, borderRadius: 24, overflow: 'hidden', backgroundColor: t.header }, cardShadow(t)]}>
      <TripPicture line={m.trip.line} walk={m.trip.walk} width={width - 32} height={170} />
      <IconButton icon="close" label="Close" size={48} bg={t.overlay} style={{ position: 'absolute', right: 10, top: 10 }} onPress={() => { setM(null); closeMoment(m.moment).catch(() => {}); }} />
      <View style={{ padding: 20, paddingBottom: 10, gap: 6 }}>
        <T color={t.headerText} style={BIG}>{w.title}</T>
        <T color={t.headerText} style={{ fontSize: 18, lineHeight: 25 }}>{text}</T>
        <Button title="See it" icon="play" kind="cta" size="lg" style={{ marginTop: 10 }} onPress={() => router.push(m.trip.walk ? `/walk/${m.trip.id}` : `/journey/${m.trip.id}`)} />
        <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }} gap={4}>
          {link('Share the words', () => shareMoment(m.moment))}
          {link('Don’t show these', () => { setM(null); setFirsts(false).catch(() => {}); })}
        </Row>
      </View>
    </View>
  );
}
