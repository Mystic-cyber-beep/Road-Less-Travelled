import { newTripPurpose } from '../core/purpose';
import { newWatch, stepWatch } from '../core/moving';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Alert, Linking, PermissionsAndroid, Platform } from 'react-native';
import { OWN, getDb, getDbBeside, kvGet, kvSet, uuid, inTransaction } from '../data/db';
import { STILL_DELETING, isDeleting } from '../data/deleting';
import { ownFrom } from '../core/firstFix';
import type { GpsPoint } from '../core/matcher';
import { measureSoFar } from '../core/recordedLines';
import { type Bounded, bounded, lane } from '../core/bounded';
import { CLOSE_IN, STOP, askSteps, newStopWatch, readStopWatch, stepStopWatch } from '../core/stopWatch';
import { RecordingState, bumpData, store, toast } from '../state/store';
import { busy, busyAbout } from './busy';
import { inSteps } from './pauses';
import { EVERY } from './everyReading';
import { faultKind, note } from './incidents';

/**
 * Background GPS recording.
 *
 * On Android this runs as a foreground service (type "location") with a persistent
 * notification, so it keeps recording when the screen is locked, when another app such as
 * Google Maps is navigating in front, or when our app is swiped away. Fixes are written
 * straight to SQLite by the task, so nothing is lost if the app process is restarted.
 */
export const LOCATION_TASK = 'rlt-location-recording';
const REC_KEY = 'recording';

type TaskData = { locations: Location.LocationObject[] };

let cachedRec: RecordingState | null | undefined;
const liveListeners = new Set<(fixes: Location.LocationObject[]) => void>();
export function onLiveFixes(l: (fixes: Location.LocationObject[]) => void) {
  liveListeners.add(l);
  return () => liveListeners.delete(l);
}

export async function currentRec(): Promise<RecordingState | null> {
  if (cachedRec === undefined) cachedRec = await kvGet<RecordingState | null>(REC_KEY, null);
  return cachedRec;
}

export async function setRec(r: RecordingState | null) {
  const before = cachedRec;
  cachedRec = r;
  try {
    await kvSet(REC_KEY, r);
  } catch (e) {
    // a start, pause or resume the phone couldn't save hasn't happened (progress within one is only noted again later)
    if (cachedRec === r && (before?.journeyId !== r?.journeyId || before?.state !== r?.state)) cachedRec = before;
    throw e;
  }
  store.set({ recording: cachedRec ?? null });
  // a look that waits for opening to be done would keep this trip's positions waiting behind it, and not yet stored
  if (r?.state === 'recording' && (before?.journeyId !== r.journeyId || before.state !== 'recording')) require('./autoTrack').letGo();
  // a trip being recorded needs the phone's Location whoever started it (Watch.kt)
  if (before?.journeyId !== r?.journeyId || before?.state !== r?.state) Promise.resolve().then(() => require('./autoTrack').tellPhone()).catch(() => {});
  // the widgets only need telling at once when something they show has changed
  if (before?.journeyId !== r?.journeyId || before?.state !== r?.state || before?.auto?.phase !== r?.auto?.phase) require('./widgets').updateWidgetsSoon();
}

/**
 * Change the recording in progress, only if it is still the same one and still recording: a late
 * location batch must never bring back a trip that was finished, paused or replaced meanwhile.
 */
let ending: string | null = null; // the trip whose end is being saved right now
/** The newest change from one trip to the next (splitNow). Only once `to` is really stored did it come about, and only then is `from` over for good. */
let split: { from: string; to: string } | null = null;
const followedBy = (journeyId: string) => (split?.from === journeyId ? split.to : '');
const NOT_FOLLOWED = 'NOT EXISTS (SELECT 1 FROM journeys WHERE id = ?)';
export async function updateRec(journeyId: string, change: (r: RecordingState) => RecordingState): Promise<boolean> {
  const rec = await currentRec();
  if (!rec || rec.journeyId !== journeyId || ending === journeyId || rec.state !== 'recording') return false;
  await setRec(change(rec));
  return true;
}

/** Is it still the trip being recorded, with nobody ending it right now? For a change that had to wait for something first. */
export const stillRecording = (journeyId: string) => cachedRec?.journeyId === journeyId && cachedRec.state === 'recording' && ending !== journeyId;

// Must be defined at module scope, imported from the app entry before anything renders, so
// Android can run it headless after restarting the app process.
//
// One batch at a time, in the order Android delivered them. Batches used to run side by side:
// two could both see "not recording" and each start a journey (two journeys starting the same
// minute on Kara's Samsung, 25 Dec), and the loser logged a false "couldn't start · unknown".
let fixQueue: Promise<unknown> = Promise.resolve();
TaskManager.defineTask<TaskData>(LOCATION_TASK, ({ data, error }) => {
  if (error || !data?.locations?.length) return Promise.resolve();
  const run = fixQueue.then(() => handleFixes(data.locations));
  fixQueue = bounded(run, 30_000); // one batch that never finishes can't hold up every later one
  return run;
});

/**
 * Start, finish, discard, pause and resume never overlap either: each sees the state the one
 * before it left, so a journey is started once, saved once, and nothing is written to the wrong one.
 */
/**
 * ms (an object so that a test can shorten them). `turn`: how long one of them may hold up the next. `steps`: how long Finish
 * waits to hear whether they had parked and walked off. `saving`: how long it waits for that change if it is already being
 * saved; the two, with the rest of Finish, must stay below `turn`.
 */
export const WAITS = { turn: 20_000, steps: 2500, saving: 8000 };
let transitionQueue: Promise<unknown> = Promise.resolve();
function transition<T>(fn: () => Promise<T>): Promise<T> {
  const run = transitionQueue.then(fn);
  transitionQueue = bounded(run, WAITS.turn); // Finish must never wait for ever behind something stuck
  return run;
}

/**
 * The phone's location service is told what to do one request at a time, separately from saving.
 * Each request reads what is being recorded at that moment, so an old one can't restart a trip that
 * has finished; and one the phone never answers gives way after a few seconds.
 */
const native = lane(5000);
const modeOf = (rec: RecordingState) =>
  rec.auto ? (rec.auto.phase === 'checking' ? 'checking' : rec.activity === 'walk' ? 'walk' : 'auto') : rec.activity === 'walk' ? 'walk' : 'manual';

/** Make the location service match what is being recorded (or go back to watching, or stop). */
export function syncUpdates(retry = true) {
  return native(async () => {
    const rec = await currentRec();
    if (rec?.state !== 'paused') require('./autoTrack').pauseOver().catch(() => {});
    if (rec?.state === 'recording') return startUpdates(rec.role, modeOf(rec));
    // over (or paused): back to quietly watching if automatic recording needs it (Android).
    // Switching, rather than stopping and starting again, is what Android allows from the background. Even when it
    // has taken the service away, the watch stays registered (patches/expo-location): "in a vehicle", leaving the zone, a
    // restart or an update can only bring back something that is. Unregistered below only when that is refused too.
    if (require('./autoTrack').wantsWatcher()) {
      try { return await startUpdates('driver', 'watch'); } catch {}
    }
    require('./motion').quickLooks(false);
    require('./motion').stepWatch(false);
    if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) await Location.stopLocationUpdatesAsync(LOCATION_TASK);
  }, () => { if (retry) syncUpdates(false); }).then((r) => {
    if (r.state === 'late') { require('./diagnostics').notePhase('location service slow to answer'); note('location-slow'); }
    else if (r.state === 'failed') note('location-failed', { d: faultKind(r.error) });
    return r;
  });
}

/** Start the quiet watcher, unless something is being recorded by the time it's this one's turn. */
export async function startWatching(): Promise<boolean> {
  const r = await native(async () => {
    if (await currentRec()) return false;
    await startUpdates('driver', 'watch');
    return true;
  }, () => { syncUpdates(false); });
  if (r.state === 'failed') throw r.error;
  return r.state === 'done' && r.value;
}

/** Fixes the phone couldn't store (full or busy): kept while the app runs, and stored with the next ones. */
let unsaved: { id: string; seg: number; l: Location.LocationObject }[] = [];
const UNSAVED_MAX = 20_000; // about 11 hours of driving
async function writeFixes(journeyId: string, seg: number, locations: Location.LocationObject[]) {
  const again = unsaved.length > 0;
  const rows = [...unsaved, ...locations.map((l) => ({ id: journeyId, seg, l }))];
  if (!rows.length) return;
  unsaved = [];
  try {
    const db = await getDb();
    await inTransaction(async () => {
      // kept from an earlier trip, or come late for it: not for one deleted since. The trip being recorded is never asked about
      const gone = new Set<string>(), now = store.get().recording?.journeyId;
      for (const id of new Set(rows.map((r) => r.id))) if (id !== now && !(await db.getFirstAsync('SELECT 1 AS yes FROM journeys WHERE id = ?', id))) gone.add(id);
      for (const { id, seg: s, l } of rows) {
        if (gone.has(id)) continue;
        await db.runAsync(
          'INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed, heading) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          id, s, l.timestamp, l.coords.latitude, l.coords.longitude,
          l.coords.accuracy ?? null, l.coords.speed ?? null, l.coords.heading ?? null,
        );
      }
    });
  } catch (e) {
    unsaved = [...rows, ...unsaved].slice(-UNSAVED_MAX);
    if (!again) {
      note('fixes-waiting', { d: faultKind(e) });
      Promise.resolve().then(() => require('./preflight').warnIfFull()).catch(() => {});
    }
  }
}

/** The trip that just finished: Android can still hand over fixes measured before it ended. */
let justFinished: { id: string; seg: number; from: number; to: number; at: number } | null = null;
async function keepLateFixes(locations: Location.LocationObject[]): Promise<Location.LocationObject[]> {
  const f = justFinished;
  if (!f || Date.now() - f.at > 2 * 60_000) return locations;
  const late = locations.filter((l) => l.timestamp >= f.from && l.timestamp <= f.to);
  if (!late.length) return locations;
  const db = await getDb();
  const j = await db.getFirstAsync<{ status: string }>('SELECT status FROM journeys WHERE id = ?', f.id);
  if (j?.status === 'processing') await writeFixes(f.id, f.seg, late);
  return locations.filter((l) => !late.includes(l));
}

async function handleFixes(all: Location.LocationObject[]) {
  // a background-only process (after a restart or an update) hasn't loaded the settings yet
  await require('./backgroundState').ensureStoredState().catch(() => {});
  const locations = await keepLateFixes(all).catch(() => all);
  if (!locations.length) return;
  const rec = await currentRec();
  if (!rec) {
    // Android: the quiet watcher, waiting for the next drive or walk
    await require('./autoTrack').onWatchFixes(locations).catch(() => {});
    return;
  }
  if (rec.state !== 'recording') return require('./autoTrack').onPausedFixes(locations).catch(() => {});
  batch++; // saved and counted on the screen are one step for refreshLive
  try {
    await writeFixes(rec.journeyId, rec.seg, locations);
    newestFix = locations[locations.length - 1].timestamp;
    try { require('./autoTrack').guardTrip(rec, locations[locations.length - 1]); } catch {}
    busy('new positions', () => liveListeners.forEach((fn) => fn(locations)), { things: locations.length });
  } finally { batch++; }
  // live sharing, only if the person has it on. Not awaited: it can never hold up or fail a recording
  try { require('./live').onRecordedFixes(locations); } catch {}
  // automatic journeys: is it a drive, still a drive, or over?
  if (rec.auto) await require('./autoTrack').onAutoFixes(locations).catch((e: any) => { if (process.env.RLT_DEBUG) console.warn(e); });
  else {
    const walk = rec.activity === 'walk';
    const seen = locations.map((l) => ({ t: l.timestamp, lat: l.coords.latitude, lon: l.coords.longitude, speed: l.coords.speed ?? null, acc: l.coords.accuracy ?? null }));
    await updateRec(rec.journeyId, (r) => ({ ...r, stop: stepStopWatch(r.stop ?? newStopWatch(r.startedAt), seen, walk) }));
    if (walk) await stillStepping().catch(() => {});
    await finishIfStopped((await currentRec())?.stop?.lastFixAt);
  }
  require('./widgets').updateWidgetsProgress();
}

/** Laps of a garden look like standing still to GPS: while steps are being taken, the walk is still going. */
async function stillStepping() {
  const rec = await currentRec(), s = rec?.stop;
  if (!rec || !s || !askSteps(s, rec.startedAt)) return;
  const to = s.lastFixAt, n = await bounded<number | null>(() => require('./steps').stepsBetween(rec.journeyId, to - CLOSE_IN.every, to), 1500);
  if (n.state === 'done' && (n.value ?? 0) >= CLOSE_IN.steps) await updateRec(rec.journeyId, (r) => ({ ...r, stop: { ...r.stop!, lastMovingAt: to } }));
}

const openedAt = Date.now();
/**
 * A trip started by hand finishes by itself once the phone has clearly stayed in one place (or has
 * had no location at all for a long time), ending when the movement did. Every point is kept.
 * Called as fixes arrive, and by a timer while the app is open in case they stop arriving.
 */
export async function finishIfStopped(now = Date.now()): Promise<boolean> {
  const rec = await currentRec();
  if (!rec?.stop || rec.auto || rec.state !== 'recording') return false;
  const walk = rec.activity === 'walk';
  // after a restart, fixes get a fresh chance to arrive before silence counts
  const seen = rec.stop;
  const silentSince = Math.max(seen.lastFixAt, openedAt);
  const r = readStopWatch(seen, seen.lastFixAt + Math.max(0, now - silentSince), walk);
  if (r.state !== 'end') return false;
  // a walk that never left its spot, on a phone that can't count steps: nothing says when it ended, so all of it is kept
  const steps = walk && !seen.went && seen.lastMovingAt - rec.startedAt < 60_000 ? await bounded<number | null>(() => require('./steps').stepsBetween(rec.journeyId, rec.startedAt, now), 1500) : null;
  const unknown = steps?.state === 'done' && steps.value !== 0;
  const at = Math.min(seen.lastFixAt, r.stoppedMs > 60_000 && !unknown ? seen.lastMovingAt + 30_000 : seen.lastFixAt);
  return finishStopped(rec, at, 'stopped');
}

async function finishStopped(rec: RecordingState, at: number, why: 'stopped' | 'left') {
  const id = await finishJourney({ only: rec.journeyId, endedAt: at });
  if (!id) return false;
  await require('./autoTrack').logAuto('stopped').catch(() => {});
  note(why === 'left' ? 'trip-left-saved' : 'trip-stopped-saved');
  const what = rec.activity === 'walk' ? 'walk' : 'drive';
  toast(why === 'left' ? `Your unfinished ${what} was saved up to its last recorded point.` : `You’d stopped, so your ${what} was saved.`, 'checkmark-circle');
  require('./processing').processJourney(id, { quiet: true }).catch(() => {});
  return true;
}

/** Carry on through long stops (a picnic, a lookout), or go back to finishing by itself. */
export const keepRecording = (keep: boolean) => transition(async () => {
  const rec = await currentRec();
  if (rec) await updateRec(rec.journeyId, (r) => ({ ...r, stop: { ...newStopWatch(Date.now(), keep), lastFixAt: r.stop?.lastFixAt ?? 0 } }));
});

export type PermissionStatus = {
  foreground: boolean;
  background: boolean;
  notifications: boolean;
  servicesEnabled: boolean;
};

export async function permissionStatus(): Promise<PermissionStatus> {
  const r = await bounded(readPermissions, 8000);
  if (r.state === 'done') return r.value;
  throw r.state === 'failed' ? r.error : new Error('Your phone’s location settings aren’t answering. Try again in a moment.');
}

async function readPermissions(): Promise<PermissionStatus> {
  const fg = await Location.getForegroundPermissionsAsync();
  const bg = await Location.getBackgroundPermissionsAsync();
  let notifications = true;
  if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
    notifications = await PermissionsAndroid.check('android.permission.POST_NOTIFICATIONS' as any);
  }
  const servicesEnabled = await Location.hasServicesEnabledAsync();
  return { foreground: fg.granted, background: bg.granted, notifications, servicesEnabled };
}

/**
 * Ask for what reliable background recording needs. Android requires foreground permission
 * first, then "Allow all the time" on a separate system screen.
 */
export async function requestTrackingPermissions(allTheTime = true): Promise<PermissionStatus> {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.granted && allTheTime) {
    try {
      await Location.requestBackgroundPermissionsAsync();
    } catch {}
  }
  if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
    try {
      await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS' as any);
    } catch {}
  }
  return permissionStatus();
}

const BELL = 'asked:notifications';
/** Android 13+: will the first Start ask about notifications by themselves (location is already allowed)? */
export async function willAskToShow(): Promise<boolean> {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 33) return false;
  if (await kvGet<boolean>(BELL, false)) return false;
  const r = await bounded(async () => (await Location.getForegroundPermissionsAsync()).granted && !(await PermissionsAndroid.check('android.permission.POST_NOTIFICATIONS' as any)), 1500);
  return r.state === 'done' && r.value;
}
/** Asked once, at the first Start by hand, so the notice that recording is on can be seen. Whatever the answer, Start goes ahead. */
export async function askToShowRecording(): Promise<void> {
  try {
    if (!(await willAskToShow())) return;
    await kvSet(BELL, true);
    await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS' as any);
  } catch {}
}

/** What Google requires to be said in the app, just before the phone's own "all the time" question. The only place that asks for it: the first screens don't. */
export const LOCATION_DISCLOSURE = 'Road Less Travelled collects location data to record your drives and walks and colour in those roads, even when the app is closed or not in use. That is how automatic recording notices you setting off, and how recording carries on with your screen locked.\n\nYour location is never public. You can turn automatic recording off at any time.';

/** Explain, and only if the person says yes, ask the phone for location all the time. */
export async function askAllTheTime(): Promise<PermissionStatus & { asked?: boolean }> {
  const now = await permissionStatus();
  if (now.foreground && now.background) return now;
  const yes = await new Promise<boolean>((done) => Alert.alert('Location, even when the app is closed', LOCATION_DISCLOSURE,
    [{ text: 'Not now', style: 'cancel', onPress: () => done(false) }, { text: 'Continue', onPress: () => done(true) }], { cancelable: true, onDismiss: () => done(false) }));
  return yes ? { ...(await requestTrackingPermissions()), asked: true } : now;
}

/** Android's own switch for the "waiting for your next trip" notice. A recording still shows its own. */
export async function openWaitingNotice() {
  try {
    // Android opens an empty page for one that hasn't been shown yet. One already turned off stays off.
    const N = require('expo-notifications');
    await N.setNotificationChannelAsync('rlt-waiting', { name: 'Waiting for your next trip', importance: N.AndroidImportance.LOW, showBadge: false }).catch(() => {});
    await require('expo-intent-launcher').startActivityAsync('android.settings.CHANNEL_NOTIFICATION_SETTINGS', {
      extra: { 'android.provider.extra.APP_PACKAGE': 'app.roadlesstravelled', 'android.provider.extra.CHANNEL_ID': 'rlt-waiting' },
    });
  } catch {
    await Linking.openSettings();
  }
}

/** The phone's own Location switch. An iPhone has no way straight to it: the app's settings are the nearest. */
export async function openLocationSettings() {
  if (Platform.OS !== 'android') return Linking.openSettings();
  try { await require('expo-intent-launcher').startActivityAsync('android.settings.LOCATION_SOURCE_SETTINGS'); } catch { await Linking.openSettings(); }
}
/** Said wherever somebody presses Start, or turns automatic recording on, with Location off. */
export const LOCATION_OFF = 'Your phone’s Location is off, so nothing can be recorded. Turn it on, then try again.';

/** Opens Android's battery settings for this app so Samsung doesn't put it to sleep. */
export async function openBatterySettings() {
  if (Platform.OS !== 'android') return Linking.openSettings();
  try {
    const IntentLauncher = require('expo-intent-launcher');
    await IntentLauncher.startActivityAsync('android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS');
  } catch {
    await Linking.openSettings();
  }
}

/** No day comes after it: nothing wakes the app until this is said anew. */
export const ASLEEP_FOR_NOW = 8.64e15;

/**
 * `checking`: woken automatically, finding out whether this is a drive.
 * `auto`: an automatically detected drive. Both need fixes even when standing still, so the
 * end of the drive can be noticed.
 */
export async function startUpdates(role: 'driver' | 'passenger', mode: 'manual' | 'checking' | 'auto' | 'walk' | 'watch' = 'manual') {
  if (mode !== 'watch') require('./motion').quickLooks(false);
  // the step counter is listened to only while a walk could begin (also by parking and walking away), or a check asks whether this is one
  const auto = require('./autoTrack') as typeof import('./autoTrack');
  const asleep = mode === 'watch' && auto.sleepsBetween();
  require('./motion').stepWatch(((mode === 'watch' && !asleep) || mode === 'checking' || mode === 'auto') && !!store.get().autoTrack.walks && auto.isAutoActive());
  if (asleep) {
    // the store version: no location and no service. These are kept ready for when the phone wakes the app (patches/expo-location)
    const s = store.get().autoTrack;
    // a trip left paused: GPS stays off until they press Resume or Finish, wherever they go
    const until = (await currentRec())?.state === 'paused' ? ASLEEP_FOR_NOW : s.pausedUntil ?? 0;
    require('./motion').asleepFor(s.enabled, !!s.walks, until);
    await Location.startLocationUpdatesAsync(LOCATION_TASK, {
      accuracy: Location.Accuracy.High, timeInterval: 3000, distanceInterval: 0, pausesUpdatesAutomatically: false, showsBackgroundLocationIndicator: false,
      foregroundService: { notificationTitle: 'Checking for a trip…', notificationBody: 'You’ve set off. If this isn’t a trip, it stops by itself in a few minutes.', killServiceOnDestroy: false },
      asleep: until,
    } as Location.LocationTaskOptions);
    require('./motion').quickLooks(false);
    auto.fellAsleep();
    return;
  }
  if (mode === 'watch') {
    // Android, automatic recording on and nothing recording: low-power location (Wi-Fi and mobile
    // network, not GPS), only when the phone has moved. Keeping this one service running is what
    // lets recording start by itself: Android won't let an app start one from the background.
    const { title, body } = auto.watchNotice(undefined, undefined, (await currentRec())?.state === 'paused');
    await Location.startLocationUpdatesAsync(LOCATION_TASK, {
      // the emulator test build only simulates GPS, so it watches with GPS (phones never do)
      accuracy: process.env.EXPO_PUBLIC_SAMPLE_DATA === '1' ? Location.Accuracy.High : Location.Accuracy.Balanced,
      timeInterval: 60_000,
      distanceInterval: 75,
      pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: false,
      // no colour: a quiet notice, not put back once swiped away (patches/expo-location)
      foregroundService: { notificationTitle: title, notificationBody: body, killServiceOnDestroy: false },
    });
    require('./motion').quickLooks(require('./autoTrack').isAutoActive());
    return;
  }
  if (mode === 'walk') {
    await Location.startLocationUpdatesAsync(LOCATION_TASK, {
      accuracy: Location.Accuracy.BestForNavigation,
      timeInterval: 3000,
      distanceInterval: EVERY, // also while standing still: that's how the end of the walk is noticed
      pausesUpdatesAutomatically: false,
      activityType: Location.LocationActivityType.Fitness,
      showsBackgroundLocationIndicator: true,
      foregroundService: {
        notificationTitle: 'Recording your walk',
        notificationBody: 'Road Less Travelled is recording your walk. Tap to open.',
        notificationColor: '#1F8A70',
        killServiceOnDestroy: false,
      },
    });
    return;
  }
  const title = mode === 'checking' ? 'Checking for a drive…' : mode === 'auto' ? 'Recording your drive (automatic)' : 'Recording your drive';
  const body =
    mode === 'checking'
      ? 'You left your stopping place. If you’re not driving, this stops by itself in a few minutes.'
      : mode === 'auto'
        ? 'Stops by itself when you park. Open the app to stop now or pause automatic recording.'
        : role === 'driver'
          ? 'Road Less Travelled is colouring the roads you explore. Keep your eyes on the road!'
          : 'Road Less Travelled is colouring the roads you explore. Tap to open.';
  await Location.startLocationUpdatesAsync(LOCATION_TASK, {
    accuracy: mode === 'checking' ? Location.Accuracy.High : Location.Accuracy.BestForNavigation,
    timeInterval: mode === 'manual' ? 2000 : 3000,
    distanceInterval: EVERY, // fixes keep coming when parked, so the end can be noticed
    pausesUpdatesAutomatically: false,
    activityType: Location.LocationActivityType.AutomotiveNavigation,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: title,
      notificationBody: body,
      ...(mode === 'checking' ? {} : { notificationColor: '#2F6B4F' }), // only checking: quiet, like waiting
      killServiceOnDestroy: false,
    },
  });
}

/**
 * Begin an automatic check (called when the phone leaves its stopping place). Points are kept
 * in a journey that is only shown once the detector says it is a drive; if not, it is deleted.
 */
/** Why the last automatic start failed, as a category (never coordinates or personal data). */
export let lastStartError: string | null = null;
export function errorKind(e: any): string {
  const m = String(e?.message ?? e ?? '');
  if (/ForegroundServiceStartNotAllowed|background/i.test(m)) return 'Android blocked starting from the background';
  if (/permission|unauthori[sz]ed/i.test(m)) return 'location permission missing';
  if (/disabled|services/i.test(m)) return 'location turned off';
  return 'other error';
}

/** What happened when an automatic check was asked to start. Only 'failed' is a real failure. */
export type AutoStart = 'started' | 'busy' | 'failed';

/**
 * Starts an automatic check. `seed` is the watcher's own fixes from the moment it saw the phone
 * move off: real, measured points that are kept (once) as the start of the journey, which then
 * starts when they do, not when the check was noticed. `steps`: the phone's step counter before that, for someone on foot.
 */
export function startAutoCheck(auto: RecordingState['auto'], role: 'driver' | 'passenger', seed: Location.LocationObject[] = [], steps: import('../core/onFoot').StepReading[] = []): Promise<AutoStart> {
  return transition(async () => {
    // already recording (or a check already started by an earlier batch): not a failure
    if (landing || (await currentRec())) return 'busy';
    lastStartError = null;
    const db = await getDbBeside();
    const id = uuid();
    const now = Date.now();
    const pts = seed.filter((l) => l.timestamp <= now).sort((a, b) => a.timestamp - b.timestamp);
    const startedAt = pts.length ? Math.min(now, pts[0].timestamp) : now;
    try {
      await db.runAsync(
        'INSERT INTO journeys (id, user_id, started_at, status, role, updated_at, purpose) VALUES (?, ?, ?, ?, ?, ?, ?)',
        id, store.get().me.id, startedAt, 'recording', role, now, newTripPurpose(store.get().purposePrefs),
      );
      await setRec({ journeyId: id, state: 'recording', seg: 0, startedAt, role, auto });
      store.set({ live: { distance: 0, fixes: 0, lastFixAt: null, speed: null, fastAt: null, track: [] } });
      const up = await syncUpdates();
      if (up.state === 'failed') throw up.error;
      if (pts.length) await writeFixes(id, 0, pts);
      require('./autoTrack').dismissDrivePrompt().catch(() => {});
      // it may turn out to be a walk: its steps are counted from here, or they would miss the first minutes
      if (store.get().autoTrack.walks) await bounded(() => require('./steps').beginStepCount(id, auto?.foot ? { from: auto.foot.from, readings: steps } : null), 1500);
      return 'started';
    } catch (e: any) {
      lastStartError = errorKind(e);
      // Android can refuse to start recording from the background; the caller falls back to
      // a notification the person can tap
      await forgetStart(id);
      return 'failed';
    }
  });
}

/** A start that didn't work: nothing is being recorded, even if the phone can't save that either (tidied on opening). */
async function forgetStart(id: string) {
  unsaved = unsaved.filter((x) => x.id !== id);
  await setRec(null).catch(() => { cachedRec = null; store.set({ recording: null }); });
  const db = await getDbBeside();
  await db.runAsync('DELETE FROM points WHERE journey_id = ?', id).catch(() => {});
  await db.runAsync('DELETE FROM journeys WHERE id = ?', id).catch(() => {});
}

export async function startJourney(role: 'driver' | 'passenger', activity: 'drive' | 'walk' = 'drive', wanted: () => boolean = () => true): Promise<{ ok: boolean; reason?: string }> {
  if (isDeleting()) return { ok: false, reason: STILL_DELETING };
  // permission questions can stay on screen for as long as someone likes: asked first, so they
  // never hold up Finish or anything else that is waiting its turn
  if (!(await currentRec())) {
    try {
      const no = await notAllowed(activity);
      if (no) return no;
    } catch (e: any) {
      note('start-failed', { d: faultKind(e) }); // the technical part, for the problem report only
      return { ok: false, reason: 'We couldn’t check whether we may use your location. Please try again. If it keeps happening, press Help with recording.' };
    }
  }
  // backed out while the phone was still answering: nothing starts
  try {
    return await pressed(() => (wanted() ? startJourneyNow(role, activity) : Promise.resolve({ ok: false })));
  } catch (e: any) {
    if (e?.message === STILL_SAVING) return { ok: false, reason: STILL_SAVING };
    throw e;
  }
}

/**
 * "While using the app" is enough for a trip started by hand, with the app open: Android keeps giving a
 * location service started then (with its notification) positions while the screen is locked, and an
 * iPhone does the same with its blue indicator. What it doesn't allow is starting again by itself once
 * the phone has closed the app, so that is said. Automatic recording needs "all the time".
 */
async function notAllowed(activity: 'drive' | 'walk'): Promise<{ ok: false; reason: string } | null> {
  let perms = await permissionStatus();
  if (!perms.foreground) perms = await requestTrackingPermissions(false);
  if (!perms.foreground) return { ok: false, reason: `Location permission is needed to record ${activity === 'walk' ? 'walks' : 'drives'}.` };
  if (!perms.servicesEnabled) return { ok: false, reason: LOCATION_OFF };
  onlyWhileUsing = !perms.background;
  return null;
}
let onlyWhileUsing = false;

async function startJourneyNow(role: 'driver' | 'passenger', activity: 'drive' | 'walk' = 'drive'): Promise<{ ok: boolean; reason?: string }> {
  const running = await currentRec();
  if (running) {
    const phase = running.auto?.phase;
    if (phase === 'checking' && activity === 'walk') {
      // not a drive after all: the automatic check is dropped and the walk starts fresh
      await discardNow();
      return startJourneyNow(role, 'walk');
    }
    if ((phase === 'driving' && activity === 'walk') || (phase === 'walking' && activity === 'drive')) {
      // a real trip of the other kind was being recorded: it is saved as it is, and this one starts fresh
      try {
        const id = await finishNow({ by: 'auto' });
        if (id) Promise.resolve().then(() => require('./processing').processJourney(id, { quiet: true })).catch(() => {});
      } catch (e) { return { ok: false, reason: startProblem(e) }; }
      return startJourneyNow(role, activity);
    }
    if (running.auto) {
      // pressed Record while a check was pending: the same journey carries on, with what it has
      // already measured (never a second journey alongside it)
      await setRec({ ...running, auto: undefined, role, stop: newStopWatch(Date.now()) });
      if (running.activity !== 'walk') require('./steps').dropStepCount(running.journeyId);
      await syncUpdates();
      await logStart('manual-promoted');
    }
    return { ok: true };
  }
  const db = await getDbBeside();
  const id = uuid();
  const now = Date.now();
  const me = store.get().me;
  try {
    await db.runAsync(
      'INSERT INTO journeys (id, user_id, started_at, status, role, updated_at, purpose, activity) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      id, me.id, now, 'recording', role, now, newTripPurpose(store.get().purposePrefs), activity,
    );
    await setRec({ journeyId: id, state: 'recording', seg: 0, startedAt: now, role, stop: newStopWatch(now), ...(activity === 'walk' ? { activity } : {}) });
    store.set({ live: { distance: 0, fixes: 0, lastFixAt: null, speed: null, fastAt: null, track: [] } });
    // a phone that is slow to answer still records: the request is repeated when it does
    const up = await syncUpdates();
    if (up.state === 'failed') throw up.error;
    require('./autoTrack').dismissDrivePrompt().catch(() => {});
    if (activity === 'walk') await bounded(() => require('./steps').beginStepCount(id), 1500);
    await logStart(activity === 'walk' ? 'manual-walk' : 'manual');
    note('start', { ms: Date.now() - now });
  } catch (e: any) {
    await forgetStart(id);
    note('start-failed', { ms: Date.now() - now, d: faultKind(e) });
    return { ok: false, reason: startProblem(e) };
  }
  if (onlyWhileUsing) toast(`Recording, but it will stop if the phone closes the app. Location set to “${Platform.OS === 'ios' ? 'Always' : 'Allow all the time'}” is safer.`, 'alert-circle');
  // only advice, afterwards: nothing about it can affect the trip
  Promise.resolve().then(() => require('./preflight').warnIfFull()).catch(() => {});
  return { ok: true };
}

const startProblem = (e: any): string =>
  /storage/.test(faultKind(e)) ? 'Your phone couldn’t save the trip. Check its free storage space, then try again. Don’t clear this app’s data.' : 'Recording didn’t start. Check that Location is on, then try again. If it keeps happening, press Help with recording.';

export const pauseJourney = () => pressed(pauseNow, true);
async function pauseNow() {
  const rec = await currentRec();
  if (!rec || rec.state !== 'recording') return;
  await setRec({ ...rec, state: 'paused', pausedAt: Date.now() });
  const db = await getDbBeside();
  await db.runAsync(`UPDATE journeys SET status = 'paused', updated_at = ? WHERE id = ? AND ${NOT_FOLLOWED}`, Date.now(), rec.journeyId, followedBy(rec.journeyId)); // (a change to the next trip can have been saved just before this)
  require('./steps').pauseStepCount(true);
  await bounded(syncUpdates(), 1500);
}

export const resumeJourney = () => pressed(resumeNow, true);
async function resumeNow() {
  const rec = await currentRec();
  if (!rec || rec.state !== 'paused') return;
  // an automatic journey's stop timer starts again from now
  const now = Date.now();
  const auto = rec.auto ? { ...rec.auto, lastMovingAt: now, lastFixAt: now } : undefined;
  const { pausedAt, ...rest } = rec;
  await setRec({
    ...rest, state: 'recording', seg: rec.seg + 1, auto,
    ...(rec.auto ? {} : { stop: newStopWatch(now, rec.stop?.keep) }),
    ...(pausedAt ? { breaks: [...(rec.breaks ?? []), { from: pausedAt, to: now }] } : {}),
  });
  const db = await getDbBeside();
  await db.runAsync(`UPDATE journeys SET status = 'recording', updated_at = ? WHERE id = ? AND ${NOT_FOLLOWED}`, Date.now(), rec.journeyId, followedBy(rec.journeyId));
  require('./steps').pauseStepCount(false);
  // a check that was paused is still a check (its notification and accuracy stay as they were)
  await syncUpdates();
}

/**
 * Stops recording; returns the journey id to process.
 *
 * The end is saved on the phone first, and nothing else (location service, step counter, map,
 * network) can delay or undo that. Throws only if the save itself failed: the trip is then still
 * recording, with everything it has, and Finish can be pressed again.
 */
let alsoDrive: string | null = null;
/** Did Finish, pressed after parking and walking off, save two trips: the drive, and then this walk? */
export const finishedWithDrive = (walkId: string) => alsoDrive === walkId;
/** goes up as a trip ends: a change from one trip to the next that was asked for before that is too late */
let ends = 0;
/** Finish asking for the change: `off` once it has stopped waiting (then nothing may be changed), `sure` once it is being saved,
 * `end` when that took too long to wait for: whatever comes of it is then ended too */
export interface CutTurn { off: boolean; sure: boolean; end?: boolean }
/** Finish gave up waiting for a change that was being saved: it ends by itself as soon as the phone's storage answers */
let landing: Promise<unknown> | null = null;
export const STILL_SAVING = 'Your phone is still saving your last trip. Try again in a moment.';
/**
 * Start, Pause, Resume and Discard wait for that first, outside the queue (ending the trips needs its turn there): done in
 * between, they would change a trip that is about to be ended, or begin one beside it. `same`: only for the trip it was
 * pressed for, never for the next one.
 */
async function pressed<T>(fn: () => Promise<T>, same = false): Promise<T> {
  const about = same ? (await currentRec())?.journeyId : null; let till = 0;
  for (let waited = false; ; waited = true) {
    if (landing && (await bounded(landing, Math.max(0, (till ||= performance.now() + WAITS.saving) - performance.now()))).state === 'late') throw new Error(STILL_SAVING);
    const r = await transition<{ v?: T } | null>(async () => {
      if (landing) return null; // it began while this was waiting its turn
      if (waited && same && (await currentRec())?.journeyId !== about) return {};
      return { v: await fn() };
    });
    if (r) return r.v as T;
  }
}
export const finishJourney = (opts: { only?: string; endedAt?: number; by?: 'auto' } = {}): Promise<string | null> => {
  // pressed by a person: whoever is following them stops seeing where they are now, however long saving takes and whatever comes of it
  if (!opts.only && !opts.by && (cachedRec || store.get().recording)) endShare();
  return opts.only || opts.by ? finishTurn(opts) : finishTurn(opts).catch((e) => {
    // the trip is still there to finish, but nobody can see them any more: said, because the rest looks as it was
    try { if (require('./live').finishEndedSharing()) toast('Sharing has stopped.', 'eye-off'); } catch {}
    throw e;
  });
};
const finishTurn = (opts: { only?: string; endedAt?: number; by?: 'auto' } = {}): Promise<string | null> => {
  if (landing) return opts.only || opts.by ? Promise.resolve(null) : landed();
  const t0 = performance.now();
  // all in Finish's own turn: nothing pressed or noticed after it can come in between
  return transition<{ id: string | null } | null>(async () => {
    if (landing) return null; // another press is having it saved
    // by hand, some minutes after parking: the drive still ends at the car. The walk since is its own trip, if the phone can save that
    // within a second; if not, it stays stored with the drive and isn't counted
    const rec = await currentRec(), before = rec?.journeyId;
    let car: Bounded<number | null> | null = null;
    if (!opts.by && !opts.only && rec?.auto) {
      const turn: CutTurn = { off: false, sure: false }, cut: Promise<number | null> = Promise.resolve(require('./autoTrack').cutAtCar(turn));
      car = await bounded(cut, WAITS.steps);
      // the phone was slow to say: from here it can't be made any more, unless it is being saved this very moment
      if (car.state === 'late' && !turn.sure) { turn.off = true; ending = null; }
      else if (car.state === 'late') {
        car = await bounded(cut, WAITS.saving);
        // the change itself is through (only its tidying up isn't): the trip going on now is the one to finish
        if (car.state === 'late' && ending) {
          turn.end = true; alsoDrive = null;
          const l: Promise<unknown> = cut.catch(() => {}).finally(() => { if (landing === l) landing = null; });
          landing = l;
          throw new Error('The phone’s storage isn’t answering');
        }
      }
    }
    const at = car?.state === 'done' && car.value != null ? { endedAt: car.value, own: true } : {};
    const id = await finishNow({ ...opts, ...at, wait: Math.max(200, 3000 - (performance.now() - t0)) });
    if (id && before && id !== before) alsoDrive = id;
    return { id };
  }).then((r) => (r ? r.id : finishTurn(opts)));
};
/** "Try again", while that change is still being saved: it ends the trips itself. */
async function landed(): Promise<string | null> {
  const before = store.get().recording?.journeyId ?? null, l = landing!;
  if ((await bounded(l, WAITS.saving)).state === 'late') throw new Error('The phone’s storage isn’t answering');
  return store.get().recording ? finishTurn() : alsoDrive ?? before;
}
async function finishNow(opts: { only?: string; endedAt?: number; by?: 'auto'; /** what was recorded after that is stored, not counted */ own?: boolean; /** ms for its turn to save */ wait?: number }): Promise<string | null> {
  const rec = await currentRec();
  if (!rec || (opts.only && (rec.journeyId !== opts.only || rec.state !== 'recording'))) return null;
  const t0 = Date.now();
  // an automatic journey ends when movement stopped, not minutes later when we noticed
  const settled = rec.auto?.phase === 'driving' || rec.auto?.phase === 'walking';
  // finished while paused (perhaps much later): it ended when it was paused
  const ended = opts.endedAt != null ? Math.max(rec.startedAt, opts.endedAt)
    : settled ? Math.max(rec.startedAt, Math.min(rec.auto!.lastMovingAt + 30_000, Math.max(t0, rec.auto!.lastFixAt))) : rec.state === 'paused' && rec.pausedAt ? Math.max(rec.startedAt, rec.pausedAt)
    // no location at all for a long time (the app was closed, say): it ended at the last one
    : rec.stop && rec.stop.lastFixAt > rec.startedAt && t0 - rec.stop.lastFixAt >= STOP.silence ? rec.stop.lastFixAt : Math.max(rec.startedAt, t0); // the clock can have been set back
  ends++;
  ending = rec.journeyId;
  try {
    await saveEnd(rec.journeyId, ended, settled || !!opts.own, opts.wait);
    cachedRec = null;
  } catch (e) {
    note('finish-failed', { ms: Date.now() - t0, d: faultKind(e) });
    throw e;
  } finally {
    ending = null;
  }
  store.set({ recording: null });
  require('./autoTrack').tripOver();
  justFinished = { id: rec.journeyId, seg: rec.seg, from: rec.startedAt, to: Math.min(ended, t0), at: Date.now() };
  require('./diagnostics').notePhase('finish saved', Date.now() - t0);
  note('finish-saved', { ms: Date.now() - t0 });
  require('./widgets').updateWidgetsSoon();
  // sharing "until I finish" ends here too (its own time limits; never waited for). Finish by hand has ended all of it already, and
  // something shared since then isn't ended by it
  try { require('./live').onRecordingFinished(false).catch(() => {}); } catch {}
  // the trip is safe from here on: the rest is tidying up, each with its own time limit
  try {
    await bounded(() => writeFixes(rec.journeyId, rec.seg, []), 1500); // any that couldn't be stored earlier
    await noteOwnStart(rec.journeyId, rec.startedAt, rec.activity === 'walk');
    await fitToFixes(rec.journeyId, opts.endedAt != null || settled);
  } catch {}
  const steps = rec.activity === 'walk' ? bounded(saveSteps(rec, ended), 1500) : null;
  if (!asleepAfter()) await bounded(syncUpdates(), 1500);
  await steps;
  watchAgain();
  return rec.journeyId;
}

const asleepAfter = (): boolean => { const a = require('./autoTrack') as typeof import('./autoTrack'); return a.sleepsBetween() && a.wantsWatcher(); };
/**
 * A trip is over: ready for the next. In the store version nothing holds the app awake once the service has stopped, and Android may
 * freeze it at once: so the zone is set first, while the service still runs (a few seconds), and then it stops.
 */
export const ARMING = { limit: 40_000 };
function watchAgain() {
  const last = asleepAfter(), auto = require('./autoTrack') as typeof import('./autoTrack');
  if (last) auto.fellAsleep(Infinity);
  // a phone that never answers about the zone must not keep the service and its notice on
  (last ? bounded(() => auto.afterRecording(), ARMING.limit) : auto.afterRecording().catch(() => {})).then(() => (last ? syncUpdates() : null)).catch(() => {}).then(() => { if (last) { auto.fellAsleep(); auto.overAnyway(); } });
}

/** ms: how long it may wait for its turn to save */
const SPLIT_WAIT = 1000;
/**
 * One trip turns into the next: they parked and walked away, or walked back and drove off (core/parked.ts). The first ends
 * at `ended`, the second begins at `from`, never before that, and carries on being recorded. All of it is one step in the
 * database: either both trips are there, with every position in one of them, or nothing has changed. Returns the first, to
 * be worked through.
 */
export const splitTrip = (only: string, cut: { ended: number; from: number }, activity: 'walk' | 'drive', auto: NonNullable<RecordingState['auto']>, steps: import('../core/onFoot').StepReading[] | null): Promise<string | null> => transition(async () => (landing ? null : splitNow(only, cut, activity, auto, steps)));
/** The same, for whoever has the turn already (Finish). */
export async function splitNow(only: string, cut: { ended: number; from: number }, activity: 'walk' | 'drive', auto: NonNullable<RecordingState['auto']>, steps: import('../core/onFoot').StepReading[] | null, asker?: CutTurn): Promise<string | null> {
  const rec = await currentRec();
  if (!rec || ending || asker?.off || rec.journeyId !== only || rec.state !== 'recording' || !rec.auto || (rec.activity === 'walk') === (activity === 'walk')) return null;
  const from = cut.from, ended = Math.min(cut.ended, from);
  if (ended <= rec.startedAt) return null;
  if (unsaved.length) { await bounded(() => writeFixes(rec.journeyId, rec.seg, []), SPLIT_WAIT); if (unsaved.length) return null; } // the phone can't store anything just now: later
  const now = Date.now(), id = uuid(), db = await getDb();
  if (ending || asker?.off) return null;
  const next: RecordingState = { journeyId: id, state: 'recording', seg: rec.seg, startedAt: from, role: rec.role, auto, ...(activity === 'walk' ? { activity } : {}) };
  ending = rec.journeyId; split = { from: rec.journeyId, to: id };
  // something else can be saving for a long time (a backup, say). Then it isn't done now, and must never be done later:
  // whoever asked has gone on by then
  const turn: { is: 'waiting' | 'sure' | 'over' } = { is: 'waiting' }, asked = ends, late = () => turn.is === 'over' || asked !== ends || !!asker?.off;
  try {
    const run = inTransaction(async () => {
      if (late()) return;
      // sitting in the car before the first steps: stored with the walk, but no part of it (own_from)
      await db.runAsync("INSERT INTO journeys (id, user_id, started_at, status, role, updated_at, purpose, activity, own_from) SELECT ?, user_id, ?, 'recording', role, ?, purpose, ?, ? FROM journeys WHERE id = ?", id, from, now, activity, from, rec.journeyId);
      await db.runAsync('UPDATE points SET journey_id = ? WHERE journey_id = ? AND t > ?', id, rec.journeyId, ended);
      await db.runAsync("UPDATE journeys SET status = 'processing', ended_at = ?, own_to = ?, updated_at = ? WHERE id = ?", ended, ended, now, rec.journeyId);
      await db.runAsync('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', REC_KEY, JSON.stringify(next));
      if (late()) throw new Error('too late');
      turn.is = 'sure'; if (asker) asker.sure = true;
    });
    const r = await bounded(run, SPLIT_WAIT);
    if (r.state === 'late' && turn.is !== 'sure') { turn.is = 'over'; run.catch(() => {}); return null; }
    if (r.state === 'failed') throw r.error;
    if (r.state === 'late') await run;
    if (turn.is !== 'sure') return null;
  } catch (e) {
    // it didn't come about after all, and Finish has been pressed: the drive ends at the car, with what came after it kept
    if (asker?.end) { ending = null; await endLate({ only: rec.journeyId, endedAt: ended, own: true }); }
    throw e;
  } finally { if (!asker?.off) ending = null; } // (else it is Finish's now)
  // saved so late that something else has been done with that trip since: that stands, and what this one saved is only put away
  const is = await currentRec();
  if (is?.journeyId !== rec.journeyId || asked !== ends) {
    // after whoever is ending or starting something now (they could only get in because this one's turn was over)
    await transition(async () => {
      await kvSet(REC_KEY, await currentRec());
      await repairStrandedNow();
    }).catch(() => {}); // (else on opening the app)
    return rec.journeyId;
  }
  if (is !== rec) {
    // still that trip, but paused, or paused and going again: so is the one that follows it
    Object.assign(next, { state: is.state, pausedAt: is.pausedAt, seg: is.seg, breaks: is.breaks?.filter((b) => b.to > from) });
    if (is.state === 'paused') await (await getDbBeside()).runAsync("UPDATE journeys SET status = 'paused' WHERE id = ?", id).catch(() => {});
    await kvSet(REC_KEY, next).catch(() => {});
  }
  cachedRec = next;
  store.set({ recording: next, live: { distance: 0, fixes: 0, lastFixAt: null, speed: null, fastAt: null, track: [] } });
  justFinished = { id: rec.journeyId, seg: rec.seg, from: rec.startedAt, to: ended, at: now };
  if (asker?.end) {
    await noteOwnStart(rec.journeyId, rec.startedAt, rec.activity === 'walk').catch(() => {});
    // (each walk's own steps are counted all the same)
    if (rec.activity === 'walk') await bounded(saveSteps(rec, ended), 1500);
    if (activity === 'walk') await bounded(() => require('./steps').beginStepCount(id, steps?.length ? { from, readings: steps } : null), 1500);
    if (await endLate({ only: id })) { alsoDrive = id; toast('Two trips saved: your drive to where you parked, and your walk from there.', 'checkmark-circle'); }
    return rec.journeyId;
  }
  // sharing "until I finish" was for the trip that is over
  try { require('./live').onRecordingFinished(false).catch(() => {}); } catch {}
  note(activity === 'walk' ? 'parked-walk-began' : 'walk-drive-began');
  require('./widgets').updateWidgetsSoon();
  await noteOwnStart(rec.journeyId, rec.startedAt, rec.activity === 'walk').catch(() => {});
  if (rec.activity === 'walk') await bounded(saveSteps(rec, ended), 1500);
  if (activity === 'walk') await bounded(() => require('./steps').beginStepCount(id, steps?.length ? { from, readings: steps } : null), 1500);
  await bounded(syncUpdates(), 1500);
  refreshLive().catch(() => {});
  return rec.journeyId;
}

/** Never waited for, and nothing that goes wrong in it reaches the recording. */
const endShare = () => { try { require('./live').onRecordingFinished(true).catch(() => {}); } catch {} };
/** Finish was pressed, and the storage has only now answered: nothing may be left recording. */
async function endLate(opts: { only: string; endedAt?: number; own?: boolean }): Promise<boolean> {
  for (let i = 0; i < 3; i++) {
    const id = await transition(() => finishNow(opts)).catch(() => undefined);
    if (id) (require('./processing') as typeof import('./processing')).processJourney(id, { quiet: true }).catch(() => {});
    if (id !== undefined) return !!id;
  }
  return false; // the card still says that it's recording, with Finish on it
}

/** Write the end of the trip and forget "recording", together. */
/** `settled`: it was over before the recording was. What was recorded after that stays stored, and isn't counted (own_to). */
async function saveEnd(journeyId: string, ended: number, settled: boolean, wait = 3000) {
  const write = async (alone = false) => {
    const db = await (alone ? getDbBeside() : getDb());
    // ended at the car while this was waiting (splitNow): that end stands. Any other end it has is an earlier Finish that failed
    await db.runAsync(`UPDATE journeys SET status = 'processing', ended_at = ?, own_to = ?, updated_at = ? WHERE id = ? AND ${NOT_FOLLOWED}`, ended, settled ? ended : null, Date.now(), journeyId, followedBy(journeyId));
    await db.runAsync('DELETE FROM kv WHERE k = ? AND v LIKE ?', REC_KEY, `%${journeyId}%`);
  };
  let direct = false;
  const queued = inTransaction(async () => { if (!direct) await write(); }), r = await bounded(queued, wait);
  if (r.state === 'done') return;
  // another job is holding the queue (a large backup, say): save without waiting for it
  direct = true;
  const beside = write(true), again = await bounded(beside, 5000); // written again if that job fails
  if (again.state === 'done') return;
  // Finish says that it couldn't. If it lands after all, the trip is still being recorded, and mustn't be stored as over
  Promise.allSettled([queued, beside]).then(() => transition(() => stillGoing(journeyId))).catch(() => {});
  throw again.state === 'failed' ? again.error : new Error('The phone’s storage isn’t answering');
}

/** A trip still being recorded never keeps an end: closing the app would make that the last of it. */
async function stillGoing(journeyId: string) {
  const rec = await currentRec();
  if (rec?.journeyId !== journeyId || landing) return;
  const db = await getDbBeside();
  await db.runAsync(`UPDATE journeys SET status = ?, ended_at = NULL, own_to = NULL, updated_at = ? WHERE id = ? AND ended_at IS NOT NULL AND ${NOT_FOLLOWED}`, rec.state, Date.now(), journeyId, followedBy(journeyId));
  await kvSet(REC_KEY, await currentRec()); // (a place may have been added to it meanwhile)
}

/** Steps arrive when the phone has them (even after the walk was saved); never estimated. */
async function saveSteps(rec: RecordingState, ended: number) {
  const save = async (steps: number) => {
    await (await getDbBeside()).runAsync('UPDATE journeys SET steps = ?, updated_at = ?, synced = 0 WHERE id = ?', steps, Date.now(), rec.journeyId);
    bumpData();
  };
  // an iPhone that noticed the walk late: its steps are known from when they set off (Android's are joined up already: beginStepCount)
  const foot = Platform.OS === 'ios' && rec.auto?.phase === 'walking' ? rec.auto.foot : null, began = foot ? Math.min(foot.from, rec.startedAt) : rec.startedAt;
  // the last few, which the phone reports some seconds after they were taken, are added when they come
  const steps: number | null = await require('./steps').endStepCount(rec.journeyId, began, ended, rec.breaks ?? [], (n: number) => { save(n).catch(() => {}); }).catch(() => null);
  if (steps != null) await save(steps);
}

/** Discard the journey in progress entirely. */
export const discardJourney = () => pressed(discardNow, true);
async function discardNow() {
  const rec = await currentRec();
  if (!rec) return;
  await setRec(null);
  require('./autoTrack').tripOver();
  unsaved = unsaved.filter((x) => x.id !== rec.journeyId);
  if (!rec.auto) try { require('./live').onRecordingFinished(true).catch(() => {}); } catch {}
  const db = await getDbBeside();
  await db.runAsync('DELETE FROM points WHERE journey_id = ?', rec.journeyId);
  await db.runAsync('DELETE FROM journeys WHERE id = ?', rec.journeyId);
  require('./steps').dropStepCount(rec.journeyId); // a discarded walk must not leave the step counter running
  if (!asleepAfter()) await bounded(syncUpdates(), 1500);
  watchAgain();
}

/**
 * Journeys left saying "Recording now" that aren't the one being recorded (the app was stopped
 * part-way, e.g. by a phone restart): saved as they are if they have any points, so nothing
 * recorded is lost, and removed if they are empty. Returns how many were saved and removed.
 */
export const repairStrandedJourneys = (): Promise<{ saved: number; removed: number }> => transition(repairStrandedNow); // never while a trip is being started
async function repairStrandedNow() {
  const rec = await currentRec();
  const db = await getDb();
  const list = await db.getAllAsync<{ id: string; started_at: number; activity: string | null; last: number | null }>(
    "SELECT j.id, j.started_at, j.activity, (SELECT MAX(t) FROM points p WHERE p.journey_id = j.id) AS last FROM journeys j WHERE j.status IN ('recording', 'paused')",
  );
  let saved = 0;
  let removed = 0;
  for (const j of list) {
    if (j.id === rec?.journeyId) continue;
    if (j.last != null) {
      await db.runAsync("UPDATE journeys SET status = 'processing', ended_at = ?, updated_at = ? WHERE id = ?", Math.max(j.last, j.started_at), Date.now(), j.id);
      await noteOwnStart(j.id, j.started_at, j.activity === 'walk');
      await fitToFixes(j.id);
      saved++;
    } else {
      await db.runAsync('DELETE FROM journeys WHERE id = ?', j.id);
      removed++;
    }
  }
  return { saved, removed };
}

/**
 * On app start: restore recording state, and make sure the OS service matches it (e.g. after
 * a phone restart the service is gone but the journey should continue when reopened).
 */
export async function restoreRecording() {
  await hydrateRecording();
  await reviveRecording();
}

/** What was being recorded, from the phone's storage alone (nothing here can wait on a service). */
export async function hydrateRecording() {
  let rec = await currentRec();
  if (rec) {
    // the app was closed between saving a trip's end and forgetting it: it is finished, not recording
    const j = await (await getDb()).getFirstAsync<{ status: string }>('SELECT status FROM journeys WHERE id = ?', rec.journeyId);
    if (!j || (j.status !== 'recording' && j.status !== 'paused')) { await setRec(null); rec = null; }
  }
  if (rec && !rec.auto && !rec.stop) {
    // started by an older version, which didn't note where the phone last moved: worked out from the
    // walk's own saved points, so it isn't given an ending (or hours of extra time) from today
    const known = await stopWatchFromPoints(rec).catch(() => null);
    if (known && (await currentRec())?.journeyId === rec.journeyId) { rec = { ...rec, stop: known }; await setRec(rec); }
  }
  store.set({ recording: rec });
}

async function stopWatchFromPoints(rec: RecordingState) {
  const rows = await (await getDb()).getAllAsync<{ t: number; lat: number; lon: number; acc: number | null; speed: number | null }>(
    'SELECT t, lat, lon, acc, speed FROM points WHERE journey_id = ? ORDER BY t', rec.journeyId);
  return stepStopWatch(newStopWatch(rec.startedAt), rows, rec.activity === 'walk');
}

/**
 * The app was closed part-way through a trip and is only opened again much later: that trip ended
 * where its last points are. It is saved as it was, rather than joined to wherever the phone is now.
 * (Fixes dated before the trip began come from a phone reporting wrong GPS times: they decide nothing.)
 */
async function finishIfLeftBehind(rec: RecordingState): Promise<boolean> {
  const s = rec.stop;
  if (rec.auto || rec.state !== 'recording' || !s || s.lastFixAt <= rec.startedAt || s.keep || Date.now() - s.lastFixAt < STOP.silence) return false;
  return finishStopped(rec, s.lastFixAt - s.lastMovingAt > 60_000 ? Math.min(s.lastFixAt, s.lastMovingAt + 30_000) : s.lastFixAt, 'left');
}

/** Then, without holding up the app: bring the location service back in line with it. */
export async function reviveRecording() {
  const rec = await currentRec();
  if (!rec) {
    if (!require('./autoTrack').wantsWatcher()) await syncUpdates(); // else ensureAutoTrack starts it
    return;
  }
  if (await finishIfLeftBehind(rec)) return;
  await refreshLive();
  // an automatic check or journey may have run out while nothing was arriving
  if (rec.auto && (await require('./autoTrack').checkAutoIdle())) return;
  const on = await bounded(() => (require('./autoTrack') as typeof import('./autoTrack')).watchRunning(), 3000);
  if (rec.state === 'recording' && !(on.state === 'done' && on.value)) await syncUpdates();
}

let newestFix = 0, measureAgain = 0;
/**
 * The distance is added up by the app's screens. When Android runs only the recording (the app was closed, and a
 * drive began by itself) there are none, and the widget said 0 all the way: then it is measured from the saved points.
 */
export async function measureUnwatched() {
  if (!store.get().recording || (store.get().live.lastFixAt ?? 0) >= newestFix || Date.now() < measureAgain) return;
  const t0 = Date.now();
  await refreshLive();
  measureAgain = Date.now() + 50 * (Date.now() - t0); // a very long trip: less often
}

/** Odd while new positions are being saved and counted, even between batches. */
let batch = 0;
let reading: { id: string; done: Promise<void>; /** `batch` when it read the points */ at?: number; again?: Promise<void> } | null = null;
/**
 * Recompute the live stats panel from the DB (called on app focus, and now and then). Asked for again while it is at it, it is
 * done once, unless more has been saved since it read the points: then once more after it.
 */
export function refreshLive(): Promise<void> {
  const rec = store.get().recording;
  if (!rec) return Promise.resolve();
  if (reading?.id === rec.journeyId) return reading.at == null || reading.at === batch ? reading.done : (reading.again ??= reading.done.catch(() => {}).then(refreshLive));
  const mine: NonNullable<typeof reading> = { id: rec.journeyId, done: Promise.resolve() };
  reading = mine;
  mine.done = readAgain(rec, (at) => { mine.at = at; }).finally(() => { if (reading === mine) reading = null; });
  return mine.done;
}
/** Measured the way the saved journey will be, so the number doesn't change when it's finished; a moment at a time (services/pauses.ts). */
async function readAgain(rec: RecordingState, read: (at: number) => void): Promise<void> {
  const db = await getDb();
  const points = () => db.getAllAsync<{ lat: number; lon: number; t: number; acc: number | null; speed: number | null; seg: number }>(
    `SELECT lat, lon, t, acc, speed, seg FROM points WHERE journey_id = ? AND ${OWN} ORDER BY t`,
    rec.journeyId,
  );
  // a batch saved meanwhile would be lost, or counted twice: then they are read once more (a few times at most; the next refresh puts it right)
  let at = batch, rows = await points();
  for (let i = 0; i < 4 && (at % 2 || at !== batch); i++) { await new Promise((r) => setTimeout(r, 10)); at = batch; rows = await points(); }
  read(at);
  const over = () => store.get().recording?.journeyId !== rec.journeyId; // it ended meanwhile: not the next trip's distance
  if (over()) return;
  const before = store.get().live, walk = rec.activity === 'walk';
  busyAbout('reading the trip again', { things: rows.length });
  const r = await inSteps('reading the trip again', measureSoFar(rows, ownStart(rows, rec.startedAt, walk) ?? -Infinity, walk), over);
  if (!r || over()) return;
  const last = rows[rows.length - 1], now = store.get().live;
  // the last half minute is enough to know whether the car is moving, for an app opened in the middle of a drive
  const fastAt = last ? rows.filter((x) => last.t - x.t < 30_000).reduce(stepWatch, newWatch(now.fastAt)).fastAt : null;
  const live = { distance: r.distance, fixes: rows.length, lastFixAt: last?.t ?? null, speed: last?.speed ?? null, fastAt, track: r.track };
  // positions that came between its pauses, already counted on the screen: added to what was measured, never lost until the next time
  const more = now.fixes - before.fixes;
  store.set({ live: more > 0 && now.lastFixAt !== before.lastFixAt
    ? { ...live, distance: live.distance + (now.distance - before.distance), fixes: live.fixes + more, lastFixAt: now.lastFixAt, speed: now.speed, track: [...live.track, ...now.track.slice(before.track.length)] } : live });
}

/**
 * When the journey's own fixes begin, if that is before its recorded start. A phone's first answer is
 * often its last known place, measured long before Start was pressed: a few such fixes, with nothing
 * between them and the trip, are not the trip, nor is anything dated more than a day before it.
 */
async function firstOwnFix(journeyId: string, startedAt: number): Promise<number> {
  const db = await getDb();
  const early = await db.getAllAsync<{ t: number }>(`SELECT t FROM points WHERE journey_id = ? AND t < ? AND t >= ? AND ${OWN} ORDER BY t`, journeyId, startedAt, startedAt - 24 * 3600_000);
  if (!early.length) return startedAt;
  const next = (await db.getFirstAsync<{ t: number | null }>('SELECT MIN(t) AS t FROM points WHERE journey_id = ? AND t >= ?', journeyId, startedAt))?.t ?? Infinity;
  const old = early.length <= 5 && next - early[early.length - 1].t > 2 * 60_000;
  return old ? startedAt : early[0].t;
}

/**
 * A journey's start and end come from its own recorded fixes when they reach further: Android can
 * deliver a delayed batch timed before the journey row was made (15 km "in 0 min" on the Samsung).
 * Only ever widens to real measured fix times; points are never moved, added or dropped.
 */
/** The time a trip's own positions begin, when it was given an old place first (core/firstFix.ts); null: from the first. */
function ownStart(rows: (GpsPoint & { seg: number })[], startedAt: number, walk: boolean): number | null {
  const first = rows.filter((r) => r.seg === rows[0].seg).slice(0, 40);
  // measured well before Start was pressed, with nothing in between: firstOwnFix's rule
  const after = first.findIndex((r) => r.t >= startedAt);
  if (after > 0 && after <= 5 && first[after].t - first[after - 1].t > 2 * 60_000) return first[after].t;
  return ownFrom(first, walk);
}

/** Said once, when the trip is finished, and never earlier than a start already set (at the car, `beganAtCar`): trips already saved keep the start they have. */
async function noteOwnStart(journeyId: string, startedAt: number, walk: boolean) {
  const db = await getDb();
  const rows = await db.getAllAsync<GpsPoint & { seg: number }>('SELECT seg, t, lat, lon, acc, speed FROM points WHERE journey_id = ? ORDER BY t LIMIT 40', journeyId);
  const from = rows.length ? ownStart(rows, startedAt, walk) : null;
  if (from != null) await db.runAsync('UPDATE journeys SET own_from = MAX(COALESCE(own_from, 0), ?) WHERE id = ?', from, journeyId);
}

async function fitToFixes(journeyId: string, startOnly = false) {
  const db = await getDb();
  const b = await db.getFirstAsync<{ first: number | null; last: number | null; started: number }>('SELECT MIN(t) AS first, MAX(t) AS last, (SELECT started_at FROM journeys WHERE id = ?) AS started FROM points WHERE journey_id = ?', journeyId, journeyId);
  if (b?.first == null || b.last == null) return;
  b.first = await firstOwnFix(journeyId, b.started);
  await db.runAsync(
    'UPDATE journeys SET started_at = MIN(started_at, ?), ended_at = CASE WHEN ended_at IS NULL THEN NULL ELSE MAX(ended_at, ?) END WHERE id = ?',
    b.first, startOnly ? 0 : b.last, journeyId,
  );
}

/**
 * Saved journeys whose times don't cover their own recorded fixes (the 0-minute entries): their
 * times are widened to the fixes, once, with the original times kept so it can be undone.
 * Overlapping journeys are only counted for diagnostics, never merged or deleted.
 */
export async function repairJourneyTimes(): Promise<{ fixed: number; overlapping: number }> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ id: string; started_at: number; ended_at: number; first: number; last: number }>(
    `SELECT j.id, j.started_at, j.ended_at, MIN(p.t) AS first, MAX(p.t) AS last FROM journeys j JOIN points p ON p.journey_id = j.id AND p.t <= COALESCE(j.own_to, p.t)
     WHERE j.ended_at IS NOT NULL AND j.status NOT IN ('recording', 'paused') GROUP BY j.id
     HAVING MIN(p.t) < j.started_at - 60000 OR MAX(p.t) > j.ended_at + 60000`,
  );
  for (const r of rows) r.first = await firstOwnFix(r.id, r.started_at);
  const wrong = rows.filter((r) => r.first < r.started_at || r.last > r.ended_at + 60_000);
  if (wrong.length) {
    const backup = await kvGet<Record<string, { started_at: number; ended_at: number }>>('repair:journeyTimes', {});
    for (const r of wrong) {
      backup[r.id] ??= { started_at: r.started_at, ended_at: r.ended_at };
      await db.runAsync('UPDATE journeys SET started_at = ?, ended_at = ? WHERE id = ?', Math.min(r.started_at, r.first), Math.max(r.ended_at, r.last), r.id);
    }
    await kvSet('repair:journeyTimes', backup);
  }
  const ov = await db.getFirstAsync<{ n: number }>(
    `SELECT COUNT(*) AS n FROM journeys a JOIN journeys b ON a.id < b.id AND a.user_id = b.user_id
     WHERE a.ended_at IS NOT NULL AND b.ended_at IS NOT NULL AND a.started_at < b.ended_at - 60000 AND b.started_at < a.ended_at - 60000`,
  );
  return { fixed: wrong.length, overlapping: ov?.n ?? 0 };
}

/** Undo repairJourneyTimes (the original times were kept). */
export async function undoJourneyTimeRepair(): Promise<number> {
  const backup = await kvGet<Record<string, { started_at: number; ended_at: number }>>('repair:journeyTimes', {});
  const db = await getDb();
  for (const [id, b] of Object.entries(backup)) await db.runAsync('UPDATE journeys SET started_at = ?, ended_at = ? WHERE id = ?', b.started_at, b.ended_at, id);
  await kvSet('repair:journeyTimes', {});
  return Object.keys(backup).length;
}

async function logStart(kind: 'manual' | 'manual-walk' | 'manual-promoted') {
  await require('./autoTrack').logAuto(kind).catch(() => {});
}
