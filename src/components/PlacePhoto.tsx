import React, { useState } from 'react';
import { Image } from 'expo-image';
import { Linking, Pressable, View } from 'react-native';
import { creditLine } from '../core/photoLicence';
import { Place } from '../core/places';
import { usePlacePhoto, useSavedPlace } from '../services/placePhotos';
import { useWindowDimensions } from 'react-native';
import { SceneArt } from './art';
import { placeArt } from './artMap';
import { T } from './ui';

/**
 * A place's real, licensed photo with its credit; otherwise (no verified photo, offline, still
 * loading, or it failed to load) an illustration that's clearly labelled as one.
 */
export function PlacePhoto({ place, width, height, onPress, onlyPhoto, radius = 0 }: { place: Place; width: number; height: number; onPress?: () => void; onlyPhoto?: boolean; radius?: number }) {
  const photo = usePlacePhoto(place);
  const [failed, setFailed] = useState(false);
  const art = placeArt(place);
  const show = photo && !failed;
  if (onlyPhoto && !show) return null;
  return (
    <View style={{ width, height, overflow: 'hidden', borderRadius: radius }}>
      <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}
        accessibilityLabel={show ? `Photo of ${place.name ?? 'this place'}` : `Illustration of a ${place.kind}`}>
        {show ? (
          <Image source={{ uri: photo.uri }} style={{ width, height }} contentFit="cover" cachePolicy="disk" transition={200} onError={() => setFailed(true)} />
        ) : (
          <SceneArt motif={art.motif} palette={art.palette} width={width} height={height} />
        )}
      </Pressable>
      {show ? (
        <Pressable onPress={() => Linking.openURL(photo.credit.page)} accessibilityRole="link"
          accessibilityLabel={`${creditLine(photo.credit)}. Opens the photo’s page and licence.`}
          style={{ position: 'absolute', right: 0, bottom: 0, left: 0, backgroundColor: '#0000008C', paddingHorizontal: 10, paddingVertical: 4 }}>
          <T numberOfLines={width < 200 ? 2 : 1} style={{ color: '#fff', fontSize: width < 200 ? 9 : 10.5, fontWeight: '600' }}>
            {width < 200 ? `© ${photo.credit.author} · ${photo.credit.licence}` : creditLine(photo.credit)}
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
