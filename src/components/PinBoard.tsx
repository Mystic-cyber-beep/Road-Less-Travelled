import { router } from 'expo-router';
import { Board, Pin, pinAsPlace, placeKindOf } from '../core/pins';
import { PLACE_KINDS } from '../core/places';
import { showPlaceOnMap } from '../services/placeActions';

/** Where a pin came from, in a few words (never who is behind a withdrawn post). */
export function pinSourceLine(p: Pin): string {
  if (p.withdrawn) return 'The post is gone, the place is still yours';
  if (p.origin === 'post') return p.credit ? `From ${p.credit.replace(/^Photo: /, '')}’s post` : 'From a post';
  if (p.origin === 'route') return 'Shared route';
  if (p.origin === 'wish') return 'From Want to go';
  return PLACE_KINDS[placeKindOf(p.place.kind)].label;
}

/**
 * Open what a pin came from: the post in the feed (while it's published), the shared route, or
 * the exact place on the map (a saved place, or a post that's been withdrawn).
 */
export function openPinSource(p: Pin) {
  if (p.origin === 'route' && p.routeId) return router.push(`/route/${p.routeId}`);
  if (p.postId && !p.withdrawn && !p.postId.startsWith('sample:')) return router.dismissTo({ pathname: '/(tabs)/feed', params: { post: p.postId } });
  showPlaceOnMap(pinAsPlace(p));
}

/** "1–14 Jul 2027", "From 3 Mar 2027", or "Someday". */
export function boardWhen(b: Pick<Board, 'startsAt' | 'endsAt' | 'someday'>): string {
  const f = (ms: number, y = true) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(y ? { year: 'numeric' } : {}) });
  if (b.startsAt && b.endsAt) return `${f(b.startsAt, new Date(b.startsAt).getFullYear() !== new Date(b.endsAt).getFullYear())} – ${f(b.endsAt)}`;
  if (b.startsAt) return `From ${f(b.startsAt)}`;
  return 'Someday';
}
