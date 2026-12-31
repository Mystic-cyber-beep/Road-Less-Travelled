import { useSyncExternalStore } from 'react';
import { note } from './incidents';
import { answers, trace } from './trace';
import { startJourney } from './tracking';

/**
 * "Who's exploring?": the only thing between pressing Start and a trip being recorded. It keeps its
 * own small state, so opening it redraws nothing else (the map screen is a lot of work to redraw),
 * and one choice can only ever start one trip.
 */
export type StartChoice = 'driver' | 'passenger' | 'walk';
export type StartState = { open: boolean; choice: StartChoice | null; slow: boolean; problem: string | null };
export const SLOW_AFTER = 4000;
const CLOSED: StartState = { open: false, choice: null, slow: false, problem: null };
let state = CLOSED, askedAt = 0, waited: number | null = null, attempt = 0;
const listeners = new Set<() => void>();
const set = (s: Partial<StartState>) => { state = { ...state, ...s }; listeners.forEach((l) => l()); };
export const startState = () => state;
export const useStart = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, startState);

/** `wait`: how long the press itself waited to be heard. */
export function openStart(wait: number | null = null) {
  if (state.open) return;
  askedAt = Date.now(); waited = wait;
  set({ ...CLOSED, open: true });
}
/** The choices are on screen: how long that took from the press. */
export function startShown() {
  if (!askedAt) return;
  const ms = Date.now() - askedAt + (waited ?? 0);
  askedAt = 0;
  trace('start-shown', { ms, waited });
  if (ms > 700) note('start-slow', { ms, d: 'showing the choices' });
}
/** Something else was asked for: the choices go away if nothing has been chosen. A trip that is starting goes on starting. */
export function putAwayStart() { if (state.open && !state.choice) closeStart(); }
/** Back out. Before the trip is saved this stops it starting; a trip already recording is never touched. */
export function closeStart() { attempt++; set(CLOSED); }

/** Resolves true once the trip is saved on the phone and recording. */
export async function chooseStart(choice: StartChoice, wait: number | null = null): Promise<boolean> {
  if (state.choice) return false; // already starting: a second press changes nothing
  const mine = ++attempt, t0 = Date.now(), wanted = () => mine === attempt;
  set({ open: true, choice, slow: false, problem: null });
  trace('start-choice', { choice, waited: wait });
  if (wait != null && wait > 700) note('start-slow', { ms: wait, d: 'hearing the choice' });
  const slow = setTimeout(() => { if (wanted()) set({ slow: true }); }, SLOW_AFTER);
  try {
    const r = await startJourney(choice === 'walk' ? 'passenger' : choice, choice === 'walk' ? 'walk' : 'drive', wanted);
    const ms = Date.now() - t0;
    trace('start-done', { ok: r.ok, ms }); if (r.ok) answers.driving();
    if (!wanted()) return false;
    if (r.ok) { if (ms > 3000) note('start-slow', { ms, d: 'phone answering' }); set(CLOSED); return true; }
    set({ open: true, choice: null, slow: false, problem: r.reason ?? 'Something went wrong. Please try again.' });
  } catch {
    if (wanted()) set({ open: true, choice: null, slow: false, problem: 'That didn’t work. Please try again.' });
  } finally { clearTimeout(slow); }
  return false;
}
/** The trip is on the phone and recording: the choices have done their job, even if the phone is still answering.
 *  Also when the trip came from elsewhere (the widget) while the choices were up: one trip, nothing left to choose. */
export function startSaved() { if (state.open) set(state.choice ? { open: false } : CLOSED); }
