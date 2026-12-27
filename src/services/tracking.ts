import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Linking, PermissionsAndroid, Platform } from 'react-native';
import { getDb, kvGet, kvSet, uuid, inTransaction } from '../data/db';
import { GpsPoint, drivenDistance, drivenPoints } from '../core/matcher';
import { walkDistance, walkPoints } from '../core/walk';
import { RecordingState, store } from '../state/store';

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
  cachedRec = r;
  await kvSet(REC_KEY, r);
  store.set({ recording: r });
  require('./widgets').updateWidgetsSoon();
}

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
  fixQueue = run.catch(() => {});
  return run;
});

/**
 * Start, finish, discard, pause and resume never overlap either: each sees the state the one
 * before it left, so a journey is started once, saved once, and nothing is written to the wrong one.
 */
let transitionQueue: Promise<unknown> = Promise.resolve();
function transition<T>(fn: () => Promise<T>): Promise<T> {
  const run = transitionQueue.then(fn);
  transitionQueue = run.catch(() => {});
  return run;
}

async function writeFixes(journeyId: string, seg: number, locations: Location.LocationObject[]) {
  const db = await getDb();
  await inTransaction(async () => {
    for (const l of locations) {
      await db.runAsync(
        'INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed, heading) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        journeyId, seg, l.timestamp, l.coords.latitude, l.coords.longitude,
        l.coords.accuracy ?? null, l.coords.speed ?? null, l.coords.heading ?? null,
      );
    }
  });
}

async function handleFixes(locations: Location.LocationObject[]) {
  // a background-only process (after a restart or an update) hasn't loaded the settings yet
  // a background-only process (after a restart or an update) hasn't loaded the settings yet
  await require('./backgroundState').ensureStoredState().catch(() => {});
  const rec = await currentRec();
  if (!rec) {
    // Android: the quiet watcher, waiting for the next drive or walk
    await require('./autoTrack').onWatchFixes(locations).catch(() => {});
    return;
  }
  if (rec.state !== 'recording') return;
  await writeFixes(rec.journeyId, rec.seg, locations);
  liveListeners.forEach((fn) => fn(locations));
  // automatic journeys: is it a drive, still a drive, or over?
  if (rec.auto) await require('./autoTrack').onAutoFixes(locations).catch((e: any) => { if (process.env.RLT_DEBUG) console.warn(e); });
  else require('./widgets').updateWidgetsSoon();
}

export type PermissionStatus = {
  foreground: boolean;
  background: boolean;
  notifications: boolean;
  servicesEnabled: boolean;
};

export async function permissionStatus(): Promise<PermissionStatus> {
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
export async function requestTrackingPermissions(): Promise<PermissionStatus> {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.granted) {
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

/**
 * `checking`: woken automatically, finding out whether this is a drive.
 * `auto`: an automatically detected drive. Both need fixes even when standing still, so the
 * end of the drive can be noticed (a manual journey only needs fixes when moving).
 */
export async function startUpdates(role: 'driver' | 'passenger', mode: 'manual' | 'checking' | 'auto' | 'walk' | 'watch' = 'manual') {
  if (mode === 'watch') {
    // Android, automatic recording on and nothing recording: low-power location (Wi-Fi and mobile
    // network, not GPS), only when the phone has moved. Keeping this one service running is what
    // lets recording start by itself: Android won't let an app start one from the background.
    const { title, body } = require('./autoTrack').watchNotice();
    await Location.startLocationUpdatesAsync(LOCATION_TASK, {
      // the emulator test build only simulates GPS, so it watches with GPS (phones never do)
      accuracy: process.env.EXPO_PUBLIC_SAMPLE_DATA === '1' ? Location.Accuracy.High : Location.Accuracy.Balanced,
      timeInterval: 60_000,
      distanceInterval: 75,
      pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: false,
      foregroundService: { notificationTitle: title, notificationBody: body, notificationColor: '#2F6B4F', killServiceOnDestroy: false },
    });
    return;
  }
  if (mode === 'walk') {
    await Location.startLocationUpdatesAsync(LOCATION_TASK, {
      accuracy: Location.Accuracy.BestForNavigation,
      timeInterval: 3000,
      distanceInterval: 4,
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
    distanceInterval: mode === 'manual' ? 8 : 0,
    pausesUpdatesAutomatically: false,
    activityType: Location.LocationActivityType.AutomotiveNavigation,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: title,
      notificationBody: body,
      notificationColor: '#2F6B4F',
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
 * starts when they do, not when the check was noticed.
 */
export function startAutoCheck(auto: RecordingState['auto'], role: 'driver' | 'passenger', seed: Location.LocationObject[] = []): Promise<AutoStart> {
  return transition(async () => {
    // already recording (or a check already started by an earlier batch): not a failure
    if (await currentRec()) return 'busy';
    lastStartError = null;
    const db = await getDb();
    const id = uuid();
    const now = Date.now();
    const pts = seed.filter((l) => l.timestamp <= now).sort((a, b) => a.timestamp - b.timestamp);
    const startedAt = pts.length ? Math.min(now, pts[0].timestamp) : now;
    await db.runAsync(
      'INSERT INTO journeys (id, user_id, started_at, status, role, updated_at, purpose) VALUES (?, ?, ?, ?, ?, ?, ?)',
      id, store.get().me.id, startedAt, 'recording', role, now, store.get().purposePrefs.defaultPurpose ?? null,
    );
    await setRec({ journeyId: id, state: 'recording', seg: 0, startedAt, role, auto });
    store.set({ live: { distance: 0, fixes: 0, lastFixAt: null, speed: null, track: [] } });
    try {
      await startUpdates(role, 'checking');
      if (pts.length) await writeFixes(id, 0, pts);
      require('./autoTrack').dismissDrivePrompt().catch(() => {});
      return 'started';
    } catch (e: any) {
      lastStartError = errorKind(e);
      // Android can refuse to start recording from the background; the caller falls back to
      // a notification the person can tap
      await setRec(null);
      await db.runAsync('DELETE FROM points WHERE journey_id = ?', id);
      await db.runAsync('DELETE FROM journeys WHERE id = ?', id);
      return 'failed';
    }
  });
}

export function startJourney(role: 'driver' | 'passenger', activity: 'drive' | 'walk' = 'drive'): Promise<{ ok: boolean; reason?: string }> {
  return transition(() => startJourneyNow(role, activity));
}

async function startJourneyNow(role: 'driver' | 'passenger', activity: 'drive' | 'walk' = 'drive'): Promise<{ ok: boolean; reason?: string }> {
  const running = await currentRec();
  if (running) {
    if (running.auto && activity === 'walk') {
      // not a drive after all: the automatic check is dropped and the walk starts fresh
      await discardNow();
      return startJourneyNow(role, 'walk');
    }
    if (running.auto) {
      // pressed Record while a check was pending: the same journey carries on, with what it has
      // already measured (never a second journey alongside it)
      await setRec({ ...running, auto: undefined, role });
      await startUpdates(role, 'manual').catch(() => {});
      await logStart('manual-promoted');
    }
    return { ok: true };
  }
  let perms = await permissionStatus();
  if (!perms.foreground || !perms.background) perms = await requestTrackingPermissions();
  if (!perms.foreground) return { ok: false, reason: `Location permission is needed to record ${activity === 'walk' ? 'walks' : 'drives'}.` };
  if (!perms.servicesEnabled) return { ok: false, reason: 'Turn on Location in your phone settings first.' };
  if (!perms.background)
    return {
      ok: false,
      reason: Platform.OS === 'ios'
        ? 'Please set location to "Always" (Settings → Road Less Travelled → Location) so recording continues with the screen off or while Google Maps is open.'
        : 'Please choose "Allow all the time" for location so recording continues with the screen off or while Google Maps is open.',
    };
  const db = await getDb();
  const id = uuid();
  const now = Date.now();
  const me = store.get().me;
  await db.runAsync(
    'INSERT INTO journeys (id, user_id, started_at, status, role, updated_at, purpose, activity) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    id, me.id, now, 'recording', role, now, store.get().purposePrefs.defaultPurpose ?? null, activity,
  );
  await setRec({ journeyId: id, state: 'recording', seg: 0, startedAt: now, role, ...(activity === 'walk' ? { activity } : {}) });
  store.set({ live: { distance: 0, fixes: 0, lastFixAt: null, speed: null, track: [] } });
  try {
    await startUpdates(role, activity === 'walk' ? 'walk' : 'manual');
    require('./autoTrack').dismissDrivePrompt().catch(() => {});
    if (activity === 'walk') await require('./steps').beginStepCount(id).catch(() => {});
    await logStart(activity === 'walk' ? 'manual-walk' : 'manual');
  } catch (e: any) {
    await setRec(null);
    await db.runAsync('DELETE FROM journeys WHERE id = ?', id);
    return { ok: false, reason: e?.message ?? 'Could not start location updates.' };
  }
  return { ok: true };
}

export const pauseJourney = () => transition(pauseNow);
async function pauseNow() {
  const rec = await currentRec();
  if (!rec || rec.state !== 'recording') return;
  await setRec({ ...rec, state: 'paused', pausedAt: Date.now() });
  await releaseUpdates();
  const db = await getDb();
  await db.runAsync("UPDATE journeys SET status = 'paused', updated_at = ? WHERE id = ?", Date.now(), rec.journeyId);
}

export const resumeJourney = () => transition(resumeNow);
async function resumeNow() {
  const rec = await currentRec();
  if (!rec || rec.state !== 'paused') return;
  // an automatic journey's stop timer starts again from now
  const now = Date.now();
  const auto = rec.auto ? { ...rec.auto, lastMovingAt: now, lastFixAt: now } : undefined;
  const { pausedAt: _resumed, ...rest } = rec;
  await setRec({ ...rest, state: 'recording', seg: rec.seg + 1, auto });
  // a check that was paused is still a check (its notification and accuracy stay as they were)
  await startUpdates(rec.role, rec.activity === 'walk' ? 'walk' : rec.auto ? (rec.auto.phase === 'checking' ? 'checking' : 'auto') : 'manual');
  const db = await getDb();
  await db.runAsync("UPDATE journeys SET status = 'recording', updated_at = ? WHERE id = ?", Date.now(), rec.journeyId);
}

/**
 * Recording is over (or paused): go back to quietly watching if automatic recording needs it
 * (Android), otherwise stop location altogether. Switching, rather than stopping and starting
 * again, is what Android allows from the background.
 */
async function releaseUpdates() {
  try {
    if (require('./autoTrack').wantsWatcher()) {
      try {
        await startUpdates('driver', 'watch');
        return;
      } catch {}
    }
    if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) await Location.stopLocationUpdatesAsync(LOCATION_TASK);
  } catch {}
}

/** Stops recording; returns the journey id to process. */
export const finishJourney = (): Promise<string | null> => transition(finishNow);
async function finishNow(): Promise<string | null> {
  const rec = await currentRec();
  if (!rec) return null;
  await releaseUpdates();
  const db = await getDb();
  // an automatic journey ends when movement stopped, not minutes later when we noticed
  const settled = rec.auto?.phase === 'driving' || rec.auto?.phase === 'walking';
  // finished while paused (perhaps much later): it ended when it was paused
  const ended = settled ? Math.max(rec.startedAt, rec.auto!.lastMovingAt + 30_000) : rec.state === 'paused' && rec.pausedAt ? Math.max(rec.startedAt, rec.pausedAt) : Date.now();
  await db.runAsync("UPDATE journeys SET status = 'processing', ended_at = ?, updated_at = ? WHERE id = ?", ended, Date.now(), rec.journeyId);
  if (settled) await db.runAsync('DELETE FROM points WHERE journey_id = ? AND t > ?', rec.journeyId, ended);
  await fitToFixes(rec.journeyId);
  if (rec.activity === 'walk') {
    const steps = await require('./steps').endStepCount(rec.journeyId, rec.startedAt, ended).catch(() => null);
    if (steps != null) await db.runAsync('UPDATE journeys SET steps = ? WHERE id = ?', steps, rec.journeyId);
  }
  await setRec(null);
  require('./autoTrack').afterRecording().catch(() => {});
  return rec.journeyId;
}

/** Discard the journey in progress entirely. */
export const discardJourney = () => transition(discardNow);
async function discardNow() {
  const rec = await currentRec();
  if (!rec) return;
  await releaseUpdates();
  const db = await getDb();
  await db.runAsync('DELETE FROM points WHERE journey_id = ?', rec.journeyId);
  await db.runAsync('DELETE FROM journeys WHERE id = ?', rec.journeyId);
  // a discarded walk must not leave the step counter running
  if (rec.activity === 'walk') await require('./steps').endStepCount(rec.journeyId, rec.startedAt, Date.now()).catch(() => null);
  await setRec(null);
  require('./autoTrack').afterRecording().catch(() => {});
}

/**
 * Journeys left saying "Recording now" that aren't the one being recorded (the app was stopped
 * part-way, e.g. by a phone restart): saved as they are if they have any points, so nothing
 * recorded is lost, and removed if they are empty. Returns how many were saved and removed.
 */
export async function repairStrandedJourneys(): Promise<{ saved: number; removed: number }> {
  const rec = await currentRec();
  const db = await getDb();
  const list = await db.getAllAsync<{ id: string; started_at: number; last: number | null }>(
    "SELECT j.id, j.started_at, (SELECT MAX(t) FROM points p WHERE p.journey_id = j.id) AS last FROM journeys j WHERE j.status IN ('recording', 'paused')",
  );
  let saved = 0;
  let removed = 0;
  for (const j of list) {
    if (j.id === rec?.journeyId) continue;
    if (j.last != null) {
      await db.runAsync("UPDATE journeys SET status = 'processing', ended_at = ?, updated_at = ? WHERE id = ?", Math.max(j.last, j.started_at), Date.now(), j.id);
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
  const rec = await currentRec();
  store.set({ recording: rec });
  if (!rec) {
    if (require('./autoTrack').wantsWatcher()) return; // ensureAutoTrack starts it
    if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK).catch(() => false)) await Location.stopLocationUpdatesAsync(LOCATION_TASK);
    return;
  }
  await refreshLive();
  // an automatic check or journey may have run out while nothing was arriving
  if (rec.auto && (await require('./autoTrack').checkAutoIdle())) return;
  if (rec.state === 'recording' && !(await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK).catch(() => false))) {
    try {
      await startUpdates(rec.role, rec.activity === 'walk' ? 'walk' : rec.auto ? (rec.auto.phase === 'checking' ? 'checking' : 'auto') : 'manual');
    } catch {}
  }
}

/** Recompute the live stats panel from the DB (cheap; called on fixes / app focus). */
export async function refreshLive() {
  const rec = store.get().recording;
  if (!rec) return;
  const db = await getDb();
  const rows = await db.getAllAsync<{ lat: number; lon: number; t: number; acc: number | null; speed: number | null; seg: number }>(
    'SELECT lat, lon, t, acc, speed, seg FROM points WHERE journey_id = ? ORDER BY t',
    rec.journeyId,
  );
  // measured the way the saved journey will be, so the number doesn't change when it's finished
  const segs = new Map<number, GpsPoint[]>();
  for (const r of rows) {
    const l = segs.get(r.seg) ?? [];
    if (!l.length) segs.set(r.seg, l);
    l.push({ lon: r.lon, lat: r.lat, t: r.t, acc: r.acc, speed: r.speed, heading: null });
  }
  let d = 0;
  const track: [number, number][] = [];
  for (const pts of segs.values()) {
    const fixes = pts.map((p) => ({ ...p, acc: p.acc ?? null }));
    d += rec.activity === 'walk' ? walkDistance(fixes) : drivenDistance(pts);
    for (const p of rec.activity === 'walk' ? walkPoints(fixes) : drivenPoints(pts)) track.push([p.lon, p.lat]);
  }
  const last = rows[rows.length - 1];
  store.set({ live: { distance: d, fixes: rows.length, lastFixAt: last?.t ?? null, speed: last?.speed ?? null, track } });
}

/**
 * A journey's start and end come from its own recorded fixes when they reach further: Android can
 * deliver a delayed batch timed before the journey row was made (15 km "in 0 min" on the Samsung).
 * Only ever widens to real measured fix times; points are never moved, added or dropped.
 */
async function fitToFixes(journeyId: string) {
  const db = await getDb();
  const b = await db.getFirstAsync<{ first: number | null; last: number | null }>('SELECT MIN(t) AS first, MAX(t) AS last FROM points WHERE journey_id = ?', journeyId);
  if (b?.first == null || b.last == null) return;
  await db.runAsync(
    'UPDATE journeys SET started_at = MIN(started_at, ?), ended_at = CASE WHEN ended_at IS NULL THEN NULL ELSE MAX(ended_at, ?) END WHERE id = ?',
    b.first, b.last, journeyId,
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
    `SELECT j.id, j.started_at, j.ended_at, MIN(p.t) AS first, MAX(p.t) AS last FROM journeys j JOIN points p ON p.journey_id = j.id
     WHERE j.ended_at IS NOT NULL AND j.status NOT IN ('recording', 'paused') GROUP BY j.id
     HAVING MIN(p.t) < j.started_at - 60000 OR MAX(p.t) > j.ended_at + 60000`,
  );
  if (rows.length) {
    const backup = await kvGet<Record<string, { started_at: number; ended_at: number }>>('repair:journeyTimes', {});
    for (const r of rows) {
      backup[r.id] ??= { started_at: r.started_at, ended_at: r.ended_at };
      await db.runAsync('UPDATE journeys SET started_at = ?, ended_at = ? WHERE id = ?', Math.min(r.started_at, r.first), Math.max(r.ended_at, r.last), r.id);
    }
    await kvSet('repair:journeyTimes', backup);
  }
  const ov = await db.getFirstAsync<{ n: number }>(
    `SELECT COUNT(*) AS n FROM journeys a JOIN journeys b ON a.id < b.id AND a.user_id = b.user_id
     WHERE a.ended_at IS NOT NULL AND b.ended_at IS NOT NULL AND a.started_at < b.ended_at - 60000 AND b.started_at < a.ended_at - 60000`,
  );
  return { fixed: rows.length, overlapping: ov?.n ?? 0 };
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
