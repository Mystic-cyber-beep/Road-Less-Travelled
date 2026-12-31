/**
 * Long work written as a generator: each `yield` is a place it can stop for a moment. services/pauses.ts (inSteps) runs it
 * and lets the screen in about every 10 ms; `straight` runs it to the end. Either way the answer is the same.
 */
export type Steps<R> = Generator<void, R, void>;
export function straight<R>(it: Steps<R>): R { for (;;) { const r = it.next(); if (r.done) return r.value; } }
