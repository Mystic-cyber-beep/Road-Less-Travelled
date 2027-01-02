import { tellWork } from '../core/slices';
import { tellBusy } from './busy';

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
/**
 * The same small sum every time, and how long it took here and now (ms). It never changes, so when it takes three times as long the phone was
 * busy with something else: on a pretend phone, drawing the map with the same processors the app runs on.
 */
export function sumTook(): number { const t = performance.now(); let x = 1; for (let i = 0; i < 60_000; i++) x = (x * 31 + i) % 1_000_003; return Math.round((performance.now() - t + (x < 0 ? 1 : 0)) * 10) / 10; }
/** Times one piece of work that holds everything else up; only worth a line when it is slow. */
export function timed<R>(what: string, f: () => R): R {
  if (!TRACING) return f();
  const t = Date.now(), r = f(), ms = Date.now() - t;
  if (ms > 60) trace('work', { what, ms });
  return r;
}
/**
 * How long one kind of work held everything else up: `one` the longest single step between two rests, `all` of them together. For
 * large road answers, whose parts are told apart by it. Only sizes and times are ever said. In a real build nothing is measured.
 */
export function pieces(rest: () => Promise<void>) {
  if (!TRACING) return { rest, run: <R>(f: () => R): R => f(), said: (_end?: boolean): { one: number; all: number; n: number } => ({ one: 0, all: 0, n: 0 }) };
  let t = Date.now(), one = 0, all = 0, n = 0;
  const done = () => { const ms = Date.now() - t; one = Math.max(one, ms); all += ms; n++; };
  return {
    rest: async () => { done(); await rest(); t = Date.now(); },
    /** one thing that can't be cut up */
    run: <R>(f: () => R): R => { const from = Date.now(), r = f(), ms = Date.now() - from; one = Math.max(one, ms); all += ms; n++; return r; },
    /** `end`: called right after the work, so what came after the last rest counts too */
    said: (end?: boolean) => { if (end) done(); return { one, all, n }; },
  };
}
/** While something is waited for: the longest the app was held up meanwhile. An answer handed over by the phone in one go shows here. */
export function heldWhile(): () => number {
  if (!TRACING) return () => 0;
  let last = Date.now(), most = 0;
  const look = () => { const now = Date.now(); most = Math.max(most, now - last - 50); last = now; }, t = setInterval(look, 50);
  return () => { clearInterval(t); look(); return Math.max(0, most); };
}
/** How the app answered since `begin()`: the longest it was held up (`before`: opening the app, until the trip was recording; `after`: once it was saved), and how long each marked press took to show its answer. */
let held = { from: 0, driving: 0, seen: 0, before: 0, beforeOver: 0, longest: 0, over: 0, ticks: 0, after: 0, opening: 0, asleep: 0 }, pressAt: Record<string, number> = {}, took: Record<string, number> = {}, unsure = 0;
export const answers = {
  begin: () => { held = { from: Date.now(), driving: 0, seen: 0, before: 0, beforeOver: 0, longest: 0, over: 0, ticks: 0, after: 0, opening: 0, asleep: 0 }; pressAt = {}; took = {}; unsure = 0; },
  /** the trip is recording now: what holds the app up from here on is during the drive */
  driving: () => { if (TRACING && held.from && !held.driving) held.driving = Date.now(); },
  /** `waited`: how long the finger was down before the app heard of it. An app held up hears late: that counts too. */
  press: (id: string, waited: number | null) => { if (TRACING && held.from && pressAt[id] == null) { pressAt[id] = Date.now() - (waited ?? 0); if (waited == null) unsure++; } },
  /** the answer has been drawn */
  shown: (id: string) => { if (TRACING && pressAt[id] != null && took[id] == null) took[id] = Date.now() - pressAt[id]; },
  read: () => ({ watched: Math.round(held.seen / 1000), ticks: held.ticks, driving: held.driving > 0, before: Math.round(held.before), beforeOver: held.beforeOver, longest: Math.round(held.longest), over: held.over, after: Math.round(held.after), opening: Math.round(held.opening), asleep: Math.round(held.asleep), unsure, ...took }),
};
/** Says so whenever the app stops responding for more than a third of a second. */
export function traceStalls() {
  if (!TRACING) return;
  let last = Date.now();
  // behind another app (or a share sheet) the phone pauses this clock, or lets it tick only when a position comes: that isn't a stall,
  // and isn't time watched. The wait that ends with coming back is told apart: `opening` is what somebody waits, from the app being in front to its next answer; `asleep` is the whole of it, with the sleep before
  const { AppState } = require('react-native') as typeof import('react-native');
  // what the app's own long work took since the last look: the way being worked out, roads unpacked, anything with a name (services/busy.ts)
  let work = 0; const add = (ms: number) => { work += ms; }; tellWork(add); tellBusy(add);
  let away = 0, front = AppState.currentState !== 'background';
  AppState.addEventListener('change', (to) => { if (to === 'active' && !front && away) trace('back', { away: Date.now() - away }); away = Date.now(); front = to === 'active'; });
  setInterval(() => {
    const now = Date.now(), gap = now - last - 100, here = front && now - away > gap + 1000; last = now;
    if (held.from && front && !here) { held.opening = Math.max(held.opening, Math.min(gap, now - away)); held.asleep = Math.max(held.asleep, gap); }
    if (held.from && here) { held.ticks++; held.seen += gap + 100; if (Object.keys(took).some((k) => k.startsWith('rec-save'))) held.after = Math.max(held.after, gap); else if (!held.driving) { held.before = Math.max(held.before, gap); if (gap > 300) held.beforeOver++; } else { held.longest = Math.max(held.longest, gap); if (gap > 300) held.over++; } }
    if (gap > 300 && here) trace('stall', { ms: gap, work: Math.min(gap + 100, Math.round(work)), sum: sumTook() });
    work = 0;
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
