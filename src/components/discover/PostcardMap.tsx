import { Camera, CameraRef, Map, Marker } from '@maplibre/maplibre-react-native';
import React, { ComponentRef, useEffect, useMemo, useRef, useState } from 'react';
import { Dimensions, Platform, View } from 'react-native';
import { LonLat } from '../../core/geo';
import { centreFor } from '../../core/tripStory';
import { MARK, Spot, inSight, pickAt, thinned, viewFor } from '../../services/discoverMap';
import { useMapStyle } from '../../services/mapStyle';
import { useMapVeil } from '../MapVeil';
import { TRACING, trace } from '../../services/trace';
import { useApp } from '../../state/store';
import { useTheme } from '../../theme';
import { usePage } from '../PosterPage';
import { MapCredit } from '../Sky';
import { useReduceMotion } from '../TripMap';
import { PlacePin } from './parts';

export type View4 = [number, number, number, number];
/**
 * The map with a small mark on each place; the photos are in the cards under it. Tap a mark to open its place below, or anywhere else
 * to see what is near there: a pin stands on that spot. It goes to the places when they change (`round`), and stays where it is put when
 * somebody moves it by hand. What stands on it takes no touches of its own, so that one or two fingers move the map wherever they land:
 * a tap goes to the map, and it finds the mark under it.
 */
export function PostcardMap({ me, start, spots, on, round, fit, held, size, foot, pin, top, onPick, onMoved, onSpot }: { me: LonLat | null; /** where to look before there is anything to show */ start: { center: LonLat; zoom: number }; spots: Spot[]; on: string | null; /** changes when the map should go and show them all */ round: number; /** the places it was moved to show: more of them later don't move it */ fit: Spot[]; /** they moved it by hand, so it stays */ held: boolean; size: { width: number; height: number }; /** how much of its foot the panel covers */ foot: number; /** the spot they pressed */ pin: LonLat | null; /** how much of its top the words about that spot cover */ top: number; onPick: (id: string) => void; onMoved: (box: View4, zoom: number) => void; onSpot: (at: LonLat) => void }) {
  const c = usePage(), { mapStyle, onDidFailLoadingMap } = useMapStyle(), still = useReduceMotion(), cam = useRef<CameraRef>(null), first = useRef(start), [ready, setReady] = useState(false), shown = useRef({ round: -1, height: 0, top: 0 }), now = useRef(start), box = useRef<ComponentRef<typeof View>>(null);
  const veil = useMapVeil(c.look.land, c.look.night);
  // so far out that two marks would sit on each other, only one of them is drawn
  const [zoom, setZoom] = useState(start.zoom), marks = useMemo(() => thinned(spots, on, zoom), [spots, on, zoom]), mine = useApp((s) => s.me.color);
  const at = (v: { center: LonLat; zoom: number }) => { now.current = v; setZoom((z) => (Math.abs(z - v.zoom) < 0.05 ? z : v.zoom)); };
  // without a signal the map may never say it has loaded: the places are still put in view
  useEffect(() => { const w = setTimeout(() => setReady(true), 2500); return () => clearTimeout(w); }, []);
  useEffect(() => {
    if (!ready || held || !fit.length || (shown.current.round === round && shown.current.height === size.height && (!top || shown.current.top === top))) return;
    const all = pin ? [{ lonlat: pin }, ...fit] : fit, v = viewFor(all, { width: size.width, height: size.height - foot }, top);
    if (!v) return;
    const stay = !!pin && inSight(all, now.current, { ...size, foot }, top); // they pressed it where they can see it: the map keeps still when it can
    // what they can see of the map isn't all of it, so the middle of the places isn't in the middle of the map
    const to = { center: centreFor(v.center, v.zoom, size.height / 2 - v.y), zoom: v.zoom }, move = shown.current.round >= 0 && (shown.current.round !== round || shown.current.top !== top) && !still;
    shown.current = { round, height: size.height, top };
    if (stay) return;
    at(to);
    if (move) cam.current?.easeTo({ ...to, duration: 900, easing: 'ease' }); else cam.current?.jumpTo(to);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, round, fit, size.height, top, held]);
  // walkthrough builds only (tools/live-test, 38-discover-map): where the map came to rest, where it is on the screen, and what stands on it
  const said = (v: { userInteraction: boolean; zoom: number; center: readonly number[] }) => {
    trace('map-discover', { hand: v.userInteraction, zoom: +v.zoom.toFixed(2), lon: +v.center[0].toFixed(5), lat: +v.center[1].toFixed(5) });
    const all = Dimensions.get('screen'); box.current?.measureInWindow((x, y, w, h) => trace('map-box', { x, y, w, h, foot, top, W: all.width, H: all.height }));
  };
  useEffect(() => { if (TRACING) trace('map-marks', { open: on && encodeURIComponent(on), where: marks.map((s) => [encodeURIComponent(s.id), ...s.lonlat.map((n) => n.toFixed(5))].join()).join(' ') }); }, [marks, on]);
  // a tap on a mark is said twice, as the mark's and as the map's, and not always at the very same spot (Android too, 3 ms apart, run 125): one finger, one tap
  const last = useRef<{ t: number; p: LonLat; hit?: string | null }>({ t: 0, p: [0, 0] });
  const pick = (id: string, by: string) => { trace('map-pick', { id, was: on, by }); onPick(id); };
  /** Android's map says where the finger was; an iPhone's says which mark it was on. */
  const tap = (p: LonLat, id: string | null) => {
    const hit = (Platform.OS === 'ios' ? id : null) ?? pickAt(marks, now.current.zoom, p) ?? id, since = Date.now() - last.current.t;
    if (since < 60 || (since < 300 && ((!!hit && hit === last.current.hit) || !!pickAt([{ id: '', lonlat: last.current.p }], now.current.zoom, p)))) return;
    last.current = { t: Date.now(), p, hit };
    if (hit) { pick(hit, 'tap'); return; }
    trace('map-spot', { lon: +p[0].toFixed(5), lat: +p[1].toFixed(5) });
    onSpot(p);
  };
  return (
    <View ref={box} collapsable={false} style={{ width: size.width, height: size.height, backgroundColor: c.look.land }}>
      <Map style={{ flex: 1 }} mapStyle={mapStyle} onDidFailLoadingMap={onDidFailLoadingMap} logo={false} attribution={false} compass={false} scaleBar={false} touchRotate={false} touchPitch={false}
        // said out loud: Android's map only keeps the page still under a finger when it is told that it can be moved
        dragPan touchZoom onPress={(e) => tap(e.nativeEvent.lngLat as LonLat, null)}
        onDidFinishLoadingMap={() => { setReady(true); veil.came(); }}
        onRegionDidChange={(e) => { at({ center: e.nativeEvent.center as LonLat, zoom: e.nativeEvent.zoom }); if (TRACING) said(e.nativeEvent); if (e.nativeEvent.userInteraction) onMoved(e.nativeEvent.bounds as View4, e.nativeEvent.zoom); }}>
        <Camera ref={cam} initialViewState={first.current} />
        {pin ? <Marker key={pin.join()} id="discover-spot" lngLat={pin} anchor="bottom" onPress={(e) => tap(e.nativeEvent.lngLat as LonLat, null)}><View pointerEvents="none" collapsable={false} accessible accessibilityLabel="Your spot" style={{ width: 40, height: 40 }}><PlacePin size={40} color={mine} /></View></Marker> : null}
        {marks.map((s) => (
          <Marker key={s.id} id={`discover-${s.id}`} lngLat={s.lonlat} anchor="center" onPress={(e) => tap(e.nativeEvent.lngLat as LonLat, s.id)}>
            <View testID="discover-mark" pointerEvents="none" collapsable={false} accessible accessibilityRole="button" onAccessibilityTap={() => pick(s.id, 'reader')} {...READER} onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === 'activate') pick(s.id, 'reader'); }} accessibilityState={{ selected: s.id === on }} accessibilityLabel={[s.name, s.shut?.label, s.how].filter(Boolean).join('. ')}
              style={{ width: MARK, height: MARK, alignItems: 'center', justifyContent: 'center' }}>
              <Dot on={s.id === on} />
            </View>
          </Marker>
        ))}
        {/* last, so it is on top: where they are is never behind a mark */}
        {me ? <Marker id="discover-you" lngLat={me} anchor="center" onPress={(e) => tap(e.nativeEvent.lngLat as LonLat, null)}><View pointerEvents="none" collapsable={false} accessible accessibilityLabel="You are here" style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: c.look.sea, borderWidth: 4, borderColor: '#FFFFFF' }} /></Marker> : null}
      </Map>
      {veil.over}
      <MapCredit bottom={foot + 6} />
    </View>
  );
}

/** What a screen reader's double tap does on Android; an iPhone's comes as onAccessibilityTap. */
const READER = Platform.OS === 'android' ? { accessibilityActions: [{ name: 'activate' }] } : {};

/** A place: a small white ring. The open one is bigger, and filled with the app's yellow: where they are is blue. */
function Dot({ on }: { on: boolean }) {
  const t = useTheme(), d = on ? 24 : 16;
  return <View style={{ width: d, height: d, borderRadius: d / 2, backgroundColor: on ? t.cta : '#FFFFFF', borderWidth: 4, borderColor: t.primary }} />;
}
