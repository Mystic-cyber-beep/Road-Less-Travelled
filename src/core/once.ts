import type { LonLat } from './geo';

/** Within about this many metres, two walks went the same way. */
export const SAME = 8;
/** A new bit shorter than this between two that are there already is only the phone's own wandering, not another way. */
const NIB = 45;

/**
 * Walks for the map to draw, each stretch once however many times it was walked: the same street gone down a hundred times is one way
 * to light, not a hundred lying on top of each other. It costs the map what the streets come to, not the years. The first walk along a
 * way is whole; a later one keeps the parts where it went somewhere else, joined to what is there. Only for the picture: nothing saved changes.
 */
export function onceEach() {
  const been = new Set<number>();
  return (line: LonLat[]): LonLat[][] => {
    if (line.length < 2) return [];
    const ky = 111_195, kx = ky * Math.cos((line[0][1] * Math.PI) / 180) || 1;
    // the same squares for everyone near here, whichever walk came first
    const band = ky * Math.cos((Math.round(line[0][1]) * Math.PI) / 180) || 1, cell = (x: number, y: number) => Math.floor((x * band) / SAME) * 2 ** 23 + Math.floor((y * ky) / SAME);
    const out: LonLat[][] = [], mine: number[] = []; let run: LonLat[] = [], long = 0, joined = false, last = NaN;
    const end = (met: boolean) => { if (run.length > 1 && !(joined && met && long < NIB)) out.push(run); run = []; long = 0; };
    const mark = (x: number, y: number) => { const c = cell(x, y); if (c !== last) mine.push((last = c)); return been.has(c); };
    let was = mark(line[0][0], line[0][1]); joined = was;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i], m = Math.hypot((b[0] - a[0]) * kx, (b[1] - a[1]) * ky), n = Math.max(1, Math.min(400, Math.ceil(m / SAME))); let from: LonLat = a;
      for (let j = 1; j <= n; j++) {
        const f = j / n, p: LonLat = j === n ? b : [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], there = mark(p[0], p[1]);
        if (!there || !was) {
          if (!run.length) run = [from];
          long += m / n;
          if (j === n || there) run.push(p);
          if (there) { end(true); joined = true; }
        }
        was = there; from = p;
      }
    }
    end(false);
    // its own squares and those around them count from the next walk on: a walk out and back is one walk
    for (const c of mine) for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) been.add(c + x * 2 ** 23 + y);
    return out;
  };
}
