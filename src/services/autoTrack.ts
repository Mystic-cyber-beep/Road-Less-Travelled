import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { DETECT, detectIdle, detectStep, DetectFix, DetectState, beganDriving, newDetectState, newFootState, walkBySteps, nextLocalHour, zoneRadius } from '../core/driveDetect';
import { Look, Parked, QUICK, startGap, walkedOut, watchLooks } from '../core/departure';
import { HintSeen, StartNote, firedNear, plainlyApart, seeHint, vehicleAfter } from '../core/startNotes';
import { FOOT, GpsRuns, StepReading, satDown, setOff, stepsIn, walkingShare } from '../core/onFoot';
import { haversine } from '../core/geo';
import { autoFalseStart, ridingNow } from '../core/motion';
import { Missed, Seen, offSpans, plainlyDriving, rides, unrecorded, whyNot } from '../core/missed';
import { OWN, getDb } from '../data/db';
import { kvGet, kvSet } from '../data/db';
import { AutoTrackState, RecordingState, store, toast } from '../state/store';
import { LOCATION_OFF, LOCATION_TASK, askAllTheTime, currentRec, discardJourney, finishJourney, permissionStatus, splitNow, splitTrip, startAutoCheck, stillRecording, startWatching, syncUpdates, updateRec } from './tracking';
import { bounded } from '../core/bounded';
import { onAccountChange } from '../state/accountChange';
import { asleepZone, leftWalking } from '../core/asleep';
import { WATCH_ASLEEP } from '../config/release';
import { newStopWatch, stepStopWatch } from '../core/stopWatch';
import { WalkFix, walkDistanceOf, walkPoints } from '../core/walk';
import { ALONG, walkedAnyway } from '../core/smallWalks';
import { WalkedAway, droveOff, maybeParked, minutes, walkedAway } from '../core/parked';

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
const ANCHOR_KEY = 'auto:anchor';
const ZONE_LOST = 'auto:zoneLost';
/** by journey: metres, in a straight line, between where the phone was last parked and where the recording began */
export const START_GAP = 'startGap:';
/** by journey: steps the phone had counted on the way to the first place it located */
export const START_STEPS = 'startSteps:';
const PROMPT_ID = 'rlt-drive-prompt';

TaskManager.defineTask<{ eventType: Location.GeofencingEventType; region: Location.LocationRegion }>(ZONE_TASK, async ({ data, error }) => {
  // Location was switched off: the phone has forgotten the zone, though it still says it is there
  if (error) {
    guard = null; await kvSet(ZONE_LOST, true).catch(() => {});
    // Android's own side hears the switch itself, says so and writes it down (modules/rlt-motion, Watch.kt)
    if (Platform.OS !== 'android' && !(await Location.hasServicesEnabledAsync().catch(() => true))) await logAuto('location-off').catch(() => {});
    return;
  }
  if (!data) return;
  if (data.eventType !== Location.GeofencingEventType.Exit) return;
  await require('./backgroundState').ensureStoredState().catch(() => {});
  await onLeftZone().catch(() => {});
});

export async function loadAutoTrack(): Promise<AutoTrackState> {
  const s = await kvGet<AutoTrackState>(KEY, { enabled: false, pausedUntil: null });
  store.set({ autoTrack: s });
  tellPhone(s).catch(() => {});
  return s;
}
/** What is switched on, for the part of the app that listens when nothing else of it runs (Watch.kt). */
export async function tellPhone(s: AutoTrackState = store.get().autoTrack) {
  if (Platform.OS !== 'android') return;
  const say = await require('./notices').noticesOn();
  (require('./motion') as typeof import('./motion')).watchFor(!!s.enabled, !!s.walks, s.pausedUntil ?? 0, say, (await currentRec())?.state === 'recording');
}

async function saveAutoTrack(s: AutoTrackState) {
  store.set({ autoTrack: s });
  await kvSet(KEY, s);
  tellPhone(s).catch(() => {});
  require('./widgets').updateWidgetsSoon();
}

/** Watching in the background: for drives, walks or both (each is its own opt-in). */
export const watchingOn = (s: AutoTrackState) => s.enabled || !!s.walks;
const what = (s: AutoTrackState) => (s.enabled && s.walks ? 'drives and walks' : s.walks ? 'walks' : 'drives');

/**
 * Android: automatic recording keeps one quiet, low-power location service running (with its
 * notification), because Android won't let an app start one from the background. iPhone wakes
 * the app for the stopping-place zone instead, so it needs nothing running.
 */
export const wantsWatcher = (s: AutoTrackState = store.get().autoTrack) => Platform.OS === 'android' && watchingOn(s);

/** The store version on Android: nothing runs between trips, and the phone wakes the app (config/release.ts). */
export const sleepsBetween = () => WATCH_ASLEEP && Platform.OS === 'android';
/** What the app does between trips, in the words every page uses, after "With automatic recording on, ". */
export const between = () => (sleepsBetween()
  ? 'nothing of the app runs between trips. Your phone wakes it when you leave the place you stopped, or when it notices you driving or walking. Then it checks for a few minutes, with GPS.'
  : Platform.OS === 'android'
    ? 'the app uses rough positions from Wi-Fi and the mobile network between trips. When your phone notices movement, it checks more closely for a short while, with GPS if needed.'
    : 'your iPhone’s own low-power location system notices when you leave the place you stopped. Then the app checks for a few minutes, with GPS.');
/** Places measured before this belong to what came before (a trip just finished), not to a new one. Infinity: a trip is being put away. */
let sleptAt = 0;
export const fellAsleep = (at = Date.now()) => { sleptAt = at; };

/** `paused`: a trip was left paused. Nothing is recorded until somebody presses Resume or Finish, so nothing is "ready". */
export function watchNotice(s: AutoTrackState = store.get().autoTrack, now = Date.now(), paused = false): { title: string; body: string } {
  if (paused) return { title: 'Your trip is paused', body: 'Nothing is recorded until you press Resume. Tap to open.' };
  if (s.pausedUntil && s.pausedUntil > now) return { title: autoTrackLabel(s, now), body: 'Nothing is recorded while paused. Tap to open.' };
  const next = s.enabled && s.walks ? 'drive or walk' : s.walks ? 'walk' : 'drive';
  return { title: `Ready for your next ${next}`, body: 'It starts by itself. You can swipe this away.' };
}

/** Set once the watcher has been started by this app process (a new process means it was closed). */
let watcherInProcess = false;

/** Why a start failed, without any location: Android's reason, what noticed the move, app state. */
function blockedDetail(via: 'zone' | 'watcher' | 'movement' | 'opened'): string {
  const { AppState } = require('react-native');
  const err = require('./tracking').lastStartError ?? 'unknown';
  return `${err} · noticed by ${via} · app ${AppState.currentState ?? '?'} · watcher ${watcherInProcess ? 'started this run' : 'not started this run'}`;
}
const WATCH_SINCE = 'auto:watchSince';

/**
 * Is the watch really running? Registered with the phone is not the same: Android keeps the registration when it closes the
 * app or refuses the service, and then nothing notices the next drive. When the phone can't say, registered has to do.
 */
export async function watchRunning(): Promise<boolean> {
  if (!(await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK).catch(() => false))) return false;
  if (sleepsBetween()) return true; // no service runs, and none should: registered is all there is
  return (require('./motion') as typeof import('./motion')).watching() ?? true;
}
/** It comes to the front a moment after it was asked to. */
async function cameUp(): Promise<boolean> {
  for (let i = 0; i < 12; i++) { if (await watchRunning()) return true; await new Promise((r) => setTimeout(r, 150)); }
  return watchRunning();
}

/** Start (or update) the quiet watcher. Only from the app, or while it is already running. */
export async function ensureWatcher(): Promise<boolean> {
  if (!wantsWatcher() || (await currentRec())) return false;
  gpsRuns = { ...gpsRuns, at: 0 }; // starting the watch again (the app was opened, say) ends a run of GPS looks: the next one may begin at once
  try {
    if (!(await startWatching())) return false;
    if (!(await cameUp())) { // asked for, and Android said no without a word
      watcherInProcess = false;
      if (!(await currentRec())) await logAuto('no-watcher', 'Android didn’t let it start');
      return false;
    }
    if (!watcherInProcess) {
      watcherInProcess = true;
      await kvSet(WATCH_SINCE, Date.now());
      await logAuto('watch-on');
    }
    return true;
  } catch (e) {
    const { errorKind } = require('./tracking');
    await logAuto('no-watcher', errorKind(e));
    return false;
  }
}

async function stopWatcher() {
  if (await currentRec()) return;
  watcherInProcess = false;
  await kvSet(WATCH_SINCE, 0);
  await syncUpdates();
}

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

/**
 * Walks go on with drives (Kara, 2 January 2027) for anybody who never said no to them. Switched off by hand, they are `false` and stay
 * off; `undefined` is somebody who was never asked. `walksCame`: on because of drives, so turning drives off takes them along.
 */
const walksWithDrives = (s: AutoTrackState): AutoTrackState => (s.walks === undefined ? { ...s, walks: true, walksCame: true } : s);

/** Turn automatic recording on. Needs "Allow all the time" location. `andWalks`: pressed by somebody, so their walks go on with their drives. */
export async function enableAutoTrack(which: 'drives' | 'walks' = 'drives', andWalks = false): Promise<{ ok: boolean; reason?: string }> {
  const perms = await askAllTheTime(); // says why first, if the phone has to be asked
  if (!perms.foreground || !perms.background)
    return {
      ok: false,
      reason:
        Platform.OS === 'ios'
          ? 'Automatic recording needs location set to "Always". Open Settings → Road Less Travelled → Location → Always.'
          : 'Automatic recording needs location set to "Allow all the time". Open Settings → Apps → Road Less Travelled → Permissions → Location.',
    };
  if (!perms.servicesEnabled) return { ok: false, reason: LOCATION_OFF };
  const cur = store.get().autoTrack;
  await ridesFrom(Date.now());
  const drives = { ...cur, enabled: true, pausedUntil: cur.walks ? cur.pausedUntil : null };
  await saveAutoTrack(which === 'walks' ? { ...cur, walks: true, walksCame: undefined } : andWalks ? walksWithDrives(drives) : drives);
  // the "Are you driving?" fallback is only needed on Android
  if (Platform.OS === 'android') await require('./notices').prepareNotices().catch(() => {});
  if (Platform.OS === 'android') {
    const M = require('./motion') as typeof import('./motion');
    if (M.motionSupported()) {
      if (await M.askMotion()) await M.ensureMotion();
      else await logAuto('motion-off');
    }
  }
  if (!(await currentRec())) await armHere();
  else await ensureWatcher();
  return { ok: true };
}

/** Off: the zone is removed, so nothing at all happens in the background. */
export async function disableAutoTrack(which: 'drives' | 'walks' = 'drives') {
  const cur = store.get().autoTrack;
  const next: AutoTrackState = which === 'walks' ? { ...cur, walks: false, walksCame: undefined } : { ...cur, enabled: false, ...(cur.walksCame ? { walks: undefined, walksCame: undefined } : {}) };
  await saveAutoTrack(watchingOn(next) ? next : { enabled: false, pausedUntil: null, walks: next.walks });
  if (!watchingOn(next)) { await stopZone(); await require('./motion').endMotion().catch(() => {}); }
  const rec = await currentRec();
  if (rec?.auto?.phase === 'checking') await discardJourney();
  if (!watchingOn(next)) await stopWatcher();
  else await ensureWatcher(); // its notification says drive, walk or both
}

/** "Delete everything": off, and as on a new phone, so the next person's walks aren't taken for switched off by hand. */
export async function forgetAutoTrack() {
  await disableAutoTrack('walks'); await disableAutoTrack('drives');
  await saveAutoTrack({ enabled: false, pausedUntil: null });
}

const WALKS_SAID = 'auto:walksSaid';
/**
 * Somebody who had drives on before walks went on with them: on for them too, once, but only where the phone already allows all it takes,
 * so nothing is ever asked for, and never if they switched walks off themselves. Only with the app open and no trip going on. They are told
 * once; the list on the Automatic recording page keeps the line.
 */
export async function walksForEarlier(): Promise<boolean> {
  const s = store.get().autoTrack;
  if (!s.enabled || s.walks !== undefined || require('react-native').AppState.currentState !== 'active' || (await currentRec())) return false;
  const may = await require('./tracking').permissionStatus();
  if (!may.foreground || !may.background || (Platform.OS === 'android' && !(require('./motion') as typeof import('./motion')).motionAllowed())) return false;
  const now = store.get().autoTrack; // the switch may have been pressed meanwhile
  if (!now.enabled || now.walks !== undefined || (await currentRec())) return false;
  await saveAutoTrack(walksWithDrives(now));
  await (sleepsBetween() ? armHere() : ensureWatcher()); // its notice says both, or asleep the zone is the one for walks
  if (await kvGet<boolean>(WALKS_SAID, false)) return true;
  await kvSet(WALKS_SAID, true); await logAuto('walks-too');
  toast('Your walks record by themselves now too, like your drives. To switch them off: Profile, Recording.', 'walk', false, 9000);
  return true;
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
  await ensureWatcher(); // stays running, saying it's paused, so it can carry on by itself afterwards
}

export async function resumeAutoTrack() {
  await ridesFrom(Date.now());
  await saveAutoTrack({ ...store.get().autoTrack, pausedUntil: null });
  if (!(await currentRec())) await armHere();
}

/** The watch was on, but this is a new app process: the phone (or an update) closed it. */
async function noteLost() {
  if (sleepsBetween() || watcherInProcess || !((await kvGet<number>(WATCH_SINCE, 0)) > 0)) return;
  await kvSet(WATCH_SINCE, 0);
  await logAuto('watch-lost');
}

/**
 * The first thing once the stored trip is known. Android lets the watch start only while the app is open, and somebody who
 * looks in for three seconds has left again before the rest of opening is done. Never waited for.
 */
let opening: Promise<unknown> | null = null;
export function watchFromOpening(): Promise<unknown> {
  // what it sees waits until it is known whether a trip was missed: compared with where the car stood last, a phone lying
  // still somewhere else looks like one setting off. Let go by ensureAutoTrack
  if (wantsWatcher()) openingHold ??= hold();
  return (opening = (async () => {
    if (!wantsWatcher()) return;
    const rec = await currentRec();
    if (rec?.state === 'paused') { await syncUpdates(); return; } // it says the trip is paused, and can still tell a drive
    if (rec) return;
    await noteLost();
    await ensureWatcher();
  })().catch(() => {}));
}

/** On app start: keep the zone in place if automatic recording is on. */
export async function ensureAutoTrack() {
  const mine = hold(), known = () => { mine(); openingHold?.(); openingHold = null; };
  try { await ensure(known); } finally { known(); }
}
async function ensure(known: () => void) {
  if (opening) await bounded(opening, 6000);
  const s = await loadAutoTrack();
  if (!watchingOn(s)) return;
  if (Platform.OS === 'android') {
    const M = require('./motion') as typeof import('./motion');
    const woke = await M.takeWakeUps().catch(() => []);
    for (const w of woke) await logAuto(w.ok ? 'motion-woke' : 'wake-refused', w.ok ? w.why : undefined, w.t);
    for (const x of M.takeSwitches()) await logAuto(x.e, undefined, x.t);
    // it is open now, and says what it knows itself
    if (woke.some((w) => !w.ok) && require('react-native').AppState.currentState !== 'background' && (await Location.hasServicesEnabledAsync().catch(() => true))) await dismissDrivePrompt().catch(() => {});
    if (M.motionAllowed()) await M.ensureMotion().catch(() => {});
  }
  const told = await lookForMissed(s).catch(() => false);
  if (over) await bounded(over.done, 30_000); // a trip is just being finished: its end says where to wait
  if (await currentRec()) return;
  if (wantsWatcher(s)) await noteLost();
  // watching first: Android only allows it to start while the app is open, and the next question can take seconds
  if (!watcherInProcess || !(await watchRunning())) await ensureWatcher();
  const moved = await movedUnseen(s, told).catch(() => false);
  if (moved) { await kvSet(ANCHOR_KEY, null); movedAt = Date.now(); } // the old place no longer counts; armHere sets the new one
  known();
  if (!moved) await sayBlocked(told).catch(() => {});
  if (moved) return armHere();
  if (sleepsBetween() && (await onTheWay(s).catch(() => false))) return beginWoken([], 'opened');
  await restoreZone();
  const running = await Location.hasStartedGeofencingAsync(ZONE_TASK).catch(() => false);
  if (!running) await armHere();
  else await ensureWatcher();
}

/** The store version, opened in the middle of a drive nothing noticed: no watch is running that would see it, so it begins now. */
async function onTheWay(s: AutoTrackState): Promise<boolean> {
  if (!s.enabled || !isAutoActive(s)) return false;
  const anchor = await kvGet<Parked | null>(ANCHOR_KEY, null), known = await bounded(() => Location.getLastKnownPositionAsync({ maxAge: 60_000, requiredAccuracy: 100 }), 2000);
  const p = known.state === 'done' ? known.value : null;
  return !!anchor && !!p && (p.coords.speed ?? 0) >= 5 && haversine([anchor.lon, anchor.lat], [p.coords.longitude, p.coords.latitude]) > 200;
}

/** While it isn't known whether a trip was missed or is happening now, what the watcher sees waits for the answer. */
let deciding: Promise<void> | null = null, movedAt = 0, openingHold: (() => void) | null = null;
const holds = new Set<object>();
let decided: () => void = () => {};
/** Held until everybody who asked has let go; never for longer than opening can take, whatever goes wrong there. */
function hold(): () => void {
  const me = {};
  holds.add(me);
  deciding ??= new Promise<void>((r) => { decided = r; });
  const go = () => { clearTimeout(late); if (holds.delete(me) && !holds.size) { deciding = null; decided(); } }, late = setTimeout(go, HOLD);
  (late as unknown as { unref?: () => void }).unref?.();
  return go;
}
const HOLD = 45_000;
/** A trip has begun (tracking.ts, setRec): there is nothing left to wait for, and what was waiting sees the trip and leaves it alone. */
export function letGo() { holds.clear(); deciding = null; decided(); }

/**
 * A trip is over (tracking.ts), and where to wait for the next one isn't known yet: until it is, the place before that trip is
 * the one on file, and being parked here would look like setting off from there, with GPS on for minutes.
 */
let over: { done: Promise<void>; settled: () => void } | null = null;
export function tripOver() {
  if (over || !wantsWatcher()) return; // (an iPhone has no watch, only its zone: whatever that says is about the newest one)
  const go = hold(); let end: () => void = () => {};
  const done = new Promise<void>((r) => { end = r; });
  const me = { done, settled: () => { if (over === me) over = null; go(); end(); } };
  over = me;
}

/** The phone never said where (ARMING in tracking.ts): what it notices from now on is a new trip, and doesn't wait for that. */
export const overAnyway = () => over?.settled();

/** Android didn't let a drive start by itself since the app was last open: said here too, once. */
const BLOCKED_SAID = 'auto:blockedSaid';
async function sayBlocked(told: boolean) {
  if (require('react-native').AppState.currentState === 'background') return;
  const said = await kvGet<number>(BLOCKED_SAID, 0), log = await autoLog();
  const last = log.filter((x) => x.e === 'blocked' && x.t > said).pop();
  if (!last) return;
  await kvSet(BLOCKED_SAID, last.t);
  if (Platform.OS === 'android') await dismissDrivePrompt().catch(() => {});
  if (log.some((x) => x.t >= last.t && (x.e === 'checking' || x.e === 'drive' || x.e === 'walk' || x.e === 'manual'))) return; // it did start, a little later
  if (told) return; // a card says it
  const time = new Date(last.t).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  toast(`Recording couldn’t start by itself at ${time}, so that trip may be missing. Watching again now.`, 'alert-circle');
}

/** No speed given: is a second place, some seconds later, further on? null when there isn't one. */
async function movingNow(pos: Location.LocationObject): Promise<boolean | null> {
  if (pos.coords.speed != null) return pos.coords.speed >= 5;
  await new Promise((r) => setTimeout(r, Math.max(0, SECOND_LOOK - (Date.now() - pos.timestamp))));
  const again = await bounded(() => Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced, mayShowUserSettingsDialog: false }), 10_000);
  const p = again.state === 'done' ? again.value : null;
  if (!p) return null;
  if (p.coords.speed != null) return p.coords.speed >= 5;
  const apart = haversine([pos.coords.longitude, pos.coords.latitude], [p.coords.longitude, p.coords.latitude]);
  return apart > Math.max(50, (pos.coords.accuracy ?? 100) + (p.coords.accuracy ?? 100));
}
const SECOND_LOOK = 4000; // the two places are at least this far apart in time

/**
 * Is the phone somewhere else now, with nothing recorded in between? Then a trip was missed: say so once,
 * with only what is known. The route can't be recovered and nothing is made up for it.
 */
async function movedUnseen(s: AutoTrackState, told: boolean): Promise<boolean> {
  const anchor = await kvGet<{ lat: number; lon: number; at: number } | null>(ANCHOR_KEY, null);
  if (!anchor || Date.now() - anchor.at < 5 * 60_000) return false;
  const known = await bounded(() => Location.getLastKnownPositionAsync({ maxAge: 3 * 60_000, requiredAccuracy: 300 }), 2000);
  let pos = known.state === 'done' ? known.value : null;
  // the phone said itself that a ride is over, so the place isn't the question, only where it is now: worth one look
  if (!pos && told) { const f = await bounded(() => Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced, mayShowUserSettingsDialog: false }), 8000); pos = f.state === 'done' && (f.value?.coords.accuracy ?? 999) <= 300 ? f.value : null; }
  if (!pos || pos.timestamp < anchor.at || (pos.coords.speed ?? 0) >= 5) return false; // moving now: the watcher starts a trip
  const km = haversine([anchor.lon, anchor.lat], [pos.coords.longitude, pos.coords.latitude]) / 1000;
  if (km < (told ? 0.2 : 1.5)) return false; // parked round the corner after it: the look that finds that out isn't a drive
  const since = await (await getDb()).getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM journeys WHERE COALESCE(ended_at, started_at) > ?', anchor.at);
  if (since?.n || s.pausedUntil) return true; // recorded, or paused on purpose: only the zone needs moving
  if ((await movingNow(pos)) !== false) return false; // moving now, or not known: nothing is claimed, and the watcher decides
  if (await currentRec()) return false;
  const time = (t: number) => new Date(t).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  const closed = (require('./motion') as typeof import('./motion')).closedBetween(anchor.at, Date.now());
  await logAuto('missed', `${km < 1 ? 'less than 1' : `about ${Math.round(km)}`} km from where you were at ${time(anchor.at)}${closed ? ` · Android closed the app at ${time(closed.t)}: ${closed.why}` : ''}`);
  if (!told) toast('You’ve moved since last time, but no trip was recorded. Watching again from here.', 'alert-circle');
  return true;
}

const MISSED = 'auto:missed', RIDES_FROM = 'auto:ridesFrom';
/** Rides before this are none of its business: it was off or paused, or they have been looked at already. */
// what somebody else drove before is not for the one who is signed in now
onAccountChange(() => ridesFrom(Date.now()));
const ridesFrom = async (t: number) => { if (t > (await kvGet<number>(RIDES_FROM, 0))) await kvSet(RIDES_FROM, t); };
/**
 * The phone sensed a ride in a vehicle, and no trip is there for it: a card says so until it is put away (recordingNote.ts),
 * with why, if that is known. True when one was found just now.
 */
async function lookForMissed(s: AutoTrackState): Promise<boolean> {
  const M = require('./motion') as typeof import('./motion'), now = Date.now(), from = await kvGet<number>(RIDES_FROM, 0);
  if (!s.enabled || Platform.OS !== 'android') return false;
  if (!from) { await ridesFrom(now); return false; } // the first time: what was missed before this was there isn't known
  const events = M.motionEvents(), all = rides(events, now, from).filter((r) => r.from > from);
  if (!all.length) return false;
  const rec = await currentRec(), log = await autoLog();
  const rows = await (await getDb()).getAllAsync<{ id: string; started_at: number; ended_at: number | null }>(
    'SELECT id, started_at, ended_at FROM journeys WHERE started_at < ? AND COALESCE(ended_at, ?) >= ?', now, now, from - 3600_000);
  const off = offSpans([...log, ...events], now), checking = rec?.auto?.phase === 'checking' ? rec.journeyId : null; // (not a trip yet)
  const trips = rows.filter((j) => j.id !== checking).map((j) => ({ from: j.started_at, to: j.ended_at ?? (rec?.journeyId === j.id && rec.state === 'paused' ? rec.pausedAt ?? now : now) }));
  // anything the app did about it at the time: looked and decided, recorded (and deleted since), or was told not to
  const did = log.filter((x) => ['checking', 'drive', 'walk', 'not-drive', 'saved', 'walk-saved', 'manual', 'manual-walk', 'manual-promoted', 'paused', 'stopped'].includes(x.e)).map((x) => x.t);
  const ride = s.pausedUntil && s.pausedUntil > now ? null : unrecorded(all, trips, did, from, off);
  await ridesFrom(all[all.length - 1].to);
  if (!ride) return false;
  const why: Missed = { ...ride, ...whyNot(ride, {
    paused: rec?.state === 'paused' ? rec.pausedAt ?? null : null, off, closed: M.closedBetween(ride.from - 24 * 3600_000, ride.from),
    refused: [...log.filter((x) => x.e === 'blocked'), ...events.filter((x) => x.e === 'wake-failed')].map((x) => x.t),
    alive: [...log.filter((x) => ['watching', 'watch-on', 'motion-woke', 'trip-woke', 'checking', 'zone-deferred'].includes(x.e)), ...events.filter((x) => x.e === 'woke')].map((x) => x.t) }) };
  await kvSet(MISSED, why);
  (require('./recordingNote') as typeof import('./recordingNote')).showMissed(why);
  return true;
}
export const keptMissed = () => kvGet<Missed | null>(MISSED, null);
export const putAwayMissed = () => kvSet(MISSED, null);

/** Location was off for a while: put the zone back where it was, not where the phone is now. */
async function restoreZone() {
  if (!(await kvGet<boolean>(ZONE_LOST, false))) return;
  const a = await kvGet<{ lat: number; lon: number } | null>(ANCHOR_KEY, null);
  if (!a) return;
  await setZone(a.lat, a.lon, zoneRadius(await kvGet<number[]>(MISSES_KEY, []), Date.now())).catch(() => {});
}

async function setZone(latitude: number, longitude: number, radius: number) {
  await Location.startGeofencingAsync(ZONE_TASK, [{ identifier: ZONE_ID, latitude, longitude, radius, notifyOnEnter: false, notifyOnExit: true }]);
  await kvSet(ZONE_LOST, null);
}

/**
 * While a trip is recorded, a zone travels with it. The phone keeps zones even when it closes the app, and
 * leaving one is a moment Android lets the location service start again: so a trip whose app was closed
 * carries on a little further along, instead of ending there. Moved well before its edge is reached; never
 * waited for, and a phone that refuses is asked again only after moving on.
 */
let guard: { id: string; at: [number, number] } | null = null;
let guarding: Promise<unknown> = Promise.resolve();
export function guardTrip(rec: { journeyId: string; activity?: string }, l: Location.LocationObject) {
  if ((l.coords.accuracy ?? 999) > 100) return;
  const at: [number, number] = [l.coords.longitude, l.coords.latitude];
  const radius = rec.activity === 'walk' ? 300 : 2000;
  if (guard?.id === rec.journeyId && haversine(guard.at, at) < radius * 0.6) return;
  guard = { id: rec.journeyId, at };
  guarding = guarding.then(() => bounded(async () => {
    if ((await currentRec())?.journeyId === rec.journeyId) await setZone(at[1], at[0], radius);
  }, 5000));
}

/**
 * "Left" the zone, and yet the phone is right there? Android says so for a zone it has just been given, going by a place from
 * before (after a trip, 5 seconds after: practice phone, build 86). Only a place from the last few seconds, well inside the
 * zone even if they had driven since, says no; and only while the watch runs, which sees them leave anyway. Else it counts.
 */
async function stillThere(): Promise<boolean> {
  if (Platform.OS !== 'android' || !(await watchRunning())) return false;
  const a = await kvGet<Parked | null>(ANCHOR_KEY, null), asked = Date.now();
  if (!a) return false;
  const inside = (p: Location.LocationObject | null) => !!p && (p.coords.speed ?? 0) < 2 && asked - p.timestamp < 10_000
    && haversine([a.lon, a.lat], [p.coords.longitude, p.coords.latitude]) + (p.coords.accuracy ?? 999) + Math.max(0, (Date.now() - p.timestamp) / 1000) * 20 < STILL_IN;
  const known = await bounded(() => Location.getLastKnownPositionAsync({ maxAge: 10_000, requiredAccuracy: 60 }), 1500);
  if (inside(known.state === 'done' ? known.value : null)) return true;
  if (asked - a.at > 2 * 60_000) return false; // only a zone this new is worth waiting for a place
  const fresh = await bounded(() => Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced, mayShowUserSettingsDialog: false }), 4000);
  return inside(fresh.state === 'done' ? fresh.value : null);
}
const STILL_IN = 150;

async function onLeftZone() {
  const s = await loadAutoTrack();
  const rec = await currentRec();
  if (rec) {
    // a new zone is set when it ends. Nothing heard for a while: the app had been closed, and this
    // brought it back. The same trip carries on; what was driven in between isn't known
    const heard = Math.max(rec.stop?.lastFixAt ?? 0, rec.auto?.lastFixAt ?? 0);
    if (rec.state === 'recording' && Date.now() - heard > 60_000) {
      const r = await syncUpdates();
      if (heard && r.state === 'done') await logAuto('trip-woke');
    }
    // leaving it on foot says nothing about a paused trip; leaving it while the phone says "in a vehicle" does
    if (rec.state === 'paused' && ridingNow((require('./motion') as typeof import('./motion')).motionEvents())) await sayTripPaused(rec).catch(() => {});
    return;
  }
  if (!watchingOn(s)) return stopZone();
  if (deciding) { // the phone sets its zones again as the app opens, and says "left" for where the car stood last
    const asked = Date.now();
    await bounded(deciding, 25_000);
    if (movedAt >= asked || (await currentRec())) return;
  }
  if (!sleepsBetween() && (await stillThere())) return; // (asleep, no watch would see them leave after all: the check decides)
  if (s.pausedUntil) {
    if (s.pausedUntil > Date.now()) { await logAuto('paused'); return armHere(); } // paused: just move the zone along
    await ridesFrom(s.pausedUntil);
    await saveAutoTrack({ ...s, pausedUntil: null });
  }
  if (sleepsBetween()) return beginWoken([], 'zone');
  const via = 'zone';
  // walking away? then the steps say since when, and the watch's own looks on the way out are its first places
  const steps = !s.walks ? [] : Platform.OS === 'ios' ? await lately() : await stepReadings(), now = Date.now();
  const door = steps.length ? await kvGet<Parked | null>(ANCHOR_KEY, null) : null, out = door ? walkedOut(door, looks.map((x) => x.look), now) : [];
  const foot = door && (stepsIn(steps, now - 3 * 60_000, now) ?? 0) >= 150 ? footStart(steps, door, out[0] ?? null, now) : null;
  const all = new Map(looks.map((x) => [x.look.t, x.l]));
  const started = await startAutoCheck(foot && door ? newFootState(now, [door.lon, door.lat], foot) : newDetectState(now), store.get().settings.defaultRole, foot ? out.map((x) => all.get(x.t)!) : [], foot ? steps : []);
  if (started === 'started') { began = noted('fence'); await logAuto('checking'); }
  else if (started === 'busy') return; // already recording: a new zone is set when it ends
  else if (Platform.OS === 'android' && ((await watchRunning()) || ((await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK).catch(() => false)) && (await (require('./motion') as typeof import('./motion')).bringBack())))) {
    // the zone can fire when the phone has only just started (or the app was closed) and Android
    // won't let this job start recording yet; the watcher, which is running (asked, not assumed: it
    // can be registered and yet refused), starts it as soon as it sees the move. Don't alarm anyone:
    // a real failure there still says so.
    await logAuto('zone-deferred', blockedDetail(via));
    await armHere();
  } else {
    // Android may not allow recording to start from the background: offer a one-tap start
    await logAuto('blocked', blockedDetail(via));
    await notifyPossibleDrive().catch(() => {});
    await armHere();
  }
}

// ─────────────────────────────── what automatic recording did recently (on this phone only)
export type AutoEvent = 'watching' | 'no-position' | 'checking' | 'paused' | 'blocked' | 'drive' | 'not-drive' | 'saved' | 'walk' | 'walk-short' | 'walk-saved' | 'no-watcher' | 'watch-on' | 'watch-lost' | 'zone-deferred' | 'manual' | 'manual-walk' | 'manual-promoted' | 'stopped' | 'repaired' | 'motion-woke' | 'motion-off' | 'wake-refused' | 'trip-woke' | 'missed' | 'location-off' | 'location-on' | 'walks-too' | 'trip-paused';
const LOG_KEY = 'auto:log';
export type AutoLogEntry = { t: number; e: AutoEvent; d?: string };
export async function logAuto(e: AutoEvent, d?: string, then?: number) {
  const log = await kvGet<AutoLogEntry[]>(LOG_KEY, []), t = then ?? Date.now();
  // "watching" repeats after every trip: keep the latest only
  const rest = log.filter((x) => !((e === 'watching' || e === 'no-watcher' || e === 'watch-on') && x.e === e));
  // found out later than it happened (`then`): in its own place, not as the newest
  const at = then == null ? -1 : rest.findIndex((x) => x.t > then), here = at < 0 ? rest.length : at;
  const next = [...rest.slice(0, here), { t, e, ...(d ? { d } : {}) }, ...rest.slice(here)].slice(-40);
  await kvSet(LOG_KEY, next).catch(() => {});
}
export const autoLog = () => kvGet<AutoLogEntry[]>(LOG_KEY, []);
export const AUTO_EVENT_TEXT: Record<AutoEvent, string> = {
  watching: 'Watching for your next drive from where you stopped',
  'no-position': 'Couldn’t get a location to watch from, so the next drive may be missed. Open the app once to fix it',
  checking: 'You set off: checking whether it’s a drive or a walk',
  paused: 'You left while paused: nothing recorded',
  blocked: 'Recording couldn’t start by itself',
  drive: 'Driving confirmed: recording',
  'not-drive': 'Not a drive (walking or slow): deleted, nothing saved',
  saved: 'Drive saved after parking',
  walk: 'A walk: recording it as a walk',
  'walk-short': 'Walk too short to keep: deleted (older versions only)',
  'walk-saved': 'Walk saved',
  'no-watcher': 'Couldn’t start watching in the background: open the app once',
  'watch-on': 'Started watching quietly in the background',
  'zone-deferred': 'Left the stopping place, but Android wasn’t ready yet: the watcher will start recording when it sees you moving',
  'watch-lost': 'Watching had stopped since last time (the phone or an update closed the app): started again now',
  manual: 'Drive started by hand (Record pressed)',
  'manual-walk': 'Walk started by hand',
  'manual-promoted': 'Record pressed while checking: the same journey carries on (no second journey)',
  stopped: 'You’d stopped: the trip you started was saved by itself',
  repaired: 'Journey times checked against their recorded points (reversible)',
  'motion-woke': 'Android had closed the app: the phone sensed you setting off and woke automatic recording',
  'wake-refused': 'The phone sensed you setting off, but Android didn’t let recording start: that trip may be missing',
  'trip-woke': 'Recording had stopped part-way through a trip and carried on when you’d moved further: the part in between isn’t recorded',
  missed: 'You had moved, but no trip was recorded. Its route can’t be recovered. Watching again from here',
  'location-off': 'The phone’s Location was turned off: nothing could be recorded',
  'location-on': 'The phone’s Location was on again',
  'walks-too': 'Walks were switched on beside your drives. The switch is at the top of this page',
  'trip-paused': 'You drove while a trip was paused: that drive wasn’t recorded',
  'motion-off': 'Movement sensing not allowed: if Android closes the app, the next drive may be missed',
};

/** What the phone's step counter said lately; none when walks aren't recorded by themselves or it can't be read. */
const stepReadings = async (): Promise<StepReading[]> => (await bounded((require('./motion') as typeof import('./motion')).stepReadings, 1500).then((r) => (r.state === 'done' ? r.value : []))) ?? [];
/** An iPhone's last ten minutes of steps, which it remembers whoever asks. Only while "Count my steps" is on. */
let asked: { at: number; r: StepReading[] } = { at: 0, r: [] };
const lately = async (): Promise<StepReading[]> => {
  if (Math.abs(Date.now() - asked.at) < 15_000) return asked.r; // it is forty questions
  const r = await bounded(() => (require('./steps') as typeof import('./steps')).stepsLately(), 1500);
  asked = { at: Date.now(), r: r.state === 'done' ? r.value : [] };
  return asked.r;
};
const footStart = (steps: StepReading[], door: Parked, first: Look | null, now: number) => {
  const left = leftAt(steps, door, first, now);
  return left.from - door.at >= FOOT.longThere ? { ...left, long: true } : left;
};
const leftAt = (steps: StepReading[], door: Parked, first: Look | null, now: number) =>
  setOff(steps, first?.t ?? now, first ? haversine([door.lon, door.lat], [first.lon, first.lat]) : 250) ?? { from: first?.t ?? now, steps: 0 };

/** Called by the recording task with new fixes for an automatic check or journey. */
export async function onAutoFixes(locations: Location.LocationObject[]) {
  const rec = await currentRec();
  if (!rec?.auto) return;
  const fixes: DetectFix[] = locations.map((l) => ({
    t: l.timestamp, lat: l.coords.latitude, lon: l.coords.longitude, speed: l.coords.speed ?? null, acc: l.coords.accuracy ?? null,
  }));
  const on = store.get().autoTrack;
  let { state, decision } = detectStep(rec.auto, fixes, undefined, { drives: !!on.enabled, walks: !!on.walks });
  // far enough away, but standing about more than walking (a big shop, a market): not a walk yet
  if (decision === 'walk' && rec.auto.foot) {
    const share = walkingShare(await stepReadings(), rec.auto.foot.from, state.lastFixAt);
    if (share != null && share < ALONG) { state = { ...state, phase: 'checking' }; decision = 'none'; }
  } else if (decision === 'none' && state.phase === 'checking' && state.foot && on.walks) {
    const sure = walkBySteps(state, Platform.OS === 'ios' ? await lately() : await stepReadings(), fixes[fixes.length - 1].acc ?? 10);
    if (sure) { state = sure; decision = 'walk'; }
  }
  const next = { ...rec, auto: state };
  const now = Math.max(state.lastFixAt, fixes[fixes.length - 1].t); // (after a long silence the state still says when that began)
  if (state.phase === 'driving' && decision !== 'confirm') {
    const r = await parkedAndWalked(next, now, decision === 'end').catch(() => false);
    if (r === true) return;
    if (r === 'wait') decision = 'none';
  }
  if (state.phase === 'walking' && decision === 'end' && (state.fastInWalk ?? 0) >= DETECT.fastFixesNeeded) {
    const r = await backInCar(next, now).catch(() => 'unknown');
    if (r === 'drove') return;
    if (r === 'jump') { state = { ...state, fastInWalk: 0 }; decision = 'none'; }
  } else if (state.phase === 'walking' && rec.auto.phase === 'walking') ({ state, decision } = await byTheSteps(next, now, decision).catch(() => ({ state, decision })));
  await act(decision, { ...rec, auto: state });
}

/** when it was last looked at, and where they were then */
let parkedLook: { id: string; at: number; p: [number, number] } | null = null;
let setting: { id: string; at: number } | null = null;
/** They parked and walked away: the drive ends at the car, and the walk is a trip of its own if walks are wanted. `over`: the drive is ending anyway. */
async function parkedAndWalked(rec: RecordingState, now: number, over: boolean): Promise<boolean | 'wait'> {
  const a = rec.auto!, p = a.lastPos;
  if (!p) return false;
  if (!over) {
    if (parkedLook?.id === rec.journeyId && now - parkedLook.at < 30_000) return false;
    const moved = parkedLook?.id === rec.journeyId ? haversine(parkedLook.p, p) / Math.max(1, (now - parkedLook.at) / 1000) : Infinity;
    parkedLook = { id: rec.journeyId, at: now, p };
    if (moved > 6 && moved < Infinity) { delete a.parkedAt; return false; } // driving along: nothing to look into
  }
  if (over && setting?.id === rec.journeyId && now >= setting.at && now - setting.at < 15_000) return 'wait';
  const { cut, fixes, steps } = await parked(rec, now, over);
  // sat in the car first, and only now walking off: ending it here would lose the walk's first minutes, so see where they go
  if (over && cut && !cut.walk && steps && store.get().autoTrack.walks && now - cut.parkedAt < 15 * 60_000 && (stepsIn(steps, now - 30_000, now) ?? 0) >= 8) {
    setting = { id: rec.journeyId, at: now }; a.parkedAt = cut.parkedAt;
    return 'wait';
  }
  if (!cut) { const since = over ? undefined : maybeParked(fixes, steps, now); if (since) a.parkedAt = since; else delete a.parkedAt; return false; }
  if (await walkOn(rec, now, cut, fixes, steps)) return true;
  if (cut.walk && store.get().autoTrack.walks) return over ? 'wait' : true; // it couldn't be saved just now: again in a moment
  await act('end', { ...rec, auto: at(a, cut) }); // no walk, or walks aren't wanted: only the drive is over, where the car stopped
  return true;
}
/** (finishing adds half a minute, for a car seen to stop late: here it is known) */
const at = (a: DetectState, cut: WalkedAway): DetectState => ({ ...a, lastMovingAt: cut.parkedAt - 25_000 });

async function driveStepsOf(rec: RecordingState, since: number): Promise<StepReading[] | null> {
  const s = await bounded(() => (require('./steps') as typeof import('./steps')).driveSteps(rec.journeyId, since), 3000);
  return s.state === 'done' && s.value?.length ? s.value : null;
}
async function parked(rec: RecordingState, now: number, over: boolean) {
  const since = Math.max(rec.startedAt, now - 3600_000);
  const all = await driveStepsOf(rec, since);
  const fixes = await (await getDb()).getAllAsync<DetectFix>('SELECT t, lat, lon, speed, acc FROM points WHERE journey_id = ? AND t >= ? ORDER BY t', rec.journeyId, since);
  // a counter that wasn't listened to all along says nothing about the time before
  const steps = all && all[0].t <= now - 6 * 60_000 ? all : null;
  return { cut: walkedAway(fixes, steps, now, over), fixes, steps };
}

/** The walk from the car goes on as a trip of its own. False when there is none, or it couldn't be saved. */
async function walkOn(rec: RecordingState, now: number, cut: WalkedAway, fixes: DetectFix[], steps: StepReading[] | null, split: typeof splitTrip = splitTrip): Promise<boolean> {
  const a = rec.auto!, p = a.lastPos!;
  if (!cut.walk || !store.get().autoTrack.walks) return false;
  const w = stepStopWatch(newStopWatch(cut.from), fixes.filter((f) => f.t >= cut.from), true);
  const id = await split(rec.journeyId, { ended: cut.parkedAt + 5000, from: cut.from }, 'walk', { ...newDetectState(cut.from), phase: 'walking', origin: p, originAt: cut.from, lastFixAt: now, lastPos: p, lastPosAt: a.lastPosAt, lastMovingAt: Math.max(cut.from, w.lastMovingAt), stillAnchor: w.anchor ?? p, fastInWalk: 0 }, steps).catch(() => null);
  if (!id) return false;
  parkedLook = null;
  await logAuto('saved'); await logAuto('walk', 'parked, then walked away');
  workThrough(id);
  return true;
}
const workThrough = (id: string) => { (require('./processing') as typeof import('./processing')).processJourney(id, { quiet: true }).then(() => require('./sync').requestBackup?.()).catch(() => {}); };

/** Finish was pressed by hand (and has the turn): the drive still ends at the car, however long ago that was. When, if the walk since isn't its own trip. */
export async function cutAtCar(turn?: import('./tracking').CutTurn): Promise<number | null> {
  const rec = await currentRec(), a = rec?.auto;
  if (!rec || !a?.lastPos || a.phase !== 'driving' || rec.state !== 'recording') return null;
  const now = Math.max(a.lastFixAt, Math.min(Date.now(), a.lastFixAt + 60_000)), { cut, fixes, steps } = await parked(rec, now, true);
  if (!cut || now - cut.parkedAt < 60_000 || await walkOn(rec, now, cut, fixes, steps, (...a) => splitNow(...a, turn))) return null;
  return cut.parkedAt + 5000;
}

/** On a walk, and now as fast as a car: the drive begins where they got in, and the walk ends there. 'jump': it was only the GPS. */
async function backInCar(rec: RecordingState, now: number): Promise<'drove' | 'jump' | 'unknown'> {
  const a = rec.auto!, s = await bounded(() => (require('./steps') as typeof import('./steps')).driveSteps(rec.journeyId, Math.max(rec.startedAt, now - 3600_000)), 3000), steps = s.state === 'done' && s.value?.length ? s.value : null;
  const fixes = await (await getDb()).getAllAsync<DetectFix>('SELECT t, lat, lon, speed, acc FROM points WHERE journey_id = ? AND t >= ? ORDER BY t', rec.journeyId, now - 10 * 60_000);
  const from = droveOff(fixes, steps, now);
  if (from == null) return steps && (stepsIn(steps, now - 40_000, now) ?? 0) >= 20 ? 'jump' : 'unknown';
  if (!store.get().autoTrack.enabled) return 'unknown';
  const id = await splitTrip(rec.journeyId, { ended: from, from }, 'drive', { ...newDetectState(from), phase: 'driving', origin: a.lastPos, originAt: from, lastFixAt: now, lastPos: a.lastPos, lastPosAt: a.lastPosAt, lastMovingAt: now, stillAnchor: a.lastPos }, null).catch(() => null);
  if (!id) return 'unknown';
  await logAuto('walk-saved'); await logAuto('drive', 'from a walk');
  workThrough(id);
  return 'drove';
}

/**
 * Is a walk still going? In a big building the places jump about, or are too poor to use: the steps know better. A phone that
 * has counted none of this walk (in a trolley, say, or a counter that doesn't answer) decides nothing.
 */
async function byTheSteps(rec: RecordingState, now: number, decision: Awaited<ReturnType<typeof detectIdle>>): Promise<{ state: DetectState; decision: typeof decision }> {
  const a = rec.auto!, same = { state: a, decision }, over = decision === 'end', eight = DETECT.walkStopAfter;
  if ((a.fastInWalk ?? 0) >= DETECT.fastFixesNeeded || (!over && decision !== 'none') || now - rec.startedAt < eight) return same;
  if (!over && now - (walkLook?.id === rec.journeyId ? walkLook.at : 0) < 60_000) return same;
  walkLook = { id: rec.journeyId, at: now };
  const count = async (from: number, to: number) => { const r = await bounded<number | null>(() => require('./steps').stepsBetween(rec.journeyId, from, to), 1500); return r.state === 'done' ? r.value : null; };
  const lately = await count(now - eight, now);
  if (lately == null) return same;
  if (over) return lately >= 160 ? { state: { ...a, lastMovingAt: now, lastFixAt: now }, decision: 'none' } : same;
  if (lately >= 20 || ((await count(rec.startedAt, now)) ?? 0) < 100) return same;
  const m = minutes(await (await getDb()).getAllAsync<WalkFix>('SELECT t, lat, lon, acc FROM points WHERE journey_id = ? AND t >= ? ORDER BY t', rec.journeyId, now - eight));
  if (m.some((p) => haversine([m[0].lon, m[0].lat], [p.lon, p.lat]) > 80 + (p.acc ?? 0))) return same;
  return { state: { ...a, lastMovingAt: Math.max(rec.startedAt, now - eight) }, decision: 'end' };
}
let walkLook: { id: string; at: number } | null = null;

/** On app start / when opened: did the check or journey run out while nothing arrived? */
export async function checkAutoIdle(): Promise<boolean> {
  const rec = await currentRec();
  if (!rec?.auto || rec.state === 'paused') return false;
  const d = detectIdle(rec.auto, Date.now());
  if (d === 'none') return false;
  if (d === 'end' && rec.auto.phase === 'driving') {
    const r = await parkedAndWalked(rec, Date.now(), true).catch(() => false);
    if (r) return r === true;
  }
  await act(d, rec);
  return true;
}

/** Once round the block never gets far enough away to be noticed as a walk: the steps say it was one. */
async function walkAfterAll(rec: RecordingState): Promise<DetectState | null> {
  const a = rec.auto!;
  if (!store.get().autoTrack.walks || a.phase !== 'checking' || a.fastFixes > 0) return null;
  const rows = await (await getDb()).getAllAsync<WalkFix & { speed: number | null }>('SELECT t, lat, lon, acc, speed FROM points WHERE journey_id = ? ORDER BY t', rec.journeyId);
  const pts = walkPoints(rows);
  if (pts.length < 10) return null;
  const counted = await bounded<number | null>(() => require('./steps').stepsBetween(rec.journeyId, rec.startedAt, Date.now()), 1500);
  // "Count my steps" is off: the readings that noticed them leaving still tell a short walk from nothing. They aren't saved
  const steps = counted.state === 'done' && counted.value != null ? counted.value : stepsIn(await stepReadings(), rec.startedAt, Date.now());
  const share = a.foot ? walkingShare(await stepReadings(), a.foot.from, a.lastMovingAt) : null;
  const reach = Math.max(...pts.map((p) => haversine([pts[0].lon, pts[0].lat], [p.lon, p.lat])));
  if (!walkedAnyway({ reach, meters: walkDistanceOf(pts), steps, share })) return null;
  const s = stepStopWatch(newStopWatch(rec.startedAt), rows, true);
  return { ...a, phase: 'walking', lastMovingAt: s.lastMovingAt, stillAnchor: s.anchor, fastInWalk: 0 };
}

/** Was the beginning missed? Only how far, in a straight line, is kept, to be said on the trip's page: it is never drawn or counted. */
async function noteStartGap(id: string, walk = false) {
  const parked = await kvGet<Parked | null>(ANCHOR_KEY, null);
  const first = await (await getDb()).getFirstAsync<Look>(`SELECT t, lat, lon, speed, acc FROM points WHERE journey_id = ? AND acc <= 200 AND ${OWN} ORDER BY t LIMIT 1`, id);
  const m = first && first.t >= (parked?.at ?? 0) ? startGap(parked, first, walk ? 60 : undefined) : null;
  if (m) await kvSet(`${START_GAP}${id}`, m);
}

/** How this trip was noticed: kept in memory until it is known to be a drive, then written down for the problem report (core/startNotes.ts). */
let hints: HintSeen[] = [], came = 0;
let began: { id?: string; by: StartNote['by']; hint: HintSeen | null; idle: number } | null = null;
const noted = (by: StartNote['by']) => { const b = { id: store.get().recording?.journeyId, by, hint: hints.find((h) => Date.now() - h.at < 5 * 60_000) ?? null, idle: came }; hints = []; came = 0; return b; };
/** Only written down: whatever goes wrong here, recording carries on as if it weren't asked. */
function noteHints(now: { since: number; vehicle: boolean; gps?: boolean } | null, times: number[], over: boolean) {
  try {
    if (!now && !hints.length) return;
    hints = seeHint(hints, now, times, now && hints[hints.length - 1]?.at !== now.since ? (require('./motion') as typeof import('./motion')).motionEvents() : []);
    if (over && hints.length) { came++; hints = []; }
  } catch { /* the report will say it isn't known */ }
}
const STARTS_KEY = 'diag:starts:v1';
export const startNotes = () => kvGet<StartNote[]>(STARTS_KEY, []);
/** Never waited for, and nothing depends on it. Distances and seconds only: no place is kept. */
async function noteStart(id: string) {
  const b = began?.id === id ? began : null; began = null;
  const M = require('./motion') as typeof import('./motion'), parked = await kvGet<(Parked & { acc?: number | null }) | null>(ANCHOR_KEY, null);
  const first = await (await getDb()).getFirstAsync<Look>(`SELECT t, lat, lon, speed, acc FROM points WHERE journey_id = ? AND ${OWN} ORDER BY t LIMIT 1`, id);
  if (!first) return;
  const known = parked?.acc != null && first.acc != null && first.t >= parked.at, least = known ? plainlyApart(parked.acc!, first.acc!) : 0;
  const d = known ? haversine([parked.lon, parked.lat], [first.lon, first.lat]) : 0, s = (t: number | undefined) => (b?.hint && t != null ? Math.round((t - b.hint.at) / 1000) : null);
  const android = Platform.OS === 'android', battery = android ? (() => { try { return require('expo-battery') as typeof import('expo-battery'); } catch { return null; } })() : null;
  const ask = async (f: () => Promise<boolean>) => { const r = await bounded(f, 3000); return r.state === 'done' && typeof r.value === 'boolean' ? r.value : null; };
  const limited = battery ? await ask(() => battery.isBatteryOptimizationEnabledAsync()) : null, saver = battery ? await ask(() => battery.isLowPowerModeEnabledAsync()) : null;
  const n: StartNote = {
    t: first.t, by: b?.by ?? 'unknown', hint: b?.hint?.hint ?? null, toLook: s(b?.hint?.look), toPoint: s(first.t), idle: b?.idle ?? 0, vehicle: vehicleAfter(M.motionEvents(), first.t),
    missed: known && d >= least && d <= 20_000 ? Math.round(d / 10) * 10 : null, ...(known && d < least ? { under: Math.ceil(least / 10) * 10 } : {}),
    ...(android ? { fired: firedNear(M.sensorLog(), first.t) } : {}), sensor: M.sensorSaid(), activity: android && M.motionSupported() ? M.motionAllowed() : null, unrestricted: limited == null ? null : !limited, saver,
  };
  await kvSet(STARTS_KEY, [...(await startNotes()), n].slice(-10));
}

/** They walked to the car first: the drive begins there. The walk's points stay on the phone, no part of the drive. */
async function beganAtCar(rec: RecordingState): Promise<boolean> {
  const db = await getDb();
  const fixes = await db.getAllAsync<DetectFix>('SELECT t, lat, lon, speed, acc FROM points WHERE journey_id = ? ORDER BY t', rec.journeyId);
  const at = beganDriving(fixes, await driveStepsOf(rec, rec.startedAt) ?? [], !!rec.auto?.foot);
  // asking for the steps can take seconds: finished, paused or discarded meanwhile, the trip stays as it was saved
  if (at == null || !stillRecording(rec.journeyId)) return false;
  const kept = await db.runAsync("UPDATE journeys SET own_from = ?, started_at = ? WHERE id = ? AND status = 'recording'", at, at, rec.journeyId);
  if (!kept.changes) return false;
  await updateRec(rec.journeyId, (r) => ({ ...r, startedAt: at }));
  return true;
}

async function act(decision: ReturnType<typeof detectIdle>, rec: NonNullable<Awaited<ReturnType<typeof currentRec>>>) {
  if (decision === 'abandon') {
    const walked = await walkAfterAll(rec).catch(() => null);
    if (walked) return act('walk', { ...rec, auto: walked });
  }
  // every change applies only if this is still the trip being recorded (it may have been finished)
  const keep = (r = rec) => updateRec(rec.journeyId, (now) => ({ ...now, auto: r.auto, ...(r.activity ? { activity: r.activity } : {}) }));
  if (decision === 'none') {
    await keep();
    return;
  }
  if (decision === 'confirm') {
    if (!(await keep())) return;
    require('./steps').dropStepCount(rec.journeyId);
    await logAuto('drive'); gpsRuns = { at: 0, n: 0 };
    // walked there first: nothing of the drive is missing
    if (!(await beganAtCar(rec).catch(() => false))) await noteStartGap(rec.journeyId).catch(() => {});
    noteStart(rec.journeyId).catch(() => {});
    await kvSet(MISSES_KEY, []);
    await syncUpdates(); // update the notification
    return;
  }
  if (decision === 'walk') {
    // a real walk: keep recording it as a walk (never colours roads, never counts as driving)
    if (!(await keep({ ...rec, activity: 'walk' }))) return;
    await logAuto('walk'); gpsRuns = { at: 0, n: 0 };
    const db = await getDb();
    await db.runAsync("UPDATE journeys SET activity = 'walk' WHERE id = ?", rec.journeyId);
    await noteStartGap(rec.journeyId, true).catch(() => {});
    if (rec.auto?.foot?.steps) await kvSet(`${START_STEPS}${rec.journeyId}`, rec.auto.foot.steps).catch(() => {});
    await syncUpdates(); // (its steps have been counted since the check began: startAutoCheck)
    return;
  }
  if (decision === 'abandon') {
    // not a drive: forget everything about it
    const misses = await kvGet<number[]>(MISSES_KEY, []);
    await kvSet(MISSES_KEY, [...misses.filter((t) => Date.now() - t < 3600_000), Date.now()]);
    if (!(await keep())) return;
    await logAuto('not-drive');
    await discardJourney(); // sets the next zone
    return;
  }
  // 'end': save the journey; roads are coloured now if online, otherwise when back online
  if (!(await keep())) return;
  if (rec.auto?.phase !== 'walking') {
    // an automatic "drive" that never left the spot (a wake-up after parking, one stray fix):
    // nothing was driven, so it isn't kept as an empty "Short trip" in the journal
    const db = await getDb();
    const pts = await db.getAllAsync<{ t: number; lat: number; lon: number }>('SELECT t, lat, lon FROM points WHERE journey_id = ? ORDER BY t', rec.journeyId);
    if (autoFalseStart(pts.map((p) => [p.lon, p.lat] as [number, number]), pts.map((p) => p.t))) {
      await logAuto('not-drive');
      await discardJourney();
      return;
    }
  }
  const id = await finishJourney({ by: 'auto' }); // sets the next zone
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
  const mine = over;
  // what the phone noticed meanwhile (the zone that went with the trip, say) was about the place before this one
  try { await waitFromHere(); } finally { if (mine) { movedAt = Date.now(); mine.settled(); } }
}
async function waitFromHere() {
  const s = store.get().autoTrack;
  await bounded(guarding, 6000); // the zone that travelled with the trip can't arrive after this one
  guard = null;
  if (await currentRec()) return; // the next trip has begun already
  if (!watchingOn(s)) return stopZone();
  // asleep between trips, the service and its notice stay until this is done. It has listened all along: a phone that still knows
  // no place won't soon, and the wide zone that travelled with the trip stays round its last one (guardTrip)
  await armHere(true, sleepsBetween() ? 4000 : undefined);
}

/** The store version: woken because a trip may have begun. `seed`: the first places since. */
async function beginWoken(seed: Location.LocationObject[], via: 'zone' | 'movement' | 'opened') {
  const now = Date.now(), s = store.get().autoTrack, M = require('./motion') as typeof import('./motion');
  const door = await kvGet<Parked | null>(ANCHOR_KEY, null), set = s.walks && door ? leftWalking(M.motionEvents(), now) : null;
  // the zone's own message can come after the first places. No "in a vehicle" since they stopped, nor walking: then it was the zone
  const ride = M.motionEvents().some((e) => e.e === 'transition' && e.x === 'enter' && e.a === 'vehicle' && e.t <= now && now - e.t < 5 * 60_000 && e.t >= (door?.at ?? 0));
  const zone = via === 'zone' || (via === 'movement' && set == null && !ride);
  const auto = () => (door && set != null ? newFootState(now, [door.lon, door.lat], { from: Math.max(set, door.at), steps: 0 }) : newDetectState(now));
  let started = await startAutoCheck(auto(), store.get().settings.defaultRole, seed);
  if (started === 'failed') { // the service may still be on its way up
    await new Promise((r) => setTimeout(r, WOKEN.again));
    started = await startAutoCheck(auto(), store.get().settings.defaultRole, seed);
  }
  if (started === 'busy') return;
  if (started === 'started') { blockedAt = 0; began = noted(zone ? 'fence' : via === 'movement' ? 'woken by movement' : 'unknown'); await logAuto('checking', zone ? 'woken: you left the place you stopped' : via === 'opened' ? 'the app was opened on the way' : set != null ? 'woken: walking' : 'woken: in a vehicle'); return; }
  // the next places try again; said once for one setting-off, not for every few seconds of it
  const first = Date.now() - blockedAt > WOKEN.quiet;
  if (first) {
    blockedAt = Date.now();
    await logAuto('blocked', blockedDetail(via));
    await notifyPossibleDrive().catch(() => {});
  }
  if (first || via === 'zone') await armHere(); // a new zone from here: another chance a little further on
}
let blockedAt = 0;
export const WOKEN = { again: 1500, quiet: 5 * 60_000 };

/** Where the last trip ended, if that was just now: its own last place. */
async function lastPoint(): Promise<Location.LocationObject | null> {
  const p = await (await getDb()).getFirstAsync<{ t: number; lat: number; lon: number; acc: number | null }>('SELECT t, lat, lon, acc FROM points WHERE journey_id = (SELECT id FROM journeys ORDER BY started_at DESC LIMIT 1) AND t > ? AND t <= ? ORDER BY t DESC LIMIT 1', Date.now() - 10 * 60_000, Date.now()).catch(() => null);
  return p && (p.acc ?? 0) <= 100 ? { timestamp: p.t, coords: { latitude: p.lat, longitude: p.lon, accuracy: p.acc, speed: null } } as Location.LocationObject : null;
}

/** `after`: a trip has just ended, so the place on file is where it began. `wait`: for a place, when none is known. */
async function armHere(after = false, wait = 20_000) {
  // Watching begins before the search for a position, which can take 24 seconds: Android refuses to let it
  // start once the app has been left. Until the position is found, its first fix is where it watches from
  // (the last place could be far away, and being here would look like setting off).
  if (wantsWatcher() && !sleepsBetween() && !watcherInProcess && !(await watchRunning())) {
    const before = await kvGet<unknown>(ANCHOR_KEY, null);
    await kvSet(ANCHOR_KEY, null);
    if (!(await ensureWatcher()) && before) await kvSet(ANCHOR_KEY, before);
  }
  // indoors or with GPS lost the phone may never answer: watch without a fresh position then
  const known = await bounded(() => Location.getLastKnownPositionAsync({ maxAge: 3 * 60_000, requiredAccuracy: 300 }), 4000);
  let pos = known.state === 'done' ? known.value : null;
  if (!pos && sleepsBetween()) pos = await lastPoint(); // no waiting: the service stops once this is done
  // a minute old (a paused trip is only looked at that often) can be a kilometre back
  const here = (p: Location.LocationObject) => kvSet(ANCHOR_KEY, { lat: p.coords.latitude, lon: p.coords.longitude, at: Date.now(), acc: p.coords.accuracy ?? null });
  if (!pos || (!sleepsBetween() && Date.now() - pos.timestamp > 15_000)) {
    if (pos) await here(pos); // the phone can end the app before it answers
    const fresh = await bounded(() => Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced, mayShowUserSettingsDialog: false }), pos ? 8000 : wait);
    if (fresh.state === 'done' && fresh.value && (!pos || (fresh.value.coords.accuracy ?? 999) <= 300)) pos = fresh.value;
  }
  if (!pos) { if (after && wantsWatcher()) await kvSet(ANCHOR_KEY, null); await logAuto('no-position'); await ensureWatcher(); return; } // (the watch's next look says where)
  await here(pos);
  if (!sleepsBetween()) await ensureWatcher();
  const misses = await kvGet<number[]>(MISSES_KEY, []), radius = zoneRadius(misses, Date.now());
  await setZone(pos.coords.latitude, pos.coords.longitude, sleepsBetween() ? asleepZone(radius, !!store.get().autoTrack.walks) : radius);
  if (sleepsBetween()) await ensureWatcher(); // the zone first: after this nothing holds the app awake
  await logAuto('watching');
}

/** Is everything in place for the next drive to be recorded by itself? */
export async function autoReadiness(): Promise<{ key: string; ok: boolean | null; text: string; fix?: 'permissions' | 'settings' | 'battery' | 'resume' | 'arm' | 'motion' }[]> {
  const s = store.get().autoTrack;
  const p = await permissionStatus();
  const watching = await Location.hasStartedGeofencingAsync(ZONE_TASK).catch(() => false);
  const rec = await currentRec();
  const watcherOn = await watchRunning();
  const log = await autoLog();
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
      { key: 'notify', ok: p.notifications, text: p.notifications ? 'Notifications allowed (for the recording notice)' : 'Notifications are off: Android needs them to show recording is on', fix: 'settings' as const },
      { key: 'battery', ok: null, text: 'Battery: set Road Less Travelled to “Unrestricted” (Android can’t tell the app)', fix: 'battery' as const },
      ...(require('./motion').motionSupported() ? [require('./motion').motionAllowed()
        ? { key: 'motion', ok: true, text: sleepsBetween() ? 'Movement sensing on: the phone can wake the app when you set off' : 'Movement sensing on: recording comes back if Android closes the app' }
        : { key: 'motion', ok: false, text: sleepsBetween() ? 'Allow “Physical activity” so trips are noticed sooner, and short ones aren’t missed' : 'Allow “Physical activity” so recording comes back if Android closes the app', fix: 'motion' as const }] : []),
    ] : []),
    ...(watchingOn(s) && !rec ? [sleepsBetween()
      ? { key: 'watching', ok: watching && watcherOn, text: watching && watcherOn ? 'Ready: your phone will wake the app when you leave here. Nothing runs until then' : 'Not ready yet: tap to start from here', fix: 'arm' as const }
      : Platform.OS === 'android'
      ? { key: 'watching', ok: watcherOn, text: watcherOn ? 'Watching quietly in the background (the “Ready for your next…” notification)' : 'Not watching yet: tap to start', fix: 'arm' as const }
      : { key: 'watching', ok: watching, text: watching ? `Watching for your next ${s.enabled ? 'drive' : 'walk'}` : 'Not watching yet: tap to start from here', fix: 'arm' as const }] : []),
    ...(watchingOn(s) ? [proven(log)] : []),
    ...(rec?.state === 'paused' ? [{ key: 'rec', ok: false, text: 'A trip is paused: nothing is recorded until you press Resume or Finish' }] : rec ? [{ key: 'rec', ok: true, text: rec.auto?.phase === 'checking' ? 'Checking whether you’re driving or walking right now' : rec.activity === 'walk' ? 'Recording a walk right now' : 'Recording a journey right now' }] : []),
  ];
}

export const zoneRunning = () => Location.hasStartedGeofencingAsync(ZONE_TASK);
export async function armNow() { await armHere(); }

/**
 * Has automatic recording actually worked on this phone? Set up correctly isn't the same as
 * proven: after a failed start, never promise the next trip will be recorded.
 */
export function proven(log: AutoLogEntry[], now = Date.now()): { key: string; ok: boolean | null; text: string } {
  const okAt = Math.max(0, ...log.filter((x) => x.e === 'drive' || x.e === 'walk' || x.e === 'saved' || x.e === 'walk-saved').map((x) => x.t));
  const fails = log.filter((x) => (x.e === 'blocked' || x.e === 'wake-refused') && x.t > okAt && now - x.t < 48 * 3600_000);
  if (fails.length) {
    const why = fails[fails.length - 1].d;
    return { key: 'proven', ok: false, text: `Recording couldn’t start by itself ${fails.length} time${fails.length === 1 ? '' : 's'} recently${why ? ` (${why})` : ''}. Take a short trip to check it now works` };
  }
  const missed = log.filter((x) => x.e === 'missed' && x.t > okAt && now - x.t < 48 * 3600_000).length;
  if (missed) return { key: 'proven', ok: false, text: `${missed === 1 ? 'A trip was' : `${missed} trips were`} missed recently. It’s watching again now; for a trip that matters, press Start yourself` };
  if (!okAt) return { key: 'proven', ok: null, text: 'Not yet confirmed on this phone: a short trip will show it works' };
  const when = new Date(okAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  return { key: 'proven', ok: true, text: `Last started by itself: ${when}` };
}

async function stopZone() {
  if (await Location.hasStartedGeofencingAsync(ZONE_TASK).catch(() => false)) await Location.stopGeofencingAsync(ZONE_TASK).catch(() => {});
}

// ─────────────────────────────── one-tap fallback notification
/** Last resort when recording genuinely couldn't start: only for drives, never while paused, once and silently for each (notices.ts). */
async function notifyPossibleDrive() {
  const s = store.get().autoTrack;
  if (!s.enabled || !isAutoActive(s)) return;
  await (require('./notices') as typeof import('./notices')).notifyMissed(PROMPT_ID, 'Recording didn’t start by itself',
    'Once you’ve stopped safely, open Road Less Travelled to record or check automatic recording.', 'roadlesstravelled://track?action=start');
}

const PAUSED_SAID = 'auto:pausedSaid', PAUSED_TITLE = 'Your trip is paused';
const thisPause = (rec: RecordingState) => `${rec.journeyId}:${rec.pausedAt ?? 0}`;
const pausedNote = (on: boolean) => (require('./recordingNote') as typeof import('./recordingNote')).showDriving(on);
/**
 * A trip left paused isn't touched: only they know whether it is over. That this drive isn't being recorded is said once: on
 * the map, and on the notice that is up already, or one of its own if there is none to say it on.
 */
async function sayTripPaused(rec: RecordingState) {
  const s = store.get().autoTrack, which = thisPause(rec);
  if (s.pausedUntil && s.pausedUntil > Date.now()) return;
  pausedNote(true);
  if ((await kvGet<string | null>(PAUSED_SAID, null)) === which) return;
  if (!(await droveOnPaused(rec))) await logAuto('trip-paused');
  const N = require('./notices') as typeof import('./notices');
  if (!(await N.noticesOn())) return;
  const words = { title: PAUSED_TITLE, body: rec.activity === 'walk' ? 'So this drive isn’t being recorded. Tap to finish your walk.' : 'Tap to carry on.', link: 'roadlesstravelled://track?action=open' };
  const said = (await (require('./motion') as typeof import('./motion')).tripPaused(words)) || (await N.notifyMissed(PROMPT_ID, words.title, words.body, words.link, false));
  const now = await currentRec(); // resumed or finished while it was being put up
  if (now?.state !== 'paused' || thisPause(now) !== which) { await takePausedAway(); return; }
  if (said) await kvSet(PAUSED_SAID, which);
}
/** Has it been noticed already that they drove on with this trip paused? */
export const droveOnPaused = async (rec: RecordingState) => rec.state === 'paused' && (await autoLog()).some((x) => x.e === 'trip-paused' && x.t >= (rec.pausedAt ?? 0));
async function takePausedAway() {
  await (require('./motion') as typeof import('./motion')).tripPaused(null);
  const N = require('expo-notifications') as typeof import('expo-notifications');
  for (const n of (await N.getPresentedNotificationsAsync?.().catch(() => [])) ?? []) if (n?.request?.content?.title === PAUSED_TITLE && n.request.identifier === PROMPT_ID) await N.dismissNotificationAsync(PROMPT_ID).catch(() => {});
}
/** Resumed, finished or thrown away: nothing says it is paused any more. */
export async function pauseOver() {
  pausedLooks = [];
  pausedNote(false);
  if (await kvGet<unknown>(PAUSED_LOOKS, null)) await kvSet(PAUSED_LOOKS, null);
  if (!(await kvGet<string | null>(PAUSED_SAID, null))) return;
  await takePausedAway();
  await kvSet(PAUSED_SAID, null);
}
/**
 * What the quiet watch sees while a trip is paused, only to tell a drive from a wait. On the phone too until the pause is over:
 * after an update, or when the phone had closed the app, Android starts the app anew for every look, and ends it again.
 */
let pausedLooks: Seen[] = [];
const PAUSED_LOOKS = 'auto:pausedLooks';
export async function onPausedFixes(locations: Location.LocationObject[]) {
  const rec = await currentRec(), since = rec?.pausedAt ?? 0;
  if (rec?.state !== 'paused') return;
  if (!pausedLooks.length) pausedLooks = await kvGet<Seen[]>(PAUSED_LOOKS, []);
  if (!pausedLooks.length || pausedLooks[0].t < since - 60_000) {
    // where it was paused: pressed by mistake on the way, the drive shows one look sooner
    const last = await (await getDb()).getFirstAsync<Seen>('SELECT t, lat, lon, acc FROM points WHERE journey_id = ? AND t BETWEEN ? AND ? ORDER BY t DESC LIMIT 1', rec.journeyId, since - 60_000, since).catch(() => null);
    pausedLooks = last ? [{ ...last, speed: null }] : [];
  }
  const all = [...pausedLooks, ...locations.map(asLook).filter((l) => l.t >= since)], last = Math.max(0, ...all.map((l) => l.t));
  const now = pausedLooks = all.filter((l) => last - l.t < 10 * 60_000).slice(-20);
  await kvSet(PAUSED_LOOKS, now).catch(() => {});
  const still = await currentRec(); // resumed or finished while that was being written
  if (still?.state !== 'paused' || thisPause(still) !== thisPause(rec)) { await kvSet(PAUSED_LOOKS, null).catch(() => {}); return; }
  if (plainlyDriving(now)) await sayTripPaused(rec);
}

/** Clear the fallback notification once recording is running (or over). */
export async function dismissDrivePrompt() {
  if (Platform.OS !== 'android') return;
  const N = require('expo-notifications');
  await N.dismissNotificationAsync?.(PROMPT_ID).catch(() => {});
  // also any copy posted under another id (a background job may have posted it)
  const shown = await N.getPresentedNotificationsAsync?.().catch(() => []) ?? [];
  for (const n of shown) if (n?.request?.content?.title === 'Recording didn’t start by itself') await N.dismissNotificationAsync(n.request.identifier).catch(() => {});
}

/**
 * Android watcher fixes (nothing recording): has the phone left where it stopped? Then start a
 * check, exactly as leaving the zone does. Only rough positions are used here and none are kept.
 */
/** the watch's last few looks, while this app process lives: the ones on the way out become a trip's first points */
let looks: { look: Look; l: Location.LocationObject }[] = [];
/** runs of closer looks in a row that came to nothing */
let idle = { n: 0, at: 0 };
/** when GPS was last tried for someone walking about who hadn't left, and how often in a row */
let gpsRuns: GpsRuns = { at: 0, n: 0 }, gpsStart = 0;
const gpsBegan = (t: number, at = t) => { gpsStart = t; gpsRuns = { at, n: gpsRuns.n + 1, was: gpsRuns.here, here: gpsRuns.here }; };
const asLook = (l: Location.LocationObject): Look => ({ t: l.timestamp, lat: l.coords.latitude, lon: l.coords.longitude, speed: l.coords.speed ?? null, acc: l.coords.accuracy ?? null });

export async function onWatchFixes(locations: Location.LocationObject[]) {
  let s = store.get().autoTrack;
  if (!wantsWatcher(s)) return;
  if (s.pausedUntil) {
    if (s.pausedUntil > Date.now()) return;
    await ridesFrom(s.pausedUntil);
    await saveAutoTrack({ ...s, pausedUntil: null }); // the pause is over: carry on by itself
    s = store.get().autoTrack;
    await ensureWatcher();
  }
  if (deciding) await bounded(deciding, 25_000); // (a batch may take 30 seconds)
  if (deciding || (await currentRec())) return; // still opening: the next look is a minute away, and a false trip would hide a missed one
  if (sleepsBetween()) {
    const seen = locations.filter((l) => l.timestamp > sleptAt && Date.now() - l.timestamp < 5 * 60_000 && (l.coords.accuracy ?? 999) <= 100);
    return seen.length ? beginWoken(seen, 'movement') : undefined;
  }
  await restoreZone();
  const anchor = await kvGet<{ lat: number; lon: number; at: number } | null>(ANCHOR_KEY, null);
  const misses = await kvGet<number[]>(MISSES_KEY, []);
  if (!anchor) {
    const l = locations.find((x) => (x.coords.accuracy ?? 999) <= 200);
    if (l) await kvSet(ANCHOR_KEY, { lat: l.coords.latitude, lon: l.coords.longitude, at: l.timestamp, acc: l.coords.accuracy ?? null });
    return;
  }
  // a late batch from the journey that just ended (timed before we started watching from here) is not a new departure
  const M = require('./motion') as typeof import('./motion'), now = M.quickNow(), quick = now && { ...now, idle: Date.now() - idle.at < 30 * 60_000 ? idle.n : 0 };
  if (!now && !store.get().recording) M.quickLooks(true); // asked already: nothing happens. Refused, or in a new process: asked again
  const steps = s.walks ? await stepReadings() : [], hour = Date.now() - 3600_000;
  if (gpsRuns.n && satDown(steps, gpsStart, Date.now())) gpsRuns = { at: 0, n: 0 };
  // one Android began by itself ("walking") counts too, but doesn't hold up the app's own
  if (now?.gps && !now.vehicle && now.since - gpsStart > 5000) gpsBegan(now.since, gpsRuns.at);
  const foot = steps.length ? { steps, misses: misses.filter((t) => t > hour).length, gpsAt: gpsRuns.at, runs: gpsRuns.n, was: gpsRuns.was, now: Date.now() } : null;
  const r = watchLooks(looks.map((x) => x.look), locations.map(asLook), anchor, zoneRadius(misses, Date.now()), quick, foot);
  const all = new Map([...looks, ...locations.map((l) => ({ look: asLook(l), l }))].map((x) => [x.look.t, x]));
  looks = r.looks.map((x) => all.get(x.t)!);
  noteHints(now, locations.map((l) => l.timestamp), !!(r.calm || r.enough));
  if (r.calm || r.enough) { idle = { n: (quick?.idle ?? 0) + 1, at: Date.now() }; M.calmLooks(r.enough || idle.n > QUICK.idle ? QUICK.rest : 0); }
  if (now?.gps) gpsRuns.here = r.looks.filter((l) => l.t >= now.since && (l.acc ?? 999) <= 60).pop() ?? gpsRuns.here;
  if (r.closer) { gpsBegan(Date.now()); M.closerOnFoot(); }
  if (!r.go) return;
  idle = { n: 0, at: 0 };
  const via = 'watcher';
  // the looks from this departure on are real measured points: they start the journey
  const left = r.onFoot ? footStart(steps, anchor, r.go[0], Date.now()) : null;
  const started = await startAutoCheck(left ? newFootState(Date.now(), [anchor.lon, anchor.lat], left) : newDetectState(Date.now()), store.get().settings.defaultRole, r.go.map((x) => all.get(x.t)!.l), left ? steps : []);
  if (started === 'started') began = noted(quick ? 'closer look' : 'slow look');
  if (started === 'started') await logAuto('checking', left ? `on foot, by the phone’s steps: ${r.go.length} looks on the way out` : quick ? `closer looks after ${quick.vehicle ? '“in a vehicle”' : 'movement'}: ${r.go.length} on the way out` : undefined);
  else if (started === 'busy') return; // another start won: not a failure, nothing to report
  else {
    await logAuto('blocked', blockedDetail(via));
    await notifyPossibleDrive().catch(() => {});
  }
}
