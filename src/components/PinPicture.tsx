import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { PAPER } from '../core/bigType';
import { Pin, pinAsPlace, placeKindOf } from '../core/pins';
import { PLACE_KINDS } from '../core/places';
import { PICTURE_CREDIT } from '../core/spotMap';
import { usePinCovers } from '../services/pinCovers';
import { hasKnownPhoto, leadPhoto, heroOf, usePlaceGallery } from '../services/placeGallery';
import { usePlaceMap } from '../services/placeMaps';
import { usePanelTheme } from './nightPanels';
import { Topo } from './art';
import { useTheme } from '../theme';
import { T } from './ui';

export type PinPhoto = { source: number | { uri: string }; credit: string; short: string; link?: string };
/** The photo to show for a pin, and who took it: your own, then its post's, then the place's own checked photo. Never a photo of somewhere else. */
export function usePinPhoto(pin: Pin | null): PinPhoto | null {
  const covers = usePinCovers();
  const place = pin ? pinAsPlace(pin) : null;
  const gallery = usePlaceGallery(place);
  if (!pin || !place) return null;
  const own = covers[pin.id];
  if (own) return { source: { uri: own.local }, credit: 'Your photo, private to you', short: '' };
  if (pin.photo) return { source: { uri: pin.photo }, credit: `Photo: ${pin.credit?.replace(/^Photo: /, '') ?? 'the post’s author'}`, short: pin.credit ?? '' };
  const h = heroOf(place, gallery) ?? (hasKnownPhoto(place) ? null : leadPhoto(place)); // the one it had in the feed, where that is the only one there is
  return h ? { source: h.asset ?? { uri: h.uri }, credit: h.credit, short: h.short, link: h.link } : null;
}

/** Whose photo it is, or whose map (`map`: the photo wouldn't load), under a picture and never on it. */
export function PinCredit({ pin, map }: { pin: Pin; map?: boolean }) {
  const t = useTheme(), photo = usePinPhoto(pin);
  return <T cap={1.5} color={t.muted} style={{ fontSize: 12, lineHeight: 16, alignSelf: 'flex-end' }}>{photo && !map ? photo.short || photo.credit : PICTURE_CREDIT}</T>;
}
/** A pin's picture: its photo, or else a piece of map of the very spot with the pin on it. */
export function PinPicture({ photo: given, pin, width, height, rounded = 18, onSize, onMap }: { /** when whoever writes the words under it has already asked for the photo: the same one, so the two always go together */ photo?: PinPhoto | null; pin: Pin; width: number; height: number; rounded?: number; /** the photo's true size, once it is loaded */ onSize?: (w: number, h: number) => void; /** the photo wouldn't load and the map is there instead (true), or it did load (false): for whoever writes the credit */ onMap?: (yes: boolean) => void }) {
  const asked = usePinPhoto(given === undefined ? pin : null), photo = given === undefined ? asked : given;
  const [failed, setFailed] = useState<string | null>(null);
  const key = photo ? JSON.stringify(photo.source) : '';
  const show = photo && failed !== key;
  return (
    <View style={{ width, height, borderRadius: rounded, overflow: 'hidden' }}>
      {show ? <Image source={photo.source} style={{ width, height }} contentFit="cover" cachePolicy="disk" transition={180} onLoad={(e) => { onSize?.(e.source?.width ?? 0, e.source?.height ?? 0); onMap?.(false); }} onError={() => { setFailed(key); onMap?.(true); }} />
        : <SpotMap pin={pin} width={width} height={height} />}
    </View>
  );
}

const MAP_FADE = 250;
/** The map around a pin. Until it is drawn (or with no reception): the theme's own colour with contour lines, and the pin. */
export function SpotMap({ pin, width, height }: { pin: Pin; width: number; height: number }) {
  const t = usePanelTheme();
  const uri = usePlaceMap(pin.place.lonlat);
  const k = PLACE_KINDS[placeKindOf(pin.place.kind)];
  // once the map lies over them the contour lines can't be seen, and a drawing as big as the picture costs as much memory as a photo
  const [loaded, setLoaded] = useState<string | null>(null), [covered, setCovered] = useState<string | null>(null);
  useEffect(() => { if (!loaded) return; const id = setTimeout(() => setCovered(loaded), MAP_FADE * 2); return () => clearTimeout(id); }, [loaded]);
  const size = Math.max(34, Math.min(56, width * 0.28));
  return (
    <View style={{ width, height, backgroundColor: t.header, alignItems: 'center', justifyContent: 'center' }}>
      {uri && covered === uri ? null : <Topo width={width} height={height} seed={Math.abs(Math.round(pin.place.lonlat[0] * 1000)) % 997} color={t.headerText} opacity={0.22} />}
      {uri ? <Image source={{ uri }} onLoad={() => setLoaded(uri)} style={{ position: 'absolute', width, height }} contentFit="cover" transition={MAP_FADE} /> : null}
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: k.color, borderWidth: Math.max(3, size * 0.09), borderColor: PAPER.bg, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={k.icon as any} size={size * 0.46} color="#fff" />
      </View>
    </View>
  );
}
