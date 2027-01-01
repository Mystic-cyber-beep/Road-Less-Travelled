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
export const RIDE = { least: 4 * MIN, join: 10 * MIN, near: 5 * MIN, settled: 2 * MIN };

/** Each stretch in a vehicle that is over, oldest first. A short one is a wave of the hand, or a car moved in the drive. */
export function rides(events: MotionEvent[], now: number): Span[] {
  const out: Span[] = []; let from: number | null = null;
  for (const e of [...events].sort((a, b) => a.t - b.t)) {
    if (e.e !== 'transition') continue;
    const enter = e.x === 'enter';
    if (e.a === 'vehicle' && enter) from ??= e.t;
    else if (from != null && (e.a === 'vehicle' || enter)) {
      const last = out[out.length - 1];
      if (last && from - last.to < RIDE.join) last.to = e.t; else out.push({ from, to: e.t });
      from = null;
    }
  }
  return out.filter((r) => r.to - r.from >= RIDE.least && now - r.to >= RIDE.settled);
}

/** The latest ride that no trip was there for, and that nothing in the app's own log accounts for either. */
export function unrecorded(all: Span[], trips: Span[], seen: number[], since: number): Span | null {
  const open = (r: Span) => r.from > since
    && !trips.some((t) => t.from <= r.to + RIDE.near && t.to >= r.from - RIDE.near)
    && !seen.some((t) => t >= r.from - RIDE.near && t <= r.to + RIDE.near);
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
export const overlaps = (a: Span, b: Span) => a.from <= b.to && b.from <= a.to;

export interface Seen { t: number; lat: number; lon: number; speed: number | null; acc: number | null }
/**
 * Driving, by the watch's rough looks: two that say so themselves, or two places too far apart to have walked. Used only to
 * say that a paused trip isn't being recorded, so it waits until it is sure.
 */
export function plainlyDriving(l: Seen[]): boolean {
  if (l.filter((x) => (x.speed ?? 0) >= 7 && (x.acc ?? 999) <= 100).length >= 2) return true;
  return l.some((a, i) => l.slice(i + 1).some((b) => {
    const s = Math.abs(b.t - a.t) / 1000, m = haversine([a.lon, a.lat], [b.lon, b.lat]) - (a.acc ?? 200) - (b.acc ?? 200);
    return s > 0 && m >= 600 && m / s >= 5;
  }));
}

const WHY: Record<WhyMissed, string> = {
  location: 'Your phone’s Location was off.',
  'paused-trip': 'An earlier trip was still paused.',
  refused: 'Android didn’t let recording start.',
  closed: 'Android had closed the app.',
};
export const whyWords = (m: Missed) => (m.why === 'closed' && m.d ? `Android had closed the app: ${m.d}.` : m.why ? WHY[m.why] : 'We don’t know why.');
