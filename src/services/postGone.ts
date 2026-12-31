import type { CommunityState } from '../core/communityPosts';
import { act } from './communityTest';
import { refreshPins } from './pins';

/**
 * Report, block or take down: a rule from core/communityPosts, for what takes posts away from whoever is looking. What they
 * had saved of those loses its photo at once and keeps the place (services/pins.ts asks which are gone). Nothing of theirs is sent.
 */
export async function actOnPost(fn: (s: CommunityState) => CommunityState): Promise<void> {
  await act(fn);
  await refreshPins().catch(() => {}); // it is done all the same: the pins are looked at again when next opened
}
