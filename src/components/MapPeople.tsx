import { GeoJSONSource, Images, Layer, useCurrentPosition } from '@maplibre/maplibre-react-native';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { LonLat } from '../core/geo';
import { LiveMember, LiveSession, memberLine, visible } from '../core/live';
import { MarkerId, Motion, accuracyRing, fadingTrail, markerFor, onFoot, stepMotion, travelMarker } from '../core/vehicleMarkers';
import { useLive } from '../services/live';
import { useLook } from '../services/mapLook';
import { useApp } from '../state/store';
import { WANDER_AMBER, useTheme } from '../theme';

/** Vehicles seen from above, pointing north (tools/markers). */
export const MARKER_ART: Record<Exclude<MarkerId, 'dot'>, number> = {
  car: require('../../assets/markers/car.png'), '4wd': require('../../assets/markers/fourwd.png'), motorbike: require('../../assets/markers/motorbike.png'),
  campervan: require('../../assets/markers/campervan.png'), caravan: require('../../assets/markers/caravan.png'), truck: require('../../assets/markers/truck.png'),
  bicycle: require('../../assets/markers/bicycle.png'), walk: require('../../assets/markers/walk.png'),
  walkhat: require('../../assets/markers/walkhat.png'), walkumbrella: require('../../assets/markers/walkumbrella.png'), walkdog: require('../../assets/markers/walkdog.png'),
};
const IMAGES = { ...Object.fromEntries(Object.entries(MARKER_ART).map(([k, v]) => [`rlt-m-${k}`, v])), 'rlt-m-nib': require('../../assets/markers/nib.png') } as Record<string, number>;
export const MarkerImages = () => <Images images={IMAGES} />;

const z = (...stops: number[]) => ['interpolate', ['linear'], ['zoom'], ...stops] as any;
const DISC = z(7, 6, 10, 9, 13, 16, 17, 19);
const GLYPH = z(10, 0.45, 13, 0.76, 17, 0.9);
const NIB_AT = z(10, 0.6, 13, 1, 17, 1.15);
const emptyFC: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

/** Slides the marker to each new position over most of a second (a few steps, easy on the battery); jumps when far or when motion is reduced. */
function useGlide(to: LonLat | null, still: boolean): LonLat | null {
  const [p, setP] = useState(to);
  const last = useRef(to);
  useEffect(() => {
    const from = last.current;
    const put = (x: LonLat | null) => { last.current = x; setP(x); };
    if (!to || !from || still || Math.abs(to[0] - from[0]) + Math.abs(to[1] - from[1]) > 0.003) { put(to); return; }
    let k = 0;
    const timer = setInterval(() => { k++; put([from[0] + ((to[0] - from[0]) * k) / 12, from[1] + ((to[1] - from[1]) * k) / 12]); if (k >= 12) clearInterval(timer); }, 70);
    return () => clearInterval(timer);
  }, [to?.[0], to?.[1], still]);
  return p;
}

/** You: the chosen vehicle turning with your direction, how sure the GPS is, and a short fading trail. */
export function MeMarker() {
  const t = useTheme();
  const look = useLook();
  const me = useApp((s) => s.me);
  const activity = useApp((s) => s.recording?.activity);
  const recording = useApp((s) => s.recording?.state === 'recording');
  const live = useLive();
  const track = useApp((s) => (s.recording ? s.live.track : null));
  const pos = useCurrentPosition();
  const motion = useRef<Motion | null>(null);
  const [still, setStill] = useState(false); // the phone's "reduce motion" setting
  useEffect(() => {
    let on = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => { if (on) setStill(v); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setStill);
    return () => { on = false; sub.remove(); };
  }, []);
  const c = pos?.coords;
  const m = useMemo(() => {
    if (!pos || !c) return null;
    motion.current = stepMotion(motion.current, { t: pos.timestamp, lat: c.latitude, lon: c.longitude, speed: c.speed ?? null, heading: c.heading ?? null, acc: c.accuracy ?? null });
    return motion.current;
  }, [pos]);
  const at: LonLat | null = c ? [c.longitude, c.latitude] : null;
  const ring = useMemo((): GeoJSON.FeatureCollection => {
    const r = at && accuracyRing(at, c?.accuracy ?? null);
    return r ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [r] } }] } : emptyFC;
  }, [pos]);
  const trail = useMemo((): GeoJSON.FeatureCollection => ({
    type: 'FeatureCollection',
    features: !look.trail || !recording || !track ? [] : fadingTrail(track).map((x) => ({ type: 'Feature', properties: { o: x.o }, geometry: { type: 'LineString', coordinates: x.line } })),
  }), [track, look.trail, recording]);
  const sharing = live.sessions.some((s) => s.members.some((m) => m.me && m.sharing));
  const id = sharing && activity !== 'walk' ? travelMarker(look, live.travel) : markerFor(look, activity); // the same one they see
  const heading = m?.heading ?? null;
  const shown = useGlide(at, still);
  // pictures and opacity both come from the point's own properties: with either fixed in the layer, the
  // Android emulator draws nothing at all (seen in two walkthroughs), so no layer here fixes them
  const point = useMemo((): GeoJSON.FeatureCollection => (!shown ? emptyFC : {
    type: 'FeatureCollection',
    features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: shown }, properties: { o: 1, color: me.color, icon: id === 'dot' ? '' : `rlt-m-${id}`, walk: onFoot(id) ? 1 : 0, turn: heading ?? 0, nib: heading == null ? '' : 'rlt-m-nib' } }],
  }), [shown?.[0], shown?.[1], me.color, id, heading]);
  return (
    <>
      <GeoJSONSource id="rlt-me-trail" data={trail}>
        <Layer id="rlt-me-trail-glow" type="line" minzoom={12} layout={{ 'line-join': 'round' }}
          paint={{ 'line-color': WANDER_AMBER, 'line-opacity': ['*', ['get', 'o'], 0.45] as any, 'line-width': z(12, 6, 16, 16), 'line-blur': z(12, 3, 16, 7) }} />
        <Layer id="rlt-me-trail-line" type="line" minzoom={12} layout={{ 'line-join': 'round' }}
          paint={{ 'line-color': '#FFF3D6', 'line-opacity': ['get', 'o'] as any, 'line-width': z(12, 1.6, 16, 4) }} />
      </GeoJSONSource>
      <GeoJSONSource id="rlt-me-ring" data={ring}>
        <Layer id="rlt-me-ring-fill" type="fill" paint={{ 'fill-color': me.color, 'fill-opacity': 0.13 }} />
        <Layer id="rlt-me-ring-line" type="line" paint={{ 'line-color': me.color, 'line-opacity': 0.4, 'line-width': 1 }} />
      </GeoJSONSource>
      <GeoJSONSource id="rlt-me" data={point}>
        <Layer id="rlt-me-shadow" type="circle" paint={{ 'circle-color': '#000', 'circle-opacity': 0.2, 'circle-blur': 0.6, 'circle-radius': z(7, 9, 10, 13, 13, 22, 17, 26), 'circle-pitch-alignment': 'map' }} />
        <Layer id="rlt-me-nib" type="symbol" filter={['!=', ['get', 'nib'], ''] as any}
          layout={{ 'icon-image': ['get', 'nib'] as any, 'icon-size': NIB_AT, 'icon-offset': [0, -21], 'icon-rotate': ['get', 'turn'] as any, 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true }} paint={{ 'icon-opacity': ['get', 'o'] as any }} />
        <Layer id="rlt-me-disc" type="circle" paint={{ 'circle-color': ['get', 'color'] as any, 'circle-radius': DISC, 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 2.5 }} />
        <Layer id="rlt-me-glyph" type="symbol" minzoom={10} filter={['all', ['!=', ['get', 'icon'], ''], ['==', ['get', 'walk'], 0]] as any}
          layout={{ 'icon-image': ['get', 'icon'] as any, 'icon-size': GLYPH, 'icon-rotate': ['get', 'turn'] as any, 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true }} paint={{ 'icon-opacity': ['get', 'o'] as any }} />
        <Layer id="rlt-me-walk" type="symbol" minzoom={10} filter={['==', ['get', 'walk'], 1] as any}
          layout={{ 'icon-image': ['get', 'icon'] as any, 'icon-size': GLYPH, 'icon-allow-overlap': true, 'icon-ignore-placement': true }} paint={{ 'icon-opacity': ['get', 'o'] as any }} />
      </GeoJSONSource>
    </>
  );
}

/** Everyone sharing with you right now, each in their own colour, with their name and how old it is. */
export function PeopleLayers({ sessions, now, onPress }: { sessions: LiveSession[]; now: number; onPress?: (s: LiveSession, m: LiveMember) => void }) {
  const t = useTheme();
  const list = useMemo(() => sessions.flatMap((s) => visible(s, now).filter((m) => !m.me).map((m) => ({ s, m }))), [sessions, now]);
  const fc = useMemo((): GeoJSON.FeatureCollection => ({
    type: 'FeatureCollection',
    features: list.map(({ s, m }) => {
      const l = memberLine(m, now), old = l.fresh === 'old', p = m.pos!;
      return {
        type: 'Feature', geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
        properties: {
          key: `${s.id}|${m.id}`, color: m.color, name: m.name, line: `${l.state} · ${l.when}${l.rough ? '\nrough location' : ''}`, o: old ? 0.6 : 1,
          icon: m.marker === 'dot' ? '' : `rlt-m-${m.marker}`, walk: onFoot(m.marker) ? 1 : 0, turn: p.heading ?? 0, nib: p.heading != null && !old && p.moving ? 'rlt-m-nib' : '',
        },
      };
    }),
  }), [list, now]);
  const rings = useMemo((): GeoJSON.FeatureCollection => ({
    type: 'FeatureCollection',
    features: list.flatMap(({ m }) => { const r = accuracyRing([m.pos!.lon, m.pos!.lat], m.pos!.acc); return r ? [{ type: 'Feature' as const, properties: { color: m.color }, geometry: { type: 'Polygon' as const, coordinates: [r] } }] : []; }),
  }), [list]);
  const trails = useMemo((): GeoJSON.FeatureCollection => ({
    type: 'FeatureCollection',
    features: list.filter(({ m }) => m.pos!.trail.length > 1).map(({ m }) => ({ type: 'Feature', properties: { color: m.color }, geometry: { type: 'LineString', coordinates: m.pos!.trail } })),
  }), [list]);
  const meets = useMemo((): GeoJSON.FeatureCollection => ({
    type: 'FeatureCollection',
    features: sessions.filter((s) => s.meeting && s.endsAt > now).map((s) => ({ type: 'Feature', properties: { o: 1, name: s.meeting!.name ?? 'Meeting place' }, geometry: { type: 'Point', coordinates: [s.meeting!.lon, s.meeting!.lat] } })),
  }), [sessions, now]);
  const halo = t.dark ? '#1B2620' : '#FBF7EE';
  return (
    <>
      <GeoJSONSource id="rlt-people-trails" data={trails}>
        <Layer id="rlt-people-trail" type="line" minzoom={11} layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': ['get', 'color'] as any, 'line-opacity': 0.45, 'line-width': 4, 'line-dasharray': [0.4, 1.8] }} />
      </GeoJSONSource>
      <GeoJSONSource id="rlt-people-rings" data={rings}>
        <Layer id="rlt-people-ring" type="fill" paint={{ 'fill-color': ['get', 'color'] as any, 'fill-opacity': 0.13 }} />
      </GeoJSONSource>
      <GeoJSONSource id="rlt-meeting" data={meets}>
        <Layer id="rlt-meeting-disc" type="circle" paint={{ 'circle-color': t.cta, 'circle-radius': z(7, 6, 13, 12), 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 }} />
        <Layer id="rlt-meeting-core" type="circle" paint={{ 'circle-color': '#fff', 'circle-radius': z(7, 2, 13, 4) }} />
        <Layer id="rlt-meeting-name" type="symbol" minzoom={9} layout={{ 'text-field': ['get', 'name'] as any, 'text-font': ['Noto Sans Bold'], 'text-size': 13, 'text-anchor': 'top', 'text-offset': [0, 1.2], 'text-max-width': 10, 'text-optional': true }}
          paint={{ 'text-color': t.text, 'text-halo-color': halo, 'text-halo-width': 2, 'text-opacity': ['get', 'o'] as any }} />
      </GeoJSONSource>
      <GeoJSONSource id="rlt-people" data={fc} hitbox={{ top: 22, bottom: 22, left: 22, right: 22 }}
        onPress={(e) => {
          const key = String((e.nativeEvent.features?.[0]?.properties as any)?.key ?? '');
          const hit = list.find((x) => `${x.s.id}|${x.m.id}` === key);
          if (hit) onPress?.(hit.s, hit.m);
        }}>
        <Layer id="rlt-people-nib" type="symbol" filter={['!=', ['get', 'nib'], ''] as any}
          layout={{ 'icon-image': ['get', 'nib'] as any, 'icon-size': NIB_AT, 'icon-offset': [0, -21], 'icon-rotate': ['get', 'turn'] as any, 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true }} paint={{ 'icon-opacity': ['get', 'o'] as any }} />
        <Layer id="rlt-people-disc" type="circle" paint={{ 'circle-color': ['get', 'color'] as any, 'circle-opacity': ['get', 'o'] as any, 'circle-radius': DISC, 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 2.5 }} />
        <Layer id="rlt-people-glyph" type="symbol" minzoom={10} filter={['all', ['!=', ['get', 'icon'], ''], ['==', ['get', 'walk'], 0]] as any}
          layout={{ 'icon-image': ['get', 'icon'] as any, 'icon-size': GLYPH, 'icon-rotate': ['get', 'turn'] as any, 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true }} paint={{ 'icon-opacity': ['get', 'o'] as any }} />
        <Layer id="rlt-people-walk" type="symbol" minzoom={10} filter={['==', ['get', 'walk'], 1] as any}
          layout={{ 'icon-image': ['get', 'icon'] as any, 'icon-size': GLYPH, 'icon-allow-overlap': true, 'icon-ignore-placement': true }} paint={{ 'icon-opacity': ['get', 'o'] as any }} />
        {/* names collapse zoomed out; how old it is appears closer in */}
        <Layer id="rlt-people-name" type="symbol" minzoom={8} maxzoom={12}
          layout={{ 'text-field': ['get', 'name'] as any, 'text-font': ['Noto Sans Bold'], 'text-size': 12.5, 'text-anchor': 'top', 'text-offset': [0, 1.3], 'text-optional': true }}
          paint={{ 'text-color': t.text, 'text-halo-color': halo, 'text-halo-width': 2, 'text-opacity': ['get', 'o'] as any }} />
        <Layer id="rlt-people-label" type="symbol" minzoom={12}
          layout={{ 'text-field': ['format', ['get', 'name'], { 'font-scale': 1 }, '\n', {}, ['get', 'line'], { 'font-scale': 0.85 }] as any, 'text-font': ['Noto Sans Bold'], 'text-size': 13.5, 'text-anchor': 'top', 'text-offset': [0, 1.65], 'text-max-width': 16, 'text-optional': true }}
          paint={{ 'text-color': t.text, 'text-halo-color': halo, 'text-halo-width': 2, 'text-opacity': ['get', 'o'] as any }} />
      </GeoJSONSource>
    </>
  );
}
