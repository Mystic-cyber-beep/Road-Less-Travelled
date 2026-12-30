import * as Location from 'expo-location';
import { router } from 'expo-router';
import type { LonLat } from '../core/geo';
import { mapState } from '../state/mapState';
import { getHere } from './exploreActions';
import { openLiveMap } from './placeActions';
import { openStart } from './startTrip';

/** How long the map waits for the phone to find itself before opening anyway. */
export const WAIT_MS = 5000;

/**
 * "Just start from here": asks for location now, because now it is needed, and puts the map on you.
 * If the answer is no, or the phone can't find itself, the map still opens. Nothing is recorded.
 */
export async function findStart(): Promise<LonLat | null> {
  try {
    if (!(await Location.requestForegroundPermissionsAsync()).granted) return null;
  } catch { return null; }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const here = await Promise.race([getHere({ ask: false }).catch(() => null), new Promise<null>((r) => { timer = setTimeout(() => r(null), WAIT_MS); })]);
  clearTimeout(timer);
  if (here) Object.assign(mapState, { center: here, zoom: 15.5 });
  return here;
}

/** The map, with "Who's exploring?" already open: one more press and it is recording. */
export function openMapToStart() {
  openLiveMap();
  openStart();
}
export const openSomewhereClose = () => router.push('/gem-nearby');
