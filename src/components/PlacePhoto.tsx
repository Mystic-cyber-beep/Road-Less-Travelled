import { Ionicons } from '@expo/vector-icons';
import React, { ReactNode, useState } from 'react';
import { Image } from 'expo-image';
import { Linking, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { PLACE_KINDS, Place } from '../core/places';
import { heroOf, notePhoto, placeParam, usePlaceGallery } from '../services/placeGallery';
import { useSavedPlace } from '../services/placePhotos';
import { useWindowDimensions } from 'react-native';
import { SceneArt } from './art';
import { placeArt } from './artMap';
import { LittleScene } from './LittleScene';
import { T } from './ui';
import { CREDIT, radius } from '../theme';
import { useLook } from '../services/mapLook';
import { useApp } from '../state/store';

/**
 * A place's real, licensed photo with its credit; otherwise (no verified photo, offline, still
 * loading, or it failed to load) an illustration that's clearly labelled as one.
 */
export function PlacePhoto({ place, width, height, onPress, onLongPress, onlyPhoto, radius: r = 0, avoid, noCount, compact, sub, generic, fallback, within }: { /** `height` is all the room there is, credit and all: the photo is shorter instead */ within?: boolean; /** shown instead of the illustration when there is no photo to show (see PlacePicture) */ fallback?: (failed: boolean) => ReactNode; noCount?: boolean; place: Place; width: number; height: number; onPress?: () => void; onLongPress?: () => void; onlyPhoto?: boolean; radius?: number; avoid?: string | null;
  /** no photo: a small branded name card instead of a big illustration (boards, lists) */
  compact?: boolean; sub?: string; generic?: boolean }) {
  const gallery = usePlaceGallery(place);
  // `avoid`: the picture an earlier card in the same list leads with (never one photo on two cards)
  const photo = heroOf(place, gallery, avoid);
  const [failed, setFailed] = useState<string | null>(null);
  const art = placeArt(place);
  const show = photo && failed !== photo.key;
  if (onlyPhoto && !show) return null;
  if (!show && fallback) return <>{fallback(!!photo)}</>;
  // a real photo always opens the photos (starting with this one); onPress is for the no-photo case
  const gallery0 = show ? () => router.push({ pathname: '/place-photos', params: { p: placeParam(place), start: photo.key } }) : undefined;
  const open = gallery0 ?? onPress;
  if (!show && compact) {
    return <CompactPlaceCard place={place} width={width} height={height} radius={r} sub={sub} generic={generic} onPress={onPress} onLongPress={onLongPress} />;
  }
  const small = width < 200, h = show && within ? height - CREDIT.photo.lineHeight - 4 : height;
  return (
    <View style={{ width }}>
    <View style={{ width, height: h, overflow: 'hidden', borderRadius: r }}>
      <Pressable onPress={open} onLongPress={onLongPress} delayLongPress={350} disabled={!open && !onLongPress} accessibilityRole={open ? 'button' : undefined}
        accessibilityLabel={show ? `Photo of ${place.name ?? 'this place'}${gallery.length > 1 ? `, 1 of ${gallery.length}. Opens all photos` : ''}` : `Illustration of a ${place.kind}`}>
        {show ? (
          <Image source={photo.asset ?? { uri: photo.uri }} style={{ width, height: h }} contentFit="cover" cachePolicy="disk" transition={200}
            onLoad={() => notePhoto(photo.asset ? 'bundled' : 'online', true)}
            onError={() => { notePhoto(photo.asset ? 'bundled' : 'online', false); setFailed(photo.key); }} />
        ) : (
          <SceneArt motif={art.motif} palette={art.palette} width={width} height={height} />
        )}
      </Pressable>
      {show && !noCount && gallery.length > 1 ? (
        <Pressable onPress={gallery0} hitSlop={10} accessibilityRole="button" accessibilityLabel={`See all ${gallery.length} photos`}
          style={{ position: 'absolute', right: 8, bottom: 8, backgroundColor: '#0000008C', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Ionicons name="images-outline" size={12} color="#fff" />
          <T cap={1.4} style={{ color: '#fff', fontSize: 11.5, fontWeight: '800' }}>{`1 / ${gallery.length}`}</T>
        </Pressable>
      ) : null}
      {show ? null : (
        <View pointerEvents="none" style={{ position: 'absolute', right: 10, bottom: 8 }}>
          <T cap={1.5} style={{ color: '#ffffffcc', fontSize: 10, fontWeight: '700' }}>Illustration</T>
        </View>
      )}
    </View>
      {show ? (
        // whose photo it is, under it and never on it. All of it, but on a small tile, where the rest is one press away
        <Pressable onPress={() => (photo.link ? Linking.openURL(photo.link) : open?.())} accessibilityRole="link" hitSlop={{ top: 4, bottom: 8 }}
          accessibilityLabel={`${photo.credit}.${photo.link ? ' Opens the photo’s page and licence.' : ''}`} style={{ paddingTop: small ? 4 : 5, paddingHorizontal: within ? 0 : small ? 8 : r ? 2 : 14 }}>
          <T variant="small" numberOfLines={within ? 1 : undefined} cap={within ? 1 : small ? 1.3 : 1.6} style={CREDIT.photo}>{small ? photo.short : photo.credit}</T>
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * No licensed photo yet: a compact, honest card with the real name and where it is, in the app's
 * own colours, instead of a giant generic illustration (a castle for a mountain summit).
 */
function CompactPlaceCard({ place, width, height, radius, sub, generic, onPress, onLongPress }: { place: Place; width: number; height: number; radius: number; sub?: string; generic?: boolean; onPress?: () => void; onLongPress?: () => void }) {
  // a place saved without a known type (a search result or a link) isn't called a heritage site
  const look = useLook(), color = useApp((s) => s.me.color);
  // a road we have no photo of yet: your own vehicle on an open road. The card under it has the name
  if (place.kind === 'scenic' && !generic && width > 280) {
    return (
      <Pressable onPress={onPress} onLongPress={onLongPress} delayLongPress={350} disabled={!onPress && !onLongPress} accessibilityRole={onPress ? 'button' : undefined}
        accessibilityLabel={`${place.name ?? 'Scenic drive'}. No photo yet`} style={{ width, height, borderRadius: radius, overflow: 'hidden' }}>
        <LittleScene width={width} height={height} horizon={0.36} marker={look.drive} color={color} size={150} feet={0.9} />
      </Pressable>
    );
  }
  const k = generic || !PLACE_KINDS[place.kind] ? { label: 'Saved place', icon: 'bookmark', color: '#3E6B55' } : PLACE_KINDS[place.kind];
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} delayLongPress={350} disabled={!onPress && !onLongPress} accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${place.name ?? 'Saved place'}. No photo yet`}
      style={{ width, height, borderRadius: radius, overflow: 'hidden', backgroundColor: '#1F3A2E', padding: Math.min(14, width / 12), justifyContent: 'space-between' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: k.color, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={k.icon as any} size={14} color="#fff" />
        </View>
        <T cap={1.25} style={{ color: '#E8C46A', fontSize: 10.5, fontWeight: '800' }} numberOfLines={1}>{k.label}</T>
      </View>
      <View style={{ gap: 2 }}>
        <T style={{ color: '#fff', fontFamily: 'Barlow_700Bold', fontSize: width < 200 ? 15 : 19, lineHeight: width < 200 ? 18 : 23 }} cap={1.2} numberOfLines={3}>{place.name ?? 'Saved place'}</T>
        {sub ? <T cap={1.25} style={{ color: '#D9D4C7', fontSize: 11 }} numberOfLines={1}>{sub}</T> : null}
        <T cap={1.25} style={{ color: '#B9B4A8', fontSize: 9.5, fontWeight: '700' }}>No photo yet</T>
      </View>
    </Pressable>
  );
}

/** The verified photo of the built-in place a saved place came from (nothing if there isn't one). */
export function SavedPlacePhoto({ discoveryId, refJson, lonlat, width, height = 170 }: { discoveryId: string | null; refJson?: string; lonlat: [number, number]; width?: number; height?: number }) {
  const { width: w } = useWindowDimensions();
  const place = useSavedPlace(discoveryId, lonlat, refJson);
  if (!place) return null;
  return <PlacePhoto place={place} width={width ?? w - 32} height={height} onlyPhoto within={!!width} radius={radius.photo} />;
}
