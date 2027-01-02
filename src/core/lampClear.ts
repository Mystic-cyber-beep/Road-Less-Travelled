import { Steps, straight } from './bySteps';
import { LonLat, projectToSegment } from './geo';

/**
 * Where a street lamp may stand: beside the way, never in the middle of it. At a bend, or where the way comes back past itself, the
 * side it would have stood on can be the way again; then it goes to the other side, or is left out.
 */
/** How much of its usual distance from the way a lamp must keep from every other part of it. */
export const CLEAR_OF = 0.75;
/** How far a spot on a picture is from the nearest of these lines. */
export function offLines(x: number, y: number, lines: [number, number][][]): number {
  let best = Infinity;
  for (const l of lines) for (let i = 1; i < l.length; i++) {
    const [ax, ay] = l[i - 1], dx = l[i][0] - ax, dy = l[i][1] - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, y - ay - dy * t));
  }
  return best;
}
/** Is a place further than `r` metres from all of these lines? Asked again and again of a long trip, so only the ground nearby is looked at. */
export const clearOf = (lines: LonLat[][], r: number): ((p: LonLat) => boolean) => straight(clearSteps(lines, r));
/** The same with places to stop while the ground is being gone over. */
export function* clearSteps(lines: LonLat[][], r: number): Steps<(p: LonLat) => boolean> {
  const cell = Math.max(r, 60), lat0 = lines.find((l) => l.length)?.[0][1] ?? 0, ky = 110_900, kx = (lat: number) => 111_320 * Math.max(0.05, Math.cos((lat * Math.PI) / 180)), wide = cell / kx(lat0), tall = cell / ky;
  const near = new Map<string, [LonLat, LonLat][]>();
  let done = 0;
  for (const l of lines) for (let i = 1; i < l.length; i++) {
    if (++done % 50 === 0) yield;
    const a = l[i - 1], b = l[i], dx = b[0] - a[0], dy = b[1] - a[1]; if (Math.abs(dx) > 180) continue;
    const n = Math.min(4000, Math.max(1, Math.ceil(Math.hypot(dx / wide, dy / tall) * 2))); let was = '';
    for (let k = 0; k <= n; k++) { const key = `${Math.floor((a[0] + (dx * k) / n) / wide)},${Math.floor((a[1] + (dy * k) / n) / tall)}`; if (key === was) continue; was = key; const had = near.get(key); if (had) had.push([a, b]); else near.set(key, [[a, b]]); }
  }
  return (p) => {
    const x = Math.floor(p[0] / wide), y = Math.floor(p[1] / tall), ny = Math.ceil((r + cell / 4) / cell), nx = Math.ceil((r + cell / 4) / (wide * kx(p[1])));
    for (let i = x - nx; i <= x + nx; i++) for (let j = y - ny; j <= y + ny; j++) for (const [a, b] of near.get(`${i},${j}`) ?? []) if (projectToSegment(p, a, b).dist < r) return false;
    return true;
  };
}

/** A spot on a road seen from low down: `d` is how big things look there, `m` how far along. */
export interface Seen { x: number; y: number; d: number; m: number }
/** A lamp standing here rises straight up the picture: does it keep off the road all the way? The last of it is the head, which is wider. */
function clearUp(runs: Seen[][], x: number, y: number, h: number, wide: number): boolean {
  for (const r of runs) for (let k = 1; k < r.length; k++) {
    const a = r[k - 1], b = r[k], half = (wide * Math.max(a.d, b.d)) / 2, n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 3));
    for (let i = 0; i <= n; i++) { const px = a.x + ((b.x - a.x) * i) / n, up = y - (a.y + ((b.y - a.y) * i) / n); if (up > 0 && up < h + half && Math.abs(px - x) < half + h * (up > h * 0.68 - half ? 0.115 : 0.03)) return false; }
  }
  return true;
}
/** On a road that narrows as it goes: the lamp's foot beside spot `at`, on the side asked for or the other, off every part of the road. Null when neither is. `wide`: the road, where `d` is 1. `tall`: its height where `d` is 1; then nothing of it, post or head, is drawn over the road either. */
export function footBeside(runs: Seen[][], at: Seen, wide: number, side: 1 | -1, tall = 0): { x: number; y: number; lean: 1 | -1 } | null {
  const run = runs.find((r) => r.some((q) => q.m === at.m && q.x === at.x)) ?? runs[0], i = run.findIndex((q) => q.m >= at.m), a = run[Math.max(0, i - 2)], b = run[Math.min(run.length - 1, i + 2)], n = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  let nx = -(b.y - a.y) / n, ny = (b.x - a.x) / n; if (nx < 0 || (nx === 0 && ny < 0)) { nx = -nx; ny = -ny; }
  for (const s of [side, -side]) {
    const x = at.x + nx * wide * at.d * 0.85 * s, y = at.y + ny * wide * at.d * 0.85 * s;
    if (runs.every((r) => r.every((q, k) => !k || offLines(x, y, [[[r[k - 1].x, r[k - 1].y], [q.x, q.y]]]) > wide * Math.max(q.d, r[k - 1].d) * 0.62))) if (!tall || clearUp(runs, x, y, tall * at.d, wide)) return { x, y, lean: nx * s > 0 ? -1 : 1 };
  }
  return null;
}
