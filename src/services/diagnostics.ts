import { AppState } from 'react-native';
import { kvGet, kvSet } from '../data/db';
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
  watchStalls(120_000);
}

/** Note a phase: `ms` is how long it took, or (if left out) the time since the app started. */
export function notePhase(name: string, ms?: number) {
  if (!current) return;
  lastPhase = name;
  current.phases.push({ name, ms: Math.round(ms ?? Date.now() - t0) });
  if (current.phases.length > 40) current.phases.shift();
  saveSoon();
}

/** Watch for JavaScript pauses for a while (after opening, and again after coming back). */
export function watchStalls(forMs: number) {
  if (!current) return;
  const until = Date.now() + forMs;
  let last = Date.now();
  // time spent in the background (the phone pauses the app) is not a freeze: restart the clock
  const sub = AppState.addEventListener('change', () => { last = Date.now(); });
  const id = setInterval(() => {
    const now = Date.now();
    if (AppState.currentState !== 'active') { last = now; return; }
    const gap = now - last - 250;
    last = now;
    if (gap > 500 && current) {
      current.stalls++;
      if (gap > current.longestStallMs) current.longestStallMs = gap;
      if (gap > 3000) note('stall', { ms: gap, d: lastPhase });
      if (!current.stallPhases.includes(lastPhase) && current.stallPhases.length < 8) current.stallPhases.push(lastPhase);
      saveSoon();
    }
    if (now > until) { clearInterval(id); sub.remove(); }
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
