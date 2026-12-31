import { AppState } from 'react-native';
import { kvGet, kvSet } from '../data/db';
import { store } from '../state/store';
import { busyReset, busyWords } from './busy';
import { note } from './incidents';

/**
 * A small, private startup trace for diagnosing freezes on real phones: how long each startup
 * phase took and the longest pauses in the app's JavaScript (when taps can't be handled).
 * Phase names and timings only: never places, coordinates, names or other personal data.
 * Kept on the phone; shown on Help → Recording & widgets so it can be read out or screenshotted.
 */
export interface LaunchTrace {
  at: number;
  build: string;
  phases: { name: string; ms: number }[];
  /** the longest single pause in JavaScript, and how many pauses were over half a second */
  longestStallMs: number;
  stalls: number;
  stallPhases: string[];
}

const KEY = 'diag:launches:v1';
const t0 = Date.now();
let current: LaunchTrace | null = null;
let lastPhase = 'opening';
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function build(): string {
  try {
    return require('./buildInfo').appBuildLabel?.() ?? '?';
  } catch {
    return '?';
  }
}

export const sinceOpened = () => Date.now() - t0;

export function startTrace() {
  if (current || process.env.JEST_WORKER_ID) return;
  current = { at: t0, build: build(), phases: [], longestStallMs: 0, stalls: 0, stallPhases: [] };
  watchStalls();
}

/** Note a phase: `ms` is how long it took, or (if left out) the time since the app started. */
export function notePhase(name: string, ms?: number) {
  if (!current) return;
  lastPhase = name;
  current.phases.push({ name, ms: Math.round(ms ?? Date.now() - t0) });
  if (current.phases.length > 40) current.phases.shift();
  saveSoon();
}

/** The big job going on now, if any, so a pause during a trip says what was running. A fixed name, never anything personal. */
let doing: string | null = null;
export async function during<R>(name: string, job: () => Promise<R>): Promise<R> {
  const before = doing;
  doing = name;
  try { return await job(); } finally { doing = before; }
}
const cause = () => doing ?? (Date.now() - t0 < 180_000 ? lastPhase : store.get().recording ? 'during a trip' : 'using the app');

let watching = false;
/**
 * Watch for JavaScript pauses, all the time the app is open. (It stopped a minute after opening once, and then a freeze
 * that went on longer couldn't be told from one that had ended.) What ran in each comes from busy.ts.
 */
export function watchStalls() {
  if (!current || watching) return;
  watching = true;
  let last = Date.now(), front = last;
  // time spent in the background (the phone pauses the app) is not a freeze: restart the clock
  AppState.addEventListener('change', () => { front = last = Date.now(); busyReset(); });
  setInterval(() => {
    const now = Date.now();
    if (AppState.currentState !== 'active') { last = now; busyReset(); return; }
    const gap = now - last - 250;
    last = now;
    if (gap > 500 && current) {
      current.stalls++;
      if (gap > current.longestStallMs) current.longestStallMs = gap;
      const why = cause(), open = Math.round((now - front) / 1000);
      if (gap > 2000) note('stall', { ms: gap, d: `${busyWords(gap, why)}; ${open < 600 ? `${open} s` : 'over 10 min'} after opening` });
      if (!current.stallPhases.includes(why) && current.stallPhases.length < 8) current.stallPhases.push(why);
      saveSoon();
    }
    busyReset();
  }, 250);
}

function saveSoon() {
  if (saveTimer) return;
  saveTimer = setTimeout(async () => {
    saveTimer = null;
    if (!current) return;
    const list = (await kvGet<LaunchTrace[]>(KEY, []).catch(() => [])).filter((l) => l.at !== current!.at);
    await kvSet(KEY, [current, ...list].slice(0, 5)).catch(() => {});
  }, 1500);
}

export const recentLaunches = () => kvGet<LaunchTrace[]>(KEY, []);

/** A plain-text summary to copy into a bug report (no personal data). */
export function describeLaunch(l: LaunchTrace): string {
  const when = new Date(l.at).toISOString().slice(0, 16).replace('T', ' ');
  return [
    `Launch ${when} UTC, build ${l.build}`,
    `Longest pause ${l.longestStallMs} ms, ${l.stalls} pauses over 0.5 s${l.stallPhases.length ? ` (around: ${l.stallPhases.join(', ')})` : ''}`,
    ...l.phases.map((p) => `· ${p.name}: ${p.ms} ms`),
  ].join('\n');
}
