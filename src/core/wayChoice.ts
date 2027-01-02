import { LonLat, projectToSegment } from './geo';

/**
 * Which way is shown before setting off, while the person changes their mind about it. The way they have stays until the one for
 * their newest choice is ready: Kara's map kept flying back to the place at every press (1.0.197). Whatever is pressed, and
 * whenever, the last choice is the one looked for. When there is no such way, the choice goes back to what is really shown.
 */
export interface Choice { walk: boolean; fresh?: boolean; dirt?: boolean }
export interface Shown<R> { route: R; choice: Choice }
export interface Choosing<R> {
  choice: Choice; shown: Shown<R> | null; busy: boolean;
  /** there is nothing to show, and why */ error: unknown;
  /** they have the same way still: another was looked for, and is no different, or couldn't be found */ note: { kind: 'same' | 'failed'; asked: Choice; /** the way they'd had */ was: Choice; error?: unknown } | null;
}
export const sameChoice = (a: Choice, b: Choice): boolean => a.walk === b.walk && !a.fresh === !b.fresh && !a.dirt === !b.dirt;

export function wayChooser<R extends { line: LonLat[]; distance: number; fresh?: number }>(first: Choice, busy: boolean, look: (c: Choice, signal: AbortSignal) => Promise<R>, tell: (s: Choosing<R>) => void) {
  let s: Choosing<R> = { choice: first, shown: null, busy, error: null, note: null }, now: AbortController | null = null;
  const set = (x: Partial<Choosing<R>>) => { s = { ...s, ...x }; tell(s); };
  const find = async (): Promise<void> => {
    now?.abort(); const c = (now = new AbortController()), choice = s.choice;
    set({ busy: true, error: null, note: null });
    try {
      const route = await look(choice, c.signal), was = s.shown;
      if (c.signal.aborted) return;
      // the same way again: the one on the map stays as it is, so nothing there moves
      const same = !!was && was.choice.walk === choice.walk && sameWay(was.route, route);
      set({ shown: { choice, route: same ? { ...was!.route, fresh: route.fresh } : route }, busy: false, note: same && !sameChoice(was!.choice, choice) ? { kind: 'same', asked: choice, was: was!.choice } : null });
    } catch (error) {
      if (c.signal.aborted) return;
      set(s.shown ? { busy: false, choice: s.shown.choice, note: { kind: 'failed', asked: choice, was: s.shown.choice, error } } : { busy: false, error });
    }
  };
  return {
    state: () => s, find,
    /** `go`: look for it now. Where looking tells a service where they are, it waits for a press, and no other kind of way is left standing under the new choice. */
    choose(choice: Choice, go = true): void {
      if (sameChoice(choice, s.choice)) return;
      now?.abort();
      if (s.shown && sameChoice(choice, s.shown.choice)) { set({ choice, busy: false, error: null, note: null }); return; } // back to the one they have
      s = { ...s, choice };
      if (go) void find(); else set({ shown: null, busy: false, error: null, note: null });
    },
    stop: (): void => { now?.abort(); },
  };
}

/** The same roads, give or take the reading it was worked out from. */
export function sameWay(a: { line: LonLat[]; distance: number }, b: { line: LonLat[]; distance: number }): boolean {
  if (Math.abs(a.distance - b.distance) > 120) return false;
  const on = (p: LonLat, l: LonLat[]) => { for (let i = 1; i < l.length; i++) if (projectToSegment(p, l[i - 1], l[i]).dist < 15) return true; return false; };
  // forty places along each; the first is where they stand, which sways
  const all = (x: LonLat[], y: LonLat[]) => { const n = Math.min(40, x.length - 1); for (let i = 1; i <= n; i++) if (!on(x[Math.round((i / n) * (x.length - 1))], y)) return false; return true; };
  return all(b.line, a.line) && all(a.line, b.line);
}

/** What to say when they pressed something and still have the way they had. */
export function stillWords(n: NonNullable<Choosing<unknown>['note']>): string {
  const { asked, was } = n, by = asked.walk !== was.walk ? (asked.walk ? 'on foot' : 'by car') : asked.fresh && !was.fresh ? 'by roads you’ve never been on' : asked.dirt && !was.dirt ? 'by dirt roads' : null;
  if (n.kind === 'failed') return `${by ? `No way ${by}` : 'No other way'} could be found just now, so this is still the one you had.`;
  return asked.fresh && !was.fresh ? 'No newer roads on the way, so it stays the same.' : asked.dirt && !was.dirt ? 'No better way by dirt roads, so it stays the same.' : 'It’s the same way.';
}
