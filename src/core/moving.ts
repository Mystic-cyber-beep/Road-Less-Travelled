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

const median = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];
/** The middle of three readings one after another, so that a single wild one says nothing. */
const middle = (p: Place[]): Place => ({ t: median(p.map((x) => x.t)), lat: median(p.map((x) => x.lat)), lon: median(p.map((x) => x.lon)), speed: null, acc: median(p.map((x) => x.acc ?? 99)) });
const between = (a: Place, b: Place) => haversine([a.lon, a.lat], [b.lon, b.lat]);
/**
 * Have they plainly driven off? For a page already open, which must not be hidden from somebody on a sofa whose place wobbles indoors. The
 * phone's own speed says so at once. Without one: the middle of the last three readings, against the middle of three earlier ones in the last
 * minute. offAgain, which is quicker to say so, is for what hasn't opened yet.
 */
export function droveOff(places: Place[]): boolean {
  const last = places[places.length - 1];
  if (!last) return false;
  if ((last.speed ?? 0) > STROLL) return true;
  if (places.length < 6) return false;
  const now = middle(places.slice(-3));
  for (let i = 0; i + 6 <= places.length; i++) {
    const then = middle(places.slice(i, i + 3)), ms = now.t - then.t, d = between(now, then);
    if (ms > 0 && ms <= 60_000 && d > Math.max(15, 2 * (now.acc! + then.acc!)) && d / (ms / 1000) > CRAWL * 1.15) return true;
  }
  return false;
}
/** They had driven off when at `then`: are they still on their way? Far enough from there to be more than a wobble. */
export const goingOn = (then: Place[], places: Place[]) => {
  if ((places[places.length - 1]?.speed ?? 0) > STROLL) return true;
  if (then.length < 3 || places.length < 3) return false;
  const a = middle(then.slice(-3)), b = middle(places.slice(-3));
  return between(a, b) > Math.max(15, a.acc! + b.acc!);
};
