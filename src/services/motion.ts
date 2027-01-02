import { Alert, Platform, PermissionsAndroid } from 'react-native';
import * as Native from '../../modules/rlt-motion';
import { motionAvailable, motionPermission, startMotion, stopMotion, motionEventsRaw, appExitsRaw } from '../../modules/rlt-motion';
import { SensorEvent, describeSensorDay, parseSensorLog } from '../core/startNotes';
import { exitReason, parseMotionEvents, newSwitches, newWakeUps, lastMovementStart, MotionEvent } from '../core/motion';
import { kvGet, kvSet } from '../data/db';

/**
 * Android: movement sensing ("Physical activity" permission) lets automatic recording come back
 * when Android or Samsung has closed the app. Optional: without it, recording still works while
 * the app's background watcher keeps running.
 */
export const motionSupported = () => Platform.OS === 'android' && motionAvailable();
export const motionAllowed = () => motionSupported() && motionPermission();

/** Said before Android's own question, which only names "physical activity". */
export const MOTION_WORDS = 'Your phone will ask about “physical activity”. That is only whether you’re walking or driving, and your steps. It never says where you are.\n\nWith it, your walks and drives start recording sooner, and begin again if your phone has closed the app. If you’d rather not, they still record, only later.';
/** Explain, and only if they say yes, let the phone ask. Recording works without it, only later. */
export async function askMotion(): Promise<boolean> {
  if (!motionSupported()) return false;
  if (motionPermission()) return true;
  const yes = await new Promise<boolean>((done) => Alert.alert('Notice when you set off', MOTION_WORDS,
    [{ text: 'Not now', style: 'cancel', onPress: () => done(false) }, { text: 'Continue', onPress: () => done(true) }], { cancelable: true, onDismiss: () => done(false) }));
  return yes && requestMotion();
}

export async function requestMotion(): Promise<boolean> {
  if (!motionSupported()) return false;
  if (motionPermission()) return true;
  try {
    const r = await PermissionsAndroid.request('android.permission.ACTIVITY_RECOGNITION' as any, {
      title: 'Notice when you set off',
      message: 'Road Less Travelled uses your phone’s movement sensing and step counter (driving or walking, never where) to notice you setting off, and to restart automatic recording if Android closes the app. It stays on your phone.',
      buttonPositive: 'Allow',
      buttonNegative: 'Not now',
    });
    return r === PermissionsAndroid.RESULTS.GRANTED;
  } catch {
    return false;
  }
}

/** Register for transitions (again): after enabling, and on every app start, while watching. */
export async function ensureMotion(): Promise<string> {
  if (!motionSupported()) return 'unsupported';
  return startMotion();
}
export async function endMotion() { if (motionSupported()) await stopMotion(); }

/** A hint of movement may bring closer looks: only while quietly watching, never while paused, off or recording. */
export const quickLooks = (on: boolean) => { if (Platform.OS !== 'android') return; const said = Native.quickLooks?.(on); if (on) sensor = typeof said === 'string' ? said : null; };
/** What the phone said when last asked to tell of movement: "ok", or that it has no such sensor or refused. For the problem report. */
let sensor: string | null = null;
export const sensorSaid = () => sensor;
export const sensorDay = (): string[] => (Platform.OS === 'android' ? describeSensorDay(Native.sensorDayRaw?.() ?? null) : []);
/** What the sensor did lately, oldest first: fixed words and times. */
export const sensorLog = (): SensorEvent[] => (Platform.OS === 'android' ? parseSensorLog(Native.sensorLogRaw?.() ?? '[]') : []);
/** GPS for a short while: someone is walking and may have left, and Wi-Fi alone doesn't know where. */
export const closerOnFoot = () => { if (Platform.OS === 'android') Native.closerOnFoot?.(); };
/** Keep the phone's step readings of the last half hour in memory (nothing is stored), so a walk's first steps are known. */
export const stepWatch = (on: boolean) => { if (Platform.OS === 'android') Native.stepWatch?.(on); };
export const stepReadings = async () => (Platform.OS === 'android' ? (await Native.stepReadings?.()) ?? [] : []);
/** The store version, asleep between trips: what "in a vehicle" and "walking" are to wake it for. */
export const asleepFor = (drives: boolean, walks: boolean, until: number) => { if (Platform.OS === 'android') Native.asleepFor?.(drives, walks, until); };
export const quickNow = () => (Platform.OS === 'android' ? Native.quickNow?.() ?? null : null);
export const calmLooks = (restMs = 0) => { if (Platform.OS === 'android') Native.calm?.(restMs); };

export const motionEvents = (): MotionEvent[] => parseMotionEvents(motionEventsRaw());
export const lastMotion = () => lastMovementStart(motionEvents());

const SEEN = 'auto:motionSeen';
/** Native wake-ups since the app last looked, to show in the automatic-recording log. */
export async function takeWakeUps(): Promise<{ t: number; why: string; ok: boolean }[]> {
  if (!motionSupported()) return [];
  const since = await kvGet<number>(SEEN, 0), all = motionEvents();
  const xs = newWakeUps(all, since), sw = newSwitches(all, since);
  switches = sw;
  if (xs.length || sw.length) await kvSet(SEEN, Math.max(...xs.map((x) => x.t), ...sw.map((x) => x.t)));
  return xs;
}
/** Location turned off and on, as found by the last `takeWakeUps`; taken once. */
let switches: { t: number; e: 'location-off' | 'location-on' }[] = [];
export function takeSwitches() { const s = switches; switches = []; return s; }

/** Is the watch's service really running? Null: the phone can't say (an iPhone, which needs nothing running). */
export const watching = (): boolean | null => (Platform.OS === 'android' ? Native.watching?.() ?? null : null);
export const bringBack = async (): Promise<boolean> => (Platform.OS === 'android' ? (await Native.bringBack?.()) ?? false : false);
/** What is switched on, for the part that listens while the app is closed (Watch.kt). */
export const watchFor = (drives: boolean, walks: boolean, until: number, say: boolean, trip: boolean) => { if (Platform.OS === 'android') Native.watchFor?.(drives, walks, until, say, trip); };
export const tripPaused = async (words: Parameters<typeof Native.tripPaused>[0]) => (Platform.OS === 'android' ? (await Native.tripPaused?.(words)) ?? false : false);

/** When and why Android last ended the app in a stretch of time, if it says. */
export const closedBetween = (from: number, to: number) => (Platform.OS === 'android' ? exitReason(appExitsRaw(), from, to) : null);
