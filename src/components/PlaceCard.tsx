import { Image } from 'expo-image';
import React, { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { Place, placeLabel } from '../core/places';
import { GalleryPhoto, goodPhotos } from '../services/placeGallery';
import { publicSpot } from '../services/stamp';
import { useTheme } from '../theme';
import { Postcard } from './Postcard';
import { T } from './ui';

/** A photo with nothing on it, and who took it written underneath. */
export function PhotoOver({ photo, name, width, height, pad = 0, onLost }: { photo: GalleryPhoto; name: string; width: number; height: number; /** beside the credit, when the photo goes to the edges */ pad?: number; onLost?: () => void }) {
  const t = useTheme();
  return (
    <View>
      <Image source={photo.asset ?? { uri: photo.uri }} style={{ width, height }} contentFit="cover" cachePolicy="disk" transition={200} onError={onLost} accessible accessibilityRole="image" accessibilityLabel={`Photo of ${name}`} />
      <Pressable disabled={!photo.link} onPress={() => photo.link && Linking.openURL(photo.link).catch(() => {})} accessibilityRole={photo.link ? 'link' : 'text'} accessibilityLabel={`${photo.credit}${photo.link ? '. Opens the photo’s page and licence' : ''}`} hitSlop={10} style={{ paddingTop: 6, paddingHorizontal: pad }}>
        <T cap={1.4} style={{ fontSize: 12, lineHeight: 16, color: t.muted }}>{photo.credit}</T>
      </Pressable>
    </View>
  );
}

/** A place as a postcard: its photo, or its own piece of map where there is none worth showing. Never a drawing of something else. */
export function PlaceCard({ place, width, line, ratio = 0.72, tilt, photo, onPress, onLost, label }: { place: Place; width: number; line?: string | null; ratio?: number; tilt?: number | boolean; /** already worked out; null: none that will load */ photo?: GalleryPhoto | null; onPress?: () => void; onLost?: () => void; label?: string }) {
  const [bad, setBad] = useState(false), best = photo === undefined ? goodPhotos(place)[0] ?? null : photo, show = bad ? null : best;
  return <Postcard name={placeLabel(place)} width={width} ratio={ratio} tilt={tilt} line={line} photo={show ? { src: show.asset ?? { uri: show.uri }, credit: show.credit } : null} map spot={publicSpot(place)} scene={place.kind === 'beach' ? 'lake' : place.kind === 'cafe' ? 'coffee' : place.kind === 'reserve' || place.kind === 'garden' || place.kind === 'picnic' ? 'park' : 'road'}
    onPress={onPress} label={label} onPhotoFailed={() => { setBad(true); onLost?.(); }} />;
}
