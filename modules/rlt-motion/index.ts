/**
 * Android activity transitions (see android/…/Motion.kt). On iPhone, in tests, or in a build
 * without the module, every call is a harmless no-op.
 */
type Native = { hasPermission(): boolean; isOn(): boolean; start(): Promise<string>; stop(): Promise<void>; events(): string; exits?(): string; endNotice?(id: string, ms: number): boolean; quickLooks?(on: boolean): string; quickNow?(): string; asleepFor?(drives: boolean, walks: boolean): void; calm?(restMs: number): void; sensorLog?(): string; sensorDay?(): string; closerOnFoot?(): void; stepWatch?(on: boolean): string; stepReadings?(): Promise<string> };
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
export function asleepFor(drives: boolean, walks: boolean): void { try { native?.asleepFor?.(drives, walks); } catch { /* the zone still wakes it */ } }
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
/** What the movement sensor did lately: fixed words and times (Motion.kt). */
export function sensorLogRaw(): string { try { return native?.sensorLog?.() ?? '[]'; } catch { return '[]'; } }
/** How often it spoke in the last 24 hours, and in the busiest of them. */
export function sensorDayRaw(): string | null { try { return native?.sensorDay?.() ?? null; } catch { return null; } }
/** Nobody has gone anywhere: back to the slow looks, and wait for the next hint, after a rest. */
export function calm(restMs = 0): void { try { native?.calm?.(restMs); } catch { /* it stops by itself within two minutes */ } }
/** One of this app's own notices that is up now is taken away by Android after `ms`. True once done, or when it can't be. */
export function endNotice(id: string, ms: number): boolean { try { return native?.endNotice ? native.endNotice(id, ms) : true; } catch { return true; } }
