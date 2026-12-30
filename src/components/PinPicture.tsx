import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useState } from 'react';
import { View } from 'react-native';
import { PAPER } from '../core/bigType';
import { Pin, pinAsPlace, placeKindOf } from '../core/pins';
import { PLACE_KINDS } from '../core/places';
import { usePinCovers } from '../services/pinCovers';
import { heroOf, usePlaceGallery } from '../services/placeGallery';
import { usePlaceMap } from '../services/placeMaps';
import { useTheme } from '../theme';
import { Topo } from './art';

/** The photo to show for a pin, and who took it: your own, then its post's, then the place's own checked photo. Never a photo of somewhere else. */
export function usePinPhoto(pin: Pin | null): { source: number | { uri: string }; credit: string; short: string; link?: string } | null {
  const covers = usePinCovers();
  const place = pin ? pinAsPlace(pin) : null;
  const gallery = usePlaceGallery(place);
  if (!pin || !place) return null;
  const own = covers[pin.id];
  if (own) return { source: { uri: own.local }, credit: 'Your photo, private to you', short: '' };
  if (pin.photo) return { source: { uri: pin.photo }, credit: `Photo: ${pin.credit ?? 'the post’s author'}`, short: pin.credit ?? '' };
  const h = heroOf(place, gallery);
  return h ? { source: h.asset ?? { uri: h.uri }, credit: h.credit, short: h.short, link: h.link } : null;
}

/** A pin's picture: its photo, or else a piece of map of the very spot with the pin on it. */
export function PinPicture({ pin, width, height, rounded = 18 }: { pin: Pin; width: number; height: number; rounded?: number }) {
  const photo = usePinPhoto(pin);
  const [failed, setFailed] = useState<string | null>(null);
  const key = photo ? JSON.stringify(photo.source) : '';
  const show = photo && failed !== key;
  return (
    <View style={{ width, height, borderRadius: rounded, overflow: 'hidden' }}>
      {show ? <Image source={photo.source} style={{ width, height }} contentFit="cover" cachePolicy="disk" transition={180} onError={() => setFailed(key)} />
        : <SpotMap pin={pin} width={width} height={height} />}
    </View>
  );
}

/** The map around a pin. Until it is drawn (or with no reception): the theme's own colour with contour lines, and the pin. */
export function SpotMap({ pin, width, height }: { pin: Pin; width: number; height: number }) {
  const t = useTheme();
  const uri = usePlaceMap(pin.place.lonlat);
  const k = PLACE_KINDS[placeKindOf(pin.place.kind)];
  const size = Math.max(34, Math.min(56, width * 0.28));
  return (
    <View style={{ width, height, backgroundColor: t.header, alignItems: 'center', justifyContent: 'center' }}>
      <Topo width={width} height={height} seed={Math.abs(Math.round(pin.place.lonlat[0] * 1000)) % 997} color={t.headerText} opacity={0.22} />
      {uri ? <Image source={{ uri }} style={{ position: 'absolute', width, height }} contentFit="cover" transition={250} /> : null}
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: k.color, borderWidth: Math.max(3, size * 0.09), borderColor: PAPER.bg, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={k.icon as any} size={size * 0.46} color="#fff" />
      </View>
    </View>
  );
}

/** A board's cover, made of what is on it: one big picture and two small ones (the one you chose goes first). */
export function BoardCover({ pins, cover, width, height, rounded = 18, empty = 'bookmark' }: { pins: Pin[]; cover: Pin | null; width: number; height: number; rounded?: number; empty?: string }) {
  const t = useTheme();
  const list = cover ? [cover, ...pins.filter((p) => p.id !== cover.id)] : pins;
  if (!list.length) return (
    <View style={{ width, height, borderRadius: rounded, backgroundColor: t.header, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
      <Topo width={width} height={height} seed={31} color={t.headerText} opacity={0.22} />
      <Ionicons name={empty as any} size={Math.min(40, height * 0.4)} color={t.headerText} />
    </View>
  );
  const gap = Math.max(2, Math.round(width * 0.015)), small = list.length < 2 ? 0 : Math.round(width * 0.36), big = width - small - (small ? gap : 0);
  const half = Math.round((height - gap) / 2);
  return (
    <View style={{ width, height, borderRadius: rounded, overflow: 'hidden', flexDirection: 'row', gap }}>
      <PinPicture pin={list[0]} width={big} height={height} rounded={0} />
      {small ? (
        <View style={{ gap }}>
          <PinPicture pin={list[1]} width={small} height={list.length > 2 ? half : height} rounded={0} />
          {list.length > 2 ? <PinPicture pin={list[2]} width={small} height={height - half - gap} rounded={0} /> : null}
        </View>
      ) : null}
    </View>
  );
}
