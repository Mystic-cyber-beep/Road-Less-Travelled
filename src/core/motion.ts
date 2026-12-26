import { haversine } from './geo';
/**
 * What the phone's movement sensing did while the app was closed (Android activity transitions).
 * Kept on the phone: the kind of movement and when, never where.
 */
export type MotionEvent = { t: number; e: 'registered' | 'transition' | 'woke' | 'wake-failed' | 'boot' | 'updated' | 'register-failed'; a?: string; x?: 'enter' | 'exit'; d?: string };

export function parseMotionEvents(raw: string): MotionEvent[] {
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x) => x && typeof x.t === 'number' && typeof x.e === 'string') : [];
  } catch {
    return [];
  }
}

/** Wake-ups newer than `since`, for the automatic-recording log (oldest first). */
export function newWakeUps(events: MotionEvent[], since: number): { t: number; why: string }[] {
  return events
    .filter((x) => x.t > since && (x.e === 'woke' || x.e === 'wake-failed'))
    .map((x) => ({ t: x.t, why: x.e === 'wake-failed' ? `failed${x.d ? `: ${x.d}` : ''}` : x.d === 'boot' ? 'after the phone restarted' : x.d === 'test' ? 'simulated (test build)' : 'movement sensed' }));
}

/** The last time the phone sensed driving or walking start, if any. */
export function lastMovementStart(events: MotionEvent[]): MotionEvent | null {
  const xs = events.filter((x) => x.e === 'transition' && x.x === 'enter' && x.a !== 'still');
  return xs.length ? xs[xs.length - 1] : null;
}

/** An automatic drive with almost no track: fewer than 3 fixes, or under 50 m from the first. */
export function autoFalseStart(track: [number, number][]): boolean {
  if (track.length < 3) return true;
  return !track.some((p) => haversine(track[0], p) >= 50);
}
