import { Images, Layer, useCurrentPosition } from '@maplibre/maplibre-react-native';
import { MapSource } from './MapSource';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, AppState } from 'react-native';
import { LonLat } from '../core/geo';
import { LiveMember, LiveSession, memberLine, visible } from '../core/live';
import { LastTrip, MeRec, QUIET_MS, Seen, WALKED_M, meLook, stepSeen } from '../core/meOnMap';
import { Marker, Motion, accuracyRing, behind, courseOfTrack, fadingTrail, metresPerPoint, onFoot, spriteOf, stepMotion, trailMetres, walkerOf } from '../core/vehicleMarkers';
import { REACH_M, REACH_PAUSED_M, recent, tripLine, upToThem } from '../core/tripLine';
import { STEPS } from '../data/markerArt';
import { Picture, artOf, ready, useFigures } from '../services/figures';
import { useEye } from '../state/mapState';
import { useLive } from '../services/live';
import { lastTrip, useLook } from '../services/mapLook';
import { UNDER_NAMES, UNDER_PLACES, useMapStyle } from '../services/mapStyle';
import { useApp } from '../state/store';
import { useTripShape } from '../state/trip';
import { useTheme } from '../theme';
import { DASH, GOLD, PRINTS, trackPaint } from '../core/litMap';
import { onForget } from '../state/forget';

type Drawn = Exclude<Marker, 'dot'>;
/** The picture for lists and choices: a three-quarter view. */
export const markerPicture = (m: Drawn): Picture => artOf(m)[spriteOf(m, null, 0).n];
const imageName = (m: Drawn, n: number) => `rlt-m-${m}-${n}`;
const SETS = new globalThis.Map<Drawn, Record<string, number | { source: Picture }>>();
const setOf = (m: Drawn) => { let x = SETS.get(m); if (!x) { x = Object.fromEntries(artOf(m).map((v, n) => [imageName(m, n), typeof v === 'number' ? v : { source: v }])); SETS.set(m, x); } return x; };
const COMMON = { 'rlt-m-nib': require('../../assets/markers/nib.png') as number, 'rlt-m-steps': STEPS, 'rlt-m-prints': require('../../assets/markers/prints.png') as number };
/** Only the markers in use are loaded: yours for driving and walking, and those of people sharing with you. */
export function MarkerImages({ sessions }: { sessions: LiveSession[] }) {
  const look = useLook();
  const all: Marker[] = [look.drive, walkerOf(look), ...sessions.flatMap((s) => s.members.map((m) => m.marker))];
  useFigures(...all);
  const ids = [...new Set(all.map(ready))].filter((m): m is Drawn => m !== 'dot').sort();
  return <><Images images={COMMON} />{ids.map((m) => <Images key={m} images={setOf(m)} />)}</>;
}

/** Left foot, right foot, while somebody on foot is moving and the map is really being looked at. */
function useStride(on: boolean): 0 | 1 | 2 {
  const [n, setN] = useState(false);
  const [front, setFront] = useState(AppState.currentState !== 'background');
  useEffect(() => { const s = AppState.addEventListener('change', (x) => setFront(x === 'active')); return () => s.remove(); }, []);
  useEffect(() => {
    if (!on || !front) return;
    const timer = setInterval(() => setN((x) => !x), 420);
    return () => clearInterval(timer);
  }, [on, front]);
  return !on ? 0 : n ? 1 : 2;
}
/** The phone's "reduce motion" setting. */
export function useStill(): boolean {
  const [still, setStill] = useState(false);
  useEffect(() => {
    let on = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => { if (on) setStill(v); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setStill);
    return () => { on = false; sub.remove(); };
  }, []);
  return still;
}

const z = (...stops: number[]) => ['interpolate', ['linear'], ['zoom'], ...stops] as any;
const DISC = z(7, 6, 10, 9, 13, 16, 17, 19);
const FAR = 10; // zoomed out past this, everyone is a small dot
const SIZE = z(10, 0.55, 13, 0.8, 16, 1, 18, 1.15);
const PERSON = z(10, 0.7, 13, 0.95, 16, 1.2, 18, 1.35);
const isDot = ['==', ['get', 'icon'], ''] as any;
const isPart = (p: 'me' | 'way' | 'gold' | 'red' | 'steps') => ['==', ['get', 'part'], p] as any; // you, and the light up to you, share a source
const DOTS = [0.01, 2.6];
const HEARD_M = 50; // a position less sure than this isn't added to the trip (hooks/useLiveTracking.ts), so no light goes to it either
const NIB_AT = z(10, 0.6, 13, 1, 17, 1.15);
const emptyFC: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

/** Slides the marker to each new position over most of a second (a few steps, easy on the battery); jumps when far or when motion is reduced. */
function useGlide(to: LonLat | null, still: boolean, steps = 12): LonLat | null {
  const [p, setP] = useState(to);
  const last = useRef(to);
  useEffect(() => {
    const from = last.current;
    const put = (x: LonLat | null) => { last.current = x; setP(x); };
    if (!to || !from || still || Math.abs(to[0] - from[0]) + Math.abs(to[1] - from[1]) > 0.003) { put(to); return; }
    let k = 0;
    const timer = setInterval(() => { k++; put([from[0] + ((to[0] - from[0]) * k) / steps, from[1] + ((to[1] - from[1]) * k) / steps]); if (k >= steps) clearInterval(timer); }, 840 / steps);
    return () => clearInterval(timer);
  }, [to?.[0], to?.[1], still]);
  return still ? to : p;
}

/** What is standing under a marker: a pale pad with a soft dark edge, so it reads on a light or a dark map and no trail or route shows through it. */
const PAD = z(10, 12, 13, 17, 16, 22, 18, 25);
const PAD_EDGE = z(10, 16, 13, 22, 16, 28, 18, 32);
const BODY = 27; // half a vehicle's length on the screen, in points
const hasPicture = ['!=', ['get', 'icon'], ''] as any;
/** (the opacities come from the point too: see below) */
/** On the lit map you stand in a pool of light instead, and what is under you can be read through it. */
const POOL = { 'circle-color': GOLD.glow, 'circle-opacity': ['*', ['get', 'o'], 0.9] as any, 'circle-pitch-alignment': 'map', 'circle-radius': z(10, 16, 13, 24, 16, 36, 18, 52), 'circle-blur': 0.9, 'circle-stroke-color': ['get', 'color'] as any, 'circle-stroke-opacity': 0, 'circle-stroke-width': 0 } as any;
const Pad = ({ id, lit = false }: { id: string; lit?: boolean }) => (
  <>
    <Layer id={`${id}-shade`} type="circle" minzoom={FAR} filter={hasPicture} paint={{ 'circle-color': '#14201A', 'circle-opacity': ['*', ['get', 'o'], lit ? 0 : 0.42] as any, 'circle-pitch-alignment': 'map', 'circle-radius': PAD_EDGE, 'circle-blur': 0.75 }} />
    <Layer id={`${id}-pad`} type="circle" minzoom={FAR} filter={hasPicture} paint={lit ? POOL : { 'circle-color': '#FBF9F3', 'circle-opacity': ['*', ['get', 'o'], 0.94] as any, 'circle-pitch-alignment': 'map', 'circle-radius': PAD, 'circle-blur': 0.12, 'circle-stroke-color': ['get', 'color'] as any, 'circle-stroke-opacity': ['get', 'o'] as any, 'circle-stroke-width': 2.5 }} />
  </>
);

// kept between maps, so opening another one doesn't forget that you'd parked and walked
let seen: Seen | null = null;
let last: { trip: LastTrip | null } | null = null;
onForget(() => { seen = null; last = null; });

/** Is the app being looked at? */
function useFront(): boolean {
  const [front, setFront] = useState(AppState.currentState !== 'background');
  useEffect(() => { const s = AppState.addEventListener('change', (x) => setFront(x !== 'background')); return () => s.remove(); }, []);
  return front;
}
/** The points of the trip being recorded. With the app away they stay as they were, so nothing is drawn for nobody; on coming back they are the newest at once. */
function useLiveTrack(on = true): LonLat[] | null {
  const front = useFront(), held = useRef<LonLat[] | null>(null);
  const track = useApp((s) => (!on || !s.recording ? null : !front ? held.current : s.live.track));
  held.current = track;
  return track;
}

/** On foot, as far as the trip's line is concerned: a walk, or a drive whose driver has parked and walked on. */
const afoot = (r: { journeyId: string; activity?: 'walk' }) => r.activity === 'walk' || (seen?.key === r.journeyId && seen.travel.as === 'walk');
/** Opaque, and the same for both pieces: where they meet nothing shows. By day it is the strongest line on the map from every height: bold dashes, on a strip that sets it off from the road and from the roads of other days. */
const WIDE = [6, 3.2, 10, 4.2, 14, 5.6, 16, 7, 18, 10];
const TRACK = { layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-width': z(...WIDE), 'line-dasharray': [1.9, 2] }, strip: z(...WIDE.map((n, i) => (i % 2 ? n + 3.4 : n))) } as const;
/**
 * The line of the trip so far. By day it is the red one, over the names too, so nothing breaks it; on the lit map it is gold. By day, on foot, it hands over to the footsteps before it reaches you, so they are never drawn on top of each other.
 * What is further back is a piece of its own, left alone for a hundred positions at a time (core/tripLine.ts).
 */
export function TrackLine({ track: given, lit = false, edge = '#FFFFFF' }: { track?: LonLat[] | 'live' | null; /** on the map with their roads lit: the light comes on behind them, right up to where they are */ lit?: boolean; /** what sets the day's line off from the ground */ edge?: string }) {
  const growing = useLiveTrack(given === 'live'), track = given === 'live' ? growing : given;
  const t = useTheme();
  const { trail } = useLook();
  const { zoom } = useEye();
  const rec = useTripShape();
  const pieces = useRef(tripLine()).current;
  const { older, newest } = useMemo(() => {
    const lat = track?.[track.length - 1]?.[1] ?? 0, got = !!rec && afoot(rec);
    const more = !lit && trail && got && rec?.state === 'recording' && zoom >= 13 ? Math.min(trailMetres(zoom, lat), rec.activity === 'walk' ? Infinity : WALKED_M) : 0;
    return pieces.draw(rec?.journeyId ?? '', track ?? [], 0, more); // MeMarker brings the rest of it right up to them
  }, [track, trail, rec?.journeyId, rec?.state, rec?.activity, zoom, lit]);
  const color = useApp((s) => s.me.color), walk = rec?.activity === 'walk';
  // everything is said in both looks, so that changing the look leaves nothing behind
  const on = useMemo(() => trackPaint(color, walk), [color, walk]), paint = on.dashes, red = { ...TRACK.paint, 'line-color': t.record } as any, strip = { 'line-color': edge, 'line-opacity': 1, 'line-width': TRACK.strip };
  // a map pays for every layer it shows, an empty one too: with no trip under way, none of these is
  const some = (track?.length ?? 0) > 1, so = (on: boolean) => (some && on ? 'visible' : 'none') as 'visible' | 'none';
  const cap = { ...TRACK.layout, visibility: so(lit) }, line = { ...TRACK.layout, visibility: so(!lit) }, prints = { ...PRINTS.layout, visibility: so(lit && walk) };
  // the light of both pieces first, then what is painted on them, so neither ever falls on the other's dashes. Each says which one it goes
  // just under, and waits for it: a phone may put up either piece first, and the strip once came out on top of its own dashes
  return (
    <>
      <MapSource id="rlt-track" data={older as any}>
        <Layer id="rlt-track-light" beforeId="rlt-track-now-light" type="line" layout={cap} paint={on.light} />
        <Layer id="rlt-track-gold" beforeId="rlt-track-now-gold" type="line" layout={cap} paint={on.gold} />
        <Layer id="rlt-track-middle" beforeId="rlt-track-now-middle" type="line" layout={cap} paint={on.middle} />
        <Layer id="rlt-track-line" beforeId={UNDER_PLACES} type="line" layout={cap} paint={paint} />
        <Layer id="rlt-track-prints" beforeId={UNDER_PLACES} type="symbol" minzoom={DASH.from} layout={prints} paint={PRINTS.paint} />
        <Layer id="rlt-track-strip" beforeId="rlt-track-now-strip" type="line" layout={line} paint={strip} />
        <Layer id="rlt-track-red" beforeId="rlt-track-now-red" type="line" layout={line} paint={red} />
      </MapSource>
      <MapSource id="rlt-track-now" data={newest as any}>
        <Layer id="rlt-track-now-light" beforeId="rlt-track-gold" type="line" layout={cap} paint={on.light} />
        <Layer id="rlt-track-now-gold" beforeId="rlt-track-middle" type="line" layout={cap} paint={on.gold} />
        <Layer id="rlt-track-now-middle" beforeId={UNDER_NAMES} type="line" layout={cap} paint={on.middle} />
        <Layer id="rlt-track-now-line" beforeId={UNDER_PLACES} type="line" layout={cap} paint={paint} />
        <Layer id="rlt-track-now-prints" beforeId={UNDER_PLACES} type="symbol" minzoom={DASH.from} layout={prints} paint={PRINTS.paint} />
        <Layer id="rlt-track-now-strip" beforeId="rlt-track-red" type="line" layout={line} paint={strip} />
        <Layer id="rlt-track-now-red" beforeId={UNDER_PLACES} type="line" layout={line} paint={red} />
      </MapSource>
    </>
  );
}

/** You: your vehicle or walker facing your direction, how sure the GPS is, and puffs or footsteps along the road just travelled. */
export function MeMarker({ lit = false, closes = false, edge = '#FFFFFF' }: { /** as TrackLine's */ edge?: string; /** on the map with their roads lit */ lit?: boolean; /** the trip being recorded is on this map (TrackLine): its light comes right up to them */ closes?: boolean }) {
  const look = useLook(), t = useTheme();
  const me = useApp((s) => s.me);
  const recording = useTripShape();
  const live = useLive();
  const track = useLiveTrack();
  const pos = useCurrentPosition();
  const motion = useRef<Motion | null>(null);
  const still = useStill();
  const eye = useEye();
  const [, again] = useState(0);
  useEffect(() => { if (!recording) lastTrip().then((trip) => { last = { trip }; }, () => { last = { trip: null }; }).then(() => again((n) => n + 1)); }, [recording?.journeyId]);
  // no new position for a while (a tunnel, a phone at rest): draw once more, standing still
  useEffect(() => { const timer = setTimeout(() => again((n) => n + 1), QUIET_MS + 200); return () => clearTimeout(timer); }, [pos]);
  const c = pos?.coords;
  const rec: MeRec | null = recording ? { id: recording.journeyId, paused: recording.state === 'paused', checking: recording.phase === 'checking', activity: recording.activity } : null;
  const m = useMemo(() => {
    if (!pos || !c) return null;
    const fix = { t: pos.timestamp, lat: c.latitude, lon: c.longitude, speed: c.speed ?? null, heading: c.heading ?? null, acc: c.accuracy ?? null };
    motion.current = stepMotion(motion.current, fix);
    if (last || rec) seen = stepSeen(seen, fix, rec, last?.trip ?? null);
    return motion.current;
  }, [pos, rec?.id, rec?.checking, rec?.activity, last]);
  const at: LonLat | null = c ? [c.longitude, c.latitude] : null;
  const ring = useMemo((): GeoJSON.FeatureCollection => {
    const r = at && accuracyRing(at, c?.accuracy ?? null);
    return r ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { o: 1, color: me.color }, geometry: { type: 'Polygon', coordinates: [r] } }] } : emptyFC;
  }, [pos, me.color]);
  const sharing = live.sessions.some((s) => s.members.some((x) => x.me && x.sharing));
  const you = meLook(look, { rec, seen, motion: m, now: Date.now(), shared: sharing ? live.travel : null });
  const id = ready(you.id);
  useFigures(you.id);
  // on the main map the trip's own line goes right up to them, and only on foot, for the footsteps, does it stop short (TrackLine): said by the same rule, so there is never a hole
  const left = !closes ? you.trail : look.trail && recording?.state === 'recording' && afoot(recording) ? 'steps' : null;
  const trail = useMemo((): GeoJSON.FeatureCollection => {
    const lat = track?.[track.length - 1]?.[1] ?? 0;
    return {
      type: 'FeatureCollection',
      features: lit /* the light is behind them already */ || !left || !track ? [] : fadingTrail(behind(recent(track, Math.max(120, BODY * metresPerPoint(eye.zoom, lat)) + trailMetres(eye.zoom, lat)), closes ? 0 : BODY * metresPerPoint(eye.zoom, lat)), Math.min(closes && recording?.activity !== 'walk' ? WALKED_M : you.trailMax, trailMetres(eye.zoom, lat)))
        .map((x) => ({ type: 'Feature', properties: { o: closes ? 0.9 /* they carry the trip's line on: fading, it looked like a gap */ : x.o, walk: left === 'steps' ? 1 : 0, icon: 'rlt-m-steps' }, geometry: { type: 'LineString', coordinates: [...x.line].reverse() } })),
    };
  }, [track, left, you.trailMax, eye.zoom, lit, closes]);
  const heading = m?.heading ?? (recording ? courseOfTrack(track) : null);
  const way = closes && !!recording && (track?.length ?? 0) > 1;
  // (one step fewer while it brings the light along, for the one redraw a newly recorded point costs)
  const shown = useGlide(at, still, way ? 11 : 12);
  const stride = useStride(you.stride && !still);
  const pic = id === 'dot' ? null : spriteOf(id, heading, eye.bearing, stride);
  const arrow = heading != null && you.moving;
  // pictures and opacity both come from the point's own properties: with either fixed in the layer, the
  // Android emulator draws nothing at all (seen in two walkthroughs), so no layer here fixes them
  const room = eye.zoom < FAR || (lit && !recording) ? 'rlt-m-nib' : '';
  const reach = (c?.accuracy ?? 0) > HEARD_M ? 0 : recording?.state === 'recording' ? REACH_M : REACH_PAUSED_M;
  const end = lit ? 'way' : left && eye.zoom >= 13 ? 'steps' : 'red';
  const light = useMemo((): GeoJSON.Feature[] => {
    if (!way || !shown || !track) return [];
    const x = upToThem(track, shown, reach), none = { o: 0, room: '', faint: 0, color: me.color, icon: '', walk: 0, turn: 0, nib: '', print: 'rlt-m-steps' };
    return ([[end, x.way], ['gold', end === 'way' ? x.gold : []]] as const).filter(([, l]) => l.length > 1).map(([part, coordinates]) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates }, properties: { ...none, part } }));
  }, [way, end, track, shown?.[0], shown?.[1], reach, me.color]);
  // one source for both, so the light costs the map no redraw of its own: it moves as they do
  const point = useMemo((): GeoJSON.FeatureCollection => (!shown ? emptyFC : {
    type: 'FeatureCollection',
    features: [...light, { type: 'Feature', geometry: { type: 'Point', coordinates: shown }, properties: { part: 'me', o: 1, room, faint: 0.01, color: me.color, icon: id === 'dot' ? '' : imageName(id, pic!.n), walk: onFoot(id) ? 1 : 0, turn: pic?.turn ?? heading ?? 0, nib: id === 'dot' && arrow ? 'rlt-m-nib' : '' } }],
  }), [light, shown?.[0], shown?.[1], me.color, id, heading, arrow, pic?.n, pic?.turn, room]);
  const on = useMemo(() => trackPaint(me.color, recording?.activity === 'walk'), [me.color, recording?.activity]);
  const so = (on: boolean) => ({ ...TRACK.layout, visibility: (way && on ? 'visible' : 'none') as 'visible' | 'none' }), cap = so(lit), red = so(!lit);
  return (
    <>
      <MapSource id="rlt-me-trail" data={trail}>
        <Layer id="rlt-me-trail-edge" type="line" minzoom={12} filter={['==', ['get', 'walk'], 0] as any} layout={{ 'line-cap': 'round' }}
          paint={{ 'line-color': '#6F675A', 'line-opacity': ['get', 'o'] as any, 'line-width': 7.5, 'line-dasharray': [0.01, 2.08] }} />
        <Layer id="rlt-me-trail-line" type="line" minzoom={12} filter={['==', ['get', 'walk'], 0] as any} layout={{ 'line-cap': 'round' }}
          paint={{ 'line-color': '#FFFFFF', 'line-opacity': ['get', 'o'] as any, 'line-width': 6, 'line-dasharray': DOTS }} />
        <Layer id="rlt-me-steps" type="symbol" minzoom={12} filter={['==', ['get', 'walk'], 1] as any}
          layout={{ 'symbol-placement': 'line', 'symbol-spacing': 24, 'icon-image': ['get', 'icon'] as any, 'icon-size': 1, 'icon-allow-overlap': true, 'icon-ignore-placement': true }} paint={{ 'icon-opacity': ['get', 'o'] as any }} />
      </MapSource>
      <MapSource id="rlt-me-ring" data={ring}>
        <Layer id="rlt-me-ring-fill" type="fill" paint={{ 'fill-color': me.color, 'fill-opacity': 0.14 }} />
        <Layer id="rlt-me-ring-edge" type="line" paint={{ 'line-color': '#FFFFFF', 'line-opacity': 0.75, 'line-width': 4 }} />
        <Layer id="rlt-me-ring-line" type="line" paint={{ 'line-color': me.color, 'line-opacity': 0.9, 'line-width': 1.8 }} />
      </MapSource>
      <MapSource id="rlt-me" data={point}>
        {/* the last of the light, each part among the trip's own (TrackLine) */}
        <Layer id="rlt-me-way-light" beforeId="rlt-track-gold" type="line" filter={isPart('way')} layout={cap} paint={on.light} />
        <Layer id="rlt-me-way-gold" beforeId="rlt-track-middle" type="line" filter={isPart('gold')} layout={cap} paint={on.gold} />
        <Layer id="rlt-me-way-middle" beforeId={UNDER_NAMES} type="line" filter={isPart('way')} layout={cap} paint={on.middle} />
        <Layer id="rlt-me-way-line" beforeId={UNDER_PLACES} type="line" filter={isPart('way')} layout={cap} paint={on.dashes} />
        {/* by day: what the trail behind them is made of, on up to them */}
        <Layer id="rlt-me-way-strip" beforeId="rlt-track-red" type="line" filter={isPart('red')} layout={red} paint={{ 'line-color': edge, 'line-opacity': 1, 'line-width': TRACK.strip }} />
        <Layer id="rlt-me-way-red" beforeId={UNDER_PLACES} type="line" filter={isPart('red')} layout={red} paint={{ ...TRACK.paint, 'line-color': t.record } as any} />
        <Layer id="rlt-me-way-steps" type="symbol" minzoom={12} filter={isPart('steps')}
          layout={{ 'symbol-placement': 'line', 'symbol-spacing': 24, 'icon-image': ['get', 'print'] as any, 'icon-size': 1, 'icon-allow-overlap': true, 'icon-ignore-placement': true, visibility: red.visibility }} paint={{ 'icon-opacity': 0.85 }} />
        <Layer id="rlt-me-far" type="circle" maxzoom={FAR} filter={isPart('me')} paint={{ 'circle-color': ['get', 'color'] as any, 'circle-opacity': ['get', 'o'] as any, 'circle-radius': DISC, 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 2.5 }} />
        {/* a mark too faint to see that takes the space, so a town's name steps aside for the dot, and on the lit map a street's for the person standing there */}
        <Layer id="rlt-me-room" type="symbol" filter={['!=', ['get', 'room'], ''] as any} layout={{ 'icon-image': ['get', 'room'] as any, 'icon-size': 1.2, 'icon-allow-overlap': true, 'icon-ignore-placement': false }} paint={{ 'icon-opacity': ['get', 'faint'] as any }} />
        <Pad id="rlt-me" lit={lit} />
        <Layer id="rlt-me-nib" type="symbol" filter={['!=', ['get', 'nib'], ''] as any}
          layout={{ 'icon-image': ['get', 'nib'] as any, 'icon-size': NIB_AT, 'icon-offset': [0, -21], 'icon-rotate': ['get', 'turn'] as any, 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true }} paint={{ 'icon-opacity': ['get', 'o'] as any }} />
        <Layer id="rlt-me-disc" type="circle" minzoom={FAR} filter={['all', isPart('me'), isDot] as any} paint={{ 'circle-color': ['get', 'color'] as any, 'circle-opacity': ['get', 'o'] as any, 'circle-radius': DISC, 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 2.5 }} />
        <Layer id="rlt-me-vehicle" type="symbol" minzoom={FAR} filter={['all', ['!=', ['get', 'icon'], ''], ['==', ['get', 'walk'], 0]] as any}
          layout={{ 'icon-image': ['get', 'icon'] as any, 'icon-size': SIZE, 'icon-rotate': ['get', 'turn'] as any, 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true }} paint={{ 'icon-opacity': ['get', 'o'] as any }} />
        <Layer id="rlt-me-walk" type="symbol" minzoom={FAR} filter={['==', ['get', 'walk'], 1] as any}
          layout={{ 'icon-image': ['get', 'icon'] as any, 'icon-size': PERSON, 'icon-offset': [0, -9], 'icon-rotation-alignment': 'viewport', 'icon-allow-overlap': true, 'icon-ignore-placement': true }} paint={{ 'icon-opacity': ['get', 'o'] as any }} />
      </MapSource>
    </>
  );
}

/** Everyone sharing with you right now, each in their own colour, with their name and how old it is. */
export function PeopleLayers({ sessions, now, onPress }: { sessions: LiveSession[]; now: number; onPress?: (s: LiveSession, m: LiveMember) => void }) {
  const t = useTheme();
  const list = useMemo(() => sessions.flatMap((s) => visible(s, now).filter((m) => !m.me).map((m) => ({ s, m }))), [sessions, now]);
  const eye = useEye();
  const drawn = useFigures(...list.map(({ m }) => m.marker));
  const still = useStill();
  const stride = useStride(!still && list.some(({ m }) => onFoot(m.marker) && m.pos!.moving && memberLine(m, now).fresh !== 'old'));
  const fc = useMemo((): GeoJSON.FeatureCollection => ({
    type: 'FeatureCollection',
    features: list.map(({ s, m }) => {
      const l = memberLine(m, now), old = l.fresh === 'old', p = m.pos!, as = ready(m.marker);
      const pic = as === 'dot' ? null : spriteOf(as, p.heading, eye.bearing, p.moving && !old ? stride : 0);
      return {
        type: 'Feature', geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
        properties: {
          key: `${s.id}|${m.id}`, color: m.color, name: m.name, line: `${l.state} · ${l.when}${l.rough ? '\nrough location' : ''}`, o: old ? 0.6 : 1,
          icon: as === 'dot' ? '' : imageName(as, pic!.n), walk: onFoot(m.marker) ? 1 : 0, turn: pic?.turn ?? p.heading ?? 0, nib: m.marker === 'dot' && p.heading != null && !old && p.moving ? 'rlt-m-nib' : '',
        },
      };
    }),
  }), [list, now, eye.bearing, stride, drawn]);
  const rings = useMemo((): GeoJSON.FeatureCollection => ({
    type: 'FeatureCollection',
    features: list.flatMap(({ m }) => { const r = accuracyRing([m.pos!.lon, m.pos!.lat], m.pos!.acc); return r ? [{ type: 'Feature' as const, properties: { color: m.color }, geometry: { type: 'Polygon' as const, coordinates: [r] } }] : []; }),
  }), [list]);
  const trails = useMemo((): GeoJSON.FeatureCollection => ({
    type: 'FeatureCollection',
    features: list.filter(({ m }) => m.pos!.trail.length > 1).map(({ m }) => ({ type: 'Feature', properties: { color: m.color, o: memberLine(m, now).fresh === 'old' ? 0.35 : 0.8, walk: onFoot(m.marker) ? 1 : 0, icon: 'rlt-m-steps' }, geometry: { type: 'LineString', coordinates: m.pos!.trail } })),
  }), [list]);
  const meets = useMemo((): GeoJSON.FeatureCollection => ({
    type: 'FeatureCollection',
    features: sessions.filter((s) => s.meeting && s.endsAt > now).map((s) => ({ type: 'Feature', properties: { o: 1, name: s.meeting!.name ?? 'Meeting place' }, geometry: { type: 'Point', coordinates: [s.meeting!.lon, s.meeting!.lat] } })),
  }), [sessions, now]);
  const { halo, label } = useMapStyle().ink;
  return (
    <>
      <MapSource id="rlt-people-trails" data={trails}>
        <Layer id="rlt-people-trail" type="line" minzoom={11} filter={['==', ['get', 'walk'], 0] as any} layout={{ 'line-cap': 'round' }} paint={{ 'line-color': ['get', 'color'] as any, 'line-opacity': ['get', 'o'] as any, 'line-width': 5, 'line-dasharray': DOTS }} />
        <Layer id="rlt-people-steps" type="symbol" minzoom={13} filter={['==', ['get', 'walk'], 1] as any}
          layout={{ 'symbol-placement': 'line', 'symbol-spacing': 24, 'icon-image': ['get', 'icon'] as any, 'icon-size': 1, 'icon-allow-overlap': true, 'icon-ignore-placement': true }} paint={{ 'icon-opacity': ['get', 'o'] as any }} />
      </MapSource>
      <MapSource id="rlt-people-rings" data={rings}>
        <Layer id="rlt-people-ring" type="fill" paint={{ 'fill-color': ['get', 'color'] as any, 'fill-opacity': 0.13 }} />
      </MapSource>
      <MapSource id="rlt-meeting" data={meets}>
        <Layer id="rlt-meeting-disc" type="circle" paint={{ 'circle-color': t.cta, 'circle-radius': z(7, 6, 13, 12), 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 }} />
        <Layer id="rlt-meeting-core" type="circle" paint={{ 'circle-color': '#fff', 'circle-radius': z(7, 2, 13, 4) }} />
        <Layer id="rlt-meeting-name" type="symbol" minzoom={9} layout={{ 'text-field': ['get', 'name'] as any, 'text-font': ['Noto Sans Bold'], 'text-size': 13, 'text-anchor': 'top', 'text-offset': [0, 1.2], 'text-max-width': 10, 'text-optional': true }}
          paint={{ 'text-color': label, 'text-halo-color': halo, 'text-halo-width': 2, 'text-opacity': ['get', 'o'] as any }} />
      </MapSource>
      <MapSource id="rlt-people" data={fc} hitbox={{ top: 22, bottom: 22, left: 22, right: 22 }}
        onPress={(e) => {
          const key = String((e.nativeEvent.features?.[0]?.properties as any)?.key ?? '');
          const hit = list.find((x) => `${x.s.id}|${x.m.id}` === key);
          if (hit) onPress?.(hit.s, hit.m);
        }}>
        <Layer id="rlt-people-far" type="circle" maxzoom={FAR} paint={{ 'circle-color': ['get', 'color'] as any, 'circle-opacity': ['get', 'o'] as any, 'circle-radius': DISC, 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 2.5 }} />
        <Pad id="rlt-people" />
        <Layer id="rlt-people-nib" type="symbol" filter={['!=', ['get', 'nib'], ''] as any}
          layout={{ 'icon-image': ['get', 'nib'] as any, 'icon-size': NIB_AT, 'icon-offset': [0, -21], 'icon-rotate': ['get', 'turn'] as any, 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true }} paint={{ 'icon-opacity': ['get', 'o'] as any }} />
        <Layer id="rlt-people-disc" type="circle" minzoom={FAR} filter={isDot} paint={{ 'circle-color': ['get', 'color'] as any, 'circle-opacity': ['get', 'o'] as any, 'circle-radius': DISC, 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 2.5 }} />
        <Layer id="rlt-people-vehicle" type="symbol" minzoom={FAR} filter={['all', ['!=', ['get', 'icon'], ''], ['==', ['get', 'walk'], 0]] as any}
          layout={{ 'icon-image': ['get', 'icon'] as any, 'icon-size': SIZE, 'icon-rotate': ['get', 'turn'] as any, 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true }} paint={{ 'icon-opacity': ['get', 'o'] as any }} />
        <Layer id="rlt-people-walk" type="symbol" minzoom={FAR} filter={['==', ['get', 'walk'], 1] as any}
          layout={{ 'icon-image': ['get', 'icon'] as any, 'icon-size': PERSON, 'icon-offset': [0, -9], 'icon-rotation-alignment': 'viewport', 'icon-allow-overlap': true, 'icon-ignore-placement': true }} paint={{ 'icon-opacity': ['get', 'o'] as any }} />
        {/* names collapse zoomed out; how old it is appears closer in */}
        <Layer id="rlt-people-name" type="symbol" minzoom={8} maxzoom={12}
          layout={{ 'text-field': ['get', 'name'] as any, 'text-font': ['Noto Sans Bold'], 'text-size': 12.5, 'text-anchor': 'top', 'text-offset': [0, 1.7], 'text-optional': true }}
          paint={{ 'text-color': label, 'text-halo-color': halo, 'text-halo-width': 2, 'text-opacity': ['get', 'o'] as any }} />
        <Layer id="rlt-people-label" type="symbol" minzoom={12}
          layout={{ 'text-field': ['format', ['get', 'name'], { 'font-scale': 1 }, '\n', {}, ['get', 'line'], { 'font-scale': 0.85 }] as any, 'text-font': ['Noto Sans Bold'], 'text-size': 13.5, 'text-anchor': 'top', 'text-offset': [0, 2.1], 'text-max-width': 16, 'text-optional': true }}
          paint={{ 'text-color': label, 'text-halo-color': halo, 'text-halo-width': 2, 'text-opacity': ['get', 'o'] as any }} />
      </MapSource>
    </>
  );
}
