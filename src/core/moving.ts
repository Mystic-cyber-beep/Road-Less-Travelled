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

const CRAWL = 5 / 3.6; // m/s: the slowest a car in a queue is taken to go. On foot is about the same: it isn't still either
/**
 * Are they known to be standing still? For what opens by itself over the whole screen, which must never come up in front of somebody
 * driving. The phone's own speed can say no, never yes: it may be missing, or near zero while the place moves on. What says yes is the place:
 * good, new positions, one after another up to now, all in one spot, and for so long that even a crawl would have left it, however
 * wrong each of them may be. Anything else (none, old ones, the same one again, a poor signal, too few) is not knowing, and that is never "still".
 * `most`: metres of accuracy that still count; `least`: ms it has to have lasted.
 */
export function standing(places: Place[], now: number, least = 0, most = 25): boolean {
  const last = places[places.length - 1];
  if (!last || Math.abs(now - last.t) > 10_000) return false;
  let worst = 0;
  for (let i = places.length - 1; i >= 0; i--) {
    const p = places[i], next = places[i + 1];
    if (p.acc == null || p.acc > most || (p.speed ?? 0) > 1 || (next && (next.t <= p.t || next.t - p.t > 10_000))) return false;
    worst = Math.max(worst, p.acc);
    const spot = Math.max(8, worst), ms = last.t - p.t;
    if (haversine([p.lon, p.lat], [last.lon, last.lat]) > spot) return false;
    if (ms >= least && (ms / 1000) * CRAWL >= spot + 2 * worst) return true;
  }
  return false;
}
const STROLL = 2; // m/s
/** Faster than a stroll, by the last position heard: its own speed, or how far it is from where they were within the last minute, whatever the signal. */
export function offAgain(places: Place[]): boolean {
  const last = places[places.length - 1];
  if (!last) return false;
  if ((last.speed ?? 0) > STROLL) return true;
  return places.some((p) => {
    const ms = last.t - p.t, d = haversine([p.lon, p.lat], [last.lon, last.lat]);
    return ms > 0 && ms <= 60_000 && d > Math.max(12, (p.acc ?? 99) + (last.acc ?? 99)) && d / (ms / 1000) > CRAWL * 1.15;
  });
}
