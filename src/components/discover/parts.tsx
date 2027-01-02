import { Ionicons } from '@expo/vector-icons';
import { Camera, CameraRef, Layer, Map, Marker } from '@maplibre/maplibre-react-native';
import { Image } from 'expo-image';
import React, { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleProp, View, ViewStyle } from 'react-native';
import { LonLat } from '../../core/geo';
import Svg, { Circle, Path } from 'react-native-svg';
import { contrast } from '../../core/posterMap';
import { centreFor, viewOf } from '../../core/tripStory';
import type { GalleryPhoto } from '../../services/placeGallery';
import { useMapStyle } from '../../services/mapStyle';
import { useMapVeil } from '../MapVeil';
import { BIG_FONT } from '../../theme';
import { INK, PAPER_WHITE } from '../PostcardArt';
import { MapSource } from '../MapSource';
import { usePage } from '../PosterPage';
import { useReduceMotion } from '../TripMap';
import { T } from '../ui';

export const srcOf = (g: GalleryPhoto) => g.asset ?? { uri: g.uri };

/** A person's photo, alone. Nothing is ever written on it: who took it is said underneath. */
export function Photo({ photo, height, onPress, label, onFailed, style, credit = true, ink }: { photo: GalleryPhoto; height: number; onPress?: () => void; label: string; onFailed?: () => void; style?: StyleProp<ViewStyle>; credit?: boolean; ink?: string }) {
  const c = usePage();
  return (
    <View>
      <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : 'image'} accessibilityLabel={label} style={({ pressed }) => [{ height, overflow: 'hidden', backgroundColor: c.soft, opacity: pressed ? 0.92 : 1 }, style]}>
        <Image source={srcOf(photo)} style={{ flex: 1 }} contentFit="cover" transition={150} onError={onFailed} />
      </Pressable>
      {credit ? <Credit photo={photo} ink={ink} /> : null}
    </View>
  );
}
export function Credit({ photo, ink }: { photo: GalleryPhoto; ink?: string }) {
  const c = usePage();
  return <T cap={1.4} color={ink ?? c.ink} style={{ fontSize: 11.5, lineHeight: 15, opacity: 0.78, paddingTop: 5 }}>{photo.credit.replace(/ · resized/, '').replace(/,? via Wikimedia Commons| · Wikimedia Commons/, '')}</T>;
}
export function Words({ children, size, color, style, cap }: { children: ReactNode; size: number; color?: string; style?: any; cap?: number }) {
  const c = usePage();
  return <T header cap={cap ?? (size > 28 ? 1.25 : 1.4)} color={color ?? c.ink} style={[{ fontFamily: BIG_FONT, fontSize: size, lineHeight: Math.round(size * 1.06) + 1, letterSpacing: -size * 0.022 }, style]}>{children}</T>;
}

/** Dark round yellow, white round red. */
export const edgeOf = (c: string) => (contrast(c, INK) >= 4.5 ? INK : PAPER_WHITE);
/** A pin in the app's main colour with an edge, so it can be seen on sand by day and on the night map too. The end of its point, edge and all, is on the bottom of its box, so it can be anchored there. */
export const PlacePin = ({ size, color }: { size: number; color: string }) => (
  <Svg width={size} height={size} viewBox="0 -1.05 24 24"><Path d="M12 1.6C7.9 1.6 4.6 4.8 4.6 8.8c0 5.3 7.4 13.4 7.4 13.4s7.4-8.1 7.4-13.4c0-4-3.3-7.2-7.4-7.2Z" fill={color} stroke={edgeOf(color)} strokeWidth={1.5} strokeLinejoin="round" /><Circle cx={12} cy={8.9} r={2.7} fill={edgeOf(color)} /></Svg>
);
/** From here to there on the poster map. The dashes join the two places; they are not a route, and nothing says they are. `MapCredit` goes over it wherever it is used, clear of what covers the map. */
export function WayMap({ here, to, width, height, top, bottom, lean = 38, still: frozen, closeUp }: { here: LonLat | null; to: LonLat; width: number; height: number; /** what covers it, in points */ top: number; bottom: number; lean?: number; /** nobody can move it by hand */ still?: boolean; /** look at `to` itself, exactly in the middle, this close; the way there runs off the edge */ closeUp?: number }) {
  const c = usePage(), { mapStyle, onDidFailLoadingMap } = useMapStyle(), still = useReduceMotion(), cam = useRef<CameraRef>(null), pitch = c.lean * lean, veil = useMapVeil(c.look.land, c.look.night);
  const view = useMemo(() => {
    if (closeUp) return { center: to, zoom: closeUp, pitch };
    const v = viewOf(here ? [here, to] : [to], { width, height: Math.max(90, height - top - bottom) }, 34, 12.5);
    return v && { center: centreFor(v.center, v.zoom, (bottom - top) / 2), zoom: v.zoom, pitch };
  }, [here?.[0], here?.[1], to[0], to[1], width, height, top, bottom, pitch, closeUp]);
  const first = useRef(view);
  useEffect(() => { if (view && view !== first.current) { first.current = view; if (still) cam.current?.jumpTo(view); else cam.current?.easeTo({ ...view, duration: 1300, easing: 'ease' }); } }, [view, still]);
  const line = useMemo((): GeoJSON.FeatureCollection => {
    if (!here) return { type: 'FeatureCollection', features: [] };
    const [ax, ay] = here, [bx, by] = to, k = 0.16, mx = (ax + bx) / 2 - (by - ay) * k, my = (ay + by) / 2 + (bx - ax) * k;
    const coordinates = Array.from({ length: 33 }, (_, i) => { const t = i / 32, u = 1 - t; return [u * u * ax + 2 * u * t * mx + t * t * bx, u * u * ay + 2 * u * t * my + t * t * by]; });
    return { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } }] };
  }, [here?.[0], here?.[1], to[0], to[1]]);
  if (!view) return <View style={{ width, height, backgroundColor: c.look.land }} />;
  return (
    <View pointerEvents={frozen ? 'none' : 'auto'} style={{ width, height, backgroundColor: c.look.land }} accessible accessibilityRole="image" accessibilityLabel="Map of where it is from here">
      <Map style={{ flex: 1 }} mapStyle={mapStyle} onDidFailLoadingMap={onDidFailLoadingMap} onDidFinishLoadingMap={veil.came} logo={false} attribution={false} compass={false} scaleBar={false} touchRotate={false} touchPitch={false}>
        <Camera ref={cam} initialViewState={first.current!} />
        <MapSource id="way" data={line}>
          <Layer id="way-edge" type="line" layout={{ 'line-cap': 'round' }} paint={{ 'line-color': c.edge, 'line-width': 9 }} />
          <Layer id="way-line" type="line" layout={{ 'line-cap': 'round' }} paint={{ 'line-color': c.line, 'line-width': 5, 'line-dasharray': [0.1, 1.9] }} />
        </MapSource>
        {here && here[0] === to[0] && here[1] === to[1] ? null : <Marker id="way-to" lngLat={to} anchor="bottom"><View style={{ width: 48, height: 48 }}><PlacePin size={48} color={c.go} /></View></Marker>}
        {here ? <Marker id="way-you" lngLat={here} anchor="center"><View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: c.look.sea, borderWidth: 4, borderColor: '#FFFFFF' }} /></Marker> : null}
      </Map>{veil.over}
    </View>
  );
}

/** The © stays with the name after it when a credit runs on to a second line. */
export const keepSign = (s: string) => s.replace(/© /g, '©\u00a0');
