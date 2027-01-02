import * as FileSystem from 'expo-file-system/legacy';
import { AppState } from 'react-native';
import type { Steps } from '../core/bySteps';
import { Job, busy } from './busy';

/**
 * Pauses in long work. With the app behind another, Android may run no timer until the next position comes or the app is
 * opened, so a pause that has only a timer would stop the work there. Calls to the phone still come back, and so does
 * word that the app has been left: every pause here ends by whichever comes first.
 */
const waiting = new Set<() => void>();
const behind = () => AppState?.currentState === 'background';
AppState?.addEventListener?.('change', (s) => { if (s === 'background') for (const go of [...waiting]) go(); });
/** The phone is asked something small; its answer lets everything waiting in (that the app was opened again, a position). */
const smallQuestion = () => FileSystem.getInfoAsync(FileSystem.documentDirectory ?? 'file:///').then(() => {}, () => {});

/** After this long, or as soon as the app is left (or at once if it already is). */
export function untilLeft(ms: number): Promise<void> {
  return new Promise<void>((r) => {
    const go = () => { waiting.delete(go); clearTimeout(t); r(); };
    const t: any = setTimeout(() => go(), ms);
    if (ms) t?.unref?.();
    if (behind()) smallQuestion().then(go); else waiting.add(go);
  });
}
/** Let the UI handle touches/rendering between chunks of heavy work. */
export const yieldToUI = () => untilLeft(0);

/** This long at least, wherever the app is: for a service that may only be asked so often. */
export async function waitFully(ms: number, stopped?: () => boolean): Promise<void> {
  const until = performance.now() + ms;
  for (let left = ms; left > 0 && !stopped?.(); left = until - performance.now()) await untilLeft(left);
}

/**
 * For long work in small steps: call it after each, and about every 12 ms it lets the UI in. On Android letting it in lasts until
 * the next picture is drawn, so behind a map that is slow to draw nearly all the time went on waiting (run 119: 0.3 s of work took 5).
 * For work somebody is waiting for, `most` lets a piece last as long as the last wait did, up to that many ms: where pictures come quickly nothing changes.
 */
export function breather(most = 12): () => Promise<void> {
  let t = Date.now(), turn = 12;
  return async () => { const now = Date.now(); if (now - t >= turn) { await yieldToUI(); t = Date.now(); turn = Math.min(most, Math.max(12, t - now)); } };
}
/** That many ms, for the way there and a new one after a wrong turn: still far under what a finger notices. */
export const WAITED_FOR = 40;

/** At most this much work before the UI is let in, by the clock: a count of things says nothing about how long they take. */
const TURN_MS = 10;
/** Runs long work written as small steps (a generator), letting the UI in about every 10 ms. `stopped`: asked at each pause; the answer is then null, with nothing kept. */
export async function inSteps<R>(job: Job, work: Steps<R>, stopped?: () => boolean): Promise<R | null> {
  for (;;) {
    const r = busy(job, () => { const until = performance.now() + TURN_MS; let x = work.next(); while (!x.done && performance.now() < until) x = work.next(); return x; });
    if (r.done) return r.value;
    await yieldToUI();
    if (stopped?.()) return null;
  }
}
