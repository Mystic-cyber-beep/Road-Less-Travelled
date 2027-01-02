import { fmtCount } from './units';

/**
 * How many steps on each day, as the phone itself counted them: never worked out from distance, never a made-up nought.
 * The phone forgets after a week or so, so each day's total is kept here (services/stepDays.ts). A later reading may raise a
 * day, never lower it. A day that is only partly known says so.
 */
export interface StepDay {
  n: number;
  /** the day as it was where they were: local midnight to local midnight, and never overlapping the day before */
  s: number; e: number;
  /** read last at this moment; before the day was over, the rest of it isn't known */
  to: number;
  /** counting began, or was off for a while, during the day */
  part?: 1;
}
export type StepDays = Record<string, StepDay>;
/** `at`: counted since then. `had`: what this day had before counting stopped and began again. `mark`: see services/stepDays.ts */
export interface StepBook { mark: string; at: number; had?: { key: string; n: number }; days: StepDays }
export interface StepAsk { key: string; s: number; e: number; from: number; to: number }

export const STEP_DAYS = {
  /** phones tell of steps some minutes late: a day is read once more until this long after it ended */
  late: 2 * 3600_000,
  /** how far back is asked: Android keeps ten days and an iPhone seven, and a day that is half forgotten is no day */
  reach: { android: 9 * 86_400_000, ios: 7 * 86_400_000 },
  grace: 60_000,
  /** nothing told of for this long: the phone may have stopped keeping them */
  silent: 12 * 3600_000,
};

const two = (n: number) => String(n).padStart(2, '0');
export const stepKey = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
/** Local midnight at the beginning of a day, or of one some days on. Not 24 hours apart: some days are 23 or 25. */
export const midnight = (key: string, plus = 0) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d + plus).getTime(); };

/**
 * What to ask the phone. A day's beginning stays as first known and its end is the midnight of wherever they are by then, so on
 * a day of travelling no step is counted on two days and none falls between them.
 */
export function stepAsks(book: StepBook, now: number, reach: number): StepAsk[] {
  const out: StepAsk[] = [], today = stepKey(now), oldest = now - reach;
  const first = stepKey(Math.max(oldest, book.at));
  const before = Object.keys(book.days).filter((k) => k < first).sort().pop();
  let end = before ? book.days[before].e : -Infinity;
  for (let i = 0; i < 12; i++) {
    const key = stepKey(midnight(first, i) + 12 * 3600_000);
    if (key > today) break;
    const had = book.days[key], over = !!had && had.to >= had.e && key !== today;
    // never into a day written down already: a zone further west can have it still yesterday
    const next = Math.min(Infinity, ...Object.entries(book.days).filter(([k]) => k > key).map(([, d]) => d.s));
    const s = had?.s ?? Math.max(midnight(key), end), e = over ? had.e : Math.min(next, Math.max(s + 1, had?.to ?? 0, midnight(key, 1))); // (flown far east: what was read of it already is its own)
    if (e <= s) continue;
    end = e;
    if ((had && key !== today && had.to >= e + STEP_DAYS.late) || s < oldest) continue;
    const from = Math.max(s, book.at), to = Math.min(now, e);
    if (to > from) out.push({ key, s, e, from, to });
  }
  return out;
}

/** What the phone answered, put with what was known. Null: it couldn't say; nothing is changed by that. */
export function withSteps(book: StepBook, asks: StepAsk[], said: (number | null)[], now: number): StepBook {
  const days = { ...book.days };
  asks.forEach((a, i) => {
    const r = said[i];
    if (r == null || !Number.isFinite(r) || r < 0) return;
    const old = days[a.key], n = Math.round(r) + (book.had?.key === a.key ? book.had.n : 0), part = old?.part || a.from > a.s + STEP_DAYS.grace;
    if (n <= 0) return; // no steps told of isn't "no steps"
    // fewer than before: it has forgotten some, so this reading doesn't say the day is all there
    if (old && n < old.n * 0.98 - 20) { days[a.key] = { ...old, e: a.e, part: 1 }; return; }
    days[a.key] = { n: Math.max(n, old?.n ?? 0), s: a.s, e: a.e, to: now, ...(part ? { part: 1 as const } : {}) };
  });
  return { ...book, days };
}

/** Counting begins (again): today's steps until now are kept, and today is known only in part. */
export function beginSteps(old: StepBook | null, mark: string, at: number): StepBook {
  const key = stepKey(at), day = old?.days[key];
  return { mark, at, ...(day ? { had: { key, n: day.n } } : {}), days: { ...old?.days, ...(day ? { [key]: { ...day, part: 1 as const } } : {}) } };
}

/** Is all of the day known? Today: all of it so far. */
export const wholeDay = (d: StepDay, now: number) => !d.part && (now < d.e || d.to >= d.e);

/** How many are known of, and whether that is all of them. */
export const stepCount = (d: StepDay | undefined, now: number, walks = 0) => ({ n: Math.max(d?.n ?? 0, walks), whole: !!d && wholeDay(d, now) });

/**
 * "4,210 steps", or "at least 4,210 steps" for a day only partly known. `walks`: what the walks recorded that day have by
 * themselves: the phone can tell of those sooner than of the day.
 */
export function stepWords(d: StepDay | undefined, now = Date.now(), walks = 0): string {
  const { n, whole } = stepCount(d, now, walks);
  if (!d || n <= 0) return '';
  return `${whole ? '' : 'at least '}${fmtCount(n)} ${n === 1 ? 'step' : 'steps'}`;
}
/** The steps of walks that were on that day from beginning to end. */
export const walkSteps = (js: { activity: string; steps?: number | null; started_at: number; ended_at: number | null }[], d: StepDay | undefined) =>
  (d ? js.reduce((n, j) => n + (j.activity === 'walk' && j.steps && j.started_at >= d.s && j.ended_at != null && j.ended_at <= d.e ? j.steps : 0), 0) : 0);

/** Days from a file (an export): only what can be one. */
export function readStepDays(x: unknown): StepDays {
  const out: StepDays = {}, num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  if (!x || typeof x !== 'object' || Array.isArray(x)) return out;
  for (const [k, d] of Object.entries(x as Record<string, any>)) {
    if (!/^\d{4}-\d\d-\d\d$/.test(k) || !d || !num(d.n) || d.n <= 0 || d.n > 500_000 || !num(d.s) || !num(d.e) || !num(d.to) || d.e <= d.s || d.e - d.s > 50 * 3600_000) continue;
    out[k] = { n: Math.round(d.n), s: d.s, e: d.e, to: d.to, ...(d.part ? { part: 1 } : {}) };
  }
  return out;
}
/** Two records of the same days: the one that counted more, each day. */
export function joinStepDays(a: StepDays, b: StepDays): StepDays {
  const out = { ...a };
  for (const [k, d] of Object.entries(b)) if (!out[k] || d.n > out[k].n) out[k] = d;
  return out;
}

/** Can steps be counted? 'off': not switched on. 'blocked': the phone doesn't allow it. 'old': Google Play services has to be updated first. 'no': it wouldn't, this time. 'none': this phone has no counter. */
export type StepsHow = 'on' | 'off' | 'blocked' | 'old' | 'no' | 'none';
export interface StepsLine { say: string; /** what a press does, and what it is called */ does?: 'on' | 'settings' | 'play'; press?: string }
/** The one line about steps on top of Journeys, while there is no number to show or something is in its way. Null: nothing to say. */
export function stepsLine(how: StepsHow, { counted, since, now = Date.now(), ios = false, time }: { /** there is a number for today */ counted: boolean; since: number | null; now?: number; ios?: boolean; time: (t: number) => string }): StepsLine | null {
  if (how === 'off') return { say: 'See your steps here', does: 'on', press: 'Count my steps' };
  if (how === 'blocked') return { say: `Your phone isn’t allowing steps. Allow “${ios ? 'Motion & Fitness' : 'Physical activity'}” for this app in its settings.`, does: 'settings', press: 'Settings' };
  if (how === 'old') return { say: 'To count your steps all day, this phone needs a newer Google Play services.', does: 'play', press: 'Update' };
  if (how === 'no') return { say: 'This phone didn’t let the app count your steps all day.', does: 'on', press: 'Try again' };
  if (how === 'none' || counted) return null;
  if (since == null || stepKey(since) !== stepKey(now)) return { say: 'No steps counted yet today' };
  return { say: now - since < 15 * 60_000 ? 'Steps: counting from now' : `Steps: counting since ${time(since)}` };
}
/** Each day there are steps for, the newest first. `today` has a place of its own. */
export const stepList = (days: StepDays) => Object.keys(days).filter((k) => days[k].n > 0).sort().reverse();
