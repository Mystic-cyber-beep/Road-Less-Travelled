import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Image } from 'expo-image';
import { Linking, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Place } from '../core/places';
import { heroOf, notePhoto, placeParam, usePlaceGallery } from '../services/placeGallery';
import { useSavedPlace } from '../services/placePhotos';
import { useWindowDimensions } from 'react-native';
import { SceneArt } from './art';
import { placeArt } from './artMap';
import { T } from './ui';

/**
 * A place's real, licensed photo with its credit; otherwise (no verified photo, offline, still
 * loading, or it failed to load) an illustration that's clearly labelled as one.
 */
export function PlacePhoto({ place, width, height, onPress, onLongPress, onlyPhoto, radius = 0, avoid, noCount }: { noCount?: boolean; place: Place; width: number; height: number; onPress?: () => void; onLongPress?: () => void; onlyPhoto?: boolean; radius?: number; avoid?: string | null }) {
  const gallery = usePlaceGallery(place);
  // `avoid`: the picture an earlier card in the same list leads with (never one photo on two cards)
  const photo = heroOf(place, gallery, avoid);
  const [failed, setFailed] = useState<string | null>(null);
  const art = placeArt(place);
  const show = photo && failed !== photo.key;
  if (onlyPhoto && !show) return null;
  const open = onPress ?? (show ? () => router.push({ pathname: '/place-photos', params: { p: placeParam(place) } }) : undefined);
  return (
    <View style={{ width, height, overflow: 'hidden', borderRadius: radius }}>
      <Pressable onPress={open} onLongPress={onLongPress} delayLongPress={350} disabled={!open && !onLongPress} accessibilityRole={open ? 'button' : undefined}
        accessibilityLabel={show ? `Photo of ${place.name ?? 'this place'}${gallery.length > 1 ? `, 1 of ${gallery.length}. Opens all photos` : ''}` : `Illustration of a ${place.kind}`}>
        {show ? (
          <Image source={photo.asset ?? { uri: photo.uri }} style={{ width, height }} contentFit="cover" cachePolicy="disk" transition={200}
            onLoad={() => notePhoto(photo.asset ? 'bundled' : 'online', true)}
            onError={() => { notePhoto(photo.asset ? 'bundled' : 'online', false); setFailed(photo.key); }} />
        ) : (
          <SceneArt motif={art.motif} palette={art.palette} width={width} height={height} />
        )}
      </Pressable>
      {show && !noCount && gallery.length > 1 ? (
        <View pointerEvents="none" style={{ position: 'absolute', right: 8, bottom: width < 200 ? 40 : 30, backgroundColor: '#0000008C', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Ionicons name="images-outline" size={11} color="#fff" />
          <T style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>{`1 / ${gallery.length}`}</T>
        </View>
      ) : null}
      {show ? (
        <Pressable onPress={() => (photo.link ? Linking.openURL(photo.link) : open?.())} accessibilityRole="link"
          accessibilityLabel={`${photo.credit}.${photo.link ? ' Opens the photo’s page and licence.' : ''}`}
          style={{ position: 'absolute', right: 0, bottom: 0, left: 0, backgroundColor: '#0000008C', paddingHorizontal: 10, paddingVertical: 4 }}>
          <T numberOfLines={width < 200 ? 2 : 1} style={{ color: '#fff', fontSize: width < 200 ? 9 : 10.5, fontWeight: '600' }}>
            {width < 200 ? photo.short : photo.credit}
          </T>
        </Pressable>
      ) : (
        <View pointerEvents="none" style={{ position: 'absolute', right: 10, bottom: 8 }}>
          <T style={{ color: '#ffffffcc', fontSize: 10, fontWeight: '700' }}>ILLUSTRATION</T>
        </View>
      )}
    </View>
  );
}

/** The verified photo of the built-in place a saved place came from (nothing if there isn't one). */
export function SavedPlacePhoto({ discoveryId, refJson, lonlat, width, height = 170 }: { discoveryId: string | null; refJson?: string; lonlat: [number, number]; width?: number; height?: number }) {
  const { width: w } = useWindowDimensions();
  const place = useSavedPlace(discoveryId, lonlat, refJson);
  if (!place) return null;
  return <PlacePhoto place={place} width={width ?? w - 32} height={height} onlyPhoto radius={width ? 0 : 16} />;
}
