import { Image } from 'expo-image';
import React, { memo, useEffect, useState } from 'react';
import { View } from 'react-native';
import { FeedPost } from '../core/communityPosts';
import { GalleryPhoto, leadPhoto } from '../services/placeGallery';
import { Place } from '../core/places';
import { usePanelTheme } from './nightPanels';
import { postPlace } from './FeedPost';
import { ART_CREDIT, DRAWN_CREDIT, PlaceArt } from './PlacePicture';

export type PhotoState = 'waiting' | 'shown' | 'failed';
/** What happened to each picture last time, so nothing credits one that isn't on the screen. */
const last = new Map<string, PhotoState>(), when = new Map<string, number>();
/** A failed one isn't asked for again for a minute, so a post doesn't change size as it comes and goes. */
const start = (key: string): PhotoState => { const s = last.get(key); return s === 'shown' || (s === 'failed' && Date.now() - (when.get(key) ?? 0) < 60_000) ? s : 'waiting'; };

/** A post's picture: the person's own, or the place's reviewed photo that the post's credit names. */
const known = new Map<string, GalleryPhoto | null>();
export function photosOf(p: Pick<FeedPost, 'id' | 'photo' | 'photoCredit' | 'photoRatio' | 'place'>): GalleryPhoto[] {
  if (!p.photo) return [];
  if (p.photo !== 'place-photo') return [{ key: `post:${p.id}`, uri: p.photo, credit: p.photoCredit ?? '', short: p.photoCredit ?? '', ...(p.photoRatio ? { ratio: p.photoRatio } : {}) }];
  if (!known.has(p.place.id)) known.set(p.place.id, leadPhoto(postPlace(p)));
  const g = known.get(p.place.id);
  return g ? [g] : [];
}

/**
 * A photo in a space that is the right size from the start, so nothing jumps when it arrives. No photo, no reception or
 * one that won't load: the place drawn from the map (PlacePicture), never a different picture and never a grey box.
 */
export const FeedPhoto = memo(function FeedPhoto({ photo, place, name, width, height, still, onArt, onShape }: { photo: GalleryPhoto | null; place?: Place | null; name: string; width: number; height: number; still?: boolean; /** what is showing instead of a photo: its credit, or null for the photo itself. The drawing then has no words on it */ onArt?: (credit: string | null) => void; /** the real width over height, once it has loaded */ onShape?: (ratio: number) => void }) {
  const t = usePanelTheme();
  const key = photo?.key ?? '';
  const [state, setState] = useState<PhotoState>(start(key));
  useEffect(() => { setState(start(key)); }, [key]);
  const say = (s: PhotoState) => { last.set(key, s); when.set(key, Date.now()); setState(s); };
  const [map, setMap] = useState(false), art = photo && state !== 'failed' ? null : map ? ART_CREDIT : DRAWN_CREDIT;
  useEffect(() => { onArt?.(art); }, [art]);
  return (
    <View style={{ width, height, backgroundColor: t.header, overflow: 'hidden' }}>
      {photo && state !== 'failed' ? (
        <Image source={photo.asset ?? { uri: photo.uri }} recyclingKey={key} style={{ width, height }} contentFit="cover" cachePolicy="disk" transition={still ? 0 : 180}
          accessibilityLabel={`Photo of ${name}`} onLoad={(e) => { say('shown'); const { width: a, height: b } = e.source ?? {}; if (a && b) onShape?.(a / b); }} onError={() => say('failed')} />
      ) : place ? <PlaceArt place={place} width={width} height={height} bare={!!onArt || width < 90} onMap={setMap} /> : null}
    </View>
  );
});
