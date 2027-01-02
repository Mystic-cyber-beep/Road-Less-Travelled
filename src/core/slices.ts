/**
 * Long work in small pieces. It's written once, as a generator that stops for a moment every so often: `allOf` does it
 * straight through (tests, small jobs), `gently` lets the screen, a press and a trip being recorded in between.
 */
export type Work<T> = Generator<void, T, void>;
export function allOf<T>(w: Work<T>): T { for (;;) { const r = w.next(); if (r.done) return r.value; } }
/** `rest` is called at each stop, and decides whether it is time (services/roadData.ts breather). `more` false: not wanted any more. */
export async function gently<T>(w: Work<T>, rest: () => Promise<void>, more: () => boolean = () => true): Promise<T | null> {
  for (;;) { const r = w.next(); if (r.done) return r.value; await rest(); if (!more()) return null; }
}
