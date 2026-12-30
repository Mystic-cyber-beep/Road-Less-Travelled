import { Image } from 'expo-image';
import React, { memo, useEffect, useState } from 'react';
import { View } from 'react-native';
import { FeedPost } from '../core/communityPosts';
import { GalleryPhoto, leadPhoto } from '../services/placeGallery';
import { useTheme } from '../theme';
import { Topo } from './art';
import { postPlace } from './FeedPost';

export type PhotoState = 'waiting' | 'shown' | 'failed';
/** What happened to each picture last time, so nothing credits one that isn't on the screen. */
const last = new Map<string, PhotoState>(), when = new Map<string, number>();
/** A failed one isn't asked for again for a minute, so a post doesn't change size as it comes and goes. */
const start = (key: string): PhotoState => { const s = last.get(key); return s === 'shown' || (s === 'failed' && Date.now() - (when.get(key) ?? 0) < 60_000) ? s : 'waiting'; };

/** A post's picture: the person's own, or the place's reviewed photo that the post's credit names. */
const known = new Map<string, GalleryPhoto | null>();
export function photosOf(p: Pick<FeedPost, 'id' | 'photo' | 'photoCredit' | 'place'>): GalleryPhoto[] {
  if (!p.photo) return [];
  if (p.photo !== 'place-photo') return [{ key: `post:${p.id}`, uri: p.photo, credit: p.photoCredit ?? '', short: p.photoCredit ?? '' }];
  if (!known.has(p.place.id)) known.set(p.place.id, leadPhoto(postPlace(p)));
  const g = known.get(p.place.id);
  return g ? [g] : [];
}

/**
 * A photo in a space that is the right size from the start, so nothing jumps when it arrives. No photo, no reception or
 * one that won't load: contour lines in the theme's own colour, never a different picture.
 */
export const FeedPhoto = memo(function FeedPhoto({ photo, name, width, height, still, onState }: { photo: GalleryPhoto | null; name: string; width: number; height: number; still?: boolean; onState?: (s: PhotoState) => void }) {
  const t = useTheme();
  const key = photo?.key ?? '';
  const [state, setState] = useState<PhotoState>(start(key));
  useEffect(() => { setState(start(key)); }, [key]);
  const say = (s: PhotoState) => { last.set(key, s); when.set(key, Date.now()); setState(s); onState?.(s); };
  return (
    <View style={{ width, height, backgroundColor: t.header, overflow: 'hidden' }}>
      {photo && state !== 'failed' ? (
        <Image source={photo.asset ?? { uri: photo.uri }} recyclingKey={key} style={{ width, height }} contentFit="cover" cachePolicy="disk" transition={still ? 0 : 180}
          accessibilityLabel={`Photo of ${name}`} onLoad={() => say('shown')} onError={() => say('failed')} />
      ) : <Topo width={width} height={height} seed={name.length + 5} color={t.sage} opacity={0.4} />}
    </View>
  );
});
export const usePhotoState = (photo: GalleryPhoto | null | undefined): [PhotoState, (s: PhotoState) => void] => {
  const [s, set] = useState<PhotoState>(start(photo?.key ?? ''));
  const key = photo?.key ?? '';
  useEffect(() => { set(start(key)); }, [key]);
  return [s, set];
};
