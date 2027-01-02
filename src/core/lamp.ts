/**
 * The app's street lamp, and where lamps stand: off, coming on, or lit; by night or day; big, on a map, or tiny. The same lamp
 * in a picture, on a map and in something shared. It is decoration: it never says that a street
 * really has lights, or that it is a good idea to walk there at night, and nothing beside it should either.
 */
import { Steps, straight } from './bySteps';
import { CLEAR_OF, offLines } from './lampClear';

/**
 * The street lantern the whole app draws, `heritage` (Kara's pick, 2 January 2027): how high its light is and, on a map, how big its head, in parts of its
 * height. On a map the head is bigger. Its pictures are in assets/lamps and named in data/lampArt.ts; tools/lamps/pack.py says how to put in another.
 */
export const SHAPE = { light: 0.808, onMap: { light: 0.732, head: 0.3 } };

export interface LampLook {
  /** where its foot stands */ x: number; y: number;
  /** how tall. Under 34 it is drawn simply: a thicker pole and a bigger light */ h: number;
  /** which side of it the road is: 1 right, -1 left. This lantern is the same from both */ lean?: 1 | -1;
  /** 0 off, 1 lit, between the two coming on */ on?: number;
  day?: boolean;
}
export interface LampSpot { x: number; y: number; lean: 1 | -1; /** how far along the line, 0 to 1 */ at: number }
/**
 * Where a few lamps stand along a line already on the picture (its points in dots): evenly spaced, on alternate sides, just off the
 * road, never two on top of each other. Never more than `most`, however long the road.
 */
type Where = { most?: number; /** at least this far from each other */ apart?: number; /** from the middle of the road */ off?: number; /** every line on the picture, when there are others: no lamp stands in the middle of any */ lines?: [number, number][][]; /** how tall they are, and half as wide as the road is drawn: then neither post nor head is drawn over it, where there is a spot nearby for that */ tall?: number; half?: number };
export const lampSpots = (line: [number, number][], where: Where = {}): LampSpot[] => straight(lampSteps(line, where));
/** The same, stopping for a moment after each one tried: a long trip has a great deal of road for a lamp to keep off. */
export function* lampSteps(line: [number, number][], { most = 5, apart = 34, off = 7, lines = [line], tall = 0, half = 0 }: Where = {}): Steps<LampSpot[]> {
  const along = [0];
  for (let i = 1; i < line.length; i++) along.push(along[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const total = along[along.length - 1] ?? 0, n = Math.min(most, Math.floor(total / apart)), out: LampSpot[] = [];
  // where it was asked for; then, if it would be drawn over the road from there, a little before or after
  const spot = (m: number, k: number, whole: boolean): LampSpot | null => {
    let i = 1; while (i < line.length - 1 && along[i] < m) i++;
    const [ax, ay] = line[i - 1], [bx, by] = line[i], d = along[i] - along[i - 1] || 1, f = (m - along[i - 1]) / d, px = ax + (bx - ax) * f, py = ay + (by - ay) * f;
    let nx = -(by - ay) / d, ny = (bx - ax) / d;
    if (nx < 0 || (nx === 0 && ny < 0)) { nx = -nx; ny = -ny; }
    for (const side of k % 2 ? [-1, 1] : [1, -1]) {
      const s: LampSpot = { x: px + nx * off * side, y: py + ny * off * side, lean: nx * side >= 0 ? -1 : 1, at: m / total };
      if (out.some((o) => Math.hypot(o.x - s.x, o.y - s.y) < apart * 0.7)) continue;
      if (whole && /* first: it looks only at what is near */ !standsClear(s.x, s.y, tall, half, lines)) continue;
      if (offLines(s.x, s.y, lines) < off * CLEAR_OF) continue;
      return s;
    }
    return null;
  };
  for (let k = 0; k < n; k++) {
    const m = (total * (k + 0.5)) / n; let s: LampSpot | null = null;
    if (tall) for (const by of [0, 0.15, -0.15, 0.3, -0.3]) { s = spot(m + (total / n) * by, k, true); if (s) break; yield; }
    s ??= spot(m, k, false);
    if (s) out.push(s);
    yield;
  }
  return out;
}
/** A lamp standing here rises straight up the picture: do its post and its head keep off these lines all the way? */
export function standsClear(x: number, y: number, tall: number, half: number, lines: [number, number][][]): boolean {
  const { light, head } = SHAPE.onMap;
  for (const l of lines) for (let i = 1; i < l.length; i++) {
    const a = l[i - 1], b = l[i], ax = a[0], ay = a[1], bx = b[0], by = b[1]; if (Math.max(ay, by) < y - tall - half || Math.min(ay, by) > y || Math.min(ax, bx) > x + tall || Math.max(ax, bx) < x - tall) continue;
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 3));
    for (let j = 0; j <= n; j++) { const up = y - ay - ((by - ay) * j) / n, side = Math.abs(ax + ((bx - ax) * j) / n - x); if (up > -half && up < tall + half && side < half + tall * (up > tall * (light - head * 0.8) ? head * 0.55 : 0.05)) return false; }
  }
  return true;
}
