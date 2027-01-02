import type { LonLat } from './geo';
import { LampSpot, SHAPE, lampSpots } from './lamp';
import { MapSize, StampView, onStamp } from './postcard';
import { clearView } from './tripCard';

/**
 * The little road on a postcard: how it lies on the picture, and what stands along it (street lamps, and the person's own car, or
 * themselves with their footprints). Everything here works from the line already on the card, never from the trip, so it can't know
 * where a hidden part is, and nothing it adds stands near the end of any piece, where a hidden part could begin.
 */
export type XY = [number, number];
type Clear = { top: number; right: number; bottom: number; left: number };
/** How the map lies in its window: `size` is what is asked for and drawn, turned by `turn` degrees about the middle of a `w` by `h` window. */
export interface Lie { view: StampView; size: MapSize; turn: number; w: number; h: number }
export const onLie = (l: Lie, p: LonLat): XY => {
  const [x, y] = onStamp(l.view, p, l.size);
  if (!l.turn) return [x, y];
  const a = (l.turn * Math.PI) / 180, dx = x - l.size.w / 2, dy = y - l.size.h / 2;
  return [+(l.w / 2 + dx * Math.cos(a) - dy * Math.sin(a)).toFixed(1), +(l.h / 2 + dx * Math.sin(a) + dy * Math.cos(a)).toFixed(1)];
};
const mx = (p: LonLat) => (p[0] + 180) / 360, my = (p: LonLat) => { const s = Math.sin((Math.max(-85, Math.min(85, p[1])) * Math.PI) / 180); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };

/**
 * North up in a tall window. In a low, wide one the map is turned so the road runs along it, left to right, the way it was
 * travelled: north up, a road going south would be a squiggle in the middle.
 */
export function lieOf(points: LonLat[], win: MapSize, clear: Clear): Lie {
  const up = (): Lie => ({ view: clearView(points, win, clear), size: win, turn: 0, ...win });
  if (win.h > win.w * 0.5 || points.length < 3) return up();
  const all = points.map((p): XY => [mx(p), my(p)]), cx = all.reduce((a, p) => a + p[0], 0) / all.length, cy = all.reduce((a, p) => a + p[1], 0) / all.length;
  let xx = 0, yy = 0, xy = 0; for (const [x, y] of all) { xx += (x - cx) ** 2; yy += (y - cy) ** 2; xy += (x - cx) * (y - cy); }
  let a = -Math.atan2(2 * xy, xx - yy) / 2;
  const spin = ([x, y]: XY, r: number): XY => [x * Math.cos(r) - y * Math.sin(r), x * Math.sin(r) + y * Math.cos(r)];
  if (spin(all[all.length - 1], a)[0] < spin(all[0], a)[0]) a += Math.PI;
  const s = all.map((p) => spin([p[0] - cx, p[1] - cy], a)), xs = s.map((p) => p[0]), ys = s.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  // the picture asked for is a square big enough to fill the window whichever way it is turned
  const side = Math.ceil(Math.hypot(win.w, win.h) / 20) * 20, per = Math.max(0.24 / win.w / 1024, (x1 - x0) / (win.w - clear.left - clear.right), (y1 - y0) / (win.h - clear.top - clear.bottom));
  const mid = spin([(x0 + x1) / 2 + per * (clear.right - clear.left) / 2, (y0 + y1) / 2 + per * (clear.bottom - clear.top) / 2], -a);
  let z = 10; while (z > 1 && per * side * 2 ** z > 1.6) z--;
  const n = 2 ** z, k = per * n;
  return { view: { z, w: k * side, h: k * side, x: (mid[0] + cx) * n - (k * side) / 2, y: (mid[1] + cy) * n - (k * side) / 2 }, size: { w: side, h: side }, turn: ((((a * 180) / Math.PI) % 360) + 360) % 360, w: win.w, h: win.h };
}

const lengths = (l: XY[]) => { const out = [0]; for (let i = 1; i < l.length; i++) out.push(out[i - 1] + Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1])); return out; };
const at = (l: XY[], along: number[], m: number): { p: XY; a: number } => {
  let i = 1; while (i < l.length - 1 && along[i] < m) i++;
  const d = along[i] - along[i - 1] || 1, f = Math.min(1, Math.max(0, (m - along[i - 1]) / d)), [p, q] = [l[i - 1], l[i]];
  return { p: [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f], a: Math.atan2(q[1] - p[1], q[0] - p[0]) };
};
/** The part of a piece that is well in from both its ends. */
function inner(l: XY[], along: number[], from: number, to: number): XY[] {
  if (to <= from) return [];
  return [at(l, along, from).p, ...l.filter((_, i) => along[i] > from && along[i] < to), at(l, along, to).p];
}
/** How far in from the end of a piece everything keeps, in the picture's dots. */
export const IN_FROM_END = 90;
export interface OnRoad {
  lamps: LampSpot[]; h: number;
  /** their car, or them: where it stands on the road, and which way it faces on the picture (0 up, clockwise) */
  me: { x: number; y: number; heading: number } | null;
  /** a walk's last few steps, oldest first */
  prints: { x: number; y: number; turn: number; o: number }[];
}
/** What stands along the road on a picture. `lines` are the pieces already shown, in its dots; `keep` are spots to leave clear (a marked place and its name). */
export function alongRoad(lines: XY[][], o: { w: number; h: number; by: 'car' | 'walk' | null; keep?: { x: number; y: number; r: number }[] }): OnRoad {
  const H = Math.min(150, Math.max(84, o.h * 0.31)), body = H * 1.35, none: OnRoad = { lamps: [], h: H, me: null, prints: [] };
  const pieces = lines.filter((l) => l.length > 1).map((l) => { const along = lengths(l); return { l, along, long: along[along.length - 1] }; });
  if (!pieces.length) return none;
  const ends = pieces.flatMap((p) => [p.l[0], p.l[p.l.length - 1]]), far = (p: XY, x: number, y: number, r: number) => Math.hypot(p[0] - x, p[1] - y) >= r;
  // a lamp's light spreads, so what counts is where the light is as well as the foot
  const clearOfEnds = (x: number, y: number, r = IN_FROM_END) => ends.every((e) => far(e, x, y, r)), free = (x: number, y: number, r: number) => (o.keep ?? []).every((k) => far([k.x, k.y], x, y, k.r + r));
  const inPicture = (x: number, y: number) => x > 40 && x < o.w - 40 && y > H * 1.12 && y < o.h - 14;
  let me: OnRoad['me'] = null; const prints: OnRoad['prints'] = [];
  const main = [...pieces].sort((a, b) => b.long - a.long)[0], edge = IN_FROM_END + body / 2;
  if (o.by && main.long > edge * 2) {
    for (const f of [0.56, 0.5, 0.62, 0.44, 0.68, 0.38]) {
      const m = main.long * f; if (m < edge || m > main.long - edge) continue;
      const { p } = at(main.l, main.along, m), a = at(main.l, main.along, m - body * 0.3).p, b = at(main.l, main.along, m + body * 0.3).p;
      if (!free(p[0], p[1], body / 2) || !clearOfEnds(p[0], p[1], edge) || p[1] < body * 0.55 || p[1] > o.h - body * 0.3) continue;
      me = { x: p[0], y: p[1], heading: ((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI + 450) % 360 };
      if (o.by === 'walk') {
        const step = H * 0.3, off = H * 0.085;
        for (let i = 12; i >= 1; i--) {
          const q = m - body * 0.12 - i * step; if (q < IN_FROM_END) continue;
          const s = at(main.l, main.along, q), side = i % 2 ? 1 : -1, x = s.p[0] - Math.sin(s.a) * off * side, y = s.p[1] + Math.cos(s.a) * off * side;
          if (clearOfEnds(x, y)) prints.push({ x, y, turn: (s.a * 180) / Math.PI + 90, o: 1 - (i - 1) * 0.05 });
        }
      }
      break;
    }
  }
  const total = pieces.reduce((m, p) => m + Math.max(0, p.long - IN_FROM_END * 2), 0), most = 7, apart = H * 1.25, lamps: LampSpot[] = [];
  // a second and third look, closer together, when little fitted the first time: the same rules decide what may stand
  for (const tries of [1, 2, 4]) for (const p of lamps.length < 4 ? pieces : []) {
    const mid = inner(p.l, p.along, IN_FROM_END, p.long - IN_FROM_END);
    if (mid.length < 2) continue;
    for (const s of lampSpots(mid, { most: tries * Math.max(1, Math.round((most * (p.long - IN_FROM_END * 2)) / total)), apart: apart / tries, off: H * 0.24, lines: pieces.map((q) => q.l), tall: H, half: 11 })) {
      const hx = s.x + s.lean * H * SHAPE.onMap.arm, hy = s.y - H * SHAPE.onMap.light;
      if (lamps.length < (tries > 1 ? 4 : most) && inPicture(s.x, s.y) && clearOfEnds(s.x, s.y) && clearOfEnds(hx, hy, IN_FROM_END * 0.8) && free(s.x, s.y, H * 0.3) && free(hx, hy, H * 0.4)
        && lamps.every((q) => Math.hypot(q.x - s.x, q.y - s.y) >= apart * (tries > 1 ? 1 : 0.7)) && (!me || (far([me.x, me.y], s.x, s.y - H * 0.3, body * 0.55) && far([me.x, me.y], hx, hy, body * 0.45)))) lamps.push(s);
    }
  }
  return { lamps, h: H, me, prints };
}
