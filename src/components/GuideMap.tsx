import { Ionicons } from '@expo/vector-icons';
import { Camera, CameraRef, Layer, Map, Marker } from '@maplibre/maplibre-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { Moving, PITCH, facing } from '../core/chase';
import { LonLat } from '../core/geo';
import { sunDown } from '../core/sun';
import { glanceLook, guideCam, justDone, lampsGone, placeOn } from '../core/guideCam';
import type { RoadLamp } from '../core/lampsAhead';
import { NavFix, NavState, NavView, RoutePlan } from '../core/navigation';
import { FIRST_NAME, Look as MapLook, LookId, RED_NIGHT, mix } from '../core/posterMap';
import { Marker as Look, onFoot, walkerOf } from '../core/vehicleMarkers';
import { useLook } from '../services/mapLook';
import { useMapNight, useMapStyle } from '../services/mapStyle';
import { Poster, posterFor, usePoster } from '../services/posterMap';
import { MapFigure } from './MapFigure';
import { MapLamps } from './MapLamps';
import { MapSource } from './MapSource';
import { useReduceMotion } from './TripMap';
import { MapCredit } from './Sky';

const none: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
const lineOf = (l: LonLat[]): GeoJSON.FeatureCollection => (l.length > 1 ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: l } }] } : none);
const cap = { 'line-cap': 'round', 'line-join': 'round' } as const;
const wide = (k: number) => ['interpolate', ['linear'], ['zoom'], 8, 3 * k, 13, 6 * k, 16, 13 * k, 19, 26 * k] as any;

const glance = new globalThis.Map<MapLook, Poster>();
const forGlance = (id: LookId, night = false): Poster => { const of = posterFor(id, night); let p = glance.get(of.look); if (!p) glance.set(of.look, (p = { ...of, look: glanceLook(of.look) })); return p; };
/**
 * Easiest to read wins on this screen: Gulf by day, or Red Earth for someone who picked it (its lower sky is deepened
 * under the words, core/guideCam.ts), and After dark once the sun is down there or for someone who keeps a dark map.
 */
export function useGuidePoster(at: LonLat | null | undefined): Poster {
  const p = usePoster(), night = useMapNight(), [, look] = useState(0);
  useEffect(() => { const id = setInterval(() => look((n) => n + 1), 60_000); return () => clearInterval(id); }, []);
  return forGlance((p ? p.look.id === 'dark' : night) || (at && sunDown(at, new Date())) ? 'dark' : p?.look.id === 'red' ? 'red' : 'gulf', p?.look === RED_NIGHT);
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
}
/** Low on the screen, so most of what's shown is what's coming. The map is simply taller than its window. */
const LOW = 0.62;

/**
 * The map behind the directions: a poster map (core/posterMap.ts) with the way to go drawn boldly on it, and
 * your own chosen vehicle or walker in front of you. The vehicle is an ordinary picture that stays put while
 * the phone's own map glides under it, so nothing has to be redrawn for it to move.
 */
export const GuideMap = memo(function GuideMap({ poster, plan, to, walk, live, height, under = 0 }: Props) {
  const { width } = useWindowDimensions(), { look } = poster, mine = useLook(), still = useReduceMotion(), { onDidFailLoadingMap } = useMapStyle();
  const cam = useRef<CameraRef>(null), at = useRef<Moving | null>(null), last = useRef(0);
  const [turned, setTurned] = useState(0);
  const chase = !!live && live.view.phase !== 'arrived' && !still, tall = chase ? Math.round(height * LOW * 2) : height;
  const me: LonLat | null = live ? live.fix?.lonlat ?? null : null, fix = live?.fix ?? null;

  useEffect(() => {
    if (!live || !plan || !fix || live.view.phase === 'arrived') return;
    const ms = last.current ? Math.min(1500, Math.max(300, fix.t - last.current)) : 0; last.current = fix.t;
    const now = guideCam(plan, live.nav, live.view, { at: fix.lonlat, speed: fix.speed, heading: fix.heading }, at.current, ms, walk, width), { rate: _, ...c } = now;
    const first = !at.current;
    at.current = now; setTurned(still ? 0 : c.bearing);
    if (still) cam.current?.jumpTo({ ...c, bearing: 0, pitch: 0 });
    else if (first) cam.current?.jumpTo(c);
    else cam.current?.easeTo({ ...c, duration: ms + 60, easing: 'linear' });
  }, [fix?.t, plan]);
  // the whole way, from above
  const whole = !live || live.view.phase === 'arrived';
  useEffect(() => {
    if (!whole) return;
    const pts = live ? [to] : plan?.route.line ?? [to];
    let w = 180, s = 90, e = -180, n = -90;
    for (const [x, y] of pts) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
    const id = setTimeout(() => { if (pts.length < 2) cam.current?.easeTo({ center: to, zoom: 15.5, pitch: 0, bearing: 0, padding: { top: 40, bottom: under, left: 0, right: 0 }, duration: 900 }); else cam.current?.fitBounds([w, s, e, n], { padding: { top: 70, bottom: 50 + under, left: 50, right: 50 }, duration: 900 }); }, 250);
    return () => clearTimeout(id);
  }, [whole, plan, height]);

  const ink = walk ? look.travel.walking : look.travel.driving, full = useMemo(() => (plan ? lineOf(plan.route.line) : none), [plan]);
  const done = useMemo(() => (live && plan && live.view.phase === 'following' ? lineOf(justDone(plan, live.nav.along)) : none), [plan, live?.nav.along]);
  // the street lights come on behind them; the same list again until one more does, so the map isn't handed anything new
  const had = useRef<RoadLamp[]>([]);
  const lamps = useMemo(() => {
    const now = chase && plan && live!.view.phase === 'following' ? lampsGone(plan, live!.nav.along, turned, walk, fix?.speed ?? 0) : [];
    return (had.current = now.map((l) => l.id).join() === had.current.map((l) => l.id).join() ? had.current : now);
  }, [plan, chase, live?.nav.along, live?.view.phase, turned, walk, fix?.speed]);
  const turn = live && plan && live.view.phase === 'following' && live.view.next && live.view.next.turn !== 'arrive' ? placeOn(plan, live.view.next.at) : null;
  const dot = useMemo((): GeoJSON.FeatureCollection => (turn ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: turn } }] } : none), [turn?.[0], turn?.[1]]);
  const start = useMemo(() => ({ center: me ?? plan?.route.line[0] ?? to, zoom: live ? 16.5 : 11, bearing: 0, pitch: 0 }), []);
  return (
    <View style={{ height, overflow: 'hidden', backgroundColor: look.land }}>
      <View style={{ height: tall }}>
        <Map style={{ flex: 1 }} mapStyle={poster.mapStyle} onDidFailLoadingMap={onDidFailLoadingMap} logo={false} attribution={false} compass={false} scaleBar={false} touchRotate={false} touchPitch={false} dragPan={whole} touchZoom={whole}>
          <Camera ref={cam} initialViewState={start} />
          <MapSource id="guide-way" data={full}>
            <Layer id="guide-way-edge" type="line" beforeId={FIRST_NAME} layout={cap} paint={{ 'line-color': look.travelEdge, 'line-width': wide(1.5) }} />
            <Layer id="guide-way-line" type="line" beforeId={FIRST_NAME} layout={cap} paint={{ 'line-color': ink, 'line-width': wide(1) }} />
          </MapSource>
          <MapSource id="guide-done" data={done}><Layer id="guide-done-line" type="line" beforeId={FIRST_NAME} layout={cap} paint={{ 'line-color': mix(look.land, look.travelEdge, 0.55), 'line-width': wide(1.02) }} /></MapSource>
          {chase ? <MapLamps id="guide-lamps" lamps={lamps} night={look.night} bearing={turned} under={FIRST_NAME} /> : null}
          <MapSource id="guide-turn" data={dot}><Layer id="guide-turn-dot" type="circle" paint={{ 'circle-color': look.travelEdge, 'circle-stroke-color': ink, 'circle-stroke-width': 4, 'circle-radius': 7, 'circle-pitch-alignment': 'map' }} /></MapSource>
          <Marker id="guide-to" lngLat={to} anchor="bottom">
            <View style={{ alignItems: 'center' }}>
              <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: look.sun, borderWidth: 3, borderColor: look.travelEdge, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="flag" size={22} color="#5A1508" /></View>
              <View style={{ width: 5, height: 14, backgroundColor: look.travelEdge }} />
            </View>
          </Marker>
          {live && still && me ? <Marker id="guide-me" lngLat={me} anchor="center"><You m={walk ? walkerOf(mine) : mine.drive} heading={fix?.heading ?? null} color={ink} /></Marker> : null}
        </Map><MapCredit left bottom={tall - height + under + 6} />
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

/** The vehicle or walker chosen in Map look, seen from behind. */
function You({ m, heading, color, walking = false, lean = 0 }: { m: Look; heading: number | null; color: string; walking?: boolean; lean?: number }) {
  if (m === 'dot') return <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: color, borderWidth: 5, borderColor: '#FFFFFF' }} />;
  return <MapFigure marker={m} heading={heading} walking={walking} size={onFoot(m) ? 92 : 112} lean={lean} />;
}
