import type { MotionEvent } from './motion';

/**
 * The store version for Android (config/release.ts, WATCH_ASLEEP): between trips nothing of the app runs. Two things the
 * phone does by itself wake it: leaving the zone round the last stopping place (the Geofence API), and Google Play
 * services saying "in a vehicle" or "walking". Android lets an app start a location service just after either.
 * The step counter and the movement sensor can't do it: since Android 9 an app without a running service hears neither.
 */
export const ASLEEP = {
  /** The zone when walks are wanted too. Android's advice is never under 100 to 150 m */
  walkZone: 150,
  /** "Walking" is said indoors as well. One rough look, and only somebody this far from where they stopped has left,
   *  after taking off what the look could be wrong by (MotionReceiver.kt has the same) */
  left: 40, exact: 60,
  /** "walking" this lately means that the trip began on foot */
  lately: 10 * 60_000,
};

export const asleepZone = (radius: number, walks: boolean) => (walks && radius <= 200 ? ASLEEP.walkZone : radius);
export const hasLeft = (metres: number, acc: number) => acc <= ASLEEP.exact && metres - acc > ASLEEP.left;

/** When they set off on foot, by what Android said last. Null: it said nothing lately, or has said "in a vehicle" since. */
export function leftWalking(events: MotionEvent[], now: number): number | null {
  const last = events.filter((e) => e.e === 'transition' && e.x === 'enter' && e.a !== 'still' && e.t <= now).pop();
  return last && (last.a === 'walking' || last.a === 'running') && now - last.t <= ASLEEP.lately ? last.t : null;
}
