import { Ionicons } from '@expo/vector-icons';
import { Camera, CameraRef, Layer, Map, Marker } from '@maplibre/maplibre-react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import React, { ReactNode, useEffect, useMemo, useRef } from 'react';
import { Pressable, StyleProp, View, ViewStyle, useWindowDimensions } from 'react-native';
import { LonLat } from '../../core/geo';
import { centreFor, viewOf } from '../../core/tripStory';
import type { Pick } from '../../services/discoverPicks';
import { GalleryPhoto, drivePhotos, placeParam } from '../../services/placeGallery';
import { useMapStyle } from '../../services/mapStyle';
import { BIG_FONT, useTheme } from '../../theme';
import { MapSource } from '../MapSource';
import { usePage } from '../PosterPage';
import { useReduceMotion } from '../TripMap';
import { IconName, T } from '../ui';

export const srcOf = (g: GalleryPhoto) => g.asset ?? { uri: g.uri };
/** "25 min drive", "12 min walk": short enough to be big, and to the nearest five because it is worked out from the distance. */
export const minWords = (p: Pick) => (p.foot ? `${p.foot} min walk` : `${Math.max(5, Math.ceil(p.min / 5) * 5)} min drive`);
export type OpenStyle = 'photo' | 'map';
export const openPlace = (p: Pick, v: OpenStyle) => router.push({ pathname: '/somewhere', params: { p: placeParam(p.place), v } });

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
/** A photo that fills whatever room there is. */
export function PhotoFill({ photo, onPress, label, onFailed }: { photo: GalleryPhoto; onPress: () => void; label: string; onFailed?: () => void }) {
  const c = usePage();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => ({ flex: 1, backgroundColor: c.soft, opacity: pressed ? 0.92 : 1 })}>
      <Image source={srcOf(photo)} style={{ flex: 1 }} contentFit="cover" transition={150} onError={onFailed} />
    </Pressable>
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

export interface Way { id: string; icon: IconName; title: string; sub: string; go: () => void }
/** Every other way in. The planner's price is said on its own page, not here. */
export const WAYS: Record<'street' | 'long' | 'drives' | 'plan', Way> = {
  street: { id: 'discover/new-street', icon: 'footsteps', title: 'A street you’ve never been down', sub: 'It starts from where you are', go: () => router.push('/new-street') },
  long: { id: 'discover/how-long', icon: 'hourglass-outline', title: 'How long have you got?', sub: 'See what fits, and be home on time', go: () => router.push('/how-long') },
  drives: { id: 'discover/scenic-drives', icon: 'car-sport-outline', title: 'Take the pretty way', sub: 'Scenic drives: roads worth driving for their own sake', go: () => router.push('/scenic-drives') },
  plan: { id: 'discover/plan', icon: 'flag-outline', title: 'Make a day of it', sub: 'Plan an outing, stops and all', go: () => router.push('/plan') },
};
/** The drives' own picture, one we hold, and where it is. */
export const drivesPhoto = () => drivePhotos('scenic:route-52-hills-seascapes')[0] ?? null;
export const DRIVES_WHERE = 'the coast at Rapid Bay, on one of them';

/** From here to there on the poster map. The dashes join the two places; they are not a route, and nothing says they are. */
export function WayMap({ here, to, width, height, top, bottom, lean = 38, still: frozen, closeUp }: { here: LonLat | null; to: LonLat; width: number; height: number; /** what covers it, in points */ top: number; bottom: number; lean?: number; still?: boolean; /** look at `to` itself, exactly in the middle, this close; the way there runs off the edge */ closeUp?: number }) {
  const c = usePage(), { mapStyle, onDidFailLoadingMap } = useMapStyle(), still = useReduceMotion(), cam = useRef<CameraRef>(null), pitch = c.lean * lean;
  const view = useMemo(() => {
    if (closeUp) return { center: to, zoom: closeUp, pitch };
    const v = viewOf(here ? [here, to] : [to], { width, height: Math.max(90, height - top - bottom) }, 34, 12.5);
    return v && { center: centreFor(v.center, v.zoom, (bottom - top) / 2), zoom: v.zoom, pitch };
  }, [here?.[0], here?.[1], to[0], to[1], width, height, top, bottom, pitch, closeUp]);
  const first = useRef(view);
  useEffect(() => { if (view && view !== first.current) { first.current = view; if (still) cam.current?.jumpTo(view); else cam.current?.easeTo({ ...view, duration: 900, easing: 'ease' }); } }, [view, still]);
  const line = useMemo((): GeoJSON.FeatureCollection => {
    if (!here) return { type: 'FeatureCollection', features: [] };
    const [ax, ay] = here, [bx, by] = to, k = 0.16, mx = (ax + bx) / 2 - (by - ay) * k, my = (ay + by) / 2 + (bx - ax) * k;
    const coordinates = Array.from({ length: 33 }, (_, i) => { const t = i / 32, u = 1 - t; return [u * u * ax + 2 * u * t * mx + t * t * bx, u * u * ay + 2 * u * t * my + t * t * by]; });
    return { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } }] };
  }, [here?.[0], here?.[1], to[0], to[1]]);
  if (!view) return <View style={{ width, height, backgroundColor: c.look.land }} />;
  return (
    <View pointerEvents={frozen ? 'none' : 'auto'} style={{ width, height, backgroundColor: c.look.land }} accessible accessibilityRole="image" accessibilityLabel="Map of where it is from here">
      <Map style={{ flex: 1 }} mapStyle={mapStyle} onDidFailLoadingMap={onDidFailLoadingMap} logo={false} attribution={false} compass={false} scaleBar={false} touchRotate={false} touchPitch={false}>
        <Camera ref={cam} initialViewState={first.current!} />
        <MapSource id="way" data={line}>
          <Layer id="way-edge" type="line" layout={{ 'line-cap': 'round' }} paint={{ 'line-color': c.edge, 'line-width': 9 }} />
          <Layer id="way-line" type="line" layout={{ 'line-cap': 'round' }} paint={{ 'line-color': c.line, 'line-width': 5, 'line-dasharray': [0.1, 1.9] }} />
        </MapSource>
        {here ? <Marker id="way-you" lngLat={here} anchor="center"><View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: c.look.sea, borderWidth: 4, borderColor: '#FFFFFF' }} /></Marker> : null}
        {here && here[0] === to[0] && here[1] === to[1] ? null : <Marker id="way-to" lngLat={to} anchor="bottom"><Ionicons name="location" size={48} color={c.go} /></Marker>}
      </Map>
    </View>
  );
}

/** Places side by side, each to be opened: the first is as wide as the page, the rest share a row. */
export function Tiles({ list, width, onOpen, onFailed }: { list: Pick[]; width: number; onOpen: (p: Pick) => void; onFailed: (id: string) => void }) {
  const c = usePage(), t = useTheme(), { fontScale } = useWindowDimensions(), one = fontScale > 1.3, gap = 12, half = one ? width : (width - gap) / 2;
  const odd = list.length % 2 === 1;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: gap, rowGap: 20 }}>
      {list.map((p, i) => { const big = odd && i === 0, w = big ? width : half, name = p.place.name ?? ''; return (
        <Pressable key={p.place.id} onPress={() => onOpen(p)} accessibilityRole="button" accessibilityLabel={`${name}. ${p.when}. ${p.why}`} style={({ pressed }) => ({ width: w, opacity: pressed ? 0.88 : 1 })}>
          <View style={{ height: Math.round(w * (big ? 0.7 : 1.08)), borderRadius: 18, overflow: 'hidden', backgroundColor: c.soft }}><Image source={srcOf(p.photo)} style={{ flex: 1 }} contentFit="cover" transition={150} onError={() => onFailed(p.place.id)} accessible={false} /></View>
          <T cap={1.3} numberOfLines={1} color={c.ink} style={{ fontSize: 11, lineHeight: 15, opacity: 0.78, marginTop: 4 }}>{p.photo.short}</T>
          <Words size={big ? 25 : 19} style={{ marginTop: 2 }}>{name}</Words>
          <T color={t.accentText} style={{ fontWeight: '800', marginTop: 1 }}>{minWords(p)}</T>
          {big ? <T color={c.ink} style={{ marginTop: 1 }}>{p.why}</T> : null}
        </Pressable>); })}
    </View>
  );
}
