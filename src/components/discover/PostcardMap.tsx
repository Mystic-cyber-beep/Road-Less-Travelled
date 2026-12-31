import { Camera, CameraRef, Map, Marker } from '@maplibre/maplibre-react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { LonLat } from '../../core/geo';
import { contrast } from '../../core/posterMap';
import { centreFor } from '../../core/tripStory';
import { CARD, CREDIT_ROOM, Spot, viewFor } from '../../services/discoverMap';
import { useMapStyle } from '../../services/mapStyle';
import { INK, PAPER_WHITE } from '../PostcardArt';
import { usePage } from '../PosterPage';
import { MapCredit } from '../Sky';
import { useReduceMotion } from '../TripMap';
import { T } from '../ui';
import { srcOf } from './parts';

export type View4 = [number, number, number, number];
/**
 * The map with a photo standing on each place, like postcards on a table map. Tap one to open it below. It goes to the
 * places when they change (`round`), and stays where it is put when somebody moves it by hand.
 */
export function PostcardMap({ me, start, spots, on, round, fit, held, size, foot, onPick, onMoved, onFailed }: { me: LonLat | null; /** where to look before there is anything to show */ start: { center: LonLat; zoom: number }; spots: Spot[]; on: string | null; /** changes when the map should go and show them all */ round: number; /** the places it was moved to show: more of them later don't move it */ fit: LonLat[]; /** they moved it by hand, so it stays */ held: boolean; size: { width: number; height: number }; /** how much of its foot the panel covers */ foot: number; onPick: (id: string) => void; onMoved: (box: View4, zoom: number) => void; onFailed: (id: string) => void }) {
  const c = usePage(), { mapStyle, onDidFailLoadingMap } = useMapStyle(), still = useReduceMotion(), cam = useRef<CameraRef>(null), first = useRef(start), [ready, setReady] = useState(false), shown = useRef({ round: -1, height: 0 });
  const room = { width: size.width, height: size.height - foot };
  // without a signal the map may never say it has loaded: the places are still put in view
  useEffect(() => { const w = setTimeout(() => setReady(true), 2500); return () => clearTimeout(w); }, []);
  useEffect(() => {
    if (!ready || held || !fit.length || (shown.current.round === round && shown.current.height === size.height)) return;
    const v = viewFor(fit, room);
    if (!v) return;
    // the photos stand above their places, so the middle of the map is a little above the middle of the places
    const to = { center: centreFor(v.center, v.zoom, (foot + CREDIT_ROOM - CARD.h) / 2), zoom: v.zoom }, move = shown.current.round >= 0 && shown.current.round !== round && !still;
    shown.current = { round, height: size.height };
    if (move) cam.current?.easeTo({ ...to, duration: 900, easing: 'ease' }); else cam.current?.jumpTo(to);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, round, fit, size.height, held]);
  return (
    <View style={{ width: size.width, height: size.height, backgroundColor: c.look.land }}>
      <Map style={{ flex: 1 }} mapStyle={mapStyle} onDidFailLoadingMap={onDidFailLoadingMap} logo={false} attribution={false} compass={false} scaleBar={false} touchRotate={false} touchPitch={false}
        onDidFinishLoadingMap={() => setReady(true)}
        onRegionDidChange={(e) => { if (e.nativeEvent.userInteraction) onMoved(e.nativeEvent.bounds as View4, e.nativeEvent.zoom); }}>
        <Camera ref={cam} initialViewState={first.current} />
        {spots.map((s, i) => (
          <Marker key={s.id} id={`discover-${s.id}`} lngLat={s.lonlat} anchor="bottom">
            <Pressable onPress={() => onPick(s.id)} accessibilityRole="button" accessibilityState={{ selected: s.id === on }} accessibilityLabel={[s.name, s.shut?.label, s.how].filter(Boolean).join('. ')}>
              <Stand s={s} on={s.id === on} big={room.height > 180} lean={still ? 0 : [-3, 2, -1.5, 3, -2.5, 1.5, -1][i % 7]} go={c.go} onFailed={() => onFailed(s.id)} />
            </Pressable>
          </Marker>
        ))}
        {/* last, so it is on top: where they are is never behind a photo */}
        {me ? <Marker id="discover-you" lngLat={me} anchor="center"><View accessible accessibilityLabel="You are here" style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: c.look.sea, borderWidth: 4, borderColor: '#FFFFFF' }} /></Marker> : null}
      </Map>
      <MapCredit bottom={foot + 6} />
    </View>
  );
}

/** Dark round yellow, white round red. */
const edgeOf = (c: string) => (contrast(c, INK) >= 4.5 ? INK : PAPER_WHITE);
/** A pin in the app's main colour with an edge, so it can be seen on sand by day and on the night map too. */
export const PlacePin = ({ size, color }: { size: number; color: string }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24"><Path d="M12 1.6C7.9 1.6 4.6 4.8 4.6 8.8c0 5.3 7.4 13.4 7.4 13.4s7.4-8.1 7.4-13.4c0-4-3.3-7.2-7.4-7.2Z" fill={color} stroke={edgeOf(color)} strokeWidth={1.5} strokeLinejoin="round" /><Circle cx={12} cy={8.9} r={2.7} fill={edgeOf(color)} /></Svg>
);
/** One photo on white paper, on its point. The open one is bigger. With no photo, a plain pin. */
function Stand({ s, on, big, lean, go, onFailed }: { s: Spot; on: boolean; /** there is height enough for the open one to be bigger */ big: boolean; lean: number; go: string; onFailed: () => void }) {
  if (!s.photo) return <View style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'flex-end' }}><PlacePin size={on ? 48 : 36} color={go} /></View>;
  const w = on && big ? 94 : 66, edge = on ? 4 : 3, tip = on ? 9 : 7;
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
