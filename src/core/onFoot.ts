import type { Look } from './departure';

/**
 * Setting off on foot (Android). The phone's own step counter never stops counting, so readings kept from before a walk
 * was noticed say truly when it began and how many steps it had by then. They say nothing about where: distance only
 * ever comes from places the phone located.
 *
 * A reading is the counter's total and when the last of those steps was taken. Phones hand them over some seconds late.
 */
export interface StepReading { t: number; n: number }

export const FOOT = {
  /** walking along, not from the kettle to the table: this many steps within `window` */
  steady: 45,
  window: 45_000,
  /** this far from the parked place, twice running, with the steps to match: out of the door and away */
  away: 80,
  /** …and after checks that came to nothing within the hour (shops, a day on their feet), further */
  awayLater: 150,
  /** …and after this many of those, this far */
  giveUp: 4,
  awayLast: 250,
  /**
   * Plainly a walk, by the steps: this far from the door, this long after leaving it, walking along for this much of the last
   * two minutes. Sooner for someone who had been in one place for a good while; somebody just parked is mostly on the way
   * into a shop. `steadily`: or for half of all of it, over longer: a dog walk. (Before: 250 m and three minutes for everybody.)
   */
  sure: { home: { away: 120, after: 90_000, share: 0.8 }, parked: { away: 200, after: 120_000, share: 0.9 }, steadily: { away: 150, after: 180_000, share: 0.5 }, over: 120_000 },
  longThere: 20 * 60_000,
  /** still inside this, they haven't left the house: a trip's first point is the last look in it */
  door: 25,
  /** further than this from the parked place, or no idea where: worth GPS */
  doubt: 35,
  /** GPS that found nobody leaving isn't tried again for this long */
  gpsRest: 5 * 60_000,
  /** after this many that found nobody leaving, one is only a glance: over once it is plain they are where they were. With no good position at all it runs its full time */
  glances: 2,
  glance: 30_000,
  sameSpot: 60,
  sameStep: 25,
  /** sat down this long, with next to no steps: what came to nothing before then says nothing about now */
  sat: 15 * 60_000,
  satSteps: 100,
  /** two looks further apart than this don't make one walk */
  joined: 150_000,
  /** nobody walks further than this without the steps for it: metres a step, at the very most */
  stride: 1.3,
  /** steps before the first place belong to the walk only for as long as getting there on foot can have taken */
  slow: 0.6,
  atDoor: 30_000,
};

/** Steps taken by a moment. A report that covers it is shared out by time when it is short. */
export function takenBy(r: StepReading[], at: number): number | null {
  if (!r.length) return null;
  let a = r[0];
  if (at < a.t) return null; // from before the readings: not known
  for (const b of r) {
    if (b.t > at) return b.t - a.t <= 15_000 ? Math.round(a.n + ((b.n - a.n) * (at - a.t)) / (b.t - a.t)) : a.n;
    a = b;
  }
  return a.n;
}

/** Steps between two moments; null when the readings don't go back that far. */
export function stepsIn(r: StepReading[], from: number, to: number): number | null {
  const a = takenBy(r, from), b = takenBy(r, to);
  return a == null || b == null ? null : Math.max(0, b - a);
}

/** Walking along right now? (the last step told of may be ten seconds old already) */
export function steady(r: StepReading[], now: number): boolean {
  const last = r[r.length - 1];
  if (!last || now - last.t > 20_000) return false;
  const from = Math.max(r[0].t, last.t - FOOT.window);
  return (stepsIn(r, from, last.t) ?? 0) >= FOOT.steady;
}

/** GPS tried for somebody who hadn't left: when it last began, how often since they sat down or made a trip, and where the last two found them. */
export interface GpsRuns { at: number; n: number; here?: Look; was?: Look }

/** Have they sat down (or slept) since then? */
export function satDown(r: StepReading[], since: number, now: number): boolean {
  if (now - since >= 2 * 3600_000) return true;
  return r.some((x) => x.t - FOOT.sat >= since && x.t - FOOT.sat >= r[0].t && stepsIn(r, x.t - FOOT.sat, x.t)! < FOOT.satSteps);
}

/** How much of a stretch of time was spent walking along: 0 to 1, in half minutes. Null when it isn't known. */
export function walkingShare(r: StepReading[], from: number, to: number): number | null {
  const n = Math.floor((to - from) / 30_000);
  if (n < 1 || takenBy(r, from) == null) return null;
  let on = 0;
  for (let i = 0; i < n; i++) if (stepsIn(r, from + i * 30_000, from + (i + 1) * 30_000)! >= 25) on++;
  return on / n;
}

/**
 * When the walking that led to this place began, and the steps from then until it. `gap`: metres between the parked
 * place and the first place located. Nothing earlier than walking there can have taken is counted, so an hour in the
 * kitchen before leaving isn't part of the walk. Null when the phone can't say.
 */
export function setOff(r: StepReading[], first: number, gap: number): { from: number; steps: number } | null {
  if (!r.length) return null;
  const oldest = Math.max(r[0].t, first - (gap / FOOT.slow) * 1000 - FOOT.atDoor);
  let from = first, quiet = 0;
  for (let t = first; t - 15_000 >= oldest - 14_999 && quiet < 2; t -= 15_000) {
    const a = Math.max(oldest, t - 15_000);
    if ((stepsIn(r, a, t) ?? 0) >= 8 * ((t - a) / 15_000)) { from = a; quiet = 0; } else quiet++;
  }
  const steps = stepsIn(r, from, first) ?? 0;
  return steps > 0 ? { from, steps } : null;
}

/** Are these two looks somebody walking away? `d`: metres from the parked place. */
export function leftOnFoot(r: StepReading[], a: Look & { d: number }, b: Look & { d: number }, away: number): boolean {
  if ((a.acc ?? 999) > 60 || (b.acc ?? 999) > 60 || (b.speed ?? 0) >= 4) return false;
  if (b.t - a.t < 4000 || b.t - a.t > FOOT.joined || b.d < away || a.d < away * 0.6) return false;
  // the steps have to be enough for the distance, allowing for how wrong the place can be: a place that jumps has none
  const need = Math.max(50, (b.d - (b.acc ?? 0)) / FOOT.stride);
  const since = setOff(r, b.t, b.d);
  return !!since && since.steps >= need;
}

/** Somebody who left on foot, `away` metres from the door by now: do the steps say plainly that this is a walk? (`FOOT.sure`) */
export function surelyWalking(r: StepReading[], foot: { from: number; long?: boolean }, away: number, acc: number, now: number): boolean {
  const last = r[r.length - 1], is = foot.long ? FOOT.sure.home : FOOT.sure.parked, far = away - acc / 2, whole = FOOT.sure.steadily;
  // the last steps told of may be some seconds old; older than that, they are standing still
  if (!last || now - last.t > 30_000 || far < Math.min(is.away, whole.away) || (stepsIn(r, foot.from, now) ?? 0) < Math.max(100, far / FOOT.stride)) return false;
  const t = Math.min(now, last.t), share = (from: number) => walkingShare(r, from, t) ?? 0;
  return (far >= is.away && now - foot.from >= is.after && share(Math.max(foot.from, t - FOOT.sure.over)) >= is.share)
    || (!!foot.long && far >= whole.away && now - foot.from >= whole.after && share(foot.from) >= whole.share);
}
