/** Emulator walkthrough builds only: timings in the phone's log, read by tools/live-test. Silent in every real build. */
export const TRACING = process.env.EXPO_PUBLIC_SAMPLE_DATA === '1';
const lines: string[] = [];
export function trace(what: string, more: Record<string, string | number | boolean | null | undefined> = {}) {
  if (!TRACING) return;
  const line = `${what} ${JSON.stringify(more)}`;
  console.log(`[rlt] ${line}`);
  lines.push(line); if (lines.length > 400) lines.shift();
}
/** What was timed since last asked (iPhone's log leaves these out, so the walkthrough reads them from a screen). */
export const takeTrace = () => lines.splice(0);
/** How long a touch waited before the app heard it (null when the phone's clock can't be compared). */
export function touchWait(e?: { nativeEvent?: { timestamp?: number } } | null): number | null {
  const at = e?.nativeEvent?.timestamp;
  const ms = typeof at === 'number' && typeof performance !== 'undefined' ? performance.now() - at : NaN;
  return ms >= 0 && ms < 60_000 ? Math.round(ms) : null;
}
/** Says so whenever the app stops responding for more than a third of a second. */
export function traceStalls() {
  if (!TRACING) return;
  let last = Date.now();
  setInterval(() => { const now = Date.now(), gap = now - last - 100; last = now; if (gap > 300) trace('stall', { ms: gap }); }, 100);
}
