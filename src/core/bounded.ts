/** What waiting on something with a time limit came to. */
export type Bounded<T> = { state: 'done'; value: T } | { state: 'failed'; error: unknown } | { state: 'late' };

/**
 * Wait for `work`, but never longer than `ms`. A phone service that never answers (location, the
 * step counter) must not be able to hold up saving a trip or opening the app. The work itself isn't
 * cancelled: `onLate` runs if it settles after we stopped waiting. Never throws.
 */
export function bounded<T>(work: Promise<T> | (() => Promise<T>), ms: number, onLate?: () => void): Promise<Bounded<T>> {
  return new Promise((resolve) => {
    let over = false;
    const timer = setTimeout(() => { over = true; resolve({ state: 'late' }); }, ms);
    const settle = (r: Bounded<T>) => {
      if (over) { onLate?.(); return; }
      over = true;
      clearTimeout(timer);
      resolve(r);
    };
    let p: Promise<T>;
    try { p = typeof work === 'function' ? work() : work; } catch (error) { return settle({ state: 'failed', error }); }
    p.then((value) => settle({ state: 'done', value }), (error) => settle({ state: 'failed', error }));
  });
}

/** Run jobs one at a time; one that never finishes gives way to the next after `ms`. */
export function lane(ms: number) {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(job: () => Promise<T>, onLate?: () => void): Promise<Bounded<T>> => {
    const run = tail.then(() => bounded(job, ms, onLate));
    tail = run;
    return run;
  };
}
