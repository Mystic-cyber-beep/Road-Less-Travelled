import { haversine } from './geo';
/**
 * Is the car moving? Speed readings jump about (0, 9, 0, 13 m/s within seconds, at lights or with a weak
 * signal), arrive several at once after a pause, and are sometimes near zero while the place plainly moves.
 * So every reading counts, the distance really covered counts too, and a safety screen that has appeared
 * only goes after 15 seconds without anything fast: it must not come and go under a finger.
 */
export const FAST = 3; // m/s
export const HOLD = 15_000, LOST = 30_000;
const SPAN = 6_000, OLD = 20_000, FAR = 25; // compare with the place at least 6 s ago; less than 25 m may be drift
export interface Place { t: number; lat: number; lon: number; speed: number | null; acc: number | null }
export interface Watch { fastAt: number | null; recent: Place[] }
export const newWatch = (fastAt: number | null = null): Watch => ({ fastAt, recent: [] });
export function stepWatch(w: Watch, f: Place): Watch {
  if (w.recent.length && f.t <= w.recent[w.recent.length - 1].t) return w;
  const good = (f.acc ?? 99) <= 30;
  const then = good ? [...w.recent].reverse().find((p) => f.t - p.t >= SPAN) : undefined;
  const d = then ? haversine([then.lon, then.lat], [f.lon, f.lat]) : 0;
  const covered = !!then && d >= Math.max(FAR, f.acc ?? 0) && d / ((f.t - then.t) / 1000) > FAST;
  const fast = covered || (f.speed != null && f.speed > FAST);
  return { fastAt: fast ? Math.max(w.fastAt ?? 0, f.t) : w.fastAt, recent: good ? [...w.recent.filter((p) => f.t - p.t < OLD), f] : w.recent };
}
/** When it stops counting as moving, if nothing newer arrives. No reading at all since a fast one waits longer. */
export const movingUntil = (fastAt: number | null, fixAt: number | null) => (fastAt == null ? 0 : fastAt + (fixAt != null && fixAt > fastAt ? HOLD : LOST));

/**
 * Are they known to be standing still? For what opens by itself over the whole screen, which must never come up in front of somebody
 * driving. Only good, new positions say so: over four seconds or more, all in one place, none with a speed. Anything else (none, old ones, the
 * same one again, a poor signal, too few) is not knowing, and that is never "still". `foot`: they were walking, and may stroll on.
 */
export function standing(places: Place[], now: number, foot = false): boolean {
  const last = places[places.length - 1];
  if (!last || Math.abs(now - last.t) > 10_000) return false;
  const near = places.filter((p) => last.t - p.t <= 12_000), first = near[0], secs = (last.t - first.t) / 1000, most = foot ? FAST : 1;
  return secs >= 4 && near.every((p, i) => (p.acc ?? 99) <= 30 && (p.speed == null || p.speed <= most) && (!i || (p.t > near[i - 1].t && p.t - near[i - 1].t <= 6000)) && haversine([p.lon, p.lat], [last.lon, last.lat]) <= (foot ? Math.max(10, FAST * secs) : 10));
}
