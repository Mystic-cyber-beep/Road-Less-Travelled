import { LonLat } from './geo';
import { googleMapsUrl } from './router';

/**
 * Handing directions to the person's own maps app. Each is opened by its official web link, with
 * coordinates only: no names, no accounts, nothing about who is going or why.
 *   Google  https://developers.google.com/maps/documentation/urls/get-started
 *   Waze    https://developers.google.com/waze/deeplinks
 *   Apple   https://developer.apple.com/documentation/mapkit/unified-map-urls (iOS 18.4 and later)
 */
export type NavApp = 'waze' | 'google' | 'apple';
export const NAV_NAME: Record<NavApp, string> = { waze: 'Waze', google: 'Google Maps', apple: 'Apple Maps' };
export interface NavTrip {
  to: LonLat; origin?: LonLat; waypoints?: LonLat[]; walk?: boolean;
  /** what each stop is called, in order and ending with the destination: only shown here, never sent */
  names?: string[];
  /** what the arrival point is, when it was checked ("Main car park"): the same */
  arrival?: string;
  /** which place it is (placeGallery's placeParam), so its own photo can welcome them: the same */
  place?: string;
  /** a person is there, not a place: nothing is offered on reaching them */
  person?: boolean;
}
export interface NavPhone { os: string; version: number }

const c = (p: LonLat) => `${p[1].toFixed(6)},${p[0].toFixed(6)}`, enc = encodeURIComponent;
export const realPlace = (p: LonLat | null | undefined): p is LonLat => !!p && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90;

/** Waze goes to one place, by car. */
export const wazeUrl = (to: LonLat) => `https://waze.com/ul?ll=${enc(c(to))}&navigate=yes`;
export function appleUrl(t: NavTrip, version: number): string {
  if (version < 18.4) return `https://maps.apple.com/?daddr=${enc(c(t.to))}&dirflg=${t.walk ? 'w' : 'd'}`; // the older form, one destination only
  return `https://maps.apple.com/directions?${[...(t.origin ? [['source', c(t.origin)]] : []), ...(t.waypoints ?? []).map((w) => ['waypoint', c(w)]), ['destination', c(t.to)], ['mode', t.walk ? 'walking' : 'driving']].map(([k, v]) => `${k}=${enc(v)}`).join('&')}`;
}

const stops = (t: NavTrip) => (t.origin ? 1 : 0) + (t.waypoints?.length ?? 0);
/** Which apps can really do this trip on this phone. Waze is never offered to someone on foot. */
export function navChoices(t: NavTrip, phone: NavPhone): NavApp[] {
  const apple = phone.os === 'ios' && (phone.version >= 18.4 || !stops(t));
  return [...(t.walk ? [] : ['waze' as const]), 'google', ...(apple ? ['apple' as const] : [])];
}
/** One link for the whole trip, or null when the app has to be given it one place at a time. */
export function navUrl(app: NavApp, t: NavTrip, phone: NavPhone): string | null {
  if (app === 'google') return googleMapsUrl(t.to, { origin: t.origin, waypoints: t.waypoints, walk: t.walk, navigate: true });
  if (app === 'apple') return appleUrl(t, phone.version);
  return stops(t) ? null : wazeUrl(t.to);
}
/** The same trip as single places, in the same order. */
export function navLegs(t: NavTrip): { to: LonLat; name: string }[] {
  const all = [...(t.origin ? [t.origin] : []), ...(t.waypoints ?? []), t.to], extra = t.origin ? 1 : 0;
  return all.map((to, i) => ({ to, name: (extra && !i ? 'The start' : t.names?.[i - extra]) || (i === all.length - 1 ? 'The end' : `Stop ${i + 1}`) }));
}
