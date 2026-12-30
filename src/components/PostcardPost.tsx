import React from 'react';
import { View } from 'react-native';
import type { PostCard } from '../core/communityPosts';
import { useApp } from '../state/store';
import { stampLook } from './PostcardArt';
import { TripMapArt } from './TripCardArt';

/** A trip postcard's map as a page of its own in the Feed: the way and the first-time roads, no words, paper or buttons. Print MAP_CREDIT (core/postcard.ts) with it. */
export function PostcardMap({ card, width, height }: { card: PostCard; width: number; height: number }) {
  const look = stampLook(useApp((s) => s.palette));
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={card.way?.length ? 'Map of the way they went, first-time roads bright. Where they started and finished is left off.' : 'Map of where this is'} style={{ width, height, overflow: 'hidden' }}>
      <TripMapArt look={look} width={width} height={height} map={{ way: card.way ?? [], fresh: card.fresh ?? [], pin: card.at ? { name: '', lonlat: card.at } : null }} />
    </View>
  );
}
/** "16 km I'd never driven before", for the line under the name. Null when there is nothing to say, or the road was left off. */
export const postcardWords = (card: PostCard): { line: string | null } => ({ line: card.figure ? [card.figure, card.tail].filter(Boolean).join(' ') : null });
