/**
 * What held the app up. Unbroken work that can be long says its name here, and when the app has stopped answering the
 * problem report (services/diagnostics.ts) says what ran in that pause, how often and for how long. The names are a
 * fixed list and the rest is whole numbers: never where, whose or which trip. Nothing is kept here for longer than that.
 */
export type Job = 'street lamps' | 'map places' | 'matching a trip' | 'measuring a trip' | 'building the road map' | 'new positions' | 'reading the trip again' | 'storing roads' | 'widget maps' | 'finding roads' | 'sorting names';
export interface About { /** how many of the same were waiting for this one */ waiting?: number; /** how many things it went through */ things?: number; zoom?: number }
type Total = About & { ms: number; times: number };
let totals = new Map<Job, Total>();
const inside: { within: number }[] = [];
const now = () => performance.now(), most = (a: number | undefined, b: number | undefined) => (b == null ? a : Math.max(a ?? b, Math.round(b)));

let told: ((ms: number) => void) | null = null;
/** Walkthrough builds only (services/trace.ts). */
export const tellBusy = (f: (ms: number) => void) => { told = f; };
/** Runs `run` at once and gives back its answer. Work inside other named work is counted once, under its own name. */
export function busy<R>(job: Job, run: () => R, about?: About): R {
  const t = now(), me = { within: 0 };
  inside.push(me);
  try { return run(); } finally {
    inside.pop();
    const all = now() - t, out = inside[inside.length - 1], had = totals.get(job) ?? { ms: 0, times: 0 };
    if (out) out.within += all; else told?.(all);
    totals.set(job, { ...had, ms: had.ms + Math.max(0, all - me.within), times: had.times + 1 });
    if (about) busyAbout(job, about);
  }
}
/** More about the work, once it is known. The largest of each in one pause is what is told. */
export function busyAbout(job: Job, a: About) {
  const had = totals.get(job) ?? { ms: 0, times: 0 };
  totals.set(job, { ...had, waiting: most(had.waiting, a.waiting), things: most(had.things, a.things), zoom: a.zoom == null ? had.zoom : Math.round(a.zoom) });
}
/** Starts counting again: called at every look of the freeze watcher. */
export const busyReset = () => { if (totals.size) totals = new Map(); };
/** The longest three since then, in words, and `other` for what nothing named explains. */
export function busyWords(pauseMs: number, other: string): string {
  const list = [...totals].filter(([, x]) => x.ms >= Math.max(100, pauseMs / 20)).sort((a, b) => b[1].ms - a[1].ms).slice(0, 3), named = list.reduce((s, [, x]) => s + x.ms, 0);
  const said = list.map(([job, x]) => `${job} ${(x.ms / 1000).toFixed(1)} s${x.times > 1 ? ` in ${x.times}` : ''}${x.waiting ? `, ${x.waiting} waiting` : ''}${x.things ? `, ${x.things} things` : ''}${x.zoom != null ? `, zoom ${x.zoom}` : ''}`);
  return [...said, ...(named < pauseMs * 0.6 ? [other] : [])].join('; ');
}
