/**
 * Every notice the app sends of its own accord goes through here, so one place keeps them calm.
 * All of them, and how often:
 *   Recording your drive / walk      while a trip is recorded (Android requires it, and people should see it)
 *   Ready for your next… / Checking  Android's own rule while automatic recording is on. Quiet; stays away once
 *                                    swiped, can be turned off (patches/expo-location, openWaitingNotice)
 *   Recording didn't start by itself through `notify`: LIMITS below
 *   Head back by…                   only when the person switches it on, once, at the time they chose (howLong.ts)
 * iPhone shows none of the first three, and nothing is ever pushed from a server.
 */
import { Platform } from 'react-native';
import { kvGet, kvSet } from '../data/db';

/** For all of them together: one a day at most, and none from 9 in the evening until 8 in the morning. */
export const LIMITS = { every: 24 * 3600_000, from: 21, to: 8 };
const KEY = 'notices', CHANNEL = 'updates', OLD_CHANNEL = 'drives';
interface Kept { off?: boolean; last?: number }
const kept = () => kvGet<Kept>(KEY, {});

export const noticesOn = async () => !(await kept()).off;
export async function setNotices(on: boolean) {
  await kvSet(KEY, { ...(await kept()), off: !on });
  if (!on) for (const id of await shown()) await N().dismissNotificationAsync(id).catch(() => {});
}

export function allowed(k: Kept, now: number): boolean {
  const h = new Date(now).getHours();
  if (k.off || h >= LIMITS.from || h < LIMITS.to) return false;
  return !k.last || k.last > now || now - k.last >= LIMITS.every; // (a clock that was wrong doesn't silence it for good)
}

const N = () => require('expo-notifications') as typeof import('expo-notifications');
const shown = async (): Promise<string[]> => ((await N().getPresentedNotificationsAsync?.().catch(() => [])) ?? []).map((n) => n.request.identifier);

/** Makes its sound but doesn't pop up over a map while someone is driving. The old channel did. */
const channel = () => N().setNotificationChannelAsync(CHANNEL, { name: 'Now and then', description: 'At most one a day, never at night.', importance: N().AndroidImportance.DEFAULT });

/** Someone who had turned the old alerts off in Android's settings keeps them off. */
async function leaveOldChannel() {
  const old = await N().getNotificationChannelAsync?.(OLD_CHANNEL).catch(() => null);
  if (!old) return;
  if (old.importance === N().AndroidImportance.NONE) await setNotices(false);
  await N().deleteNotificationChannelAsync(OLD_CHANNEL).catch(() => {});
}

export async function prepareNotices() {
  if (Platform.OS === 'android') {
    await leaveOldChannel();
    await channel();
  }
  await N().requestPermissionsAsync().catch(() => {});
}

/** Not urgent, whatever it is: left out, not saved up for later, when it is too soon, night, or turned off. */
let turn: Promise<unknown> = Promise.resolve();
export function notify(id: string, title: string, body: string, url: string): Promise<boolean> {
  const mine = turn.then(async () => {
    if (Platform.OS === 'android') await leaveOldChannel();
    const k = await kept(), now = Date.now();
    if (!allowed(k, now)) return false;
    await kvSet(KEY, { ...k, last: now });
    if (Platform.OS === 'android') await channel();
    await N().scheduleNotificationAsync({ identifier: id, content: { title, body, data: { url } }, trigger: Platform.OS === 'android' ? { channelId: CHANNEL } : null });
    return true;
  });
  turn = mine.catch(() => {});
  return mine;
}
