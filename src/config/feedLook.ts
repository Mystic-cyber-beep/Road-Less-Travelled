import { STORE } from './release';

/**
 * The Feed as a road, and the My Pins that goes with it: Kara's pick. Still being tidied with her, so it is off unless asked for when
 * a test version is made (EXPO_PUBLIC_FEED_LOOK=road), and never in one for the stores. When it is right, this file goes.
 */
export type FeedLook = 'print' | 'road';
export function feedLook(): FeedLook {
  if (STORE) return 'print';
  return ((globalThis as any).__feedLook ?? process.env.EXPO_PUBLIC_FEED_LOOK) === 'road' ? 'road' : 'print';
}
