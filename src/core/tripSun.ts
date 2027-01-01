import type { LonLat } from './geo';
import { EVENING, sunUp } from './sun';
import { clockAt } from './tripTime';
import type { Timeline } from './tripStory';

/**
 * Day or night all the way through a trip being watched again, by the sun and the clock where and when it was driven (night from six in the evening until the sun is up): not by the clock now, nor by where the phone is.
 * Only what was really recorded has both a time and a place; a flight, a gap or a part without times keeps the light there was before it, and a trip without any is by day.
 */
export interface Turn { /** how far into the trip, as it is played */ at: number; down: boolean }
/** The sun is asked about this often, in the trip's own time. */
const EVERY = 60_000;
/** Each time it gets dark or light, the first being how the trip begins. A trip through one sunset has two. */
export function sunTurns(tl: Pick<Timeline, 'items'>, up: (p: LonLat, t: Date) => boolean = sunUp): Turn[] {
  const out: Turn[] = [];
  const see = (at: number, p: LonLat, t: number, tz: string) => { const down = !up(p, new Date(t)) || Number(clockAt(t, tz).slice(0, 2)) >= EVENING; if (!out.length) out.push({ at: 0, down }); else if (out[out.length - 1].down !== down) out.push({ at, down }); };
  for (const i of tl.items) {
    if (i.kind !== 'move') continue;
    let asked = -Infinity;
    for (const x of i.pts) { if (x.t == null || Math.abs(x.t - asked) < EVERY) continue; asked = x.t; see(i.at + x.o, x.p, x.t, i.leg.startTz); }
    if (asked === -Infinity && i.start != null && i.pts.length) see(i.at, i.pts[0].p, i.start, i.leg.startTz); // no times along it, but it is known when it began
  }
  return out;
}
/** Is it dark there, this far into the trip. */
export function darkAt(turns: Turn[], pos: number): boolean {
  let down = turns[0]?.down ?? false;
  for (const x of turns) { if (x.at > pos) break; down = x.down; }
  return down;
}
