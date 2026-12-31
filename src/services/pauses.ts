import * as FileSystem from 'expo-file-system/legacy';
import { AppState } from 'react-native';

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

/** For long work in small steps: call it after each, and about every 12 ms it lets the UI in. */
export function breather(): () => Promise<void> {
  let t = Date.now();
  return async () => { if (Date.now() - t >= 12) { await yieldToUI(); t = Date.now(); } };
}
