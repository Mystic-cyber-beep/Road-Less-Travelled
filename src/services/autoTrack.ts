import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { detectIdle, detectStep, DetectFix, newDetectState, nextLocalHour, walkWorthKeeping, zoneRadius } from '../core/driveDetect';
import { haversine } from '../core/geo';
import { getDb } from '../data/db';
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

/** Watching in the background: for drives, walks or both (each is its own opt-in). */
export const watchingOn = (s: AutoTrackState) => s.enabled || !!s.walks;
const what = (s: AutoTrackState) => (s.enabled && s.walks ? 'drives and walks' : s.walks ? 'walks' : 'drives');

export function autoTrackLabel(s: AutoTrackState, now = Date.now()): string {
  if (!watchingOn(s)) return 'Automatic recording off';
  if (s.pausedUntil && s.pausedUntil > now) {
    const d = new Date(s.pausedUntil);
    const sameDay = d.toDateString() === new Date(now).toDateString();
    const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return `Automatic recording paused until ${sameDay ? time : `tomorrow ${time}`}`;
  }
  return s.walks ? `Recording ${what(s)} automatically` : 'Automatic recording on';
}

export function isAutoActive(s = store.get().autoTrack, now = Date.now()) {
  return watchingOn(s) && !(s.pausedUntil && s.pausedUntil > now);
}

/** Turn automatic recording on. Needs "Allow all the time" location. */
export async function enableAutoTrack(which: 'drives' | 'walks' = 'drives'): Promise<{ ok: boolean; reason?: string }> {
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
  const cur = store.get().autoTrack;
  await saveAutoTrack(which === 'walks' ? { ...cur, walks: true } : { ...cur, enabled: true, pausedUntil: cur.walks ? cur.pausedUntil : null });
  // the "Are you driving?" fallback is only needed on Android
  if (Platform.OS === 'android') await prepareDriveNotifications().catch(() => {});
  if (!(await currentRec())) await armHere();
  return { ok: true };
}

/** Off: the zone is removed, so nothing at all happens in the background. */
export async function disableAutoTrack(which: 'drives' | 'walks' = 'drives') {
  const cur = store.get().autoTrack;
  const next = which === 'walks' ? { ...cur, walks: false } : { ...cur, enabled: false };
  await saveAutoTrack(watchingOn(next) ? next : { enabled: false, pausedUntil: null, walks: false });
  if (!watchingOn(next)) await stopZone();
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
  await saveAutoTrack({ ...store.get().autoTrack, pausedUntil: t });
  const rec = await currentRec();
  if (rec?.auto) await discardJourney();
}

export async function resumeAutoTrack() {
  await saveAutoTrack({ ...store.get().autoTrack, pausedUntil: null });
  if (!(await currentRec())) await armHere();
}

/** On app start: keep the zone in place if automatic recording is on. */
export async function ensureAutoTrack() {
  const s = await loadAutoTrack();
  if (!watchingOn(s)) return;
  if (await currentRec()) return;
  const running = await Location.hasStartedGeofencingAsync(ZONE_TASK).catch(() => false);
  if (!running) await armHere();
}

async function onLeftZone() {
  const s = await loadAutoTrack();
  if (!watchingOn(s)) return stopZone();
  if (await currentRec()) return; // already recording; a new zone is set when it ends
  if (s.pausedUntil) {
    if (s.pausedUntil > Date.now()) { await logAuto('paused'); return armHere(); } // paused: just move the zone along
    await saveAutoTrack({ ...s, pausedUntil: null });
  }
  const started = await startAutoCheck(newDetectState(Date.now()), store.get().settings.defaultRole);
  if (started) await logAuto('checking');
  else {
    // Android may not allow recording to start from the background: offer a one-tap start
    await logAuto('blocked');
    await notifyPossibleDrive().catch(() => {});
    await armHere();
  }
}

// ─────────────────────────────── what automatic recording did recently (on this phone only)
export type AutoEvent = 'watching' | 'no-position' | 'checking' | 'paused' | 'blocked' | 'drive' | 'not-drive' | 'saved' | 'walk' | 'walk-short' | 'walk-saved';
const LOG_KEY = 'auto:log';
export async function logAuto(e: AutoEvent) {
  const log = await kvGet<{ t: number; e: AutoEvent }[]>(LOG_KEY, []);
  // "watching" repeats after every trip: keep the latest only
  const next = [...log.filter((x) => !(e === 'watching' && x.e === 'watching')), { t: Date.now(), e }].slice(-25);
  await kvSet(LOG_KEY, next).catch(() => {});
}
export const autoLog = () => kvGet<{ t: number; e: AutoEvent }[]>(LOG_KEY, []);
export const AUTO_EVENT_TEXT: Record<AutoEvent, string> = {
  watching: 'Watching for your next drive from where you stopped',
  'no-position': 'Couldn’t get a location to watch from, so the next drive may be missed. Open the app once to fix it',
  checking: 'You left: checking whether it’s a drive',
  paused: 'You left while paused: nothing recorded',
  blocked: 'Android didn’t allow recording to start in the background: “Are you driving?” notification sent',
  drive: 'Driving confirmed: recording',
  'not-drive': 'Not a drive (walking or slow): deleted, nothing saved',
  saved: 'Drive saved after parking',
  walk: 'A walk: recording it as a walk',
  'walk-short': 'Walk too short to keep (under 10 minutes or 500 m): deleted',
  'walk-saved': 'Walk saved',
};

/** Called by the recording task with new fixes for an automatic check or journey. */
export async function onAutoFixes(locations: Location.LocationObject[]) {
  const rec = await currentRec();
  if (!rec?.auto) return;
  const fixes: DetectFix[] = locations.map((l) => ({
    t: l.timestamp, lat: l.coords.latitude, lon: l.coords.longitude, speed: l.coords.speed ?? null, acc: l.coords.accuracy ?? null,
  }));
  const at = store.get().autoTrack;
  const { state, decision } = detectStep(rec.auto, fixes, undefined, { drives: !!at.enabled, walks: !!at.walks });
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
    await logAuto('drive');
    await kvSet(MISSES_KEY, []);
    await setRec(rec);
    await startUpdates(rec.role, 'auto').catch(() => {}); // update the notification
    return;
  }
  if (decision === 'walk') {
    // a real walk: keep recording it as a walk (never colours roads, never counts as driving)
    await logAuto('walk');
    const db = await getDb();
    await db.runAsync("UPDATE journeys SET activity = 'walk' WHERE id = ?", rec.journeyId);
    await setRec({ ...rec, activity: 'walk' });
    await startUpdates(rec.role, 'walk').catch(() => {});
    await require('./steps').beginStepCount(rec.journeyId).catch(() => {}); // only if step counting is on
    return;
  }
  if (decision === 'abandon') {
    // not a drive: forget everything about it
    const misses = await kvGet<number[]>(MISSES_KEY, []);
    await kvSet(MISSES_KEY, [...misses.filter((t) => Date.now() - t < 3600_000), Date.now()]);
    await logAuto('not-drive');
    await setRec(rec);
    await discardJourney(); // sets the next zone
    return;
  }
  // 'end': save the journey; roads are coloured now if online, otherwise when back online
  await setRec(rec);
  if (rec.auto?.phase === 'walking') {
    // a stroll to the letterbox isn't worth a journal entry
    const db = await getDb();
    const pts = await db.getAllAsync<{ lat: number; lon: number }>('SELECT lat, lon FROM points WHERE journey_id = ? AND t <= ? ORDER BY t', rec.journeyId, rec.auto.lastMovingAt + 30_000);
    let m = 0;
    for (let i = 1; i < pts.length; i++) m += haversine([pts[i - 1].lon, pts[i - 1].lat], [pts[i].lon, pts[i].lat]);
    if (!walkWorthKeeping(rec.auto.lastMovingAt - Math.min(rec.startedAt, rec.auto.originAt), m)) {
      await logAuto('walk-short');
      await discardJourney();
      return;
    }
  }
  const id = await finishJourney(); // sets the next zone
  if (id) {
    await logAuto(rec.auto?.phase === 'walking' ? 'walk-saved' : 'saved');
    const { processJourney } = require('./processing');
    processJourney(id, { quiet: true })
      .then(() => require('./sync').requestBackup?.())
      .catch(() => {});
  }
}

/** After any journey ends (automatic or not): watch for the next drive from here. */
export async function afterRecording() {
  const s = store.get().autoTrack;
  if (!watchingOn(s)) return;
  await armHere();
}

async function armHere() {
  const pos =
    (await Location.getLastKnownPositionAsync({ maxAge: 3 * 60_000, requiredAccuracy: 300 }).catch(() => null)) ??
    (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null));
  if (!pos) { await logAuto('no-position'); return; }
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
  await logAuto('watching');
}

/** Is everything in place for the next drive to be recorded by itself? */
export async function autoReadiness(): Promise<{ key: string; ok: boolean | null; text: string; fix?: 'permissions' | 'settings' | 'battery' | 'resume' | 'arm' }[]> {
  const s = store.get().autoTrack;
  const p = await permissionStatus();
  const watching = await Location.hasStartedGeofencingAsync(ZONE_TASK).catch(() => false);
  const rec = await currentRec();
  const precise = Platform.OS === 'android'
    ? ((await Location.getForegroundPermissionsAsync().catch(() => null)) as any)?.android?.accuracy !== 'coarse'
    : ((await Location.getForegroundPermissionsAsync().catch(() => null)) as any)?.ios?.accuracy !== 'reduced';
  return [
    { key: 'on', ok: watchingOn(s), text: watchingOn(s) ? `Automatic recording is on (${what(s)})` : 'Automatic recording is off' },
    ...(watchingOn(s) ? [{ key: 'pause', ok: isAutoActive(s), text: isAutoActive(s) ? 'Not paused' : autoTrackLabel(s), fix: 'resume' as const }] : []),
    { key: 'always', ok: p.background, text: p.background ? `Location: ${Platform.OS === 'ios' ? 'Always' : 'Allow all the time'}` : `Location must be “${Platform.OS === 'ios' ? 'Always' : 'Allow all the time'}”`, fix: 'permissions' },
    { key: 'precise', ok: precise, text: precise ? 'Precise location on' : 'Precise location is off: roads can’t be matched', fix: 'settings' },
    { key: 'services', ok: p.servicesEnabled, text: p.servicesEnabled ? 'Location services on' : 'Location services are off', fix: 'settings' },
    ...(Platform.OS === 'android' ? [
      { key: 'notify', ok: p.notifications, text: p.notifications ? 'Notifications allowed (for the recording notice and “Are you driving?”)' : 'Notifications are off: Android may block background starts without them', fix: 'settings' as const },
      { key: 'battery', ok: null, text: 'Battery: set Road Less Travelled to “Unrestricted” (Android can’t tell the app)', fix: 'battery' as const },
    ] : []),
    ...(watchingOn(s) && !rec ? [{ key: 'watching', ok: watching, text: watching ? `Watching for your next ${s.enabled ? 'drive' : 'walk'}` : 'Not watching yet: tap to start from here', fix: 'arm' as const }] : []),
    ...(rec ? [{ key: 'rec', ok: true, text: rec.auto?.phase === 'checking' ? 'Checking whether you’re driving or walking right now' : rec.activity === 'walk' ? 'Recording a walk right now' : 'Recording a journey right now' }] : []),
  ];
}

export async function armNow() { await armHere(); }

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
