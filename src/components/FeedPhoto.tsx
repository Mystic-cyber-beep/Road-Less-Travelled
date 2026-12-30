import { Image } from 'expo-image';
import React, { memo, useMemo, useState } from 'react';
import { View } from 'react-native';
import { FeedPost } from '../core/communityPosts';
import { GalleryPhoto, leadPhoto } from '../services/placeGallery';
import { useTheme } from '../theme';
import { Topo } from './art';
import { postPlace } from './FeedPost';

/** A post's picture and who took it: the person's own, or the place's reviewed photo that the post's credit names. */
export interface PostPicture { source: number | { uri: string } | null; credit: string | null; link?: string; lead: GalleryPhoto | null }
const known = new Map<string, GalleryPhoto | null>();
export function pictureOf(p: Pick<FeedPost, 'photo' | 'photoCredit' | 'place'>): PostPicture {
  if (!p.photo) return { source: null, credit: null, lead: null };
  if (p.photo !== 'place-photo') return { source: { uri: p.photo }, credit: p.photoCredit ?? null, lead: null };
  if (!known.has(p.place.id)) known.set(p.place.id, leadPhoto(postPlace(p)));
  const g = known.get(p.place.id) ?? null;
  return g ? { source: g.asset ?? { uri: g.uri }, credit: g.short.replace('© ', '').replace(' · ', ', '), link: g.link, lead: g } : { source: null, credit: null, lead: null };
}

export type PhotoState = 'waiting' | 'shown' | 'failed' | 'none';
/** What happened to each photo last time, so nothing credits a picture that isn't on the screen. */
export const photoState = new Map<string, PhotoState>();

/**
 * A post's photo in a space that is the right size from the start, so nothing jumps when it arrives. No photo, no
 * reception or a photo that won't load: contour lines in the theme's own colour, never someone else's picture.
 */
export const FeedPhoto = memo(function FeedPhoto({ post, width, height, still, onState }: { post: FeedPost; width: number; height: number; still?: boolean; onState?: (s: PhotoState) => void }) {
  const t = useTheme();
  const pic = useMemo(() => pictureOf(post), [post.id, post.photo]);
  const [failed, setFailed] = useState(false);
  const say = (s: PhotoState) => { photoState.set(post.id, s); onState?.(s); };
  return (
    <View style={{ width, height, backgroundColor: t.header, overflow: 'hidden' }}>
      {pic.source && !failed ? (
        <Image source={pic.source} recyclingKey={post.id} style={{ width, height }} contentFit="cover" cachePolicy="disk" transition={still ? 0 : 220}
          accessibilityLabel={`Photo of ${post.place.name}`} onLoad={() => say('shown')} onError={() => { setFailed(true); say('failed'); }} />
      ) : <Topo width={width} height={height} seed={post.place.name.length + 5} color={t.sage} opacity={0.4} />}
    </View>
  );
});
