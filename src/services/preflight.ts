import * as FileSystem from 'expo-file-system/legacy';
import * as Location from 'expo-location';
import { Platform } from 'react-native';
import { bounded } from '../core/bounded';
import { describeSensor, describeStart } from '../core/startNotes';
import { getDb } from '../data/db';
import { store, toast } from '../state/store';
import { AutoLogEntry, autoLog, autoTrackLabel, isAutoActive, proven, sleepsBetween, startNotes, wantsWatcher, watchRunning, watchingOn, zoneRunning } from './autoTrack';
import { appBuildLabel } from './buildInfo';
import { describeLaunch, recentLaunches } from './diagnostics';
import { describeIncidents, incidents, note, redact } from './incidents';
import { permissionStatus } from './tracking';

/**
 * "Will the next trip be recorded?", answered in one place from what the phone reports right now.
 * Each check is independent and has its own time limit: one the phone doesn't answer is shown as
 * unknown, never as fine, and never holds up the others.
 */
export type CheckKey = 'saving' | 'space' | 'location' | 'services' | 'background' | 'precise' | 'notify' | 'battery' | 'saver' | 'motion' | 'steps' | 'watching' | 'proven' | 'auto' | 'trip';
export type CheckFix = 'permissions' | 'settings' | 'location-settings' | 'battery' | 'motion' | 'steps' | 'arm' | 'storage' | 'auto' | 'trip';
export interface Check {
  key: CheckKey;
  /** ok: fine · fix: recording won't work properly until it's changed · warn: works, but at risk · unknown: the phone didn't say ·
   *  note: as somebody chose it, and worth knowing all the same */
  state: 'ok' | 'fix' | 'warn' | 'unknown' | 'note';
  title: string;
  text: string;
  fix?: CheckFix;
}

/** An hour of recording takes well under 1 MB; the rest is room for the phone itself and photos. */
export const SPACE = { stop: 100e6, low: 500e6 };
const TIMEOUT = 4000;

async function ask<T>(work: () => Promise<T>): Promise<T | undefined> {
  const r = await bounded(work, TIMEOUT);
  return r.state === 'done' ? r.value : undefined;
}

export const freeSpace = () => ask(async () => {
  const n = await FileSystem.getFreeDiskStorageAsync();
  return Number.isFinite(n) && n > 0 ? n : undefined;
});

export function spaceCheck(free: number | undefined): Check {
  const base = { key: 'space' as const, title: 'Storage space' };
  if (free == null) return { ...base, state: 'unknown', text: 'The phone didn’t say how much space is free.' };
  const left = free >= 1e9 ? `${(free / 1e9).toFixed(free >= 10e9 ? 0 : 1)} GB free` : `${Math.round(free / 1e6)} MB free`;
  if (free < SPACE.stop) return { ...base, state: 'fix', fix: 'storage', text: `Only ${left}. A trip may not be saved. Free some space first: photos and videos usually take the most. Don’t clear this app’s data.` };
  if (free < SPACE.low) return { ...base, state: 'warn', fix: 'storage', text: `${left}. Enough to record, but free some space soon. Don’t clear this app’s data.` };
  return { ...base, state: 'ok', text: left };
}

/** Can a trip be written to the phone? Writes and removes one small note of its own. */
async function savingCheck(): Promise<Check> {
  const base = { key: 'saving' as const, title: 'Saving trips' };
  const r = await bounded(async () => {
    const db = await getDb();
    const v = JSON.stringify(Date.now());
    await db.runAsync("INSERT OR REPLACE INTO kv (k, v) VALUES ('preflight:probe', ?)", v);
    const back = await db.getFirstAsync<{ v: string }>("SELECT v FROM kv WHERE k = 'preflight:probe'");
    await db.runAsync("DELETE FROM kv WHERE k = 'preflight:probe'");
    return back?.v === v;
  }, TIMEOUT);
  if (r.state === 'done' && r.value) return { ...base, state: 'ok', text: 'The app can save to this phone.' };
  // slow is not broken: right after opening, the app can be too busy to answer in time
  if (r.state === 'late') return { ...base, state: 'unknown', text: 'The app was too busy to finish a test save. It will check again by itself. If this stays, restart the phone.' };
  return { ...base, state: 'fix', fix: 'storage', text: 'A test save didn’t work. Your saved trips aren’t affected. Check the phone’s free space, then restart the phone.' };
}

/**
 * Not the last word yet, so worth another look by itself: the test save hadn't answered in time, or automatic recording
 * was only just switched on and the phone hasn't begun watching (a moment earlier this said "Not ready to record").
 */
export const settling = (checks: Check[] | null) => ({
  saving: !!checks?.some((c) => c.key === 'saving' && c.state === 'unknown'),
  watching: !!checks?.some((c) => c.key === 'watching' && c.state !== 'ok'),
});

export async function preflight(): Promise<Check[]> {
  const android = Platform.OS === 'android';
  const always = android ? 'Allow all the time' : 'Always';
  const s = store.get();
  const battery = android ? (() => { try { return require('expo-battery') as typeof import('expo-battery'); } catch { return null; } })() : null;
  const [saving, free, perms, fg, restricted, saver, motion, steps, watching, log] = await Promise.all([
    savingCheck(),
    freeSpace(),
    ask(permissionStatus),
    ask(() => Location.getForegroundPermissionsAsync()) as Promise<any>,
    battery ? ask(() => battery.isBatteryOptimizationEnabledAsync()) : undefined,
    battery ? ask(() => battery.isLowPowerModeEnabledAsync()) : undefined,
    ask(async () => { const M = require('./motion'); return M.motionSupported() ? !!M.motionAllowed() : null; }),
    ask(() => require('./steps').stepsReady() as Promise<'on' | 'off' | 'blocked' | 'none'>),
    ask(() => (sleepsBetween() ? Promise.all([watchRunning(), zoneRunning()]).then((x) => x.every(Boolean)) : android ? watchRunning() : zoneRunning())) as Promise<boolean | undefined>,
    ask(autoLog),
  ]);
  const yes = (v: boolean | undefined, good: string, bad: string, fix: CheckFix, key: CheckKey, title: string, bad_: 'fix' | 'warn' = 'fix'): Check =>
    v == null ? { key, title, state: 'unknown', text: 'The phone didn’t answer. Check again in a moment.', fix } : v ? { key, title, state: 'ok', text: good } : { key, title, state: bad_, text: bad, fix };
  const accuracy = fg ? (android ? fg.android?.accuracy !== 'coarse' : fg.ios?.accuracy !== 'reduced') : undefined;
  const out: Check[] = [
    saving,
    spaceCheck(free),
    yes(perms?.servicesEnabled, 'Your phone’s Location is on.', 'Your phone’s Location is turned off.', 'location-settings', 'services', 'Phone location'),
    yes(perms?.foreground, 'Allowed.', 'Needed to record trips.', 'permissions', 'location', 'Location permission'),
    yes(perms?.background, 'Recording carries on with the screen locked or another app open.', `Trips you start by hand are recorded, but stop if the phone closes the app, and automatic recording doesn’t work. Choose “${always}” to be safe.`, 'permissions', 'background', `Location: ${always}`, watchingOn(s.autoTrack) ? 'fix' : 'warn'),
    yes(accuracy, 'On.', 'Turn on Precise location: without it, roads and walks can’t be measured.', 'settings', 'precise', 'Precise location'),
  ];
  if (android) {
    out.push(yes(perms?.notifications, 'Allowed, so you can see when you’re being recorded.', 'Allow notifications, so you can see when you’re being recorded, and be told if a drive can’t be.', 'settings', 'notify', 'Notifications', 'warn'));
    out.push(restricted == null
      ? { key: 'battery', title: 'Battery use', state: 'unknown', fix: 'battery', text: 'Check that Road Less Travelled is set to “Unrestricted”, so the phone doesn’t put it to sleep.' }
      : restricted
        ? { key: 'battery', title: 'Battery use', state: 'warn', fix: 'battery', text: 'Set Road Less Travelled to “Unrestricted”. Otherwise the phone may put it to sleep part-way through a trip.' }
        : { key: 'battery', title: 'Battery use', state: 'ok', text: 'Unrestricted.' });
    if (saver) out.push({ key: 'saver', title: 'Power saving mode', state: 'warn', fix: 'battery', text: 'Power saving is on. It can make location less accurate with the screen locked.' });
    if (motion != null) out.push(yes(motion, 'Allowed.', sleepsBetween() ? 'Allow “Physical activity”, so automatic recording notices you setting off sooner and doesn’t miss short trips.' : 'Allow “Physical activity”, so automatic recording can come back if the phone closes the app.', 'motion', 'motion', 'Movement sensing', 'warn'));
  }
  if (steps === 'on') out.push({ key: 'steps', title: 'Step counting', state: 'ok', text: 'On: for each day, and for walks.' });
  if (steps === 'blocked') out.push({ key: 'steps', title: 'Step counting', state: 'warn', fix: 'steps', text: 'Turned on in the app, but the phone isn’t allowing it. Days and walks won’t show steps.' });
  const a = s.autoTrack, active = isAutoActive(a);
  // left paused, perhaps days ago: nothing else is recorded meanwhile, by itself or by hand
  if (s.recording?.state === 'paused') out.push({ key: 'trip', title: 'A trip is paused', state: 'fix', fix: 'trip', text: 'Nothing is recorded until you press Resume or Finish on the map.' });
  if (!watchingOn(a)) out.push({ key: 'auto', title: 'Automatic recording', state: 'note', fix: 'auto', text: 'Off. Trips are recorded only when you press Start.' });
  else if (!active) out.push({ key: 'auto', title: 'Automatic recording', state: 'note', fix: 'auto', text: `${autoTrackLabel(a)}. Until then, only trips you start yourself are recorded.` });
  else if (!a.enabled) out.push({ key: 'auto', title: 'Automatic recording', state: 'note', fix: 'auto', text: 'Only for walks. Drives are recorded only when you press Start.' });
  if (wantsWatcher(s.autoTrack) || (!android && (s.autoTrack.enabled || s.autoTrack.walks) && isAutoActive(s.autoTrack))) {
    if (!s.recording && active) out.push(yes(watching, 'Watching for your next trip.', 'Not watching for your next trip yet.', 'arm', 'watching', 'Watching for trips'));
    const p = proven((log ?? []) as AutoLogEntry[]);
    if (active) out.push({ key: 'proven', title: 'Starting by itself', state: p.ok === true ? 'ok' : p.ok === false ? 'warn' : 'unknown', text: `${p.text}.` });
  }
  return out;
}

export interface Verdict { state: 'ready' | 'risk' | 'not-ready'; title: string; text: string }
export function verdict(checks: Check[]): Verdict {
  const n = (s: Check['state']) => checks.filter((c) => c.state === s).length;
  const things = (k: number) => `${k} ${k === 1 ? 'thing' : 'things'}`;
  if (n('fix')) return { state: 'not-ready', title: 'Not ready to record', text: `${things(n('fix'))} to fix first.` };
  const risk = n('warn') + checks.filter((c) => c.state === 'unknown' && c.key !== 'proven').length;
  if (risk) return { state: 'risk', title: 'Ready, with a risk', text: `Recording will work, but ${things(risk)} could affect it.` };
  const only = checks.find((c) => c.key === 'auto' && c.state === 'note');
  if (only) return { state: 'ready', title: 'Ready when you press Start', text: only.text.startsWith('Only') ? 'Drives aren’t recorded by themselves.' : 'Nothing is recorded by itself right now.' };
  return { state: 'ready', title: 'Ready to record', text: 'Your phone is set up. Accuracy still depends on the GPS signal where you are.' };
}

/** Starting a trip on a nearly full phone: say so at once, while there is time to do something. */
export async function warnIfFull(): Promise<void> {
  const c = spaceCheck(await freeSpace());
  if (c.state !== 'fix' && c.state !== 'warn') return;
  note('storage-low', { d: c.state === 'fix' ? 'under 100 MB' : 'under 500 MB' });
  if (c.state === 'fix') toast('Your phone is almost full. Free some space so this trip can be saved.', 'alert-circle');
}

/** How automatic recording stands, whether or not anything is wrong with it: fixed words, and times. */
function autoLines(c: Check[]): string[] {
  const s = store.get(), a = s.autoTrack, at = (t: number) => new Date(t).toISOString().slice(0, 16).replace('T', ' '), is = (k: CheckKey) => c.find((x) => x.key === k)?.state;
  const r = s.recording;
  return [
    `By itself: drives ${a.enabled ? 'on' : 'off'}, walks ${a.walks ? 'on' : 'off'}${a.pausedUntil && a.pausedUntil > Date.now() ? `, PAUSED until ${at(a.pausedUntil)}` : ''}`,
    `Phone location: ${is('services') === 'ok' ? 'on' : is('services') === 'unknown' ? 'unknown' : 'OFF'}`,
    ...(watchingOn(a) && !r ? [`Watching: ${is('watching') === 'ok' ? 'yes' : is('watching') === 'unknown' ? 'unknown' : is('watching') ? 'NO' : 'not while paused'}`] : []),
    r ? `Trip open: ${r.activity ?? 'drive'}, ${r.state === 'paused' ? `PAUSED since ${r.pausedAt ? at(r.pausedAt) : 'unknown'}` : 'recording'}, ${r.auto ? 'began by itself' : 'started by hand'} ${at(r.startedAt)}` : 'Trip open: none',
  ];
}

/** The report someone can read and then choose to share. Fixed words, times and counts only. */
export async function problemReport(checks?: Check[]): Promise<string> {
  const [list, launches, log, counts, left, starts] = await Promise.all([
    incidents(), recentLaunches().catch(() => []), autoLog().catch(() => []),
    ask(async () => (await getDb()).getFirstAsync<{ trips: number; points: number; waiting: number }>(
      "SELECT (SELECT COUNT(*) FROM journeys) AS trips, (SELECT COUNT(*) FROM points) AS points, (SELECT COUNT(*) FROM journeys WHERE status IN ('processing', 'pending')) AS waiting")),
    // only counted: roads of trips deleted while they were still being worked through (before that was mended, services/processing.ts)
    ask(async () => (await getDb()).getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM journey_pieces WHERE journey_id NOT IN (SELECT id FROM journeys)')),
    ask(startNotes),
  ]);
  const c = checks ?? await preflight();
  const motion = require('./motion') as typeof import('./motion'), sensor = motion.sensorLog(), day = motion.sensorDay();
  return redact([
    `Road Less Travelled ${appBuildLabel()} · ${Platform.OS === 'ios' ? 'iPhone' : 'Android'} ${String(Platform.Version)}`,
    'Times are UTC. No places, routes, names or account details.',
    '',
    `Check: ${verdict(c).title}`,
    ...c.filter((x) => x.state !== 'ok').map((x) => `- ${x.title}: ${x.state === 'fix' ? 'needs fixing' : x.state === 'warn' ? 'at risk' : x.state === 'note' ? 'as chosen' : 'unknown'}`),
    ...autoLines(c),
    ...(counts ? [`Stored: ${counts.trips} trips, ${counts.points} points, ${counts.waiting} waiting for road matching`] : []),
    ...(left ? [`Road records left from deleted trips: ${left.n}`] : []),
    '',
    'Recording and opening:',
    ...(list.length ? describeIncidents(list.slice(-40)) : ['Nothing noted yet']),
    '',
    'Automatic recording:',
    // the event only: its detail is free text
    ...(log.length ? log.slice(-15).map((l) => `${new Date(l.t).toISOString().slice(0, 16).replace('T', ' ')} ${l.e}`) : ['Nothing noted yet']),
    ...(Platform.OS === 'android' ? ['', `Movement sensor: ${(require('./motion') as typeof import('./motion')).sensorSaid() ?? 'not asked since the app opened'}`, ...c.filter((x) => x.key === 'motion' || x.key === 'battery').map((x) => `${x.title}: ${x.state === 'ok' ? 'allowed' : x.state === 'unknown' ? 'unknown' : 'not allowed or restricted'}`)] : []),
    '',
    'How the last automatic drives were noticed (distances only, no places):',
    ...(starts?.length ? starts.map(describeStart) : ['None yet']),
    ...(sensor.length || day.length ? ['', 'Movement sensor lately:', ...day, ...sensor.map(describeSensor)] : []),
    ...(launches.length ? ['', ...launches.slice(0, 3).map(describeLaunch)] : []),
  ].join('\n'));
}
