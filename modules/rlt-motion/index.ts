/**
 * Android activity transitions (see android/…/Motion.kt). On iPhone, in tests, or in a build
 * without the module, every call is a harmless no-op.
 */
type Native = { hasPermission(): boolean; isOn(): boolean; start(): Promise<string>; stop(): Promise<void>; events(): string; exits?(): string; endNotice?(id: string, ms: number): boolean; watching?(): boolean | null; bringBack?(): Promise<boolean>; watchFor?(drives: boolean, walks: boolean, until: number, say: boolean, trip: boolean): void; tripPaused?(title: string | null, body: string | null, link: string | null): Promise<boolean>; mayTell?(): boolean; quickLooks?(on: boolean): string; quickNow?(): string; asleepFor?(drives: boolean, walks: boolean, until: number): void; calm?(restMs: number): void; sensorLog?(): string; sensorDay?(): string; closerOnFoot?(): void; stepWatch?(on: boolean): string; stepReadings?(): Promise<string>; daySteps?(on: boolean): Promise<string>; dayStepsIn?(spans: string): Promise<string> };
let native: Native | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  native = require('expo-modules-core').requireOptionalNativeModule('RltMotion') as Native | null;
} catch {
  native = null;
}
export const motionAvailable = () => !!native;
export const motionPermission = () => { try { return native?.hasPermission() ?? false; } catch { return false; } };
export const motionOn = () => { try { return native?.isOn() ?? false; } catch { return false; } };
export async function startMotion(): Promise<string> { try { return native ? await native.start() : 'unavailable'; } catch (e) { return `error: ${String(e)}`; } }
export async function stopMotion(): Promise<void> { try { await native?.stop(); } catch { /* nothing to stop */ } }
export function motionEventsRaw(): string { try { return native?.events() ?? '[]'; } catch { return '[]'; } }
/** Android's own record of why it ended the app: a time and a fixed word each (Android 11 and later). */
export function appExitsRaw(): string { try { return native?.exits?.() ?? '[]'; } catch { return '[]'; } }
/**
 * While the quiet watch runs: may a hint of movement (the phone's significant-motion sensor, or "in a vehicle") bring a
 * short run of closer looks? Says "ok", or why there is no sensor to ask. No permission is needed for it.
 */
export function quickLooks(on: boolean): string { try { return native?.quickLooks?.(on) ?? 'unavailable'; } catch { return 'unavailable'; } }
/** The store version: which trips the app is to be woken for (Motion.kt). */
export function asleepFor(drives: boolean, walks: boolean, until: number): void { try { native?.asleepFor?.(drives, walks, until); } catch { /* the zone still wakes it */ } }
/** The run of closer looks going on now, if any. */
export function quickNow(): { since: number; vehicle: boolean; gps?: boolean } | null { try { const q = JSON.parse(native?.quickNow?.() || 'null'); return q && typeof q.since === 'number' ? { since: q.since, vehicle: !!q.vehicle, gps: !!q.gps } : null; } catch { return null; } }
/** The run of closer looks goes on with GPS: someone is walking and may have left. */
export function closerOnFoot(): void { try { native?.closerOnFoot?.(); } catch { /* the slower looks carry on */ } }
/** Listen to the phone's step counter (needs "Physical activity"): "ok", or why not. Readings stay in memory for half an hour. */
export function stepWatch(on: boolean): string { try { return native?.stepWatch?.(on) ?? 'unavailable'; } catch { return 'unavailable'; } }
/** The counter's totals since it was last asked to listen: when each was reached. Half an hour of them, and one from before. */
export async function stepReadings(): Promise<{ t: number; n: number }[]> {
  try { const r = JSON.parse((await native?.stepReadings?.()) || '[]'); return Array.isArray(r) ? r.filter((x) => typeof x?.t === 'number' && typeof x?.n === 'number') : []; } catch { return []; }
}
/**
 * Have Google Play services keep the phone's steps for us, also while the app is closed (DaySteps.kt): "ok", "old" when it is
 * missing or has to be updated, "no-permission", or what went wrong. On the phone only, and no account is needed.
 */
export async function daySteps(on: boolean): Promise<string> { try { return (await native?.daySteps?.(on)) ?? 'unavailable'; } catch { return 'unavailable'; } }
/** Steps in each of these stretches of time; null where it couldn't say. */
export async function dayStepsIn(spans: [number, number][]): Promise<(number | null)[]> {
  try { const r = JSON.parse((await native?.dayStepsIn?.(JSON.stringify(spans))) || '[]'); return spans.map((_, i) => (typeof r?.[i] === 'number' ? r[i] : null)); } catch { return spans.map(() => null); }
}
/** What the movement sensor did lately: fixed words and times (Motion.kt). */
export function sensorLogRaw(): string { try { return native?.sensorLog?.() ?? '[]'; } catch { return '[]'; } }
/** How often it spoke in the last 24 hours, and in the busiest of them. */
export function sensorDayRaw(): string | null { try { return native?.sensorDay?.() ?? null; } catch { return null; } }
/** Nobody has gone anywhere: back to the slow looks, and wait for the next hint, after a rest. */
export function calm(restMs = 0): void { try { native?.calm?.(restMs); } catch { /* it stops by itself within two minutes */ } }
/** Is the watch's service really running? Registered with the phone isn't the same. Null: it can't be told. */
export function watching(): boolean | null { try { return native?.watching?.() ?? null; } catch { return null; } }
/** Try to have the watch's service running again, from wherever the app is. Takes about three seconds; Android often says no from the background. */
export async function bringBack(): Promise<boolean> { try { return (await native?.bringBack?.()) ?? false; } catch { return false; } }
/** What is switched on, for Watch.kt, which notices the phone's Location being turned off also when nothing else of the app runs. */
export function watchFor(drives: boolean, walks: boolean, until: number, say: boolean, trip: boolean): void { try { native?.watchFor?.(drives, walks, until, say, trip); } catch { /* the app says it when it is open */ } }
/** Say on the watch's own notice that a trip is still paused while they drive (null: no longer). False: there is no such notice up to say it on. */
export async function tripPaused(words: { title: string; body: string; link: string } | null): Promise<boolean> { try { return (await native?.tripPaused?.(words?.title ?? null, words?.body ?? null, words?.link ?? null)) ?? false; } catch { return false; } }
/** May a missed drive be told of now? One notice for each drive, whether Watch.kt or the app notices first. Asking counts as telling. */
export function mayTell(): boolean { try { return native?.mayTell?.() ?? true; } catch { return true; } }
/** One of this app's own notices that is up now is taken away by Android after `ms`. True once done, or when it can't be. */
export function endNotice(id: string, ms: number): boolean { try { return native?.endNotice ? native.endNotice(id, ms) : true; } catch { return true; } }
