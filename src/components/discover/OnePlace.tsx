import { Image } from 'expo-image';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import type { LonLat } from '../../core/geo';
import { PICTURE_CREDIT } from '../../core/spotMap';
import { dirtLine } from '../../data/dirtRoads';
import { Spot, openedFrom } from '../../services/discoverMap';
import { placeParam } from '../../services/placeGallery';
import { SpotLook, drawNext, placeMap, placeMapKey, routeKey, routeMap, usePlaceMap, useRouteMap } from '../../services/placeMaps';
import { CREDIT, radius, useTheme } from '../../theme';
import { usePage } from '../PosterPage';
import { T } from '../ui';
import { PlacePin, Words, keepSign, srcOf } from './parts';

/** Opens it: a drive on its own page, which has the whole road and what to check first. */
export const openSpot = (s: Spot) => { if (!s.place) return; if (s.place.route) { router.push({ pathname: '/scenic-drives', params: { drive: s.place.id } }); return; } openedFrom(s); router.push({ pathname: '/somewhere', params: { p: placeParam(s.place) } }); };

/** One place: its photo, and beside it its name, how far, and the one reason to go. The map above stays the big thing on the page. */
export function OnePlace({ s, width, small, tall, open, onFailed }: { s: Spot; width: number; /** little room: the photo is smaller and the reason to go is left out */ small: boolean; /** the same for every place, so the map above never moves */ tall: number; /** it is the one in front: only then is a map drawn for it when there's no photo */ open: boolean; onFailed: () => void }) {
  const c = usePage(), t = useTheme(), w = small ? 92 : Math.round(Math.min(168, width * 0.4));
  return (
    <Pressable testID="discover-place" disabled={!s.place} onPress={() => openSpot(s)} accessibilityRole={s.place ? 'button' : 'text'} accessibilityLabel={[s.name, s.shut?.label, s.how, s.why, s.photo?.credit].filter(Boolean).join('. ')} accessibilityHint={s.place ? 'Opens it' : undefined}
      style={({ pressed }) => ({ width, minHeight: tall, flexDirection: 'row', gap: 14, opacity: pressed ? 0.92 : 1 })}>
      <View style={{ width: w, height: w, borderRadius: radius.photo, overflow: 'hidden', backgroundColor: c.soft }}>{s.photo ? <Image source={srcOf(s.photo)} style={{ flex: 1 }} contentFit="cover" transition={150} onError={onFailed} accessible={false} /> : <SpotPicture s={s} open={open} />}</View>
      <View style={{ flex: 1, gap: 3 }}>
        <Words size={small ? 20 : 22} cap={1.3}>{s.name}</Words>
        <T cap={1.4} color={s.shut ? t.accentText : t.muted} style={{ fontSize: 16, lineHeight: 21, fontWeight: s.shut ? '800' : '400' }}>{s.shut ? s.shut.label : s.how}</T>
        {small ? null : <T cap={1.4} numberOfLines={s.shut ? 5 : 3} style={{ fontSize: 16, lineHeight: 21 }}>{s.why}</T>}
        <T cap={small ? 1 : 1.3} color={t.muted} style={s.photo ? CREDIT.photo : CREDIT.map}>{keepSign(s.photo ? s.photo.short : PICTURE_CREDIT)}</T>
      </View>
    </Pressable>
  );
}
/** Nobody has a photo of it we can show: the map of the spot, which is plainly a map. For a dirt road we have the shape of, the whole road on its map. */
export function SpotPicture({ s, open }: { s: Spot; open: boolean }) {
  const c = usePage(), [seen, setSeen] = useState(open), line = s.line ?? dirtLine(s.id);
  useEffect(() => { if (open) setSeen(true); }, [open]);
  if (line) return <View style={{ flex: 1 }}>{seen ? <RoadMap id={s.id} line={line} /> : null}</View>;
  return <View style={{ flex: 1 }}>{seen ? <SpotMap s={s} /> : null}<View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 40 /* its point is on the spot, the middle of the picture */, alignItems: 'center', justifyContent: 'center' }}><PlacePin size={40} color={c.go} /></View></View>;
}
const roadId = (id: string) => id.replace(/\W/g, '-');
/** Has the maps of these drawn next, in this order, whether they are on the page yet or not. */
export function drawSoon(l: Spot[], look: SpotLook) {
  const some = l.map((s) => ({ s, line: s.line ?? dirtLine(s.id) }));
  for (const { s, line } of some) if (line) routeMap(roadId(s.id), async () => [line], look); else placeMap(s.lonlat, look);
  drawNext(some.map(({ s, line }) => (line ? routeKey(roadId(s.id), look) : placeMapKey(s.lonlat, look))));
}
function SpotMap({ s }: { s: Spot }) {
  const map = usePlaceMap(s.lonlat);
  return map ? <Image source={{ uri: map }} style={{ flex: 1 }} contentFit="cover" accessible={false} /> : null;
}
function RoadMap({ id, line }: { id: string; line: LonLat[] }) {
  const map = useRouteMap(roadId(id), async () => [line]);
  return map ? <Image source={{ uri: map }} style={{ flex: 1 }} contentFit="cover" accessible={false} /> : null;
}
