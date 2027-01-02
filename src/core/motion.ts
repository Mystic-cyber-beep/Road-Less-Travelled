import { leapt } from './driveDetect';
import { haversine } from './geo';
/**
 * What the phone's movement sensing did while the app was closed (Android activity transitions).
 * Kept on the phone: the kind of movement and when, never where.
 */
export type MotionEvent = { t: number; e: 'registered' | 'transition' | 'woke' | 'wake-failed' | 'boot' | 'updated' | 'register-failed' | 'not-back' | 'location-off' | 'location-on'; a?: string; x?: 'enter' | 'exit'; d?: string };

export function parseMotionEvents(raw: string): MotionEvent[] {
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x) => x && typeof x.t === 'number' && typeof x.e === 'string') : [];
  } catch {
    return [];
  }
}

/** Wake-ups newer than `since`, for the automatic-recording log (oldest first). */
export function newWakeUps(events: MotionEvent[], since: number): { t: number; why: string; ok: boolean }[] {
  return events
    .filter((x) => x.t > since && (x.e === 'woke' || x.e === 'wake-failed'))
    .map((x) => ({ t: x.t, why: x.e === 'wake-failed' ? `failed${x.d ? `: ${x.d}` : ''}` : x.d === 'boot' ? 'after the phone restarted' : x.d === 'test' ? 'simulated (test build)' : 'movement sensed', ok: x.e === 'woke' }));
}

/** When the phone's Location was turned off and on again, newer than `since`. */
export const newSwitches = (events: MotionEvent[], since: number) =>
  events.filter((x) => x.t > since && (x.e === 'location-off' || x.e === 'location-on')).map((x) => ({ t: x.t, e: x.e as 'location-off' | 'location-on' }));

/** Why Android says it ended the app (its own record, Android 11 and later), in plain words. Anything unclear is left unsaid. */
const EXIT_WORDS: Record<string, string> = {
  memory: 'the phone needed the memory', user: 'the app was stopped on the phone', crash: 'the app stopped working',
  busy: 'the phone said the app was using too much', updated: 'the app was being updated', permission: 'a permission was changed',
};
export function exitReason(raw: string, from: number, to: number): { t: number; why: string } | null {
  try {
    const xs = (JSON.parse(raw) as { t: number; r: string }[]).filter((x) => x.t >= from && x.t <= to && EXIT_WORDS[x.r]).sort((a, b) => b.t - a.t);
    return xs.length ? { t: xs[0].t, why: EXIT_WORDS[xs[0].r] } : null;
  } catch { return null; }
}

/** In a vehicle, by the last thing the phone said about how it moves (it can miss the getting out, but then there is walking). */
export function ridingNow(events: MotionEvent[]): boolean {
  const last = events.filter((x) => x.e === 'transition' && (x.x === 'enter' || x.a === 'vehicle')).pop();
  return last?.a === 'vehicle' && last.x === 'enter';
}

/** The last time the phone sensed driving or walking start, if any. */
export function lastMovementStart(events: MotionEvent[]): MotionEvent | null {
  const xs = events.filter((x) => x.e === 'transition' && x.x === 'enter' && x.a !== 'still');
  return xs.length ? xs[xs.length - 1] : null;
}

/**
 * An automatic drive with almost no track: fewer than 3 fixes, or under 50 m from the first. With the times of the places, a
 * leap nobody could have made is no way travelled: only what was covered between leaps counts.
 */
export function autoFalseStart(track: [number, number][], times?: number[]): boolean {
  if (track.length < 3) return true;
  let from = track[0];
  return !track.some((p, i) => {
    if (i && times && leapt(track[i - 1], times[i - 1], p, times[i])) from = p;
    return haversine(from, p) >= 50;
  });
}
