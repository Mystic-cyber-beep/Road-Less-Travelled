import { useSyncExternalStore } from 'react';
import { TRACING } from './trace';

/** How long a stop is shown before the replay goes on by itself: enough to read it and press the button, and each photo in turn. */
export const STOP_WAIT = { empty: 6_000, photo: 4_000, after: 1_500 };
/** How long the controls stay while a trip plays: a while longer for somebody who has just touched the screen. */
export const CONTROLS = { untouched: 4_500, touched: 8_000 };

/**
 * For the walkthrough (tools/live-test/flows/19-trips.yaml), on practice builds only. Its practice iPhone takes up to a minute to look at the screen
 * once, so it can't see something that is there for four seconds. Two things help it, and neither is in a build for people:
 *  - the replay says what each stop really did and how long it really waited (`useSaid`), which is still there when it is looked at;
 *  - asked to (`slowLooks`), a stop nobody has touched waits ten minutes, and controls that were away and were fetched back stay as long. From the touch
 *    on, a stop has its real time again: if a touch didn't keep it there, it would be gone in four seconds, as for anybody.
 */
const LONG = 600_000;
let slow = false, said: string[] = [];
const hearing = new Set<() => void>(), say = (x: string[]) => { said = x; hearing.forEach((f) => f()); };
export const slowLooks = (on: boolean) => { slow = TRACING && on; };
export const stopWait = (real: number, touched: boolean): number => (TRACING && slow && !touched ? LONG : real);
export const controlsWait = (touched: boolean, back: boolean): number => (TRACING && slow && back ? LONG : touched ? CONTROLS.touched : CONTROLS.untouched);

const secs = (ms: number) => (ms / 1000).toFixed(1);
export const replayOpens = () => { if (TRACING) say([]); };
/** It went on without anybody touching it: how long that took, and how long it was meant to. */
export const wentOn = (n: number, took: number, meant: number) => { if (TRACING) say([...said, `${n} went on by itself after ${secs(took)} s, meant ${secs(meant)} s`]); };
export const keptThere = (n: number) => { if (TRACING) say([...said, `${n} was kept by a touch`]); };
/** "Stops so far: 1 went on by itself after 4.0 s, meant 4.0 s", or null (always, in a build for people). */
export const soFarSaid = (): string | null => (said.length ? `Stops so far: ${said.join('; ')}` : null);
export const useSaid = () => useSyncExternalStore((f) => { hearing.add(f); return () => { hearing.delete(f); }; }, soFarSaid, soFarSaid);
