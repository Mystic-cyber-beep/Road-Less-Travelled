/**
 * Working hours: a start, a finish and unpaid breaks that the person enters. The phone only suggests them from the
 * first and last work trip; it never works out hours by itself. Pure.
 *
 * How shifts are paid differs from job to job, and nobody has told us the rules for any of them. So nothing here knows
 * an award, a rate, a minimum or a rounding: it adds up what was entered. What might change is all in SHIFT_RULES.
 */
export const SHIFT_RULES = {
  /** work trips with a longer break than this between them are offered as two shifts. A morning pick-up and an afternoon
   * drop-off are often one paid day, so it's long; the person can always say it was two */
  apartMs: 8 * 3600_000,
  /** a break at least this long in a suggested shift gets an "It was two shifts" button */
  splitMs: 2 * 3600_000,
  /** what the minus and plus buttons move a time by, onto the quarter hour. It never rounds what is typed or recorded */
  stepMin: 15,
  /** unpaid break buttons, in minutes, all breaks together */
  breaks: [0, 15, 30, 45, 60],
  /** the suggestion starts with the first work trip and ends with the last. Minutes to add before and after: none */
  before: 0, after: 0,
  /** longer than this gets a second look; longer than `longest` is taken for a wrong date */
  looksLongMs: 14 * 3600_000, longest: 72 * 3600_000,
};

/** One shift as entered. `entered` and `changed`: when, so the report can say. Times are UTC. */
export interface Shift { id: string; start: number; end: number; breakMs: number; job?: string; /** they said it was a public holiday: named, never priced */ holiday?: boolean; entered: number; changed?: number }

export const spanOf = (s: Pick<Shift, 'start' | 'end'>) => s.end - s.start;
export const hoursOf = (s: Pick<Shift, 'start' | 'end' | 'breakMs'>) => Math.max(0, spanOf(s) - s.breakMs);
export const overlap = (a: { start: number; end: number }, b: { start: number; end: number }) => Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));
const sameJob = (a?: string | null, b?: string | null) => !a || !b || a === b;

/** The shifts a trip was in, the one with most of it first. A trip for one job is never in another job's shift. */
export const shiftsFor = (trip: { start: number; end: number; job?: string | null }, shifts: Shift[]) =>
  shifts.filter((s) => sameJob(trip.job, s.job) && overlap(trip, s) > 0).sort((a, b) => overlap(trip, b) - overlap(trip, a) || a.start - b.start);

/** `gap`: its longest time between trips, when that is long enough to have been two shifts */
export interface Suggested { start: number; end: number; job: string | null; gap: [number, number] | null; /** the part before `gap` has another long one in it */ early?: true }
/** Shifts to offer for work trips that aren't in one yet. Two jobs are never put together. */
export function suggestShifts(trips: { start: number; end: number; job: string | null }[], shifts: Shift[]): Suggested[] {
  const out: Suggested[] = [];
  for (const x of [...trips].sort((a, b) => a.start - b.start)) {
    if (shiftsFor(x, shifts).length) continue;
    const last = out.filter((y) => y.job === x.job).pop();
    // a shift already entered in between keeps the two sides apart
    if (last && x.start - last.end < SHIFT_RULES.apartMs && !shifts.some((s) => overlap(s, { start: last.end, end: x.start }) > 0)) {
      const gap = x.start - last.end;
      if (gap >= SHIFT_RULES.splitMs && gap > (last.gap ? last.gap[1] - last.gap[0] : 0)) { if (last.gap) last.early = true; last.gap = [last.end, x.start]; }
      last.end = Math.max(last.end, x.end);
    }
    else out.push({ start: x.start, end: x.end, job: x.job, gap: null });
  }
  return out.map((x) => ({ ...x, start: x.start - SHIFT_RULES.before * 60_000, end: x.end + SHIFT_RULES.after * 60_000 }));
}

export type ShiftProblem = 'order' | 'long' | 'break' | 'overlap';
/** Why these hours can't be kept. Nobody works two shifts at once, so times that overlap would be counted twice. */
export function shiftProblem(s: Pick<Shift, 'start' | 'end' | 'breakMs'> & { id?: string }, others: Shift[]): ShiftProblem | null {
  if (spanOf(s) < 60_000) return 'order';
  if (spanOf(s) > SHIFT_RULES.longest) return 'long';
  if (s.breakMs < 0 || s.breakMs >= spanOf(s)) return 'break';
  return others.some((o) => o.id !== s.id && overlap(o, s) > 0) ? 'overlap' : null;
}

/** The next quarter hour up or down, on the clock at that place. */
export function stepTime(t: number, dir: 1 | -1, minuteOfHour: number, step = SHIFT_RULES.stepMin): number {
  const over = minuteOfHour % step, exact = t - (t % 60_000);
  return exact + (dir > 0 ? step - over : -(over || step)) * 60_000;
}
