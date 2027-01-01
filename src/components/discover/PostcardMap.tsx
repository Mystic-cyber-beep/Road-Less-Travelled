import { Camera, CameraRef, Map, Marker } from '@maplibre/maplibre-react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { ComponentRef, useEffect, useRef, useState } from 'react';
import { Dimensions, Platform, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { LonLat } from '../../core/geo';
import { centreFor } from '../../core/tripStory';
import { Spot, pickAt, standSize, standWidth, viewFor } from '../../services/discoverMap';
import { useMapStyle } from '../../services/mapStyle';
import { TRACING, trace } from '../../services/trace';
import { INK, PAPER_WHITE } from '../PostcardArt';
import { usePage } from '../PosterPage';
import { MapCredit } from '../Sky';
import { useReduceMotion } from '../TripMap';
import { T } from '../ui';
import { PlacePin, edgeOf, srcOf } from './parts';

export type View4 = [number, number, number, number];
/**
 * The map with a photo standing on each place, like postcards on a table map. Tap one to open it below. It goes to the
 * places when they change (`round`), and stays where it is put when somebody moves it by hand. The photos take no touches
 * of their own, so that one or two fingers move the map wherever they land: a tap goes to the map, and it finds the photo under it.
 */
export function PostcardMap({ me, start, spots, on, round, fit, held, size, foot, onPick, onMoved, onFailed }: { me: LonLat | null; /** where to look before there is anything to show */ start: { center: LonLat; zoom: number }; spots: Spot[]; on: string | null; /** changes when the map should go and show them all */ round: number; /** the places it was moved to show: more of them later don't move it */ fit: Spot[]; /** they moved it by hand, so it stays */ held: boolean; size: { width: number; height: number }; /** how much of its foot the panel covers */ foot: number; onPick: (id: string) => void; onMoved: (box: View4, zoom: number) => void; onFailed: (id: string) => void }) {
  const c = usePage(), { mapStyle, onDidFailLoadingMap } = useMapStyle(), still = useReduceMotion(), cam = useRef<CameraRef>(null), first = useRef(start), [ready, setReady] = useState(false), shown = useRef({ round: -1, height: 0 }), zoom = useRef(start.zoom), box = useRef<ComponentRef<typeof View>>(null);
  const room = { width: size.width, height: size.height - foot };
  // without a signal the map may never say it has loaded: the places are still put in view
  useEffect(() => { const w = setTimeout(() => setReady(true), 2500); return () => clearTimeout(w); }, []);
  useEffect(() => {
    if (!ready || held || !fit.length || (shown.current.round === round && shown.current.height === size.height)) return;
    const v = viewFor(fit, room);
    if (!v) return;
    // the photos stand above their places, so the middle of the map is a little above the middle of the places
    const to = { center: centreFor(v.center, v.zoom, size.height / 2 - v.y), zoom: v.zoom }, move = shown.current.round >= 0 && shown.current.round !== round && !still;
    shown.current = { round, height: size.height };
    if (move) cam.current?.easeTo({ ...to, duration: 900, easing: 'ease' }); else cam.current?.jumpTo(to);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, round, fit, size.height, held]);
  // walkthrough builds only (tools/live-test, 38-discover-map): where the map came to rest, where it is on the screen, and what stands on it
  const said = (v: { userInteraction: boolean; zoom: number; center: readonly number[] }) => {
    trace('map-discover', { hand: v.userInteraction, zoom: +v.zoom.toFixed(2), lon: +v.center[0].toFixed(5), lat: +v.center[1].toFixed(5) });
    const all = Dimensions.get('screen'); box.current?.measureInWindow((x, y, w, h) => trace('map-box', { x, y, w, h, foot, W: all.width, H: all.height }));
  };
  useEffect(() => { if (TRACING) trace('map-photos', { open: on && encodeURIComponent(on), where: spots.filter((s) => s.photo).map((s) => [encodeURIComponent(s.id), ...s.lonlat.map((n) => n.toFixed(5))].join()).join(' ') }); }, [spots, on]);
  // an iPhone says a tap on a photo twice, as the photo's and as the map's: the second is the same finger
  const picked = useRef(0);
  const pick = (id: string | null, by: string) => { if (!id || Date.now() - picked.current < 300) return; picked.current = Date.now(); trace('map-pick', { id, was: on, by }); onPick(id); };
  /** Android's map says where the finger was; an iPhone's says which photo it was on. */
  const tap = (at: LonLat, id: string | null) => pick((Platform.OS === 'ios' ? id : null) ?? pickAt(spots, on, room.height, zoom.current, at) ?? id, 'tap');
  return (
    <View ref={box} collapsable={false} style={{ width: size.width, height: size.height, backgroundColor: c.look.land }}>
      <Map style={{ flex: 1 }} mapStyle={mapStyle} onDidFailLoadingMap={onDidFailLoadingMap} logo={false} attribution={false} compass={false} scaleBar={false} touchRotate={false} touchPitch={false}
        // said out loud: Android's map only keeps the page still under a finger when it is told that it can be moved
        dragPan touchZoom onPress={(e) => tap(e.nativeEvent.lngLat as LonLat, null)}
        onDidFinishLoadingMap={() => setReady(true)}
        onRegionDidChange={(e) => { zoom.current = e.nativeEvent.zoom; if (TRACING) said(e.nativeEvent); if (e.nativeEvent.userInteraction) onMoved(e.nativeEvent.bounds as View4, e.nativeEvent.zoom); }}>
        <Camera ref={cam} initialViewState={first.current} />
        {spots.map((s, i) => (
          <Marker key={s.id} id={`discover-${s.id}`} lngLat={s.lonlat} anchor="bottom" onPress={(e) => tap(e.nativeEvent.lngLat as LonLat, s.id)}>
            <View testID="discover-photo" pointerEvents="none" collapsable={false} accessible accessibilityRole="button" onAccessibilityTap={() => pick(s.id, 'reader')} {...READER} onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === 'activate') pick(s.id, 'reader'); }} accessibilityState={{ selected: s.id === on }} accessibilityLabel={[s.name, s.shut?.label, s.how].filter(Boolean).join('. ')}>
              <Stand s={s} on={s.id === on} high={room.height} lean={still ? 0 : [-3, 2, -1.5, 3, -2.5, 1.5, -1][i % 7]} go={c.go} onFailed={() => onFailed(s.id)} />
            </View>
          </Marker>
        ))}
        {/* last, so it is on top: where they are is never behind a photo */}
        {me ? <Marker id="discover-you" lngLat={me} anchor="center" onPress={(e) => tap(e.nativeEvent.lngLat as LonLat, null)}><View pointerEvents="none" collapsable={false} accessible accessibilityLabel="You are here" style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: c.look.sea, borderWidth: 4, borderColor: '#FFFFFF' }} /></Marker> : null}
      </Map>
      <MapCredit bottom={foot + 6} />
    </View>
  );
}

/** What a screen reader's double tap does on Android; an iPhone's comes as onAccessibilityTap. */
const READER = Platform.OS === 'android' ? { accessibilityActions: [{ name: 'activate' }] } : {};

/** One photo on white paper, on its point. The open one is bigger. With no photo, a plain pin. */
function Stand({ s, on, high, lean, go, onFailed }: { s: Spot; on: boolean; /** of the map: there must be height enough for the open one to be bigger */ high: number; lean: number; go: string; onFailed: () => void }) {
  if (!s.photo) return <View style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'flex-end' }}><PlacePin size={on ? 48 : 36} color={go} /></View>;
  const w = standWidth(high, on), edge = on ? 4 : 3, { tip } = standSize(s, on, high);
  return (
    <View style={{ alignItems: 'center', paddingHorizontal: 4, paddingTop: 4 }}>
      <View style={{ width: w, backgroundColor: PAPER_WHITE, borderRadius: 5, padding: edge, borderWidth: 1, borderColor: '#0000002E', transform: [{ rotate: `${on ? 0 : lean}deg` }] }}>
        <Image source={srcOf(s.photo)} style={{ width: w - edge * 2 - 2, height: w - edge * 2 - 8, borderRadius: 2, backgroundColor: '#123B45' }} contentFit="cover" cachePolicy="disk" onError={onFailed} accessible={false} />
        {s.shut ? <T cap={1.1} center color={INK} style={{ fontSize: 11, lineHeight: 14, fontWeight: '800', marginTop: 1 }}>Closed</T> : null}
      </View>
      <Svg width={tip * 2 + 4} height={tip + 5} style={{ marginTop: -1 }}><Path d={`M2 0H${tip * 2 + 2}L${tip + 2} ${tip + 2}Z`} fill={on ? go : PAPER_WHITE} stroke={on ? edgeOf(go) : '#0000002E'} strokeWidth={on ? 2 : 1} strokeLinejoin="round" /></Svg>
    </View>
  );
}
