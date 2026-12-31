import React from 'react';
import { View } from 'react-native';
import type { PostCard } from '../core/communityPosts';
import { useApp } from '../state/store';
import { stampLook } from './PostcardArt';
import { TripMapArt } from './TripCardArt';

/**
 * A postcard's little map in the Feed, any shape down to about 92 high: the road with the app's street lamps along it and their car or
 * walker on it, no words, paper or buttons. With no `way`, only the spot. The lamps are decoration: nothing beside them may say a street is lit.
 * Print MAP_CREDIT (core/postcard.ts) with it.
 */
export function PostcardMap({ card, width, height, lit = true }: { card: PostCard; width: number; height: number; /** false: a road they haven't been down yet, its lamps off */ lit?: boolean }) {
  const look = stampLook(useApp((s) => s.palette));
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={card.way?.length ? 'Map of the way they went, first-time roads bright. Where they started and finished is left off.' : 'Map of where this is'} style={{ width, height, overflow: 'hidden' }}>
      <TripMapArt look={look} width={width} height={height} lit={lit} map={{ by: card.by ?? null, way: card.way ?? [], fresh: card.fresh ?? [], pin: card.at ? { name: '', lonlat: card.at } : null }} />
    </View>
  );
}
/** "16 km I'd never driven before", for the line under the name. Null when there is nothing to say, or the road was left off. */
export const postcardWords = (card: PostCard): { line: string | null } => ({ line: card.figure ? [card.figure, card.tail].filter(Boolean).join(' ') : null });
