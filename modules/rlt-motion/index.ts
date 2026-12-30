/**
 * Android activity transitions (see android/…/Motion.kt). On iPhone, in tests, or in a build
 * without the module, every call is a harmless no-op.
 */
type Native = { hasPermission(): boolean; isOn(): boolean; start(): Promise<string>; stop(): Promise<void>; events(): string; exits?(): string; endNotice?(id: string, ms: number): boolean };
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
/** One of this app's own notices that is up now is taken away by Android after `ms`. True once done, or when it can't be. */
export function endNotice(id: string, ms: number): boolean { try { return native?.endNotice ? native.endNotice(id, ms) : true; } catch { return true; } }
