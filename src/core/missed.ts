import { haversine } from './geo';
import type { MotionEvent } from './motion';

/**
 * A drive that wasn't recorded, as far as the phone can tell: it said "in a vehicle" for a while, and no trip is there for it.
 * When, and why if that is known. Never where or how far: nobody knows, and nothing is made up.
 */
export type WhyMissed = 'location' | 'paused-trip' | 'refused' | 'closed';
export interface Missed { from: number; to: number; why: WhyMissed | null; /** how the app was closed (motion.ts, EXIT_WORDS) */ d?: string }
export interface Span { from: number; to: number }

const MIN = 60_000;
export const RIDE = { least: 4 * MIN, join: 10 * MIN, near: 2 * MIN, arrival: 5 * MIN, settled: 2 * MIN };

/**
 * Each stretch in a vehicle that is over, oldest first. A short one is a wave of the hand, or a car moved in the drive. Two close
 * together are one drive, but one from before `since` has been dealt with: it doesn't take the next one with it.
 */
export function rides(events: MotionEvent[], now: number, since = 0): Span[] {
  const out: Span[] = []; let from: number | null = null;
  for (const e of [...events].sort((a, b) => a.t - b.t)) {
    if (e.e !== 'transition') continue;
    const enter = e.x === 'enter';
    if (e.a === 'vehicle' && enter) from ??= e.t;
    else if (from != null && (e.a === 'vehicle' || enter)) {
      const last = out[out.length - 1];
      if (last && last.to > since && from - last.to < RIDE.join) last.to = e.t; else out.push({ from, to: e.t });
      from = null;
    }
  }
  return out.filter((r) => r.to - r.from >= RIDE.least && now - r.to >= RIDE.settled);
}

/**
 * The latest ride that no trip was there for, and that nothing the app did during it accounts for either. `off`: when Location
 * was off. Set off like that, and what the app does as it comes back on is only finding out where the phone is now; "in a
 * vehicle" ends a few minutes late, so that can seem to be part of the ride.
 */
export function unrecorded(all: Span[], trips: Span[], seen: number[], since: number, off: Span[] = []): Span | null {
  const open = (r: Span) => {
    const dark = off.some((o) => covers(o, r.from)), end = dark ? r.to - RIDE.arrival : r.to;
    return r.from > since
      && !trips.some((t) => t.from <= (dark ? end : end + RIDE.near) && t.to >= r.from - RIDE.near)
      && !seen.some((t) => t >= r.from && t <= end);
  };
  return all.filter(open).pop() ?? null;
}

/** When the phone's Location was off, from the switches that were noted. */
export function offSpans(sw: { t: number; e: string }[], now: number): Span[] {
  const out: Span[] = []; let from: number | null = null;
  for (const x of [...sw].sort((a, b) => a.t - b.t)) {
    if (x.e === 'location-off') from ??= x.t;
    else if (x.e === 'location-on' && from != null) { out.push({ from, to: x.t }); from = null; }
  }
  return from != null ? [...out, { from, to: now }] : out;
}
export const covers = (s: Span, t: number) => s.from <= t && t <= s.to;

/** What is known about the beginning of a ride. Anything that only happened later on says nothing about why it wasn't recorded. */
export interface Known { paused: number | null; off: Span[]; /** Android said no */ refused: number[]; /** when it last closed the app before the ride */ closed: { t: number; why: string } | null; /** signs that the app was there */ alive: number[] }
export function whyNot(r: Span, k: Known): Pick<Missed, 'why' | 'd'> {
  if (k.paused != null && k.paused <= r.from) return { why: 'paused-trip' };
  if (k.off.some((o) => covers(o, r.from))) return { why: 'location' };
  if (k.refused.some((t) => t >= r.from - 2 * MIN && t <= r.from + 5 * MIN)) return { why: 'refused' };
  const c = k.closed;
  if (c && c.t <= r.from && !k.alive.some((t) => t > c.t && t <= r.from)) return { why: 'closed', d: c.why };
  return { why: null };
}

export interface Seen { t: number; lat: number; lon: number; speed: number | null; acc: number | null }
/**
 * Driving, by the watch's rough looks: two that say so themselves, or three places one after the other, each too far from the
 * last to have walked and further away than it. One odd place (Wi-Fi that has moved house) is never enough. Used only to say
 * that a paused trip isn't being recorded: about two minutes of driving, and sooner when the phone gives a speed.
 */
export function plainlyDriving(l: Seen[]): boolean {
  const s = [...l].sort((a, b) => a.t - b.t);
  const fast = s.filter((x) => (x.speed ?? 0) >= 7 && (x.acc ?? 999) <= 100);
  if (fast.length && fast[fast.length - 1].t - fast[0].t >= 5000) return true;
  const far = (a: Seen, b: Seen) => haversine([a.lon, a.lat], [b.lon, b.lat]), blur = (a: Seen, b: Seen) => Math.min(300, Math.hypot(a.acc ?? 200, b.acc ?? 200));
  const leg = (a: Seen, b: Seen) => { const sec = (b.t - a.t) / 1000, m = far(a, b) - blur(a, b); return (a.acc ?? 200) <= 500 && (b.acc ?? 200) <= 500 && m >= 150 && m / sec >= 4 && m / sec <= 60; };
  return s.some((a, i) => s.slice(i + 1).some((b, j) => leg(a, b) && s.slice(i + j + 2).some((c) => leg(b, c) && far(a, c) > far(a, b) + 100 && far(a, c) >= 500)));
}

const WHY: Record<WhyMissed, string> = {
  location: 'Your phone’s Location was off.',
  'paused-trip': 'An earlier trip was still paused.',
  refused: 'Android didn’t let recording start.',
  closed: 'Android had closed the app.',
};
export const whyWords = (m: Missed) => (m.why === 'closed' && m.d ? `Android had closed the app: ${m.d}.` : m.why ? WHY[m.why] : 'We don’t know why.');
