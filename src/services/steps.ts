import { Platform } from 'react-native';
import { kvGet, kvSet } from '../data/db';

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

/** Ask for permission and turn step counting on. */
export async function enableSteps(): Promise<{ ok: boolean; reason?: string }> {
  const P = pedometer();
  if (!P || !(await P.isAvailableAsync().catch(() => false))) return { ok: false, reason: 'This phone doesn’t have a step counter Road Less Travelled can read.' };
  const r = await P.requestPermissionsAsync().catch(() => null);
  if (!r?.granted) return { ok: false, reason: 'Permission to count steps wasn’t given. You can allow “Physical activity” for Road Less Travelled in your phone’s settings.' };
  await kvSet('walk:steps', true);
  return { ok: true };
}

export async function disableSteps() {
  await kvSet('walk:steps', false);
}

export async function beginStepCount(journeyId: string) {
  if (Platform.OS !== 'android' || !(await stepsEnabled())) return;
  const P = pedometer();
  if (!P) return;
  sub?.remove();
  count = 0;
  paused = 0;
  pausedFrom = null;
  seen = [];
  watching = journeyId;
  sub = P.watchStepCount((r) => {
    count = r.steps;
    const now = { t: Date.now(), n: count };
    if (seen.length > 1 && now.t - seen[seen.length - 2].t < 5000) seen[seen.length - 1] = now;
    else seen.push(now);
  });
}

/** Stop counting without keeping anything (a drive, or a discarded trip). */
export function dropStepCount(journeyId: string) {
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

/** Steps for a finished walk, or null when the phone couldn't count them reliably. */
export async function endStepCount(journeyId: string, startedAt: number, endedAt: number, breaks: { from: number; to: number }[] = []): Promise<number | null> {
  const counted = watching === journeyId ? countedBy(endedAt) : null;
  sub?.remove();
  sub = null;
  watching = null;
  if (!(await stepsEnabled())) return null;
  if (Platform.OS === 'ios') {
    const P = pedometer();
    if (!P) return null;
    let n = 0;
    for (const [a, b] of activeSpans(startedAt, endedAt, breaks)) {
      const r = await P.getStepCountAsync(new Date(a), new Date(b)).catch(() => null);
      if (!r) return null; // part of the walk couldn't be read: no number rather than a wrong one
      n += r.steps;
    }
    return n || null;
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
