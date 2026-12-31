/** Emulator walkthrough builds only: timings in the phone's log, read by tools/live-test. Silent in every real build. */
export const TRACING = process.env.EXPO_PUBLIC_SAMPLE_DATA === '1';
const lines: string[] = [];
export function trace(what: string, more: Record<string, string | number | boolean | null | undefined> = {}) {
  if (!TRACING) return;
  const line = `${what} ${JSON.stringify({ ...more, at: new Date().toISOString().slice(17, 23) })}`;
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
/** Times one piece of work that holds everything else up; only worth a line when it is slow. */
export function timed<R>(what: string, f: () => R): R {
  if (!TRACING) return f();
  const t = Date.now(), r = f(), ms = Date.now() - t;
  if (ms > 60) trace('work', { what, ms });
  return r;
}
/** How the app answered since `begin()`: the longest it was held up (`after`: once the trip was saved), and how long each marked press took to show its answer. */
let held = { from: 0, seen: 0, longest: 0, over: 0, ticks: 0, after: 0, opening: 0 }, pressAt: Record<string, number> = {}, took: Record<string, number> = {}, unsure = 0;
export const answers = {
  begin: () => { held = { from: Date.now(), seen: 0, longest: 0, over: 0, ticks: 0, after: 0, opening: 0 }; pressAt = {}; took = {}; unsure = 0; },
  /** `waited`: how long the finger was down before the app heard of it. An app held up hears late: that counts too. */
  press: (id: string, waited: number | null) => { if (TRACING && held.from && pressAt[id] == null) { pressAt[id] = Date.now() - (waited ?? 0); if (waited == null) unsure++; } },
  /** the answer has been drawn */
  shown: (id: string) => { if (TRACING && pressAt[id] != null && took[id] == null) took[id] = Date.now() - pressAt[id]; },
  read: () => ({ watched: Math.round(held.seen / 1000), ticks: held.ticks, longest: Math.round(held.longest), over: held.over, after: Math.round(held.after), opening: Math.round(held.opening), unsure, ...took }),
};
/** Says so whenever the app stops responding for more than a third of a second. */
export function traceStalls() {
  if (!TRACING) return;
  let last = Date.now();
  // behind another app (or a share sheet) the phone pauses this clock, or lets it tick only when a position comes: that isn't a stall,
  // and isn't time watched. The wait that ends with coming back is told apart (`opening`): some of it was sleep, 2 to 4 seconds between positions
  const { AppState } = require('react-native') as typeof import('react-native');
  let away = 0, front = AppState.currentState !== 'background';
  AppState.addEventListener('change', (to) => { if (to === 'active' && !front && away) trace('back', { away: Date.now() - away }); away = Date.now(); front = to === 'active'; });
  setInterval(() => {
    const now = Date.now(), gap = now - last - 100, here = front && now - away > gap + 1000; last = now;
    if (held.from && front && !here) held.opening = Math.max(held.opening, gap);
    if (held.from && here) { held.ticks++; held.seen += gap + 100; if (Object.keys(took).some((k) => k.startsWith('rec-save'))) held.after = Math.max(held.after, gap); else { held.longest = Math.max(held.longest, gap); if (gap > 300) held.over++; } }
    if (gap > 300 && here) trace('stall', { ms: gap });
  }, 100);
}
/** How evenly something that moves was drawn: the gaps between the app's own frames, in milliseconds. */
export function frameGaps(what: string) {
  const gaps: number[] = []; let last = 0;
  return {
    frame: (t: number) => { if (TRACING) { if (last) gaps.push(t - last); last = t; } },
    stop: () => {
      if (!TRACING || gaps.length < 2) return;
      const s = [...gaps].sort((a, b) => a - b), sum = s.reduce((a, b) => a + b, 0);
      trace('frames', { what, n: s.length, fps: Math.round(10_000 * s.length / sum) / 10, half: Math.round(s[s.length >> 1]), p95: Math.round(s[Math.floor((s.length - 1) * 0.95)]), worst: Math.round(s[s.length - 1]), over50: s.filter((x) => x > 50).length });
    },
  };
}
/** How smoothly a map really drew while something played: one line every ten seconds, and one at the end. */
export function mapFrames(what: string) {
  let n = 0, slow = 0, worst = 0, last = 0, from = 0;
  const say = () => { const s = (Date.now() - from) / 1000; if (from && s >= 2) trace('map-frames', { what, s: Math.round(s), fps: Math.round((n / s) * 10) / 10, slow, worst }); n = slow = worst = 0; last = 0; from = Date.now(); };
  return {
    start: () => { from = 0; say(); },
    frame: () => { if (!from) return; const now = Date.now(); if (last) { const gap = now - last; if (gap > 100) slow++; worst = Math.max(worst, gap); } last = now; n++; if (now - from > 10_000) say(); },
    stop: () => { say(); from = 0; },
  };
}
