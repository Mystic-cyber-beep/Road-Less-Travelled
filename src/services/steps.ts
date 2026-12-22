import { Platform } from 'react-native';
import { kvGet, kvSet } from '../data/db';

/**
 * Step counts for walks, only where the phone measures them and only with permission. Never
 * estimated from distance: a walk without a reliable count simply shows no steps.
 *  - iPhone: Motion & Fitness keeps the count, so it's read for the walk's time range at the end.
 *  - Android: the step sensor is watched while the walk records. If the app was closed
 *    part-way (the count would be incomplete), no steps are saved.
 */
let sub: { remove: () => void } | null = null;
let watching: string | null = null;
let count = 0;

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
  watching = journeyId;
  sub = P.watchStepCount((r) => { count = r.steps; });
}

/** Steps for a finished walk, or null when the phone couldn't count them reliably. */
export async function endStepCount(journeyId: string, startedAt: number, endedAt: number): Promise<number | null> {
  if (!(await stepsEnabled())) return null;
  if (Platform.OS === 'ios') {
    const P = pedometer();
    const r = await P?.getStepCountAsync(new Date(startedAt), new Date(endedAt)).catch(() => null);
    return r ? r.steps : null;
  }
  const ok = watching === journeyId;
  sub?.remove();
  sub = null;
  watching = null;
  return ok ? count : null;
}
