import { LonLat } from './geo';
import { UNROUTED_PAD } from './gemFit';
import { PlaceKind } from './places';
import { sunTimes } from './sun';

/** When to turn for home. The outing itself is timed by gemFit; this only says when its last leg has to begin. */
const MIN = 60_000, FIVE = 5 * MIN;
/** The way home with the same padding gemFit gives it, a margin on top, and rounded earlier, never later. */
export function headBackAt(deadline: number, homeMin: number, marginMin: number): number {
  return Math.floor((deadline - Math.ceil(homeMin * UNROUTED_PAD) * MIN - Math.max(5, marginMin) * MIN) / FIVE) * FIVE;
}
/** Times someone can ask to be back by: every quarter of an hour, from half an hour away to twelve hours. */
const QUARTER = 15 * MIN;
export const firstBackBy = (now: number) => Math.ceil((now + 30 * MIN) / QUARTER) * QUARTER;
export function stepBackBy(at: number, dir: 1 | -1, now: number): number {
  const lo = firstBackBy(now), hi = Math.floor((now + 12 * 60 * MIN) / QUARTER) * QUARTER;
  return Math.max(lo, Math.min(hi, Math.round(at / QUARTER) * QUARTER + dir * QUARTER));
}
/** Whole minutes left, rounded down: time is never stretched. */
export const minutesLeft = (deadline: number, now: number) => Math.max(0, Math.floor((deadline - now) / MIN));

/** The sunset that ends the daylight at `from`; null when it's already dark there; undefined where the sun doesn't rise or set. */
export function sunsetAfter([lon, lat]: LonLat, from: number): number | null | undefined {
  let known = false;
  for (const d of [-1, 0, 1]) {
    const s = sunTimes(lon, lat, new Date(from + d * 24 * 60 * MIN));
    if (!s) continue;
    known = true;
    if (from >= s.rise.getTime() && from < s.set.getTime()) return s.set.getTime();
  }
  return known ? null : undefined;
}
/** Tracks, parks and gardens are for daylight: many shut at dusk and nobody should be sent walking in the dark. */
export const daylightOnly = (kind: PlaceKind, walkMin: number) => walkMin > 0 || !['beach', 'lookout', 'scenic'].includes(kind);

/** "1 h 10 min": to the next five minutes, never fewer. */
export function roughly(min: number): string {
  const m = Math.ceil(min / 5) * 5, h = Math.floor(m / 60), r = m % 60;
  return h ? `${h} h${r ? ` ${r} min` : ''}` : `${m} min`;
}
