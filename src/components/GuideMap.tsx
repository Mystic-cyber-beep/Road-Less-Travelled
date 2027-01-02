import { Ionicons } from '@expo/vector-icons';
import { Camera, CameraRef, Images, Map, Marker } from '@maplibre/maplibre-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { Moving, PITCH, facing } from '../core/chase';
import { LonLat, bearingDiff } from '../core/geo';
import { glanceLook, guideCam, justDone, lampsGone, placeOn, wayAhead, wayOn } from '../core/guideCam';
import type { RoadLamp } from '../core/lampsAhead';
import { NavFix, NavState, NavView, RoutePlan } from '../core/navigation';
import { DASH, DASHES, DASHES_EDGE, GLOW_BLUR, GLOW_WIDTH, GOLD, MIDDLE, PRINTS, painted, paintIn, wayMiddle } from '../core/litMap';
import { FIRST_NAME, Look as MapLook } from '../core/posterMap';
import { Marker as Look, onFoot, walkerOf } from '../core/vehicleMarkers';
import { useLook } from '../services/mapLook';
import { useMapStyle } from '../services/mapStyle';
import { Poster, litPoster, posterFor, usePoster } from '../services/posterMap';
import { useMapLight, useSunDown } from '../services/sunMap';
import { mapShown } from '../services/guidance';
import { useApp } from '../state/store';
import { MapFigure } from './MapFigure';
import { MapLamps } from './MapLamps';
import { MapSource, SteadyLayer as Layer } from './MapSource';
import { useReduceMotion } from './TripMap';
import { FindingWay } from './FindingWay';
import { useMapVeil } from './MapVeil';
import { MapCredit } from './Sky';
import { centreFor, viewOf } from '../core/tripStory';

const none: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
const FEET = { 'rlt-m-prints': require('../../assets/markers/prints.png') as number };
const lineOf = (l: LonLat[]): GeoJSON.FeatureCollection => (l.length > 1 ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { icon: 'rlt-m-prints', o: 1 }, geometry: { type: 'LineString', coordinates: l } }] } : none);
const cap = { 'line-cap': 'round', 'line-join': 'round' } as const;
const wide = (k: number) => ['interpolate', ['linear'], ['zoom'], 8, 3 * k, 13, 6 * k, 16, 13 * k, 19, 26 * k] as any;

const glance = new globalThis.Map<MapLook, Poster>();
const forGlance = (of: Poster): Poster => { let p = glance.get(of.look); if (!p) glance.set(of.look, (p = { ...of, look: glanceLook(of.look) })); return p; };
/**
 * The same map as the main one: the day map by day, and the one after sunset from about six, or whichever they picked there. Only its
 * sky is deepened where the words sit (core/guideCam.ts). Where the main map has no picture of its own, the gulf's colours.
 */
export function useGuidePoster(): Poster {
  const own = usePoster('sun'), down = useSunDown(true), light = useMapLight(), gulf = posterFor('gulf');
  return forGlance(own ?? ((light === 'auto' ? down : light === 'night') ? litPoster(gulf) : gulf));
}
/** A line of sky above the map, with the sun on the horizon. */
export function Sky({ poster: { look }, height, children }: { poster: Poster; height: number; children?: React.ReactNode }) {
  return (
    <View style={{ height, overflow: 'hidden' }}>
      <LinearGradient colors={look.sky} locations={[0, 0.55, 1]} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
      <View style={{ position: 'absolute', right: '12%', bottom: -26, width: 64, height: 64, borderRadius: 32, backgroundColor: look.sun }} />
      {children}
    </View>
  );
}

interface Props {
  poster: Poster; plan: RoutePlan | null; to: LonLat; walk: boolean;
  /** being guided now: the map leans back and follows. Without it the whole way is shown from above */
  live?: { nav: NavState; view: NavView; fix: NavFix | null } | null;
  height: number;
  /** what covers the bottom of the map, so its credit stays readable */
  under?: number;
  /** the way is being worked out from here: until it is known, a soft line goes from here to the flag */
  finding?: LonLat | null;
  /** another way is being looked for: this one stays where it is, fainter */
  old?: boolean;
}
/** Low on the screen, so most of what's shown is what's coming. The map is simply taller than its window. */
const LOW = 0.62;

/**
 * The map behind the directions: a poster map (core/posterMap.ts) with the way to go drawn boldly on it, and
 * your own chosen vehicle or walker in front of you. The vehicle is an ordinary picture that stays put while
 * the phone's own map glides under it, so nothing has to be redrawn for it to move.
 */
export const GuideMap = memo(function GuideMap({ poster, plan, to, walk, live, height, under = 0, finding = null, old = false }: Props) {
  const { width } = useWindowDimensions(), { look } = poster, mine = useLook(), still = useReduceMotion(), { onDidFailLoadingMap } = useMapStyle();
  const cam = useRef<CameraRef>(null), at = useRef<Moving | null>(null), last = useRef(0);
  const [turned, setTurned] = useState(0);
  const veil = useMapVeil(look.land, look.night, !live);
  const chase = !!live && live.view.phase !== 'arrived' && !still, tall = chase ? Math.round(height * LOW * 2) : height;
  const me: LonLat | null = live ? live.fix?.lonlat ?? null : null, fix = live?.fix ?? null;

  useEffect(() => {
    if (!live || !plan || !fix || live.view.phase === 'arrived') return;
    const ms = last.current ? Math.min(1500, Math.max(300, fix.t - last.current)) : 0; last.current = fix.t;
    const now = guideCam(plan, live.nav, live.view, { at: fix.lonlat, speed: fix.speed, heading: fix.heading }, at.current, ms, walk, width), { rate: _, ...c } = now;
    const first = !at.current;
    at.current = now;
    // the lamps and the figure need it to the degree only: on a straight street nothing is drawn a second time for it
    setTurned((was) => { const is = still ? 0 : c.bearing; return bearingDiff(was, is) < 1 ? was : is; });
    if (still) cam.current?.jumpTo({ ...c, bearing: 0, pitch: 0 });
    else if (first) cam.current?.jumpTo(c);
    else cam.current?.easeTo({ ...c, duration: ms + 60, easing: 'linear' });
  }, [fix?.t, plan]);
  // the whole way, from above
  const whole = !live || live.view.phase === 'arrived';
  // both ends, while the way between them is being worked out. Moved by hand, the map no longer stands where the line does, so it goes
  const ends = !live && !plan ? finding : null, [moved, setMoved] = useState(false);
  const between = useMemo(() => {
    const v = ends && viewOf([ends, to], { width, height: height - 70 - 50 - under }, 50, 15.5);
    return v && { center: centreFor(v.center, v.zoom, (50 + under - 70) / 2), zoom: v.zoom };
  }, [ends?.[0], ends?.[1], to[0], to[1], width, height, under]);
  useEffect(() => { if (between) { setMoved(false); if (still) cam.current?.jumpTo({ ...between, pitch: 0, bearing: 0 }); else cam.current?.easeTo({ ...between, pitch: 0, bearing: 0, duration: 500, easing: 'ease' }); } }, [between]);
  useEffect(() => {
    if (!whole || between) return;
    const pts = live ? [to] : plan?.route.line ?? [to];
    let w = 180, s = 90, e = -180, n = -90;
    for (const [x, y] of pts) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
    const id = setTimeout(() => { if (pts.length < 2) cam.current?.easeTo({ center: to, zoom: 15.5, pitch: 0, bearing: 0, padding: { top: 40, bottom: under, left: 0, right: 0 }, duration: 900 }); else cam.current?.fitBounds([w, s, e, n], { padding: { top: 70, bottom: 50 + under, left: 50, right: 50 }, duration: 900 }); }, 250);
    return () => clearTimeout(id);
  }, [whole, plan, height, !between]);

  const colour = useApp((s) => s.me.color), { line: ink, edge } = wayAhead(look, walk), full = useMemo(() => (plan ? lineOf(plan.route.line) : none), [plan]);
  const done = useMemo(() => (live && plan && live.view.phase === 'following' ? lineOf(justDone(plan, live.nav.along)) : none), [plan, live?.nav.along]);
  // the street lights come on behind them; the same list again until one more does, so the map isn't handed anything new
  const had = useRef<RoadLamp[]>([]);
  const lamps = useMemo(() => {
    const now = live && plan && live.view.phase === 'following' ? lampsGone(plan, live.nav.along, still ? wayOn(plan, live.nav.along) : turned, walk, fix?.speed ?? 0) : [];
    return (had.current = now.map((l) => l.id).join() === had.current.map((l) => l.id).join() ? had.current : now);
  }, [plan, still, live?.nav.along, live?.view.phase, turned, walk, fix?.speed]);
  if (live) mapShown(chase, lamps.length);
  const turn = live && plan && live.view.phase === 'following' && live.view.next && live.view.next.turn !== 'arrive' ? placeOn(plan, live.view.next.at) : null;
  const dot = useMemo((): GeoJSON.FeatureCollection => (turn ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: turn } }] } : none), [turn?.[0], turn?.[1]]);
  const start = useMemo(() => ({ center: me ?? plan?.route.line[0] ?? to, zoom: live ? 16.5 : 11, bearing: 0, pitch: 0 }), []);
  return (
    <View style={{ height, overflow: 'hidden', backgroundColor: look.land }}>
      <View style={{ height: tall }}>
        <Map style={{ flex: 1 }} mapStyle={poster.mapStyle} onDidFailLoadingMap={onDidFailLoadingMap} onDidFinishLoadingMap={veil.came} onRegionWillChange={between ? (e) => { if (e.nativeEvent.userInteraction) setMoved(true); } : undefined} logo={false} attribution={false} compass={false} scaleBar={false} touchRotate={false} touchPitch={false} dragPan={whole} touchZoom={whole}>
          <Camera ref={cam} initialViewState={start} />
          <MapSource id="guide-way" data={full}>
            <Layer id="guide-way-edge" type="line" beforeId={FIRST_NAME} layout={cap} paint={{ 'line-color': edge, 'line-opacity': old ? 0.35 : 1, 'line-width': wide(1.5) }} />
            <Layer id="guide-way-line" type="line" beforeId={FIRST_NAME} layout={cap} paint={{ 'line-color': ink, 'line-opacity': old ? 0.45 : 1, 'line-width': wide(1) }} />
          </MapSource>
          <Images images={FEET} />
          {/* behind them: the street they have just driven, gold, with the paint down its middle in their own colour or their footprints, as on every other map */}
          <MapSource id="guide-done" data={done}>
            <Layer id="guide-done-light" type="line" beforeId={FIRST_NAME} layout={{ ...cap, visibility: look.night ? 'visible' : 'none' }} paint={{ 'line-color': GOLD.glow, 'line-opacity': 0.34, 'line-blur': GLOW_BLUR, 'line-width': GLOW_WIDTH }} />
            <Layer id="guide-done-edge" type="line" beforeId={FIRST_NAME} layout={cap} paint={{ 'line-color': GOLD.edge, 'line-width': wide(1.5) }} />
            <Layer id="guide-done-line" type="line" beforeId={FIRST_NAME} layout={cap} paint={{ 'line-color': GOLD.road, 'line-width': wide(1.24) }} />
            <Layer id="guide-done-middle" type="line" beforeId={FIRST_NAME} layout={cap} paint={wayMiddle(wide(1.24 * MIDDLE))} />
            <Layer id="guide-done-paint-edge" type="line" minzoom={DASH.from} beforeId={FIRST_NAME} layout={{ ...cap, visibility: walk ? 'none' : 'visible' }} paint={{ 'line-color': GOLD.edge, 'line-opacity': paintIn(), 'line-width': painted(DASH.width * DASH.edge), 'line-dasharray': DASHES_EDGE }} />
            <Layer id="guide-done-paint" type="line" minzoom={DASH.from} beforeId={FIRST_NAME} layout={{ ...cap, visibility: walk ? 'none' : 'visible' }} paint={{ 'line-color': colour, 'line-opacity': paintIn(), 'line-width': painted(DASH.width), 'line-dasharray': DASHES }} />
            <Layer id="guide-done-prints" type="symbol" minzoom={DASH.from} beforeId={FIRST_NAME} layout={{ ...PRINTS.layout, visibility: walk ? 'visible' : 'none' }} paint={PRINTS.paint} />
          </MapSource>
          {live && !whole ? <MapLamps id="guide-lamps" lamps={lamps} night={look.night} bearing={turned} under={FIRST_NAME} /> : null}
          <MapSource id="guide-turn" data={dot}><Layer id="guide-turn-dot" type="circle" paint={{ 'circle-color': edge, 'circle-stroke-color': ink, 'circle-stroke-width': 4, 'circle-radius': 7, 'circle-pitch-alignment': 'map' }} /></MapSource>
          <Marker id="guide-to" lngLat={to} anchor="bottom">
            <Flag look={look} edge={edge} />
          </Marker>
          {live && still && me ? <Marker id="guide-me" lngLat={me} anchor="center"><You m={walk ? walkerOf(mine) : mine.drive} heading={fix?.heading ?? null} color={ink} /></Marker> : null}
        </Map>{veil.over}{between && !moved ? <FindingWay from={ends!} to={to} view={between} width={width} height={height} flag={<Flag look={look} edge={edge} />} /> : null}<MapCredit left bottom={tall - height + under + 6} />
      </View>
      {chase ? <LinearGradient pointerEvents="none" colors={[look.sky[2], `${look.sky[2]}A6`, `${look.sky[2]}00`]} locations={[0, 0.3, 1]} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: Math.round(height * 0.2) }} /> : null}
      {chase && me ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: tall / 2 - 60, height: 120, alignItems: 'center', justifyContent: 'center' }}>
          <You m={walk ? walkerOf(mine) : mine.drive} heading={facing(live!.view.phase === 'following' ? turned : fix?.heading ?? turned, turned)} color={ink} walking={walk && (fix?.speed ?? 0) > 0.4} lean={PITCH} />
        </View>
      ) : null}
    </View>
  );
});

/** Where they are going. */
const Flag = ({ look, edge }: { look: Poster['look']; edge: string }) => (
  <View style={{ alignItems: 'center' }}>
    <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: look.sun, borderWidth: 3, borderColor: edge, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="flag" size={22} color="#5A1508" /></View>
    <View style={{ width: 5, height: 14, backgroundColor: edge }} />
  </View>
);

/** The vehicle or walker chosen in Map look, seen from behind. */
function You({ m, heading, color, walking = false, lean = 0 }: { m: Look; heading: number | null; color: string; walking?: boolean; lean?: number }) {
  if (m === 'dot') return <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: color, borderWidth: 5, borderColor: '#FFFFFF' }} />;
  return <MapFigure marker={m} heading={heading} walking={walking} size={onFoot(m) ? 92 : 112} lean={lean} />;
}
