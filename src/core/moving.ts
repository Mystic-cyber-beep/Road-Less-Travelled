/**
 * Is the car moving? Speed readings jump about (0, 9, 0, 13 m/s within seconds, at lights or with a weak
 * signal), and a safety screen that follows each one appears and disappears under a finger. So it locks on
 * the first fast reading, and only lets go after 15 seconds without another.
 */
export const FAST = 3; // m/s
export const HOLD = 15_000, LOST = 30_000;
export interface Moving { trip: string | null; fastAt: number | null }
export function stepMoving(m: Moving, trip: string | null, speed: number | null, fixAt: number | null): Moving {
  const from = m.trip === trip ? m : { trip, fastAt: null };
  return fixAt != null && speed != null && speed > FAST && fixAt > (from.fastAt ?? 0) ? { trip, fastAt: fixAt } : from;
}
/** When it stops counting as moving, if nothing newer arrives. No reading at all since a fast one waits longer. */
export const movingUntil = (m: Moving, fixAt: number | null) => (m.fastAt == null ? 0 : m.fastAt + (fixAt != null && fixAt > m.fastAt ? HOLD : LOST));
