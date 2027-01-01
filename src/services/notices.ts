/**
 * Every notice the app sends of its own accord goes through here, so one place keeps them calm.
 * All of them, and how often:
 *   Recording your drive / walk      while a trip is recorded (Android requires it, and people should see it)
 *   Ready for your next… / Checking  Android's own rule while automatic recording is on. Quiet; stays away once
 *                                    swiped, can be turned off (patches/expo-location, openWaitingNotice)
 *   Recording didn't start by itself a drive isn't being recorded, so it can't wait for the morning. No sound, one for
 *                                    each drive, gone by itself after two hours. Through `notifyMissed`, or from Android's
 *                                    side when the app itself isn't running (modules/rlt-motion, Watch.kt)
 *   Your trip is paused              somebody drives on without noticing. Once for a pause, no sound, on the notice that is
 *                                    there already (Watch.kt), else one of its own; gone with Resume or Finish
 *   Location is off                  in place of "Ready for your next…" or "Recording…", or by itself when that isn't up (Watch.kt). Once,
 *                                    until Location is on again; then it goes. Half an hour between two
 *   Head back by…                   only when the person switches it on, once, at the time they chose (howLong.ts)
 * iPhone shows none of the first two and no "Location is off", and nothing is ever pushed from a server.
 */
import { Platform } from 'react-native';
import { kvGet, kvSet } from '../data/db';
import { onAccountChange } from '../state/accountChange';

/** For everything sent through `notify`, together: one a day at most, and none from 9 in the evening until 8 in the morning. */
export const LIMITS = { every: 24 * 3600_000, from: 21, to: 8 };
const KEY = 'notices', CHANNEL = 'updates', OLD_CHANNEL = 'drives';
interface Kept { off?: boolean; last?: number }
const kept = () => kvGet<Kept>(KEY, {});

export const noticesOn = async () => !(await kept()).off;
export async function setNotices(on: boolean) {
  await kvSet(KEY, { ...(await kept()), off: !on });
  (require('./autoTrack') as typeof import('./autoTrack')).tellPhone().catch(() => {});
  if (!on) for (const id of await shown()) await N().dismissNotificationAsync(id).catch(() => {});
}

/** What is still up is about the one before. */
onAccountChange(async () => { for (const id of await shown()) await N().dismissNotificationAsync(id).catch(() => {}); });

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

/** A drive that Android won't let the app record: said once for each drive, quietly, day or night. */
export const MISSED = { quietGap: 30 * 60_000, goneAfter: 2 * 3600_000 };
const MISSED_CHANNEL = 'missed', MISSED_KEY = 'notices:missed';
/** `gap`: false for what its sender already says only once. It doesn't keep the other kind quiet either. */
export function notifyMissed(id: string, title: string, body: string, url: string, gap = true): Promise<boolean> {
  const mine = turn.then(async () => {
    if (Platform.OS === 'android') await leaveOldChannel();
    if (gap) {
      const now = Date.now(), last = await kvGet<number>(MISSED_KEY, 0);
      await kvSet(MISSED_KEY, now); // counted from the latest failed start: a long drive fails again and again
      // Watch.kt may have said it already: on Android it keeps the time for both
      if (!(Platform.OS === 'android' && motion().motionAvailable?.() ? motion().mayTell() : last > now || now - last >= MISSED.quietGap)) return false;
    }
    if ((await kept()).off) return false;
    if (Platform.OS === 'android') await N().setNotificationChannelAsync(MISSED_CHANNEL, { name: 'A drive isn’t being recorded', description: 'When Location is off, or Android stops one from starting. No sound.', importance: N().AndroidImportance.LOW, showBadge: false });
    await N().scheduleNotificationAsync({ identifier: id, content: { title, body, data: { url }, interruptionLevel: 'passive' }, trigger: Platform.OS === 'android' ? { channelId: MISSED_CHANNEL } : null });
    if (Platform.OS === 'android') await goesAfter(id, MISSED.goneAfter);
    return true;
  });
  turn = mine.catch(() => {});
  return mine;
}
const motion = () => require('../../modules/rlt-motion') as typeof import('../../modules/rlt-motion');
/** Android takes it away by itself. It can be a moment before the phone has it up. */
async function goesAfter(id: string, ms: number) {
  const { endNotice } = motion();
  for (let i = 0; i < 4 && !endNotice?.(id, ms); i++) await new Promise((r) => setTimeout(r, 250));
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
