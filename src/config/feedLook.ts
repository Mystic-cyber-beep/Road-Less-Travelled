import { STORE } from './release';

/**
 * Two bolder Feeds (and the My Pins that goes with each), for Kara to choose from. Off unless asked for when a test version is made
 * (EXPO_PUBLIC_FEED_LOOK=big or road), and never in one for the stores. When one is chosen, this file goes.
 */
export type FeedLook = 'print' | 'big' | 'road';
export function feedLook(): FeedLook {
  if (STORE) return 'print';
  const x = (globalThis as any).__feedLook ?? process.env.EXPO_PUBLIC_FEED_LOOK;
  return x === 'big' || x === 'road' ? x : 'print';
}
