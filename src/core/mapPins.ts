type Box = [number, number, number, number];
export interface MapView { bounds: Box; zoom: number }
/**
 * When to gather the places in view, now the map has come to rest. While it follows somebody it comes to rest after every
 * picture it draws, many times a second, and all of those a busy phone couldn't hear are handed over together afterwards. So
 * nothing is ever gathered inside that event: the newest view is remembered and one timer looks at it. By hand, or when the
 * map isn't following: straight away, with a short rest between two on a slow phone. Following: every few seconds, and once more when it stops moving.
 */
export const PACE = {
  /** following: this long between two gathers; and seen from far out, where there are more of them */ every: 4_000, wide: 15_000, wideZoom: 11.5,
  /** no movement for this long is standing still, and pins are put right then, but not sooner than this after the last time */ quiet: 700, least: 1_500,
  /** however slow the phone is, gathering is never more than a tenth of its time; but it is never put off longer than this, or one long freeze would leave the map without places for hours */ rest: 9, longest: 30_000,
  /** moved by hand, or places just downloaded: somebody is waiting for them, so only this many times as long as one takes, and at most `hand` */ soon: 2, hand: 1_500,
};
/** Nearly the same ground, from the same height: the same pins. */
export function sameView(a: MapView, b: MapView): boolean {
  const [w, s, e, n] = a.bounds, near = (x: number, y: number, size: number) => Math.abs(x - y) <= size / 40;
  return Math.abs(a.zoom - b.zoom) < 0.05 && near(b.bounds[0], w, e - w) && near(b.bounds[1], s, n - s) && near(b.bounds[2], e, e - w) && near(b.bounds[3], n, n - s);
}

export interface Gatherer<V extends MapView> {
  /** the map has come to rest; costs next to nothing, however often it is called */ settled(view: V, following: boolean): void;
  /** the same view has more in it now (places have been downloaded) */ again(): void;
  stop(): void;
}
/** `gather`: the work, given the newest view and how many times the map had come to rest since the last. */
export function gatherer<V extends MapView>(gather: (view: V, waiting: number) => void): Gatherer<V> {
  let view: V | null = null, done: V | null = null, more = false, follows = false, seenAt = 0, waiting = 0, ended = -Infinity, took = 0, off = false, t: ReturnType<typeof setTimeout> | null = null, due = 0;
  const at = (ms: number) => { const when = Date.now() + ms; if (t && when >= due) return; if (t) clearTimeout(t); due = when; t = setTimeout(look, ms); };
  const look = () => {
    t = null;
    if (off || !view || (view === done && !more)) return;
    const now = Date.now(), gone = now < ended ? Infinity : now - ended, rest = follows && !more ? Math.min(PACE.longest, took * PACE.rest) : Math.min(PACE.hand, took * PACE.soon); // the clock can go back
    if (follows && !more) {
      const still = now - seenAt >= PACE.quiet || now < seenAt, need = Math.max(rest, still ? PACE.least : view.zoom < PACE.wideZoom ? PACE.wide : PACE.every);
      if (gone < need) return at(Math.max(50, Math.min(PACE.quiet, need - gone)));
      if (done && sameView(done, view)) { view = done; waiting = 0; return; } // measured from where they were gathered, so creeping along still counts
    }
    else if (gone < rest) return at(rest - gone); // by hand: at once, unless the phone is that slow
    const v = view, n = waiting; done = v; more = false; waiting = 0;
    try { gather(v, n); } finally { ended = Date.now(); took = Math.max(0, ended - now); }
  };
  return {
    settled(v, following) { view = v; seenAt = Date.now(); waiting++; follows = following; at(following && done ? PACE.quiet : 0); },
    again() { more = true; at(0); },
    stop() { off = true; if (t) clearTimeout(t); t = null; },
  };
}
