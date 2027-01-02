import { Platform } from 'react-native';
import { bounded } from '../core/bounded';
import { STEP_DAYS, StepAsk, StepBook, StepDays, StepsHow, beginSteps, joinStepDays, midnight, readStepDays, stepAsks, stepKey, withSteps } from '../core/stepDays';
import { kvGet, kvSet, uuid } from '../data/db';
import { isDeleting } from '../data/deleting';
import { store } from '../state/store';

/**
 * Steps all day, whether or not a walk is recorded, while "Count my steps" is on. The phone does the counting, with the app
 * closed too: an iPhone for everybody, for a week; Android once it has been asked to (Google Play services, on the phone itself
 * and without an account, for up to ten days: DaySteps.kt). Here each day is written down before the phone forgets it.
 * It stays on this phone: in the file somebody makes of their own things, but not in the backup, and never shared.
 *
 * The phone counts for whoever carries it. `steps:now` says whose count is going on: when somebody else signs in, or counting
 * was off, it begins again from that moment, so nobody is given another person's steps.
 */
const BOOK = 'steps:days', NOW = 'steps:now';
const book = () => kvGet<StepBook | null>(BOOK, null);
const motion = () => require('../../modules/rlt-motion') as typeof import('../../modules/rlt-motion');
const pedometer = () => { try { return (require('expo-sensors') as typeof import('expo-sensors')).Pedometer; } catch { return null; } };

/** Can this phone tell of steps all day? 'old': Google Play services is missing or has to be updated first. */
export type DayStepsState = 'ok' | 'old' | 'no-permission' | 'no';
let state: DayStepsState = 'ok';
export const dayStepsState = () => state;

/** What "Count my steps" does, where it is switched on. */
export const STEPS_SAY = 'Your steps each day, beside its kilometres in Journeys, and on each walk you record. Your phone counts them, with the app closed too. Only you see them.';
/** Said instead while it is on but the phone can't do all of it. */
export async function stepsNote(): Promise<string> {
  await syncStepDays();
  return state === 'old' ? 'Steps on each walk you record. For whole days, Google Play services on this phone has to be updated first. Only you see them.'
    : state === 'no-permission' ? 'Your phone isn’t allowing it. Allow “Physical activity” for Road Less Travelled in your phone’s settings.'
    : state === 'no' ? 'Steps on each walk you record. This phone didn’t let the app count whole days. Only you see them.' : '';
}

async function keepCounting(): Promise<DayStepsState> {
  if (Platform.OS === 'ios') return 'ok'; // it always does
  const r = await bounded(() => motion().daySteps?.(true) ?? Promise.resolve('unavailable'), 8000), said = r.state === 'done' ? r.value : '';
  return said === 'ok' ? 'ok' : said === 'old' ? 'old' : said === 'no-permission' ? 'no-permission' : 'no';
}

async function ask(asks: StepAsk[]): Promise<(number | null)[]> {
  if (!asks.length) return [];
  if (Platform.OS === 'android') {
    const r = await bounded(() => motion().dayStepsIn(asks.map((a) => [a.from, a.to])), 10_000);
    return r.state === 'done' && r.value?.length === asks.length ? r.value : asks.map(() => null);
  }
  const P = pedometer();
  if (!P || !(await P.getPermissionsAsync().catch(() => null))?.granted) return asks.map(() => null);
  return Promise.all(asks.map(async (a) => { const r = await bounded(() => P.getStepCountAsync(new Date(a.from), new Date(a.to)), 8000); return r.state === 'done' ? r.value?.steps ?? null : null; }));
}

const heard = new Set<() => void>();
/** Told when days have been written down. */
export const onStepDays = (f: () => void) => { heard.add(f); return () => { heard.delete(f); }; };

let running: Promise<void> | null = null;
/** Read the phone's count and write the days down. Quick, and harmless to ask for often. Never fails. */
export function syncStepDays(): Promise<void> {
  return (running ??= sync().catch(() => {}).finally(() => { running = null; }));
}
async function sync() {
  if (isDeleting() || !(await kvGet<boolean>('walk:steps', false))) return;
  const me = store.get().me.id, now = Date.now();
  const [had, mark] = await Promise.all([book(), kvGet<string | null>(NOW, null)]);
  const mine = !!had?.mark && had.mark === mark && had.at <= now + STEP_DAYS.grace;
  if (Platform.OS === 'android' && !motion().motionPermission()) {
    // taken away in the phone's settings: what was walked meanwhile will never be known, so it begins again when it is back
    state = 'no-permission';
    if (mark) await save(me, { ...(had ?? { days: {}, at: now }), mark: '' }, mark);
    return;
  }
  let b = had;
  if (!mine || !b) {
    state = await keepCounting();
    if (state !== 'ok') return;
    // an iPhone has counted all along: the first time anybody asks on this phone, the days it still has are theirs
    const first = Platform.OS === 'ios' && !mark && !had;
    b = beginSteps(had, uuid(), first ? midnight(stepKey(now - STEP_DAYS.reach.ios), 1) : now);
    if (!(await save(me, b, b.mark))) return;
  }
  const asks = stepAsks(b, now, STEP_DAYS.reach[Platform.OS === 'ios' ? 'ios' : 'android']), said = await ask(asks);
  state = 'ok';
  const next = withSteps(b, asks, said, now);
  // nothing at all for half a day or more: lying still, or Google Play services no longer keeps them. Asking again loses nothing
  const told = Math.max(b.at, ...Object.values(b.days).map((d) => Math.min(d.to, now)));
  if (Platform.OS === 'android' && now - told > STEP_DAYS.silent && asks.length && said.every((n) => !n)) {
    if ((await keepCounting()) === 'ok') { const again = beginSteps(next, uuid(), now); await save(me, again, again.mark); }
    return;
  }
  await save(me, next, b.mark);
}
/** Only while it is still the same person's phone, and they still want it. */
async function save(me: string, b: StepBook, mark: string): Promise<boolean> {
  if (isDeleting() || store.get().me.id !== me || !(await kvGet<boolean>('walk:steps', false))) return false;
  await kvSet(BOOK, b);
  await kvSet(NOW, mark);
  heard.forEach((f) => f());
  return true;
}

/** "Count my steps" was turned off: what is written down stays, and the phone is no longer asked to count for us. */
export async function stopStepDays() {
  if (Platform.OS === 'android') await bounded(() => motion().daySteps?.(false) ?? Promise.resolve(''), 5000);
  const b = await book();
  if (b) await kvSet(BOOK, { ...b, mark: '' });
}

/** The days written down, as they are. */
export const stepDays = async (): Promise<StepDays> => (await book().catch(() => null))?.days ?? {};
/** For the top of Journeys. `since`: when counting began, where nothing from before then is in the day. `quiet`: what they don't want to be told again. */
export interface StepsNow { how: StepsHow; since: number | null; quiet: StepsHow[] }
const QUIET = 'steps:quiet';
export async function stepsNow(): Promise<StepsNow> {
  const [can, b, quiet] = await Promise.all([(require('./steps') as typeof import('./steps')).stepsReady(), book(), kvGet<StepsHow[]>(QUIET, [])]);
  const how: StepsHow = can !== 'on' ? can : state === 'ok' ? 'on' : state === 'no-permission' ? 'blocked' : state;
  return { how, since: how === 'on' && b?.mark && !b.had ? b.at : null, quiet };
}
/** They want to know again: they have just asked for steps here. */
export const tellSteps = () => kvSet(QUIET, []);
export async function quietSteps(how: StepsHow) { const had = await kvGet<StepsHow[]>(QUIET, []); if (!had.includes(how)) await kvSet(QUIET, [...had, how]); }

/** Days from a file of theirs, put with those here. */
export async function restoreStepDays(x: unknown) {
  const days = readStepDays(x), b = await book();
  if (Object.keys(days).length) await kvSet(BOOK, { ...(b ?? { mark: '', at: 0 }), days: joinStepDays(b?.days ?? {}, days) });
}
