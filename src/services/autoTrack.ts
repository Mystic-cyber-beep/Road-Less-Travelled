import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { detectIdle, detectStep, DetectFix, newDetectState, nextLocalHour, zoneRadius } from '../core/driveDetect';
import { kvGet, kvSet } from '../data/db';
import { AutoTrackState, store } from '../state/store';
import { currentRec, discardJourney, finishJourney, permissionStatus, setRec, startAutoCheck, startUpdates } from './tracking';

/**
 * Automatic journey recording (optional, off by default).
 *
 * Battery-friendly by design: while you're not driving, no GPS runs at all. The phone's own
 * low-power location system watches a small zone around where you last stopped (a geofence,
 * using cell towers and Wi-Fi). Leaving it wakes the app, which records for a few minutes to see
 * whether you're driving: if so it becomes a journey, if not it is deleted. A journey ends once
 * you've been parked for 5 minutes, and a new zone is set where you stopped.
 *
 * Works the same way on Android and iPhone (both wake the app for a geofence, even when it was
 * closed). Everything is recorded on the phone first, so it works without reception; roads are
 * coloured and backed up when the phone is next online.
 */
export const ZONE_TASK = 'rlt-auto-zone';
const ZONE_ID = 'rlt-stopping-place';
const KEY = 'autoTrack';
const MISSES_KEY = 'autoMisses';

TaskManager.defineTask<{ eventType: Location.GeofencingEventType; region: Location.LocationRegion }>(ZONE_TASK, async ({ data, error }) => {
  if (error || !data) return;
  if (data.eventType !== Location.GeofencingEventType.Exit) return;
  await onLeftZone().catch(() => {});
});

export async function loadAutoTrack(): Promise<AutoTrackState> {
  const s = await kvGet<AutoTrackState>(KEY, { enabled: false, pausedUntil: null });
  store.set({ autoTrack: s });
  return s;
}

async function saveAutoTrack(s: AutoTrackState) {
  store.set({ autoTrack: s });
  await kvSet(KEY, s);
  require('./widgets').updateWidgetsSoon();
}

export function autoTrackLabel(s: AutoTrackState, now = Date.now()): string {
  if (!s.enabled) return 'Automatic recording off';
  if (s.pausedUntil && s.pausedUntil > now) {
    const d = new Date(s.pausedUntil);
    const sameDay = d.toDateString() === new Date(now).toDateString();
    const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return `Automatic recording paused until ${sameDay ? time : `tomorrow ${time}`}`;
  }
  return 'Automatic recording on';
}

export function isAutoActive(s = store.get().autoTrack, now = Date.now()) {
  return s.enabled && !(s.pausedUntil && s.pausedUntil > now);
}

/** Turn automatic recording on. Needs "Allow all the time" location. */
export async function enableAutoTrack(): Promise<{ ok: boolean; reason?: string }> {
  const { requestTrackingPermissions } = require('./tracking');
  let perms = await permissionStatus();
  if (!perms.foreground || !perms.background) perms = await requestTrackingPermissions();
  if (!perms.foreground || !perms.background)
    return {
      ok: false,
      reason:
        Platform.OS === 'ios'
          ? 'Automatic recording needs location set to "Always". Open Settings → Road Less Travelled → Location → Always.'
          : 'Automatic recording needs location set to "Allow all the time". Open Settings → Apps → Road Less Travelled → Permissions → Location.',
    };
  if (!perms.servicesEnabled) return { ok: false, reason: 'Turn on Location in your phone settings first.' };
  await saveAutoTrack({ enabled: true, pausedUntil: null });
  // the "Are you driving?" fallback is only needed on Android
  if (Platform.OS === 'android') await prepareDriveNotifications().catch(() => {});
  if (!(await currentRec())) await armHere();
  return { ok: true };
}

/** Off: the zone is removed, so nothing at all happens in the background. */
export async function disableAutoTrack() {
  await saveAutoTrack({ enabled: false, pausedUntil: null });
  await stopZone();
  const rec = await currentRec();
  if (rec?.auto?.phase === 'checking') await discardJourney();
}

/**
 * Privacy pause. Nothing is recorded until `until`; a check or automatic journey in progress is
 * deleted. (The phone keeps the zone so automatic recording can resume by itself afterwards,
 * but leaving it records nothing while paused.)
 */
export async function pauseAutoTrack(until: 'hour' | 'tomorrow' | number) {
  const now = Date.now();
  const t = until === 'hour' ? now + 3600_000 : until === 'tomorrow' ? nextLocalHour(now, 6) : until;
  await saveAutoTrack({ enabled: true, pausedUntil: t });
  const rec = await currentRec();
  if (rec?.auto) await discardJourney();
}

export async function resumeAutoTrack() {
  await saveAutoTrack({ enabled: true, pausedUntil: null });
  if (!(await currentRec())) await armHere();
}

/** On app start: keep the zone in place if automatic recording is on. */
export async function ensureAutoTrack() {
  const s = await loadAutoTrack();
  if (!s.enabled) return;
  if (await currentRec()) return;
  const running = await Location.hasStartedGeofencingAsync(ZONE_TASK).catch(() => false);
  if (!running) await armHere();
}

async function onLeftZone() {
  const s = await loadAutoTrack();
  if (!s.enabled) return stopZone();
  if (await currentRec()) return; // already recording; a new zone is set when it ends
  if (s.pausedUntil) {
    if (s.pausedUntil > Date.now()) return armHere(); // paused: just move the zone along
    await saveAutoTrack({ enabled: true, pausedUntil: null });
  }
  const started = await startAutoCheck(newDetectState(Date.now()), store.get().settings.defaultRole);
  if (!started) {
    // Android may not allow recording to start from the background: offer a one-tap start
    await notifyPossibleDrive().catch(() => {});
    await armHere();
  }
}

/** Called by the recording task with new fixes for an automatic check or journey. */
export async function onAutoFixes(locations: Location.LocationObject[]) {
  const rec = await currentRec();
  if (!rec?.auto) return;
  const fixes: DetectFix[] = locations.map((l) => ({
    t: l.timestamp, lat: l.coords.latitude, lon: l.coords.longitude, speed: l.coords.speed ?? null, acc: l.coords.accuracy ?? null,
  }));
  const { state, decision } = detectStep(rec.auto, fixes);
  await act(decision, { ...rec, auto: state });
}

/** On app start / when opened: did the check or journey run out while nothing arrived? */
export async function checkAutoIdle(): Promise<boolean> {
  const rec = await currentRec();
  if (!rec?.auto || rec.state === 'paused') return false;
  const d = detectIdle(rec.auto, Date.now());
  if (d === 'none') return false;
  await act(d, rec);
  return true;
}

async function act(decision: ReturnType<typeof detectIdle>, rec: NonNullable<Awaited<ReturnType<typeof currentRec>>>) {
  if (decision === 'none') {
    await setRec(rec);
    return;
  }
  if (decision === 'confirm') {
    await kvSet(MISSES_KEY, []);
    await setRec(rec);
    await startUpdates(rec.role, 'auto').catch(() => {}); // update the notification
    return;
  }
  if (decision === 'abandon') {
    // not a drive: forget everything about it
    const misses = await kvGet<number[]>(MISSES_KEY, []);
    await kvSet(MISSES_KEY, [...misses.filter((t) => Date.now() - t < 3600_000), Date.now()]);
    await setRec(rec);
    await discardJourney(); // sets the next zone
    return;
  }
  // 'end': save the journey; roads are coloured now if online, otherwise when back online
  await setRec(rec);
  const id = await finishJourney(); // sets the next zone
  if (id) {
    const { processJourney } = require('./processing');
    processJourney(id, { quiet: true })
      .then(() => require('./sync').requestBackup?.())
      .catch(() => {});
  }
}

/** After any journey ends (automatic or not): watch for the next drive from here. */
export async function afterRecording() {
  const s = store.get().autoTrack;
  if (!s.enabled) return;
  await armHere();
}

async function armHere() {
  const pos =
    (await Location.getLastKnownPositionAsync({ maxAge: 3 * 60_000, requiredAccuracy: 300 }).catch(() => null)) ??
    (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null));
  if (!pos) return;
  const misses = await kvGet<number[]>(MISSES_KEY, []);
  await Location.startGeofencingAsync(ZONE_TASK, [
    {
      identifier: ZONE_ID,
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude,
      radius: zoneRadius(misses, Date.now()),
      notifyOnEnter: false,
      notifyOnExit: true,
    },
  ]);
}

async function stopZone() {
  if (await Location.hasStartedGeofencingAsync(ZONE_TASK).catch(() => false)) await Location.stopGeofencingAsync(ZONE_TASK).catch(() => {});
}

// ─────────────────────────────── one-tap fallback notification
const CHANNEL = 'drives';

async function prepareDriveNotifications() {
  const N = require('expo-notifications');
  if (Platform.OS === 'android') {
    await N.setNotificationChannelAsync(CHANNEL, { name: 'Drive detected', importance: N.AndroidImportance.HIGH });
  }
  await N.requestPermissionsAsync().catch(() => {});
}

async function notifyPossibleDrive() {
  const N = require('expo-notifications');
  await N.scheduleNotificationAsync({
    content: {
      title: 'Are you driving?',
      body: 'Tap to record this journey with Road Less Travelled.',
      data: { url: 'roadlesstravelled://track?action=start' },
    },
    trigger: Platform.OS === 'android' ? { channelId: CHANNEL } : null,
  });
}
