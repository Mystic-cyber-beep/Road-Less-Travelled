import { Ionicons } from '@expo/vector-icons';
import { Camera, CameraRef, Layer, Map, Marker } from '@maplibre/maplibre-react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import React, { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleProp, View, ViewStyle, useWindowDimensions } from 'react-native';
import { LonLat, haversine } from '../../core/geo';
import { fmtKm } from '../../core/units';
import { centreFor, viewOf } from '../../core/tripStory';
import type { Closer } from '../../services/closer';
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
export const minWords = (p: Closer) => (p.foot ? `${p.foot} min walk` : `${Math.max(5, Math.ceil(p.min / 5) * 5)} min drive`);
export const openPlace = (p: Closer) => router.push({ pathname: '/somewhere', params: { p: placeParam(p.place) } });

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

export interface Way { id: string; title: string; sub: string; go: () => void; /** when nothing from near here is spare: a photo we ship with the app, and where it is */ photo?: { of: string; file: string; where: string; at: LonLat } }
/** Every other way in, each with a picture. The planner's price is said on its own page, not here. */
export const WAYS: readonly Way[] = [
  { id: 'new-street', title: 'A street you’ve never been down', sub: 'From where you are', go: () => router.push('/new-street') },
  { id: 'how-long', title: 'How long have you got?', sub: 'See what fits', go: () => router.push('/how-long'), photo: { of: 'scenic:coast-glenelg-seacliff', file: 'Brighton-201212-03.jpg', where: 'Brighton, SA', at: [138.5147, -35.017] } },
  { id: 'scenic-drives', title: 'Take the pretty way', sub: 'Scenic drives', go: () => router.push('/scenic-drives'), photo: { of: 'scenic:route-52-hills-seascapes', file: 'Rapid Bay Coastline - South Australia.jpg', where: 'Rapid Bay, SA', at: [138.187, -35.5244] } },
  { id: 'plan', title: 'Make a day of it', sub: 'Plan an outing', go: () => router.push('/plan'), photo: { of: 'scenic:route-31-coastal', file: 'Sellick Beach looking north.jpg', where: 'Sellicks, SA', at: [138.448, -35.33] } },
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
      <T cap={1.3} numberOfLines={2} color={c.ink} style={{ fontSize: 11, lineHeight: 15, opacity: 0.78, marginTop: 4 }}>{keepSign(credit)}</T>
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
/** The © stays with the name after it when a credit runs on to a second line. */
export const keepSign = (s: string) => s.replace(/© /g, '©\u00a0');
/** A place too far to guess the drive: we know the straight line, and the road is never shorter. */
const awayWords = (m: number) => `At least ${fmtKm(Math.floor(m / 10_000) * 10_000, 0)} away`;
export const PlaceTiles = ({ list, onFailed }: { list: (Pick & { away?: number })[]; onFailed: (id: string) => void }) => (
  <Pairs>{(w) => list.map((p) => <Tile key={p.place.id} width={w} picture={<Fill source={srcOf(p.photo)} onError={() => onFailed(p.place.id)} />} credit={p.photo.short} title={p.place.name ?? ''} sub={p.away ? awayWords(p.away) : minWords(p)} red onPress={() => openPlace(p)} label={`${p.place.name}. ${p.away ? awayWords(p.away) : p.when}. ${p.why}`} />)}</Pairs>
);
/** A checked place nobody has a good photo of yet: the map of it, so it is still somewhere, and not a grey box. */
function MapTile({ p, width }: { p: Closer; width: number }) {
  const c = usePage(), map = usePlaceMap(p.place.lonlat);
  return <Tile width={width} title={p.place.name ?? ''} sub={minWords(p)} red onPress={() => openPlace(p)} label={`${p.place.name}. ${p.when}. ${p.line}`} credit={map ? '© OpenMapTiles © OpenStreetMap' : ' '}
    picture={<View style={{ flex: 1 }}>{map ? <Fill source={{ uri: map }} /> : null}<View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 34, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="location" size={40} color={c.go} /></View></View>} />;
}
export const MapTiles = ({ list }: { list: Closer[] }) => <Pairs>{(w) => list.map((p) => <MapTile key={p.place.id} p={p} width={w} />)}</Pairs>;

/**
 * The other ways in. The street's picture is the map around them, to the nearest kilometre, drawn on this phone. The others
 * borrow photos of places near here that aren't anywhere else on the page (`spare`), so no place turns up twice.
 */
/** The photos the ways fall back on: a place among these isn't used anywhere else on a page that needs them. */
export const wayPhotoAt = (p: LonLat) => WAYS.some((x) => x.photo && haversine(x.photo.at, p) < 1500);
export function WayTiles({ here, spare, shown }: { here: LonLat | null; spare: Pick[]; shown: LonLat[] }) {
  const c = usePage(), map = usePlaceMap(here ? [+here[0].toFixed(2), +here[1].toFixed(2)] : null);
  let next = 0;
  const pictures = WAYS.map((x) => {
    if (!x.photo) return null;
    const own = spare[next];
    if (own) { next++; return { photo: own.photo, where: own.place.kind === 'scenic' ? '' : own.place.name ?? '' }; }
    const g = shown.some((s) => haversine(s, x.photo!.at) < 1500) ? null : wayPhoto(x);
    return g && { photo: g, where: x.photo.where };
  });
  return (
    <Pairs>{(w) => WAYS.map((x, i) => { const g = pictures[i]; return (
      <Tile key={x.id} testID={`discover/${x.id}`} width={w} title={x.title} sub={x.sub} onPress={x.go} label={`${x.title}. ${x.sub}`}
        picture={g ? <Fill source={srcOf(g.photo)} /> : !x.photo && map ? <Fill source={{ uri: map }} /> : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={x.id === 'how-long' ? 'time' : x.id === 'plan' ? 'sunny' : x.id === 'scenic-drives' ? 'car-sport' : 'footsteps'} size={56} color={c.go} /></View>}
        credit={g ? [g.where, g.photo.short].filter(Boolean).join(' · ') : !x.photo && map ? '© OpenMapTiles © OpenStreetMap' : ' '} />); })}</Pairs>
  );
}

/** Everything around here, on the live map: a pin for each place, and you in the middle when there are none. */
export function NearMap({ here, pins, width, height, top, bottom, onPin }: { here: LonLat; pins: Closer[]; width: number; height: number; top: number; bottom: number; onPin: (p: Closer) => void }) {
  const c = usePage(), { mapStyle, onDidFailLoadingMap } = useMapStyle();
  const [view] = useState(() => { const v = viewOf(pins.length ? [here, ...pins.map((p) => p.place.lonlat)] : [here], { width, height: Math.max(90, height - top - bottom) }, 44, 13); return v && { center: centreFor(v.center, v.zoom, (bottom - top) / 2), zoom: v.zoom }; });
  return (
    <View style={{ width, height, backgroundColor: c.look.land }}>
      <Map style={{ flex: 1 }} mapStyle={mapStyle} onDidFailLoadingMap={onDidFailLoadingMap} logo={false} attribution={false} compass={false} scaleBar={false} dragPan={false} touchZoom={false} doubleTapZoom={false} touchRotate={false} touchPitch={false}>
        <Camera initialViewState={view ?? { center: here, zoom: 12 }} />
        <Marker id="near-you" lngLat={here} anchor="center"><View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: c.look.sea, borderWidth: 4, borderColor: '#FFFFFF' }} /></Marker>
        {pins.map((p) => <Marker key={p.place.id} id={`near-${p.place.id}`} lngLat={p.place.lonlat} anchor="bottom"><Pressable onPress={() => onPin(p)} hitSlop={6} accessibilityRole="button" accessibilityLabel={`${p.place.name}. ${p.when}`}><Ionicons name="location" size={44} color={c.go} /></Pressable></Marker>)}
      </Map>
    </View>
  );
}
