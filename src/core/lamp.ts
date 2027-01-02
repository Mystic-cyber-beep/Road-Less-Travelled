/**
 * The app's street lamp, drawn in one place: off, coming on, or lit; by night or day; big, on a map, or tiny. Plain shapes, so
 * the same lamp can be drawn in a picture, on a map or in something shared. It is decoration: it never says that a street
 * really has lights, or that it is a good idea to walk there at night, and nothing beside it should either.
 */
import { Steps, straight } from './bySteps';
import { CLEAR_OF, offLines } from './lampClear';

/**
 * Which street lamp the whole app draws: change this one word. `heritage`: four panes and a wide hat, a lamplighter's. `crown`: six panes under a
 * copper dome. `harbour`: round glass in a cage, a ship's. `arm`: the plain one drawn before them (2 January 2027), a light reaching over the road.
 * The pictures are in assets/lamps, put there by tools/lamps (pack.py says how to use a new picture).
 */
export type LampStyle = 'heritage' | 'crown' | 'harbour' | 'arm';
export const LAMP_STYLE: LampStyle = 'heritage';
/** In parts of its height: how far the light reaches over, how high it is and how big, big and on a map (where the head is bigger). */
export const STYLES: Record<LampStyle, { arm: number; light: number; onMap: { arm: number; light: number; head: number } }> = {
  heritage: { arm: 0, light: 0.808, onMap: { arm: 0, light: 0.732, head: 0.3 } },
  crown: { arm: 0, light: 0.793, onMap: { arm: 0, light: 0.712, head: 0.28 } },
  harbour: { arm: 0, light: 0.83, onMap: { arm: 0, light: 0.763, head: 0.28 } },
  arm: { arm: 0.2, light: 0.95, onMap: { arm: 0.18, light: 0.94, head: 0.18 } },
};
export const SHAPE = STYLES[LAMP_STYLE];

export type LampPart =
  | { t: 'circle'; x: number; y: number; r: number; fill: string; o: number; stroke?: string; w?: number }
  | { t: 'oval'; x: number; y: number; rx: number; ry: number; fill: string; o: number }
  | { t: 'line'; d: string; stroke: string; w: number };
export interface LampLook {
  /** where its foot stands */ x: number; y: number;
  /** how tall. Under 34 it is drawn simply: a thicker pole and a bigger light */ h: number;
  /** which way the light leans: 1 right, -1 left. Lean it over the road */ lean?: 1 | -1;
  /** 0 off, 1 lit, between the two coming on */ on?: number;
  day?: boolean; pole?: string;
}
export const LAMP = { glow: '#FFC24A', light: '#FFE9A8', core: '#FFF6D8', nightPole: '#D6EADF', dayPole: '#0B2F34', nightOff: '#030D0B', dayOff: '#F4EFE2', /** deeper by day: on a pale map the night's gold can't be told from the ground */ dayGlow: '#FFC400', dayCore: '#FFE14D' };
const r1 = (v: number) => Math.round(v * 10) / 10, part = (v: number) => Math.min(1, Math.max(0, v));

/** The plain lamp, `arm`, as shapes. */
export function lampParts({ x, y, h, lean = 1, on = 0, day = false, pole }: LampLook): LampPart[] {
  const tiny = h < 34, k = part(on), arm = lean * h * (tiny ? 0.18 : 0.2), hx = x + arm, hy = y - h * (tiny ? 0.94 : 0.95), post = pole ?? (day ? LAMP.dayPole : LAMP.nightPole), out: LampPart[] = [];
  if (k > 0) {
    // soft rings rather than a gradient, which some pictures and maps can't draw
    const rings = tiny ? 4 : Math.min(16, Math.round(6 + h / 12)), sum = (rings * (rings + 1)) / 2, wide = h * (tiny ? 0.62 : day ? 0.5 : 0.8) * (0.55 + 0.45 * k);
    if (!tiny) out.push({ t: 'oval', x: hx, y, rx: h * 0.52, ry: h * 0.12, fill: day ? LAMP.glow : LAMP.light, o: (day ? 0.3 : 0.26) * k });
    for (let i = 0; i < rings; i++) out.push({ t: 'circle', x: hx, y: hy, r: wide * (1 - i / (rings + 0.6)), fill: day ? LAMP.dayGlow : LAMP.glow, o: ((day ? 1.15 : 1.05) * (i + 1)) / sum * k });
  }
  out.push({ t: 'line', d: `M${r1(x)} ${r1(y)}V${r1(y - h * 0.87)}Q${r1(x)} ${r1(y - h)} ${r1(hx)} ${r1(y - h)}`, stroke: post, w: Math.max(tiny ? 1.6 : 1.2, h * (tiny ? 0.085 : 0.048)) });
  const head = h * (tiny ? 0.15 : 0.085);
  out.push({ t: 'circle', x: hx, y: hy, r: head, fill: day ? LAMP.dayOff : LAMP.nightOff, o: 1, stroke: post, w: Math.max(1, h * (tiny ? 0.06 : 0.03)) });
  if (k > 0) out.push({ t: 'circle', x: hx, y: hy, r: head * (day ? 0.95 : 1.05), fill: day ? LAMP.dayCore : LAMP.core, o: part(k * 2) });
  return out;
}

/** The same lamp as SVG words, for a picture that isn't made of components. */
export const lampSvg = (l: LampLook) => lampParts(l).map((p) => (p.t === 'line' ? `<path d="${p.d}" fill="none" stroke="${p.stroke}" stroke-width="${r1(p.w)}" stroke-linecap="round"/>`
  : p.t === 'oval' ? `<ellipse cx="${r1(p.x)}" cy="${r1(p.y)}" rx="${r1(p.rx)}" ry="${r1(p.ry)}" fill="${p.fill}" fill-opacity="${p.o.toFixed(3)}"/>`
    : `<circle cx="${r1(p.x)}" cy="${r1(p.y)}" r="${r1(p.r)}" fill="${p.fill}" fill-opacity="${p.o.toFixed(3)}"${p.stroke ? ` stroke="${p.stroke}" stroke-width="${r1(p.w ?? 1)}"` : ''}/>`)).join('');

export interface LampSpot { x: number; y: number; lean: 1 | -1; /** how far along the line, 0 to 1 */ at: number }
/**
 * Where a few lamps stand along a line already on the picture (its points in dots): evenly spaced, on alternate sides, just off the
 * road and leaning over it, never two on top of each other. Never more than `most`, however long the road.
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
