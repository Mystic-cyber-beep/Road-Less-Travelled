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
  // two kilometres square at a time, a byte for every little square in it: 1, somebody's way is within a square of here; 2, a way goes through
  const blocks = new Map<number, Uint8Array>(); let bx = NaN, by = NaN, block!: Uint8Array;
  const at = (x: number, y: number) => {
    const X = x >> 8, Y = y >> 8;
    if (X !== bx || Y !== by) { bx = X; by = Y; const k = X * 2 ** 20 + Y; block = blocks.get(k)!; if (!block) blocks.set(k, (block = new Uint8Array(65_536))); }
    return ((x & 255) << 8) | (y & 255);
  };
  return (line: LonLat[]): LonLat[][] => {
    if (line.length < 2) return [];
    const ky = 111_195, kx = ky * Math.cos((line[0][1] * Math.PI) / 180) || 1;
    // the same squares for everyone near here, whichever walk came first
    const sx = (ky * Math.cos((Math.round(line[0][1]) * Math.PI) / 180) || 1) / SAME, sy = ky / SAME;
    const out: LonLat[][] = [], mine: number[] = []; let run: LonLat[] = [], long = 0, joined = false, lx = NaN, ly = NaN, there = false;
    const end = (met: boolean) => { if (run.length > 1 && !(joined && met && long < NIB)) out.push(run); run = []; long = 0; };
    const mark = (lon: number, lat: number) => { const x = Math.floor(lon * sx), y = Math.floor(lat * sy); if (x !== lx || y !== ly) { lx = x; ly = y; mine.push(x, y); const i = at(x, y); there = block[i] !== 0; } return there; };
    let was = mark(line[0][0], line[0][1]); joined = was;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i], dx = b[0] - a[0], dy = b[1] - a[1], m = Math.sqrt((dx * kx) ** 2 + (dy * ky) ** 2), n = Math.max(1, Math.min(400, Math.ceil(m / SAME)));
      for (let j = 1; j <= n; j++) {
        const f = j / n, now = j === n ? mark(b[0], b[1]) : mark(a[0] + dx * f, a[1] + dy * f);
        if (!now || !was) {
          if (!run.length) run = [j === 1 ? a : [a[0] + dx * ((j - 1) / n), a[1] + dy * ((j - 1) / n)]];
          long += m / n;
          if (j === n || now) run.push(j === n ? b : [a[0] + dx * f, a[1] + dy * f]);
          if (now) { end(true); joined = true; }
        }
        was = now;
      }
    }
    end(false);
    // its own squares and those around them count from the next walk on: a walk out and back is one walk
    for (let i = 0; i < mine.length; i += 2) {
      const x = mine[i], y = mine[i + 1], c = at(x, y);
      if (block[c] & 2) continue;
      block[c] |= 3;
      for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) if (u || v) { const k = at(x + u, y + v); block[k] |= 1; }
    }
    return out;
  };
}
