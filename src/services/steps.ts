import { Platform } from 'react-native';
import { kvGet, kvSet } from '../data/db';
import { StepReading, takenBy as takenAt } from '../core/onFoot';

/**
 * Step counts for walks, only where the phone measures them and only with permission. Never
 * estimated from distance: a walk without a reliable count simply shows no steps.
 *  - iPhone: Motion & Fitness keeps the count, so it's read for the walk's time range at the end.
 *  - Android: the step sensor is watched while the walk records, also with the screen locked
 *    (patches/expo-sensors). If the app was closed part-way (the count would be incomplete), no steps are saved.
 */
let sub: { remove: () => void } | null = null;
let watching: string | null = null;
let count = 0;
/** steps taken while the walk was paused */
let paused = 0;
let pausedFrom: number | null = null;
/** what the counter said and when, about every 5 s: a walk that ended earlier than now has its own count */
let seen: { t: number; n: number }[] = [];
/** when the walk had really begun, if that was before it was noticed and its steps are known */
let since: number | null = null;
/** the phone says when each step was taken (Android, patches/expo-sensors), not only when it told us */
let timed = false;
/** Phones report steps up to about 10 s late, so a finished walk is counted once more after this long. */
export const LATE = { ms: 12_000 };
let late: { id: string; run: () => void; timer: ReturnType<typeof setTimeout> } | null = null;

function pedometer(): typeof import('expo-sensors').Pedometer | null {
  try {
    return require('expo-sensors').Pedometer;
  } catch {
    return null;
  }
}

export async function stepsEnabled(): Promise<boolean> {
  return kvGet<boolean>('walk:steps', false);
}

/** Are steps being counted for walks? 'blocked': turned on here, but the phone no longer allows it. */
export async function stepsReady(): Promise<'on' | 'off' | 'blocked' | 'none'> {
  const P = pedometer();
  if (!P || !(await P.isAvailableAsync().catch(() => false))) return 'none';
  if (!(await stepsEnabled())) return 'off';
  const r = await P.getPermissionsAsync().catch(() => null);
  return r && !r.granted ? 'blocked' : 'on';
}

/** Does the phone allow it? Nobody is asked. */
export const stepsAllowed = async (): Promise<boolean> => !!(await pedometer()?.getPermissionsAsync().catch(() => null))?.granted;

/** Ask for permission and turn step counting on: for the walks recorded, and for each whole day (services/stepDays.ts). */
export async function enableSteps(): Promise<{ ok: boolean; reason?: string }> {
  const P = pedometer();
  if (!P || !(await P.isAvailableAsync().catch(() => false))) return { ok: false, reason: 'This phone doesn’t have a step counter Road Less Travelled can read.' };
  const r = await P.requestPermissionsAsync().catch(() => null);
  if (!r?.granted) return { ok: false, reason: 'Permission to count steps wasn’t given. You can allow “Physical activity” for Road Less Travelled in your phone’s settings.' };
  await kvSet('walk:steps', true);
  await require('./stepDays').syncStepDays();
  return { ok: true };
}

export async function disableSteps() {
  await require('./stepDays').syncStepDays(); // what was counted until now is kept
  await kvSet('walk:steps', false);
  await require('./stepDays').stopStepDays();
}

/** `held`: what the counter said before this, for a walk that had begun already. The counter never stops, so the two join up exactly. */
export async function beginStepCount(journeyId: string, held: { from: number; readings: StepReading[] } | null = null) {
  if (Platform.OS !== 'android' || !(await stepsEnabled())) return;
  const P = pedometer();
  if (!P) return;
  countLateNow(); // the walk before this one has had what it will get
  sub?.remove(); // first: the phone counts from nought again only when nobody else is listening
  count = 0;
  paused = 0;
  pausedFrom = null;
  seen = [];
  timed = false;
  const base = held?.readings.length ? takenAt(held.readings, held.from) : null;
  since = base != null ? held!.from : null;
  if (base != null) seen = [{ t: held!.from, n: 0 }, ...held!.readings.filter((x) => x.t > held!.from).map((x) => ({ t: x.t, n: x.n - base }))];
  count = seen.length ? seen[seen.length - 1].n : 0;
  watching = journeyId;
  sub = P.watchStepCount((r: { steps: number; t?: number; total?: number }) => {
    // the counter's own total is what joins the two; without it (or after it began again) only what follows is known
    const joined = since != null && base != null && !!r.t && r.total != null && r.total - base >= count;
    if (since != null && !joined) { seen = []; since = null; }
    count = joined ? r.total! - base! : r.steps;
    if (r.t) timed = true;
    const now = { t: Math.min(r.t ?? Infinity, Date.now()), n: count };
    if (seen.length > 1 && now.t - seen[seen.length - 2].t < 5000) seen[seen.length - 1] = now;
    else seen.push(now);
  });
}

/** Stop counting without keeping anything (a drive, or a discarded trip). */
export function dropStepCount(journeyId: string) {
  if (late?.id === journeyId) { clearTimeout(late.timer); late = null; }
  if (watching !== journeyId) return;
  sub?.remove();
  sub = null;
  watching = null;
}

/** Steps up to the end of the walk: ones taken at home before it was seen to be over aren't part of it. */
function countedBy(endedAt: number): number {
  if (pausedFrom != null) return pausedFrom - paused; // finished while paused
  if (Date.now() - endedAt < 60_000) return count - paused;
  return Math.max(0, ([...seen].reverse().find((s) => s.t <= endedAt)?.n ?? 0) - paused);
}

/** Steps taken by a moment. When one report covers it, the report's steps are shared out by time (a few steps at most). */
function takenBy(at: number): number {
  let a = { t: -Infinity, n: 0 };
  for (const b of seen) {
    if (b.t > at) return b.t - a.t <= 15_000 ? Math.round(a.n + ((b.n - a.n) * (at - a.t)) / (b.t - a.t)) : a.n;
    a = b;
  }
  return a.n;
}

/** Count a finished walk's last steps now instead of waiting for them. */
function countLateNow() {
  const l = late;
  if (!l) return;
  clearTimeout(l.timer);
  late = null;
  l.run();
}

/** Paused or carrying on: steps in between don't belong to the walk. */
export function pauseStepCount(on: boolean) {
  if (!watching) return;
  if (on) pausedFrom ??= count;
  else if (pausedFrom != null) { paused += count - pausedFrom; pausedFrom = null; }
}

/** The parts of start–end that weren't paused. */
export function activeSpans(from: number, to: number, breaks: { from: number; to: number }[]): [number, number][] {
  const out: [number, number][] = [];
  let at = from;
  for (const b of [...breaks].sort((x, y) => x.from - y.from)) {
    if (b.from > at) out.push([at, Math.min(b.from, to)]);
    at = Math.max(at, b.to);
  }
  if (to > at) out.push([at, to]);
  return out;
}

/**
 * Steps for a finished walk, or null when the phone couldn't count them reliably. `more` is called a few
 * seconds later if the phone then reports steps taken before the end (never ones taken after it).
 */
export async function endStepCount(
  journeyId: string, startedAt: number, endedAt: number, breaks: { from: number; to: number }[] = [], more?: (steps: number) => void,
): Promise<number | null> {
  const mine = watching === journeyId;
  const spans = activeSpans(mine && since != null ? Math.min(since, startedAt) : startedAt, endedAt, breaks);
  const listening = mine ? sub : null;
  const total = () => spans.reduce((n, [a, b]) => n + Math.max(0, takenBy(b) - takenBy(a)), 0);
  // ended before the counter said anything new: what it had said already is still true, if that reaches the end of the walk
  const reaches = since != null && seen.length > 1 && endedAt - seen[seen.length - 1].t < 60_000;
  const counted = !mine || (since != null && !timed && !reaches) ? null : timed || since != null ? total() : countedBy(endedAt);
  watching = null;
  const stop = () => { listening?.remove(); if (sub === listening) sub = null; };
  if (!mine) { sub?.remove(); sub = null; }
  const again = (run: () => void) => {
    countLateNow();
    const timer = setTimeout(countLateNow, LATE.ms);
    (timer as any).unref?.();
    late = { id: journeyId, run, timer };
  };
  if (mine && timed && more) again(() => { const n = total(); stop(); if (n > (counted ?? 0)) more(n); });
  else stop();
  if (!(await stepsEnabled())) { dropStepCount(journeyId); stop(); return null; }
  if (Platform.OS === 'ios') {
    const P = pedometer();
    if (!P) return null;
    const read = async () => {
      let n = 0;
      for (const [a, b] of spans) {
        const r = await P.getStepCountAsync(new Date(a), new Date(b)).catch(() => null);
        if (!r) return null; // part of the walk couldn't be read: no number rather than a wrong one
        n += r.steps;
      }
      return n || null;
    };
    const first = await read();
    if (more) again(() => { read().then((n) => { if (n && n > (first ?? 0)) more(n); }).catch(() => {}); });
    return first;
  }
  // a sensor that never reported isn't "0 steps"
  return counted || null;
}

/**
 * Steps between two moments of the walk being recorded, or null when the phone can't say. A walk that stays
 * in a garden looks like standing still to GPS; only the steps tell them apart.
 */
export async function stepsBetween(journeyId: string, from: number, to: number): Promise<number | null> {
  if (!(await stepsEnabled())) return null;
  if (Platform.OS === 'ios') return (await pedometer()?.getStepCountAsync(new Date(from), new Date(to)).catch(() => null))?.steps ?? null;
  if (watching !== journeyId || !seen.length) return null;
  const by = (t: number) => [...seen].reverse().find((s) => s.t <= t)?.n ?? 0;
  return Math.max(0, by(to) - by(from));
}

/** An iPhone's steps of the last ten minutes, a quarter of a minute at a time: when a walk it has only now noticed really began. */
export async function stepsLately(now = Date.now(), ms = 10 * 60_000): Promise<StepReading[]> {
  const P = pedometer();
  if (Platform.OS !== 'ios' || !P || !(await stepsEnabled())) return [];
  const from = now - ms, parts = Array.from({ length: Math.round(ms / 15_000) }, (_, i) => from + i * 15_000);
  const n = await Promise.all(parts.map((t) => P.getStepCountAsync(new Date(t), new Date(t + 15_000)).then((x: { steps: number }) => x.steps).catch(() => null)));
  if (n.some((x) => x == null)) return [];
  const out: StepReading[] = [{ t: from, n: 0 }];
  // as on Android: a reading only when there were steps, and when the last of them was taken
  n.forEach((x, i) => { if (x) out.push({ t: parts[i] + 15_000, n: out[out.length - 1].n + x }); });
  return out;
}

/**
 * Steps during a drive that is recorded by itself, to see that they have parked and walked away. Null when the phone can't
 * say. Android's are already in memory (services/motion.ts); an iPhone is asked for the minutes since the last time.
 */
let kept: { id: string; r: StepReading[] } | null = null;
export async function driveSteps(journeyId: string, since: number): Promise<StepReading[] | null> {
  if (Platform.OS !== 'ios' && watching === journeyId && seen.length) return seen;
  if (Platform.OS !== 'ios') { const r = await (require('./motion') as typeof import('./motion')).stepReadings(); return r.length ? r : null; }
  const P = pedometer();
  if (!P || !(await stepsEnabled())) return null;
  if (kept?.id !== journeyId) kept = { id: journeyId, r: [{ t: since, n: 0 }] };
  const r = kept.r, to = Date.now() - 5000; // the last few seconds may not have been counted yet
  const ask = (from: number, till: number) => P.getStepCountAsync(new Date(from), new Date(till)).then((x: { steps: number }) => x.steps).catch(() => null);
  while (to - r[r.length - 1].t >= 15_000) {
    // a quarter of a minute at a time, so it is known when they were taken; long ago, a minute, unless they walked in it
    const a = r[r.length - 1], long = to - a.t > 15 * 60_000;
    if (long) { const n = await ask(a.t, a.t + 60_000); if (n == null) return null; if (!n) { r.push({ t: a.t + 60_000, n: a.n }); continue; } }
    const many = long ? 4 : 1;
    for (let k = 1; k <= many; k++) {
      const last = r[r.length - 1], b = Math.min(to, a.t + k * 15_000), n = await ask(last.t, b);
      if (n == null) return null;
      r.push({ t: b, n: last.n + n });
    }
  }
  return r;
}
