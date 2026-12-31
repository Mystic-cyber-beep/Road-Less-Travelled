import { STORE } from './release';

/**
 * The Feed as a road, and the My Pins that goes with it: Kara's pick. Still being tidied with her, so it is off unless asked for when
 * a test version is made (EXPO_PUBLIC_FEED_LOOK=road). The stores have no Feed; they do have that My Pins. When it is right, this file goes.
 */
export type FeedLook = 'print' | 'road';
export function feedLook(): FeedLook {
  if (STORE) return 'print';
  return ((globalThis as any).__feedLook ?? process.env.EXPO_PUBLIC_FEED_LOOK) === 'road' ? 'road' : 'print';
}

/** My Pins in that look: real places and your own pins, no posts, so it goes to the stores with the rest of the new look. */
export const pinsLook = (): FeedLook => (STORE ? 'road' : feedLook());

/** Whether the older look's own places have to be found. The road has its own, so that is only for the pages the two share: search, saved places, one person or area. */
export const needsPlaces = (x: { look: FeedLook; exploring: boolean; view: string; focused: boolean; picked: boolean; scope: string; /** the road has nothing on it */ bare: boolean }): boolean =>
  x.look === 'print' || x.exploring || x.view !== 'feed' || x.focused || x.picked || x.scope !== 'all' || x.bare;
