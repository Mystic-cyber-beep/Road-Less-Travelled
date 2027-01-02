import { WALK_COLOR } from '../core/walk';
import { Ionicons } from '@expo/vector-icons';
import { Camera, CameraRef, Layer, Map, MapRef, Marker, OfflineManager } from '@maplibre/maplibre-react-native';
import { MapCredit } from './Sky';
import { FollowLine } from './FollowLine';
import { MapSource } from './MapSource';
import { Image } from 'expo-image';
import Svg, { Circle, Line } from 'react-native-svg';
import React, { forwardRef, memo, useCallback, useState, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { useFocusEffect } from 'expo-router';
import { AppState, GestureResponderEvent, View, useWindowDimensions } from 'react-native';
import type { Edges, Spot } from '../core/mapSpot';
import { LonLat, haversine } from '../core/geo';
import { TRACING, trace } from '../services/trace';
import { PLACE_KINDS, Place, placeLabel } from '../core/places';
import { LiveMember, LiveSession } from '../core/live';
import { LiveLamps, RestingLamps } from './MapLamps';
import { FollowCamera } from './FollowCamera';
import { MarkerImages, MeMarker, PeopleLayers, TrackLine } from './MapPeople';
import { useExploredGeoJSON, useWalksGeoJSON } from '../hooks/useExplored';
import { categoryOf } from '../services/discoveries';
import { onMapIdle } from '../services/roadPrefetch';
import { mapState, moving, rememberView, setEye, settled } from '../state/mapState';
import { FOLLOW, beginFollow, clearOfPanel, hands, rightHeight } from '../services/followMe';
import { beforeTurning } from '../services/sunMap';
import { getHere } from '../services/exploreActions';
import { store, useApp } from '../state/store';
import { Cam } from '../core/chase';
import { DASH, GOLD, PRINTS, RANGE, SOLID, WALK_GOLD_DAY, wayMiddle } from '../core/litMap';
import { roadEdge } from '../core/posterMap';
import { MapName, STEM } from '../core/opening';
import { TOWN_NAMES, townSize } from '../core/posterMap';
import { Stem } from '../services/stems';
import { NO_ROADS, farLights } from '../services/roadLayer';
import { FarLights, OwnRoads, ROADS } from './OwnRoads';
import { UNDER_NAMES, UNDER_PLACES, useMapStyle } from '../services/mapStyle';
import { useReduceMotion } from './TripMap';
import { WANDER, useTheme } from '../theme';
import { T } from './ui';

export interface MapPin { id: string; lonlat: LonLat; category: string; ring?: string; onPress?: () => void }

export interface ExploreMapHandle {
  /** put these edges of the world in the part of the screen nothing covers */ frame: (b: [number, number, number, number], padding: Edges, pace?: number) => void;
  flyTo(p: LonLat, zoom?: number): void;
  /** `flat`: a leaning map (a trip under way) would put them lower than asked, under the card */
  fitTo(points: LonLat[], padding?: { top: number; bottom: number; left: number; right: number }, flat?: boolean): void;
  zoom(): Promise<number>;
  /** the towns named on a poster map as it is now, so nothing is stood on top of one */
  names(): Promise<MapName[] | null>;
  /** "Follow my location" was pressed: come down to the street, and to where the phone has just said they are */
  comeCloser(here?: LonLat): void;
}

interface Props {
  /** space kept clear at the bottom (the floating tab bar), so the map credit stays visible */
  bottomInset?: number;
  pins?: MapPin[];
  highlight?: LonLat[][]; // suggestion / journey lines
  highlightColor?: string;
  route?: LonLat[] | null;
  altRoute?: LonLat[] | LonLat[][] | null; // dashed line(s)
  destination?: LonLat | null;
  /** 'live': the trip being recorded, which draws itself as it grows without redrawing the map */
  track?: LonLat[] | 'live' | null;
  follow?: boolean;
  onFollowChange?: (f: boolean) => void;
  /** somebody moved or tapped the map */
  onTouched?: () => void;
  onPress?: (p: LonLat) => void;
  onLongPress?: (p: LonLat) => void;
  showExplored?: boolean;
  /** Only the routes recorded in a chosen day or period (replaces the lifetime roads while set). */
  rangeLines?: GeoJSON.FeatureCollection | null;
  /** Zoomed out (below 8): real coverage regions and your pin areas; tap to fly there. */
  world?: GeoJSON.FeatureCollection | null;
  onWorldPress?: (bbox: [number, number, number, number]) => void;
  interactive?: boolean;
  initial?: { center: LonLat; zoom: number };
  /** Download road data for the area in view once the map settles (main map only). */
  prefetchRoads?: boolean;
  /** Wander mode: unfamiliar roads stand out in pink at junction-level zoom. */
  wander?: boolean;
  /** Places worth exploring, drawn as clustered category pins. */
  places?: Place[];
  onPlacePress?: (p: Place) => void;
  /** The opening view: hold this camera, with only roads and photos on the map, until somebody moves it. */
  opening?: Cam | null;
  onSettle?: () => void;
  /** Photos standing on the map while it is zoomed out. */
  stems?: Stem[];
  onStem?: (s: Stem) => void;
  /** its picture couldn't be fetched: another can stand there instead */
  onStemGone?: (id: string) => void;
  /** How much bolder than usual their own roads are from far off (core/opening.ts boldness). */
  bold?: number;
  /** People sharing with you right now (live sharing). */
  people?: { sessions: LiveSession[]; now: number; onPress?: (s: LiveSession, m: LiveMember) => void } | null;
  /** Called when the map settles after moving: [west, south, east, north] and zoom. */
  /** what somebody asked to see: a pin with its name, whatever else the map is showing */ spots?: Spot[]; onSpot?: (s: Spot) => void;
  /** the map can be moved now: asked before that, it may not have heard */ onReady?: () => void;
  onRegionIdle?: (bounds: [number, number, number, number], zoom: number) => void;
}

// Keep more of the basemap's vector tiles on the phone (MapLibre's default is 50 MB), so
// places you've looked at before draw instantly instead of downloading again.
let cacheConfigured = false;
function configureTileCache() {
  if (cacheConfigured) return;
  cacheConfigured = true;
  OfflineManager.setMaximumAmbientCacheSize(300 * 1024 * 1024).catch(() => {});
}

/** How far the main map leans back on a poster map, in degrees: enough to feel like looking out over it, not enough to lose the names. */
const POSTER_LEAN = 45;
/** A walk on the lit map: a slightly slimmer gold way than a road, coming in softly, with footprints along it from close by. */
const WALK_LIT = {
  glow: { 'line-color': GOLD.glow, 'line-opacity': ['interpolate', ['linear'], ['zoom'], 11, 0, 12.5, 0.22, 15, 0.34, 18, 0.36], 'line-blur': ['interpolate', ['linear'], ['zoom'], 11, 6, 13, 9, 15, 16, 16, 23, 18, 52], 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 8, 13, 13, 15, 25, 16, 37, 18, 84] },
  way: { 'line-color': GOLD.road, 'line-opacity': ['interpolate', ['linear'], ['zoom'], 11, 0, 12.5, 1], 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.2, 14, 4, 16, 12, 18, 31, 19, 50], 'line-dasharray': SOLID },
  middle: wayMiddle(['interpolate', ['linear'], ['zoom'], 11, 0.7, 14, 2.3, 16, 7, 18, 18, 19, 29]),
};
/** Places are dots from here in; further out, photos stand for them (poster maps only). */
export const DOTS_FROM = 11;
const NOBODY: LiveSession[] = [];
const emptyFC: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
const lines = (ls: LonLat[][]): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: ls.filter((l) => l.length >= 2).map((coordinates) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } })),
});

/**
 * The map: OpenFreeMap vector basemap, unexplored roads (green, from the basemap's own road
 * data), explored roads in each person's colour, plus routes, discoveries and live track.
 */
export const ExploreMap = forwardRef<ExploreMapHandle, Props>(function ExploreMap(p, ref) {
  const t = useTheme();
  configureTileCache();
  const mapRef = useRef<MapRef>(null);
  const camRef = useRef<CameraRef>(null);
  // where this map is. mapState is shared with every other map in the app, and may be saying where one of those was
  const own = useRef({ center: p.initial?.center ?? mapState.center, zoom: p.initial?.zoom ?? mapState.zoom });
  const showUnexplored = useApp((s) => s.showUnexplored);
  const explored = useExploredGeoJSON();
  const walks = useWalksGeoJSON();
  const far = useMemo(() => farLights(explored, walks), [explored, walks]);
  const has = explored !== NO_ROADS && p.showExplored !== false;
  const ownMap = p.prefetchRoads !== false && p.interactive !== false; // the main map: only here is it dusk, and are there lamps
  const { mapStyle, onDidFailLoadingMap, ink, poster } = useMapStyle(ownMap && 'sun'), still = useReduceMotion();
  // the main map leans back a little on a poster map; flat for anyone who asked for less movement
  const lean = poster && !still && ownMap ? POSTER_LEAN : 0, leant = useRef(lean), tilted = useRef(0);
  // the opening view is put in place at once (Home is still over the map) and stands up into the working
  // map after the first touch, never during one
  const opening = p.opening ?? null, standUp = useRef(false), held = useRef(opening);
  held.current = opening;
  useEffect(() => { if (opening) { aside(); standUp.current = true; camRef.current?.jumpTo(opening); } }, [opening]);

  // following: first close enough to see the street, then the map goes along with each new position (FollowCamera.tsx, services/followMe.ts)
  const [tracking, setTracking] = useState(false), [nearer, setNearer] = useState(0), here = useRef<LonLat | null>(null), tracks = useRef(false); tracks.current = tracking;
  // pinching it keeps it following, at the height they pinched to; only one finger dragging it away lets go (followMe.ts hands).
  const trip = useApp((s) => s.recording?.journeyId ?? null), of = useRef(trip), chosen = useRef<number | null>(null);
  if (of.current !== trip) { of.current = trip; chosen.current = null; } // a new trip is first followed from the street
  const callOff = useRef<(() => void) | null>(null), [off, setOff] = useState(0), way = useRef<number | null>(null), saidAt = useRef(0);
  const byHand = useRef({ drag() {}, pinch(_: number) {} });
  byHand.current = {
    drag: () => { if (p.follow) p.onFollowChange?.(false); },
    pinch: (zoom) => { if (!p.follow) return; chosen.current = zoom; callOff.current?.(); setTracking(true); setOff((n) => n + 1); },
  };
  const [hand] = useState(() => hands({ zoom: () => own.current.zoom, drag: () => { trace('map-hand', { did: 'drag' }); byHand.current.drag(); }, pinch: (z) => { trace('map-hand', { did: 'pinch', zoom: z }); byHand.current.pinch(z); } }));
  useEffect(() => () => hand.stop(), []);
  useEffect(() => (ownMap ? beforeTurning(hand.free) : undefined), [ownMap]); // it never turns from day to night under somebody's fingers
  const fingers = (e: GestureResponderEvent) => hand.touch(e.nativeEvent.touches?.length ?? 0);

  useEffect(() => {
    const tilt = (at?: LonLat | null) => { standUp.current = false; tilted.current = Date.now() + FOLLOW.tilt; camRef.current?.easeTo({ center: at ?? own.current.center, zoom: own.current.zoom, pitch: lean, duration: FOLLOW.tilt }); };
    const turned = leant.current !== lean; leant.current = lean;
    if (!p.follow) { setTracking(false); if (turned) tilt(); return; }
    // to be tilted, still being tilted, or still lying as the opening view left it: that first, then follow. The next position
    // would cut those short, so it is put aside until they are done
    const first = turned || standUp.current || Date.now() < tilted.current;
    if (first || !rightHeight(own.current.zoom, chosen.current)) { tracks.current = false; setTracking(false); }
    const to = here.current; here.current = null; // once for each press
    return callOff.current = beginFollow({
      here: to, at: () => own.current.center,
      zoom: () => own.current.zoom, chosen: () => chosen.current, find: () => getHere({ ask: false }), track: () => { setTracking(true); setOff((n) => n + 1); }, tilt: first ? tilt : undefined,
      live: () => { const s = store.get(), l = s.live.track; return s.recording && l.length ? l[l.length - 1] : null; },
      front: () => AppState.currentState === 'active', whenFront: (f) => { const s = AppState.addEventListener('change', f); return () => s.remove(); },
      go: (c) => { standUp.current = false; camRef.current?.easeTo({ center: c, zoom: to && rightHeight(own.current.zoom, chosen.current) ? own.current.zoom : chosen.current ?? FOLLOW.to, pitch: lean, duration: FOLLOW.ms }); },
    });
  }, [p.follow, nearer, lean]);

  // (only ever said on a phone that needs it, and then to the end: the map isn't told of it otherwise)
  const { height: tall } = useWindowDimensions(), under = ownMap && trip && !opening ? clearOfPanel(tall, p.bottomInset ?? 0) : 0, needed = useRef(false);
  if (under) needed.current = true;
  const inset = useMemo(() => (needed.current ? { top: 0, right: 0, bottom: under, left: 0 } : undefined), [under]);
  const less = <T extends { bottom: number }>(x: T): T => (under ? { ...x, bottom: Math.max(20, x.bottom - under) } : x); // the map adds its own to it

  // asked anything before it has loaded, the map library closes the whole app on Android
  const alive = useRef(false); // it has shown itself somewhere, so it can be moved, also when it never finishes loading (no signal)
  // What is drawn can only be asked once this picture of it is finished. Android throws the picture away whenever the map is left,
  // or the app is, and asking before the new one is done closes the app too (1 Jan: one time in ten on coming back to the map)
  const [onShow, setOnShow] = useState(true);
  const drawn = useRef(false), front = useRef(false), finished = () => { if (front.current && AppState.currentState === 'active') drawn.current = true; };
  // With little signal a piece of the map is asked for until it comes, and until then the map never says it has finished, or loaded. It has been drawing
  // for a while by then, so it can be asked and pressed all the same: several pictures of it done, over two seconds and more.
  const mapReady = useRef(false), some = useRef({ n: 0, since: 0, early: false }), readyMap = () => (mapReady.current ? mapRef.current : null);
  const loaded = () => { mapReady.current = true; if (held.current) camRef.current?.jumpTo(held.current); p.onReady?.(); };
  const oneMore = () => {
    if ((mapReady.current && drawn.current) || !front.current || AppState.currentState !== 'active') return;
    const s = some.current, now = Date.now(); if (!s.n++) s.since = now;
    if (s.n >= 4 && now - s.since > 2500) { finished(); if (!mapReady.current) { s.early = true; loaded(); } }
  };
  const shown = useRef(mapStyle); if (shown.current !== mapStyle) { shown.current = mapStyle; drawn.current = false; some.current.n = 0; } // another map is put in its place (sunset): not drawn yet either
  useFocusEffect(useCallback(() => {
    front.current = true; drawn.current = false; some.current.n = 0; setOnShow(true);
    const sub = AppState.addEventListener('change', () => { drawn.current = false; some.current.n = 0; });
    return () => { front.current = false; drawn.current = false; setOnShow(false); sub.remove(); };
  }, []));
  const aside = () => { if (tracks.current) { tracks.current = false; p.onFollowChange?.(false); } }; // sent somewhere else: it would be pulled back at the next position
  useImperativeHandle(ref, () => ({
    comeCloser: (c) => { here.current = c ?? null; setNearer((n) => n + 1); },
    flyTo: (c, zoom) => { aside(); const up = standUp.current; standUp.current = false; camRef.current?.flyTo({ center: c, zoom: zoom ?? 14, duration: 1200, ...(up ? { pitch: lean } : {}) }); },
    fitTo: (pts, padding = { top: 160, bottom: 320, left: 50, right: 50 }, flat) => {
      if (!pts.length) return;
      aside();
      let w = 180, s = 90, e = -180, n = -90;
      for (const [x, y] of pts) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
      if (e - w < 0.002 && n - s < 0.002) return camRef.current?.flyTo({ center: [(w + e) / 2, (s + n) / 2], zoom: 15, duration: 1000 });
      camRef.current?.fitBounds([w, s, e, n], { padding: less(padding), duration: 1000, ...(flat ? { pitch: 0 } : {}) });
    },
    frame: (b, padding, pace = 1000) => { aside(); standUp.current = false; camRef.current?.fitBounds(b, { padding: less(padding), duration: pace, ...(lean ? { pitch: lean } : {}) }); },
    zoom: async () => (await readyMap()?.getZoom()) ?? own.current.zoom,
    names: async () => {
      const map = readyMap();
      if (!map || !drawn.current) return null;
      const [found, zoom] = await Promise.all([map.queryRenderedFeatures({ layers: TOWN_NAMES.map((n) => n.layer) }), map.getZoom()]);
      const seen = new Set<string>();
      return (found ?? []).flatMap((f): MapName[] => {
        const text = String(f.properties?.['name:en'] ?? f.properties?.['name:latin'] ?? f.properties?.name ?? '');
        if (f.geometry.type !== 'Point' || !text || seen.has(text)) return [];
        seen.add(text);
        return [{ at: f.geometry.coordinates as LonLat, text, size: townSize(String(f.properties?.class), zoom ?? own.current.zoom) }];
      });
    },
  }));

  // lamps on your own map, and only there: not over the picture behind Home, a chosen day, somebody else's roads, or the everyday map in Wander
  const mine = useApp((s) => s.viewMode.kind === 'me'), ownLamps = ownMap && mine && !opening && p.showExplored !== false && !p.rangeLines && (!!poster || !p.wander);
  const litMap = ownMap && !!poster?.lit, // by day it is the daytime map, as it was before there was a lit one
     goldWalk = litMap, casing = ink.casing, k = poster ? p.bold ?? 1 : 1;
  const goldDay = ownMap && !!poster && !litMap; // by day their own roads are gold too; the map itself, its lamps, its places and the trip being recorded are as they were
  const edge = !poster ? casing : poster.look.night ? poster.look.edge : poster.look.travelEdge; // what sets the trip being recorded off from the ground by day
  const routeFC = useMemo(() => (p.route ? lines([p.route]) : emptyFC), [p.route]);
  const altFC = useMemo(() => {
    const a = p.altRoute;
    if (!a || !a.length) return emptyFC;
    return Array.isArray(a[0][0]) ? lines(a as LonLat[][]) : lines([a as LonLat[]]);
  }, [p.altRoute]);
  const spotsFC = useMemo((): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: (p.spots ?? []).map((s) => ({ type: 'Feature', properties: { name: s.name }, geometry: { type: 'Point', coordinates: s.lonlat } })) }), [p.spots]);
  const hlFC = useMemo(() => (p.highlight ? lines(p.highlight) : emptyFC), [p.highlight]);
  const placeById = useMemo(() => new globalThis.Map((p.places ?? []).map((x) => [x.id, x])), [p.places]);
  const placesFC = useMemo((): GeoJSON.FeatureCollection => ({
    type: 'FeatureCollection',
    features: (p.places ?? []).filter((x) => !p.spots?.some((s) => (s.place?.id ?? s.id) === x.id)).map((x) => ({
      type: 'Feature', id: x.id,
      properties: { id: x.id, color: PLACE_KINDS[x.kind].color, label: placeLabel(x), named: x.name ? 1 : 0 },
      geometry: { type: 'Point', coordinates: x.lonlat },
    })),
  }), [p.places, p.spots]);
  /** a chosen day's own layers: none of them is shown, or paid for, until there is one */
  const day = (on: boolean) => ({ 'line-cap': 'round', 'line-join': 'round', visibility: p.rangeLines && on ? 'visible' : 'none' }) as const;
  const showRoadsToExplore = (showUnexplored || !!p.wander) && p.showExplored !== false;
  const placeHalo = ink.halo, besideOurs = !!p.world?.features.some((f) => f.properties?.kind === 'region'); // their pins stand beside a region's circle, or else where they are
  const roomFC = useMemo((): GeoJSON.FeatureCollection => (p.stems?.length ? { type: 'FeatureCollection', features: p.stems.filter((s) => !s.next).map((s) => ({ at: s.lonlat, size: 3.4 })).map(({ at: coordinates, size }) => ({ type: 'Feature', properties: { icon: 'rlt-m-nib', o: 0.01, size }, geometry: { type: 'Point', coordinates } })) } : emptyFC), [p.stems]);
  // photos stand on a poster map while it is zoomed out; the dots come in as you get closer
  const dotsFrom = poster && !p.wander ? DOTS_FROM : 0;

  return (
    <><View style={{ flex: 1 }} onTouchStart={fingers} onTouchEnd={fingers} onTouchCancel={() => hand.touch(0)}><Map
      ref={mapRef}
      style={{ flex: 1 }}
      mapStyle={mapStyle}
      logo={false}
      attribution={false}
      contentInset={inset}
      compass
      compassPosition={{ top: 130, right: 14 }}
      compassHiddenFacingNorth
      scaleBar={false}
      dragPan={p.interactive !== false}
      onDidFailLoadingMap={onDidFailLoadingMap}
      onDidFinishRenderingFrame={oneMore}
      onDidFinishRenderingFrameFully={finished}
      onDidFinishRenderingMapFully={finished}
      onDidFinishLoadingMap={() => { if (some.current.early) some.current.early = false; /* it was ready without this, and may have been moved since */ else loaded(); }}
      onPress={(e) => { p.onTouched?.(); p.onPress?.(e.nativeEvent.lngLat as LonLat); }}
      onLongPress={(e) => { p.onTouched?.(); p.onLongPress?.(e.nativeEvent.lngLat as LonLat); }}
      onRegionWillChange={(e) => {
        if (ownMap) moving();
        if (e.nativeEvent.userInteraction) p.onTouched?.();
        if (e.nativeEvent.userInteraction) { hand.moves(); if (p.follow && !tracks.current && hand.on()) callOff.current?.(); } // still on its way in to them: it stops for a hand
        if (e.nativeEvent.userInteraction && held.current) p.onSettle?.();
      }}
      onRegionDidChange={(e) => {
        own.current = { center: e.nativeEvent.center as LonLat, zoom: e.nativeEvent.zoom };
        alive.current = true; hand.rests();
        if (TRACING && ownMap && trip && Date.now() - saidAt.current > 1000) { // (the live test reads it: tools/live-test/pinch-check.py)
          saidAt.current = Date.now(); const l = store.get().live.track, c = own.current.center;
          trace('map-at', { zoom: Math.round(e.nativeEvent.zoom * 100) / 100, turn: Math.round(e.nativeEvent.bearing), way: way.current, follow: !!p.follow, off: l.length ? Math.round(haversine(l[l.length - 1], c)) : null });
        }
        mapState.center = e.nativeEvent.center as LonLat;
        mapState.zoom = e.nativeEvent.zoom;
        mapState.bounds = e.nativeEvent.bounds as [number, number, number, number];
        mapState.bearing = e.nativeEvent.bearing; mapState.pitch = e.nativeEvent.pitch ?? 0;
        setEye(mapState.zoom, e.nativeEvent.bearing);
        if (ownMap) settled();
        if (held.current) return p.onRegionIdle?.(mapState.bounds, mapState.zoom); // not a view they chose: nothing to remember or download
        if (standUp.current && !p.follow) { standUp.current = false; if (e.nativeEvent.pitch > lean + 1) camRef.current?.easeTo({ center: mapState.center, zoom: mapState.zoom, pitch: lean, duration: 700 }); }
        rememberView();
        if (p.prefetchRoads !== false) onMapIdle(mapState.center, mapState.zoom, mapState.bounds);
        p.onRegionIdle?.(mapState.bounds, mapState.zoom);
      }}
    >
      <Camera
        ref={camRef}
        initialViewState={{ center: p.initial?.center ?? mapState.center, zoom: p.initial?.zoom ?? mapState.zoom, ...(lean ? { pitch: lean } : {}) }}
      />

      {tracking && p.follow && !opening ? <FollowCamera at={() => own.current.center} zoom={() => own.current.zoom} held={hand.on} again={off} pressed={nearer} shown={onShow} still={still} turned={(w) => { way.current = w; }}
        move={({ duration, ...to }) => { if (!mapReady.current && !alive.current) return; const up = standUp.current ? { pitch: lean } : {}; standUp.current = false; if (duration) camRef.current?.easeTo({ ...to, ...up, duration, easing: 'linear' }); else camRef.current?.jumpTo({ ...to, ...up }); }} /> : null}

      {/* Always mounted, shown or hidden by visibility: a layer added later (e.g. on turning Wander
          on) would be drawn on top of your explored roads, covering them in pink */}
      {(
        <Layer
          id="rlt-unexplored-glow"
          beforeId={UNDER_NAMES}
          type="line"
          source="openmaptiles"
          source-layer="transportation"
          minzoom={11}
          filter={['all', ['==', ['geometry-type'], 'LineString'], ['match', ['get', 'class'], ['primary', 'secondary', 'tertiary'], true, false]] as any}
          layout={{ 'line-cap': 'round', 'line-join': 'round', visibility: showRoadsToExplore && p.wander ? 'visible' : 'none' }}
          paint={{
            // a soft halo on the bigger unfamiliar roads only, so dense suburbs stay readable
            'line-color': ink.night ? WANDER.night : WANDER.day,
            'line-opacity': ink.night ? 0.18 : 0.14,
            'line-blur': 3,
            'line-width': ['interpolate', ['linear'], ['zoom'], 11, 3, 14, 7, 17, 12] as any,
          }}
        />
      )}
      {(
        <Layer
          id="rlt-unexplored"
          beforeId={UNDER_NAMES}
          type="line"
          source="openmaptiles"
          source-layer="transportation"
          // Wander's pink starts at suburb level: zoomed out it crowded the explored roads
          minzoom={p.wander ? 11.5 : 9}
          filter={['all', ['==', ['geometry-type'], 'LineString'], ['match', ['get', 'class'], ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'track'], true, false]] as any}
          layout={{ 'line-cap': 'round', 'line-join': 'round', visibility: showRoadsToExplore ? 'visible' : 'none' }}
          paint={{
            'line-color': p.wander ? (ink.night ? WANDER.night : WANDER.day) : ink.toExplore,
            // Wander: main roads stand out, side streets are a quieter pink so junctions stay readable
            'line-opacity': (p.wander
              ? ['match', ['get', 'class'], ['minor', 'track'], ink.night ? 0.7 : 0.55, ink.night ? 0.95 : 0.8]
              : ink.night ? 0.45 : 0.5) as any,
            'line-width': (p.wander
              ? ['interpolate', ['linear'], ['zoom'],
                9, 0.6,
                12, ['match', ['get', 'class'], ['minor', 'track'], 1.0, 2.0],
                15, ['match', ['get', 'class'], ['minor', 'track'], 2.4, 5],
                18, ['match', ['get', 'class'], ['minor', 'track'], 12, 22]]
              : ['interpolate', ['linear'], ['zoom'], 9, 0.6, 12, 1.6, 15, 3.5, 18, 7]) as any,
          }}
        />
      )}

      <OwnRoads data={p.showExplored === false ? NO_ROADS : explored} look={poster?.look ?? null} road={ink.road} edge={casing} land={ink.land} bold={k} wander={!!p.wander} lit={litMap && (mine ? 'mine' : 'whose')} day={goldDay ? 'gold' : ownMap && !litMap} whose={!mine} />
      <FarLights data={far} on={(litMap || goldDay) && p.showExplored !== false} day={goldDay} />

      {/* where they walked: the way under the roads, so a street they drove too keeps its dashes, and the footprints over them, one foot each side. Everything is said in both looks, so changing the look leaves nothing behind */}
      <MapSource id="rlt-walks" data={p.showExplored === false ? emptyFC : walks} tolerance={0.5}>
        <Layer id="rlt-walks-casing" beforeId={ROADS} type="line" minzoom={11} layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={(goldDay ? WALK_GOLD_DAY.edge : goldWalk ? WALK_LIT.glow : { 'line-color': casing, 'line-opacity': 0.9, 'line-blur': 0, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 3, 15, 6, 18, 9] }) as any} />
        <Layer id="rlt-walks-line" beforeId={ROADS} type="line" minzoom={11} layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={(goldDay ? WALK_GOLD_DAY.way : goldWalk ? WALK_LIT.way : { 'line-color': WALK_COLOR, 'line-opacity': 1, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.6, 15, 3.4, 18, 5.5], 'line-dasharray': [1.2, 1.4] }) as any} />
        <Layer id="rlt-walks-middle" beforeId={ROADS} type="line" minzoom={11} layout={{ 'line-cap': 'round', 'line-join': 'round', visibility: goldWalk ? 'visible' : 'none' }} paint={WALK_LIT.middle as any} />
        <Layer id="rlt-walks-steps" beforeId={UNDER_NAMES} type="symbol" minzoom={DASH.from} filter={['has', 'icon'] as any}
          layout={{ ...PRINTS.layout, visibility: goldWalk || goldDay ? 'visible' : 'none' }} paint={PRINTS.paint} />
      </MapSource>

      <MapSource id="rlt-range" data={p.rangeLines ?? emptyFC} tolerance={0.4}>
        <Layer id="rlt-range-light" beforeId={UNDER_NAMES} type="line" layout={day(litMap)} paint={RANGE.light} />
        <Layer id="rlt-range-casing" beforeId={UNDER_NAMES} type="line" layout={day(true)}
          paint={litMap ? RANGE.gold : { 'line-color': casing, 'line-opacity': 0.95, 'line-blur': 0, 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 3, 10, 5, 14, 9, 18, 16] as any }} />
        <Layer id="rlt-range-middle" beforeId={UNDER_NAMES} type="line" layout={day(litMap)} paint={RANGE.middle} />
        <Layer id="rlt-range-edge" beforeId={UNDER_NAMES} type="line" filter={['==', ['get', 'walk'], 0] as any} layout={day(litMap)} paint={RANGE.edge} />
        <Layer id="rlt-range-drive" beforeId={UNDER_NAMES} type="line" filter={['==', ['get', 'walk'], 0] as any} layout={day(true)}
          paint={litMap ? { ...RANGE.drive, 'line-color': ink.road } : { 'line-color': ink.road, 'line-opacity': 1, 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 2, 10, 3.2, 14, 6, 18, 11] as any, 'line-dasharray': SOLID }} />
        <Layer id="rlt-range-walk" beforeId={UNDER_NAMES} type="line" filter={['==', ['get', 'walk'], 1] as any} layout={day(!litMap)}
          paint={{ 'line-color': ink.road, 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 1.8, 14, 4, 18, 6] as any, 'line-dasharray': [1.2, 1.4] }} />
        <Layer id="rlt-range-steps" beforeId={UNDER_NAMES} type="symbol" minzoom={DASH.from} filter={['==', ['get', 'walk'], 1] as any} layout={{ ...PRINTS.layout, visibility: day(litMap).visibility }} paint={PRINTS.paint} />
      </MapSource>

      <MapSource id="rlt-alt-route" data={altFC}>
        <Layer id="rlt-alt-route-line" beforeId={UNDER_PLACES} type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{ 'line-color': ink.quiet, 'line-width': 4, 'line-opacity': 0.8, 'line-dasharray': [1.5, 1.5] }} />
      </MapSource>
      <MapSource id="rlt-route" data={routeFC}>
        <Layer id="rlt-route-casing" beforeId={UNDER_PLACES} type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': casing, 'line-width': 9 }} />
        <Layer id="rlt-route-line" beforeId={UNDER_PLACES} type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': t.accent, 'line-width': 5.5 }} />
      </MapSource>
      <MapSource id="rlt-highlight" data={hlFC}>
        <Layer id="rlt-highlight-glow" beforeId={UNDER_PLACES} type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{ 'line-color': p.highlightColor ?? t.accent, 'line-width': 14, 'line-opacity': 0.25, 'line-blur': 4 }} />
        <Layer id="rlt-highlight-line" beforeId={UNDER_PLACES} type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{ 'line-color': p.highlightColor ?? t.accent, 'line-width': 5 }} />
      </MapSource>
      {ownMap ? <FollowLine /> : null /* somebody's drive being followed, under their own trail */}
      <TrackLine track={p.track} lit={litMap} edge={edge} />
      {p.track === 'live' ? <LiveLamps night={poster ? litMap : ink.night} pools={litMap} /> : ownLamps ? <RestingLamps night={poster ? litMap : ink.night} pools={litMap} /> : null}

      <MapSource id="rlt-world" data={p.world ?? emptyFC} hitbox={{ top: 16, bottom: 16, left: 16, right: 16 }}
        onPress={(e) => {
          const f: any = e.nativeEvent.features?.[0];
          const b = String(f?.properties?.bbox ?? '').split(',').map(Number);
          if (b.length === 4 && b.every(Number.isFinite)) p.onWorldPress?.(b as [number, number, number, number]);
        }}>
        {/* ours, and only when asked for: small and quiet on the night map, as the dots of single places are */}
        <Layer id="rlt-world-region" type="circle" maxzoom={8} filter={['==', ['get', 'kind'], 'region'] as any}
          paint={{ 'circle-color': litMap ? placeHalo : t.primary, 'circle-opacity': litMap ? 0.82 : 0.9, 'circle-radius': (litMap ? 6 : ['interpolate', ['linear'], ['get', 'n'], 0, 9, 40, 16, 120, 22]) as any, 'circle-stroke-color': litMap ? ink.label : '#fff', 'circle-stroke-opacity': litMap ? 0.55 : 1, 'circle-stroke-width': litMap ? 1 : 2 }} />
        <Layer id="rlt-world-pins" beforeId={UNDER_NAMES} type="circle" maxzoom={8} filter={['==', ['get', 'kind'], 'pins'] as any}
          paint={{ 'circle-color': t.cta, 'circle-radius': litMap ? 6 : 11, 'circle-stroke-color': '#fff', 'circle-stroke-width': litMap ? 1.5 : 2, 'circle-translate': besideOurs ? [14, -14] : [0, 0] }} />
        <Layer id="rlt-world-label" type="symbol" minzoom={3.5} maxzoom={8}
          layout={{ 'text-field': ['get', 'label'] as any, 'text-size': 11.5, 'text-font': ['Noto Sans Bold'], 'text-offset': [0, 1.6], 'text-anchor': 'top', 'text-max-width': 12, 'text-optional': true }}
          paint={{ 'text-color': ink.label, 'text-halo-color': placeHalo, 'text-halo-width': 1.6 }} />
      </MapSource>

      <MapSource
        id="rlt-places"
        data={placesFC}
        cluster
        clusterRadius={ownMap ? 64 : 44}
        clusterMaxZoom={12}
        hitbox={{ top: 18, bottom: 18, left: 18, right: 18 }}
        onPress={(e) => {
          const f = e.nativeEvent.features?.[0];
          if (!f) return;
          const props: any = f.properties ?? {};
          if (props.cluster) {
            p.onFollowChange?.(false);
            const c = (f.geometry as GeoJSON.Point).coordinates as LonLat;
            readyMap()?.getZoom().then((z) => camRef.current?.flyTo({ center: c, zoom: Math.min(15, z + 2), duration: 700 }));
            return;
          }
          const place = placeById.get(props.id);
          if (place) p.onPlacePress?.(place);
        }}
      >
        {/* on the lit map they are quiet from far out, so the lights are what is seen, and come up as you get close */}
        <Layer id="rlt-places-cluster" type="circle" minzoom={dotsFrom} filter={['has', 'point_count'] as any}
          paint={{
            'circle-color': litMap ? placeHalo : t.primary,
            'circle-opacity': litMap ? 0.82 : 0.92,
            'circle-stroke-color': litMap ? ink.label : placeHalo,
            'circle-stroke-opacity': litMap ? 0.55 : 1,
            'circle-stroke-width': litMap ? 1 : 2.5,
            'circle-radius': litMap ? 8.5 : ['step', ['get', 'point_count'], 13, 10, 16, 40, 20] as any,
          }} />
        <Layer id="rlt-places-cluster-count" type="symbol" minzoom={dotsFrom} filter={['has', 'point_count'] as any}
          layout={{ 'text-field': ['get', 'point_count_abbreviated'] as any, 'text-font': ['Noto Sans Bold'], 'text-size': litMap ? 10.5 : 12, 'text-allow-overlap': true }}
          paint={{ 'text-color': litMap ? ink.label : t.primaryText }} />
        <Layer id="rlt-places-halo" type="circle" minzoom={dotsFrom} filter={['!', ['has', 'point_count']] as any}
          paint={{
            'circle-color': placeHalo, 'circle-radius': (litMap ? ['interpolate', ['linear'], ['zoom'], 10, 5, 13, 7, 15, 13, 17, 16] : ['interpolate', ['linear'], ['zoom'], 10, 8, 14, 14, 17, 17]) as any,
            'circle-stroke-color': ink.edge, 'circle-stroke-opacity': 0.18, 'circle-stroke-width': 1,
          }} />
        <Layer id="rlt-places-dot" type="circle" minzoom={dotsFrom} filter={['!', ['has', 'point_count']] as any}
          paint={{ 'circle-color': ['get', 'color'] as any, 'circle-radius': (litMap ? ['interpolate', ['linear'], ['zoom'], 10, 3.6, 13, 5.2, 15, 10, 17, 12.5] : ['interpolate', ['linear'], ['zoom'], 10, 5.5, 14, 10.5, 17, 13]) as any }} />
        <Layer id="rlt-places-core" type="circle" minzoom={dotsFrom} filter={['!', ['has', 'point_count']] as any}
          paint={{ 'circle-color': litMap ? ink.label : placeHalo, 'circle-radius': (litMap ? ['interpolate', ['linear'], ['zoom'], 10, 1.3, 13, 1.8, 15, 3.4, 17, 4.3] : ['interpolate', ['linear'], ['zoom'], 10, 1.5, 14, 3.5, 17, 4.5]) as any }} />
        <Layer id="rlt-places-label" type="symbol" minzoom={12.5} filter={['all', ['!', ['has', 'point_count']], ['==', ['get', 'named'], 1]] as any}
          layout={{
            'text-field': ['get', 'label'] as any, 'text-font': ['Noto Sans Regular'], 'text-size': 11.5,
            'text-anchor': 'top', 'text-offset': [0, 1.1], 'text-max-width': 9, 'text-optional': true,
          }}
          paint={{ 'text-color': ink.label, 'text-halo-color': placeHalo, 'text-halo-width': 1.6 }} />
      </MapSource>

      {/* room for the photos: the names of places step aside for them (a mark too faint to see, taking the space) */}
      <MapSource id="rlt-stem-room" data={roomFC}>
        <Layer id="rlt-stem-room-mark" type="symbol" layout={{ 'icon-image': ['get', 'icon'] as any, 'icon-size': ['get', 'size'] as any, 'icon-anchor': 'bottom', 'icon-allow-overlap': true, 'icon-ignore-placement': false }} paint={{ 'icon-opacity': ['get', 'o'] as any }} />
      </MapSource>
      {(p.stems ?? []).map((s) => (
        <Marker key={s.id} id={`rlt-stem-${s.id}`} lngLat={s.lonlat} anchor={s.next?.dot ? 'center' : s.next ? `${s.next.dy < 0 ? 'bottom' : 'top'}-${s.next.dx > 0 ? 'left' : 'right'}` : 'bottom'} offset={s.next && !s.next.dot ? [s.next.dx > 0 ? -7 : 7, s.next.dy < 0 ? 7 : -7] : undefined} onPress={() => p.onStem?.(s)}>{s.next ? <NextPlace s={s} gone={p.onStemGone} /> : <StandingPhoto s={s} gone={p.onStemGone} rim={poster?.look.night ? poster.look.text : '#FFFFFF'} />}</Marker>
      ))}
      {(p.pins ?? []).map((pin) => {
        const c = categoryOf(pin.category);
        return (
          <Marker key={pin.id} id={pin.id} lngLat={pin.lonlat} anchor="bottom" onPress={pin.onPress}>
            <View style={{ alignItems: 'center' }}>
              <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: c.color, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: pin.ring ?? '#fff' }}>
                <Ionicons name={c.icon as any} size={17} color="#fff" />
              </View>
              <View style={{ width: 0, height: 0, borderLeftWidth: 6, borderRightWidth: 6, borderTopWidth: 8, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: pin.ring ?? '#fff', marginTop: -1 }} />
            </View>
          </Marker>
        );
      })}

      {(p.spots ?? []).length > 1 ? <MapSource id="rlt-spots" data={spotsFC}>
        {/* a board's names give way to each other where they are close together; its pins never do */}
        <Layer id="rlt-spots-names" type="symbol" layout={{ 'text-field': ['get', 'name'] as any, 'text-font': ['Noto Sans Bold'], 'text-size': 14, 'text-anchor': 'top', 'text-offset': [0, 0.3], 'text-max-width': 9 }} paint={{ 'text-color': ink.label, 'text-halo-color': placeHalo, 'text-halo-width': 2 }} />
      </MapSource> : null}
      {(p.spots ?? []).map((s) => (
        <Marker key={`spot-${s.id}`} id={`rlt-spot-${s.id}`} lngLat={s.lonlat} anchor="bottom" onPress={() => p.onSpot?.(s)}>
          <SpotPin name={s.name} label={p.spots!.length === 1} />
        </Marker>
      ))}

      {p.destination ? (
        <Marker id="rlt-destination" lngLat={p.destination} anchor="bottom">
          <Ionicons name="location" size={44} color={t.accent} />
        </Marker>
      ) : null}

      <MarkerImages sessions={p.people?.sessions ?? NOBODY} />
      <PeopleLayers sessions={p.people?.sessions ?? NOBODY} now={p.people?.now ?? 0} onPress={p.people?.onPress} />
      <MeMarker lit={litMap} closes={p.track === 'live'} edge={edge} />
    </Map></View>{opening ? null /* Home covers the whole map */ : <MapCredit left bottom={(p.bottomInset ?? 0) + 8} />}</>
  );
});

/** The pin of something somebody asked to see. One alone has its name over it, big enough to read at a glance. */
const SpotPin = memo(function SpotPin({ name, label }: { name: string; label: boolean }) {
  return (
    <View testID="map-spot" accessible accessibilityRole="button" accessibilityLabel={`${name}, on the map`} style={{ alignItems: 'center' }}>
      {label ? <View style={{ maxWidth: 230, backgroundColor: CARD, borderRadius: 12, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 11, paddingVertical: 5, marginBottom: 2 }}><T cap={1.3} color={INK} center numberOfLines={2} style={{ fontSize: 16, lineHeight: 20, fontWeight: '800' }}>{name}</T></View> : null}
      <View style={{ width: label ? 42 : 34, height: label ? 42 : 34, borderRadius: 21, backgroundColor: PIN_RED, borderWidth: 3.5, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="pin" size={label ? 21 : 16} color="#fff" /></View>
      <View style={{ width: 0, height: 0, borderLeftWidth: 7, borderRightWidth: 7, borderTopWidth: 10, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: '#fff', marginTop: -2 }} />
    </View>
  );
});
const PIN_RED = '#D43516';

/** A round photo on a stem. Gone altogether if its picture can't be fetched: no empty circles. */
const StandingPhoto = memo(function StandingPhoto({ s, rim, gone }: { s: Stem; rim: string; gone?: (id: string) => void }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <View />;
  return (
    <View accessible accessibilityRole="button" accessibilityLabel={`${s.name}. Photo`} style={{ alignItems: 'center' }}>
      <View style={{ width: STEM.photo, height: STEM.photo, borderRadius: STEM.photo / 2, borderWidth: 4, borderColor: rim, overflow: 'hidden', backgroundColor: rim }}>
        <Image source={s.image as any} style={{ flex: 1 }} contentFit="cover" cachePolicy="disk" onError={() => { setFailed(true); gone?.(s.id); }} />
      </View>
      <View style={{ width: 5, height: STEM.stem, borderBottomLeftRadius: 3, borderBottomRightRadius: 3, backgroundColor: rim }} />
    </View>
  );
});

const CARD = '#FFFDF5', INK = '#0E3438';
/** The one place to go and light up: a dot where it is, and a small card off to the side on a thin line, where it covers nothing of theirs. */
const NextPlace = memo(function NextPlace({ s, gone }: { s: Stem; gone?: (id: string) => void }) {
  const [failed, setFailed] = useState(false);
  if (failed || !s.next) return <View />;
  if (s.next.dot) return <View accessible accessibilityRole="button" accessibilityLabel={`${s.name}. You haven’t been here yet`} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: CARD, borderWidth: 5, borderColor: INK }} /></View>;
  const { dx, dy, width: w, height: h } = s.next, W = Math.abs(dx) + w + 7, H = Math.abs(dy) + h + 7, right = dx > 0, up = dy < 0;
  const x = right ? 7 : W - 7, y = up ? H - 7 : 7, x2 = right ? dx + 21 : w - 14, y2 = up ? h - 10 : dy + 17; // the line runs in under the card's near corner
  return (
    <View accessible accessibilityRole="button" accessibilityLabel={`${s.name}. You haven’t been here yet`} style={{ width: W, height: H }}>
      <Svg width={W} height={H} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
        <Line x1={x} y1={y} x2={x2} y2={y2} stroke={INK} strokeOpacity={0.55} strokeWidth={4.5} strokeLinecap="round" /><Line x1={x} y1={y} x2={x2} y2={y2} stroke={CARD} strokeWidth={2.5} strokeLinecap="round" />
        <Circle cx={x} cy={y} r={5.5} fill={CARD} stroke={INK} strokeWidth={2.5} />
      </Svg>
      <View style={{ position: 'absolute', left: right ? dx + 7 : 0, top: up ? 0 : dy + 7, width: w, height: h, borderRadius: 13, backgroundColor: CARD, flexDirection: 'row', alignItems: 'center', gap: 8, padding: 4, paddingLeft: s.next.plain ? 10 : 4, paddingRight: 8 }}>
        {s.next.plain ? null : <Image source={s.image as any} style={{ width: 44, height: h - 8, borderRadius: 10 }} contentFit="cover" cachePolicy="disk" onError={() => { setFailed(true); gone?.(s.id); }} />}
        <View style={{ flex: 1 }}><T cap={1.2} color={INK} style={{ fontWeight: '800', fontSize: 14, lineHeight: 17 }} numberOfLines={2}>{s.name}</T><T cap={1.2} color={INK} style={{ fontSize: 12, lineHeight: 15 }}>Not lit yet</T></View>
      </View>
    </View>
  );
});
