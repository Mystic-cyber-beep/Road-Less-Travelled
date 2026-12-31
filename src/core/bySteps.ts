/**
 * Long work written as a generator: each `yield` is a place it can stop for a moment. services/pauses.ts (inSteps) runs it
 * and lets the screen in about every 10 ms; `straight` runs it to the end. Either way the answer is the same.
 */
export type Steps<R> = Generator<void, R, void>;
/** This many recorded positions between two such places: well under a millisecond on a computer, a few on a phone. */
export const A_FEW = 100;
export function straight<R>(it: Steps<R>): R { for (;;) { const r = it.next(); if (r.done) return r.value; } }
