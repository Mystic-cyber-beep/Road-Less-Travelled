import { LonLat, haversine, makeProjector } from './geo';

/**
 * Small walks: a few laps of a garden, a walk to the gate, once round the block. A phone's location is good
 * to several metres, so a walk that stays within a garden can't be drawn as a line: the wobble is as big as
 * the walk. It is shown as the area it happened in, with the steps the phone counted.
 */
export interface Area { center: LonLat; radius: number }

const SOFT = { most: 25, furthest: 45, least: 14 };

/** The area a walk stayed in, or null when it went somewhere a line can honestly show. */
export function softArea(pts: LonLat[]): Area | null {
  if (!pts.length) return null;
  const P = makeProjector(pts[0][1]), xy = pts.map(P.toXY);
  const mid = (k: 0 | 1) => { const v = xy.map((p) => p[k]).sort((a, b) => a - b); return (v[Math.floor(v.length * 0.1)] + v[Math.floor((v.length - 1) * 0.9)]) / 2; };
  const cx = mid(0), cy = mid(1), d = xy.map((p) => Math.hypot(p[0] - cx, p[1] - cy)).sort((a, b) => a - b);
  const r = d[Math.floor((d.length - 1) * 0.9)];
  if (r > SOFT.most || d[d.length - 1] > SOFT.furthest) return null;
  return { center: P.toLonLat(cx, cy), radius: Math.max(SOFT.least, r + 5) };
}

/** A circle on the map, in real metres. */
export function ring({ center, radius }: Area, k = 1, n = 40): LonLat[] {
  const P = makeProjector(center[1]), [x, y] = P.toXY(center);
  return Array.from({ length: n + 1 }, (_, i) => P.toLonLat(x + Math.cos((i / n) * 2 * Math.PI) * radius * k, y + Math.sin((i / n) * 2 * Math.PI) * radius * k));
}

export interface WalkSpot { p: LonLat; t: number | null }
/** The walk with the wobble averaged out (about 12 s each way), for the little walker to follow. */
export function steady(pts: WalkSpot[], ms = 12_000): WalkSpot[] {
  return pts.map((f, i) => {
    let [x, y] = f.p, r = 1;
    for (; i - r >= 0 && i + r < pts.length && r < 40; r++) {
      const a = pts[i - r], b = pts[i + r];
      if (f.t == null || a.t == null || b.t == null || f.t - a.t > ms || b.t - f.t > ms) break;
      x += a.p[0] + b.p[0]; y += a.p[1] + b.p[1];
    }
    const n = 2 * r - 1;
    return { p: [x / n, y / n], t: f.t };
  });
}

/** Where the walker is part-way (0 to 1) through a walk, by time where the times are known, else by distance. */
export function along(pts: WalkSpot[], k: number): { p: LonLat; i: number } | null {
  if (!pts.length) return null;
  const last = pts.length - 1, timed = pts[0].t != null && pts[last].t != null && pts[last].t! > pts[0].t!;
  const run = [0];
  for (let i = 1; i <= last; i++) run.push(timed ? pts[i].t! - pts[0].t! : run[i - 1] + haversine(pts[i - 1].p, pts[i].p));
  const at = Math.max(0, Math.min(1, k)) * run[last];
  let i = 0;
  while (i < last - 1 && run[i + 1] < at) i++;
  if (!last) return { p: pts[0].p, i: 0 };
  const f = Math.min(1, Math.max(0, (at - run[i]) / Math.max(1e-9, run[i + 1] - run[i]))), a = pts[i].p, b = pts[i + 1].p;
  return { p: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], i };
}

/** Footprints behind the walker: left and right of the way they came, `gap` metres apart, the newest first. */
export function footprints(pts: LonLat[], here: LonLat, gap: number, most: number): { p: LonLat; left: boolean }[] {
  const P = makeProjector(here[1]), xy = [...pts.map(P.toXY)].reverse(), out: { p: LonLat; left: boolean }[] = [];
  let [x, y] = P.toXY(here), need = gap;
  for (const [a, b] of xy) {
    for (;;) {
      const d = Math.hypot(a - x, b - y);
      if (d < need || d < 1e-6) { need -= d; x = a; y = b; break; }
      const ux = (a - x) / d, uy = (b - y) / d, left = out.length % 2 === 0, side = (left ? 1 : -1) * gap * 0.28;
      x += ux * need; y += uy * need; need = gap;
      out.push({ p: P.toLonLat(x - uy * side, y + ux * side), left });
      if (out.length >= most) return out;
    }
  }
  return out;
}

/**
 * Out one way and back another: a loop that encloses ground and ends where it began. There-and-back along
 * one street isn't one, and nor is a wobble in a garden.
 */
export function isLap(line: LonLat[]): boolean {
  if (line.length < 4 || softArea(line)) return false;
  const P = makeProjector(line[0][1]), xy = line.map(P.toXY);
  if (Math.hypot(xy[0][0] - xy[xy.length - 1][0], xy[0][1] - xy[xy.length - 1][1]) > 40) return false;
  let len = 0, twice = 0;
  for (let i = 1; i < xy.length; i++) {
    len += Math.hypot(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1]);
    twice += (xy[i - 1][0] - xy[0][0]) * (xy[i][1] - xy[0][1]) - (xy[i][0] - xy[0][0]) * (xy[i - 1][1] - xy[0][1]);
  }
  // a square encloses 1/16 of its perimeter squared; a long thin block about 1/50
  return len >= 200 && len <= 3000 && Math.abs(twice) / 2 / len ** 2 > 0.018;
}

/** Walking along for at least this much of the time: a street or a dog walk is, an aisle or a workshop isn't. */
export const ALONG = 0.5;

/**
 * Something the automatic check was about to forget (it never got 250 m away): was it a walk after all?
 * Only when the phone both went somewhere and counted the steps to match. Drift on its own has no steps, and
 * steps around a kitchen go nowhere.
 */
export const walkedAnyway = (w: { reach: number; meters: number; steps: number | null; /** left on foot: how much of the time they walked along (core/onFoot.ts) */ share?: number | null }): boolean =>
  (w.share == null || w.share >= ALONG) && w.steps != null && w.steps >= 120 && w.reach >= 90 && w.meters >= 160 && w.meters / w.steps > 0.4 && w.meters / w.steps < 1.3;
