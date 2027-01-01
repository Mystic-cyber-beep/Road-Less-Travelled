/**
 * The app's street lamp, drawn in one place: off, coming on, or lit; by night or day; big, on a map, or tiny. Plain shapes, so
 * the same lamp can be drawn in a picture, on a map or in something shared. It is decoration: it never says that a street
 * really has lights, or that it is a good idea to walk there at night, and nothing beside it should either.
 */
import { CLEAR_OF, offLines } from './lampClear';

export type LampPart =
  | { t: 'circle'; x: number; y: number; r: number; fill: string; o: number; stroke?: string; w?: number }
  | { t: 'oval'; x: number; y: number; rx: number; ry: number; fill: string; o: number }
  | { t: 'line'; d: string; stroke: string; w: number };
export interface LampLook {
  /** where its foot stands */ x: number; y: number;
  /** how tall. Under 34 it is drawn simply: a thicker pole and a bigger light */ h: number;
  /** which way the light leans: 1 right, -1 left. Lean it over the road */ lean?: 1 | -1;
  /** 0 off, 1 lit, between the two coming on */ on?: number;
  day?: boolean; /** lit blue, as on the main map by day */ blue?: boolean; pole?: string;
}
export const LAMP = { glow: '#FFC24A', light: '#FFE9A8', core: '#FFF6D8', nightPole: '#D6EADF', dayPole: '#0B2F34', nightOff: '#030D0B', dayOff: '#F4EFE2', /** deeper by day: on a pale map the night's gold can't be told from the ground */ dayGlow: '#FF9416', dayCore: '#FFD84A', blueGlow: '#1E6BFF', blueCore: '#4FA3FF' };
const r1 = (v: number) => Math.round(v * 10) / 10, part = (v: number) => Math.min(1, Math.max(0, v));

export function lampParts({ x, y, h, lean = 1, on = 0, day = false, blue = false, pole }: LampLook): LampPart[] {
  const tiny = h < 34, k = part(on), arm = lean * h * (tiny ? 0.18 : 0.2), hx = x + arm, hy = y - h * (tiny ? 0.94 : 0.95), post = pole ?? (day ? LAMP.dayPole : LAMP.nightPole), out: LampPart[] = [];
  if (k > 0) {
    // soft rings rather than a gradient, which some pictures and maps can't draw
    const rings = tiny ? 4 : Math.min(16, Math.round(6 + h / 12)), sum = (rings * (rings + 1)) / 2, wide = h * (tiny ? 0.62 : day ? 0.5 : 0.8) * (0.55 + 0.45 * k);
    if (!tiny) out.push({ t: 'oval', x: hx, y, rx: h * 0.52, ry: h * 0.12, fill: day ? LAMP.glow : LAMP.light, o: (day ? 0.3 : 0.26) * k });
    for (let i = 0; i < rings; i++) out.push({ t: 'circle', x: hx, y: hy, r: wide * (1 - i / (rings + 0.6)), fill: blue ? LAMP.blueGlow : day ? LAMP.dayGlow : LAMP.glow, o: ((day ? 1.15 : 1.05) * (i + 1)) / sum * k });
  }
  out.push({ t: 'line', d: `M${r1(x)} ${r1(y)}V${r1(y - h * 0.87)}Q${r1(x)} ${r1(y - h)} ${r1(hx)} ${r1(y - h)}`, stroke: post, w: Math.max(tiny ? 1.6 : 1.2, h * (tiny ? 0.085 : 0.048)) });
  const head = h * (tiny ? 0.15 : 0.085);
  out.push({ t: 'circle', x: hx, y: hy, r: head, fill: day ? LAMP.dayOff : LAMP.nightOff, o: 1, stroke: post, w: Math.max(1, h * (tiny ? 0.06 : 0.03)) });
  if (k > 0) out.push({ t: 'circle', x: hx, y: hy, r: head * (day ? 0.95 : 1.05), fill: blue ? LAMP.blueCore : day ? LAMP.dayCore : LAMP.core, o: part(k * 2) });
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
export function lampSpots(line: [number, number][], { most = 5, apart = 34, off = 7, lines = [line] }: { most?: number; /** at least this far from each other */ apart?: number; /** from the middle of the road */ off?: number; /** every line on the picture, when there are others: no lamp stands in the middle of any */ lines?: [number, number][][] } = {}): LampSpot[] {
  const along = [0];
  for (let i = 1; i < line.length; i++) along.push(along[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const total = along[along.length - 1] ?? 0, n = Math.min(most, Math.floor(total / apart)), out: LampSpot[] = [];
  for (let k = 0, i = 1; k < n; k++) {
    const m = (total * (k + 0.5)) / n;
    while (i < line.length - 1 && along[i] < m) i++;
    const [ax, ay] = line[i - 1], [bx, by] = line[i], d = along[i] - along[i - 1] || 1, f = (m - along[i - 1]) / d, px = ax + (bx - ax) * f, py = ay + (by - ay) * f;
    let nx = -(by - ay) / d, ny = (bx - ax) / d;
    if (nx < 0 || (nx === 0 && ny < 0)) { nx = -nx; ny = -ny; }
    for (const side of k % 2 ? [-1, 1] : [1, -1]) {
      const s: LampSpot = { x: px + nx * off * side, y: py + ny * off * side, lean: nx * side >= 0 ? -1 : 1, at: m / total };
      if (out.some((o) => Math.hypot(o.x - s.x, o.y - s.y) < apart * 0.7)) continue;
      if (offLines(s.x, s.y, lines) < off * CLEAR_OF) continue;
      out.push(s); break;
    }
  }
  return out;
}
