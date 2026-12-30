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
import { usePlaceMap } from '../../services/placeMaps';
import { useMapStyle } from '../../services/mapStyle';
import { BIG_FONT, useTheme } from '../../theme';
import { MapSource } from '../MapSource';
import { usePage } from '../PosterPage';
import { useReduceMotion } from '../TripMap';
import { T } from '../ui';

export const srcOf = (g: GalleryPhoto) => g.asset ?? { uri: g.uri };
/** "25 min drive", "12 min walk": short enough to be big, and to the nearest five because it is worked out from the distance. */
export const minWords = (p: Pick) => (p.foot ? `${p.foot} min walk` : `${Math.max(5, Math.ceil(p.min / 5) * 5)} min drive`);
export const openPlace = (p: Pick) => router.push({ pathname: '/somewhere', params: { p: placeParam(p.place) } });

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

export interface Way { id: string; title: string; sub: string; go: () => void; /** a photo we ship with the app, and where it is */ photo?: { of: string; file: string; where: string } }
/** Every other way in, each with a picture. The planner's price is said on its own page, not here. */
export const WAYS: readonly Way[] = [
  { id: 'discover/new-street', title: 'A street you’ve never been down', sub: 'From where you are', go: () => router.push('/new-street') },
  { id: 'discover/how-long', title: 'How long have you got?', sub: 'See what fits', go: () => router.push('/how-long'), photo: { of: 'scenic:coast-glenelg-seacliff', file: 'Brighton-201212-03.jpg', where: 'Brighton' } },
  { id: 'discover/scenic-drives', title: 'Take the pretty way', sub: 'Scenic drives', go: () => router.push('/scenic-drives'), photo: { of: 'scenic:route-52-hills-seascapes', file: 'Rapid Bay Coastline - South Australia.jpg', where: 'Rapid Bay' } },
  { id: 'discover/plan', title: 'Make a day of it', sub: 'Plan an outing', go: () => router.push('/plan'), photo: { of: 'scenic:route-31-coastal', file: 'Sellick Beach looking north.jpg', where: 'Sellicks' } },
];
export const wayPhoto = (w: Way): GalleryPhoto | null => (w.photo ? drivePhotos(w.photo.of).find((g) => g.key.endsWith(w.photo!.file)) ?? null : null);

/** From here to there on the poster map. The dashes join the two places; they are not a route, and nothing says they are. */
export function WayMap({ here, to, width, height, top, bottom, lean = 38, still: frozen, closeUp }: { here: LonLat | null; to: LonLat; width: number; height: number; /** what covers it, in points */ top: number; bottom: number; lean?: number; /** nobody can move it by hand */ still?: boolean; /** look at `to` itself, exactly in the middle, this close; the way there runs off the edge */ closeUp?: number }) {
  const c = usePage(), { mapStyle, onDidFailLoadingMap } = useMapStyle(), still = useReduceMotion(), cam = useRef<CameraRef>(null), pitch = c.lean * lean;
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

/** One square picture with its words underneath: a place, or a way in. Everything below the postcards is one of these. */
function Tile({ picture, credit, title, sub, red, width, onPress, label, testID }: { picture: ReactNode; credit: string; title: string; sub: string; red?: boolean; width: number; onPress: () => void; label: string; testID?: string }) {
  const c = usePage(), t = useTheme();
  return (
    <Pressable testID={testID} onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => ({ width, opacity: pressed ? 0.88 : 1 })}>
      <View style={{ height: Math.round(width * (width > 260 ? 0.66 : 1)), borderRadius: 18, overflow: 'hidden', backgroundColor: c.soft }}>{picture}</View>
      <T cap={1.3} numberOfLines={2} color={c.ink} style={{ fontSize: 11, lineHeight: 15, opacity: 0.78, marginTop: 4 }}>{credit}</T>
      <Words size={19} style={{ marginTop: 2 }}>{title}</Words>
      <T color={red ? t.accentText : c.ink} style={{ fontWeight: red ? '800' : '400', marginTop: 1 }}>{sub}</T>
    </Pressable>
  );
}
const Fill = ({ source, onError }: { source: any; onError?: () => void }) => <Image source={source} style={{ flex: 1 }} contentFit="cover" transition={150} onError={onError} accessible={false} />;
/** Two to a row; one to a row with large text. */
function Pairs({ children }: { children: (width: number) => ReactNode }) {
  const { width, fontScale } = useWindowDimensions(), inner = width - 32;
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 22 }}>{children(fontScale > 1.3 ? inner : (inner - 12) / 2)}</View>;
}
export const PlaceTiles = ({ list, onFailed }: { list: Pick[]; onFailed: (id: string) => void }) => (
  <Pairs>{(w) => list.map((p) => <Tile key={p.place.id} width={w} picture={<Fill source={srcOf(p.photo)} onError={() => onFailed(p.place.id)} />} credit={p.photo.short} title={p.place.name ?? ''} sub={minWords(p)} red onPress={() => openPlace(p)} label={`${p.place.name}. ${p.when}. ${p.why}`} />)}</Pairs>
);
/** The other ways in. The street's picture is the map around them, to the nearest kilometre, drawn on this phone. */
export function WayTiles({ here }: { here: LonLat | null }) {
  const c = usePage(), map = usePlaceMap(here ? [+here[0].toFixed(2), +here[1].toFixed(2)] : null);
  return (
    <Pairs>{(w) => WAYS.map((x) => { const g = wayPhoto(x); return (
      <Tile key={x.id} testID={x.id} width={w} title={x.title} sub={x.sub} onPress={x.go} label={`${x.title}. ${x.sub}`}
        picture={g ? <Fill source={srcOf(g)} /> : map ? <Fill source={{ uri: map }} /> : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="footsteps" size={56} color={c.go} /></View>}
        credit={g ? `${x.photo!.where} · ${g.short}` : map ? '© OpenMapTiles © OpenStreetMap' : ' '} />); })}</Pairs>
  );
}
