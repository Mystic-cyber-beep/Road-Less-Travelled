import { A_FEW, Steps } from './bySteps';
import { LonLat, simplifySteps } from './geo';
import { JourneyRow, keptLine } from './journeyDays';
import { LampSpot, lampSpots } from './lamp';

/**
 * Every road somebody has been on, as one small still picture (Profile). However many trips there are, it is worked out a little at a time, and
 * a road driven every day is drawn once: what there is to draw grows with the picture, not with the years.
 */
type XY = [number, number];
/** Where the middle of the picture is and how close; `at` says where a place lands on it. */
export interface Framed { center: LonLat; zoom: number; at: (p: LonLat) => XY }
export interface LitRoads<F extends Framed = Framed> { f: F; /** the roads, as one SVG path */ d: string; lamps: LampSpot[]; /** the same roads, dot by dot */ px: XY[][] }
/** The short line kept with each finished trip that has one. */
export const routesOf = (rows: Pick<JourneyRow, 'route' | 'status'>[]): string[] => rows.flatMap((r) => (r.status === 'complete' && r.route && r.route !== '[]' ? [r.route] : []));
/** The list from before when it is the same roads: a new name or photo for a trip draws nothing again. */
export const sameRoutes = (before: string[] | null, now: string[]): string[] => (before?.length === now.length && now.every((r, i) => r === before[i]) ? before : now);

/** The two far corners of everywhere they have been. Null: no trip could be read. */
export function* cornersSteps(routes: string[]): Steps<LonLat[] | null> {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const route of routes) {
    yield;
    for (const l of keptLine({ route })) for (const [x, y] of l) { if (x < w) w = x; if (x > e) e = x; if (y < s) s = y; if (y > n) n = y; }
  }
  return w <= e && s <= n ? [[w, s], [e, n]] : null;
}

/** Two roads nearer than about this, in dots, are one line on the picture. */
const CELL = 1.5, WIDE = 100_000;
export function* litSteps<F extends Framed>(routes: string[], f: F): Steps<LitRoads<F>> {
  const perDot = (40_075_017 * Math.cos((f.center[1] * Math.PI) / 180)) / (512 * 2 ** f.zoom); // metres
  const lit = new Set<number>(), cell = (x: number, y: number) => (Math.round(x / CELL) + 1000) * WIDE + Math.round(y / CELL) + 1000;
  const px: XY[][] = [];
  for (const route of routes) {
    yield;
    for (const l of keptLine({ route })) {
      // what moves less than a dot goes first, which costs next to nothing; then the bends too small to see
      const few: LonLat[] = [l[0]]; let last = f.at(l[0]);
      for (let i = 1; i < l.length; i++) { if (i % A_FEW === 0) yield; const p = f.at(l[i]); if (i === l.length - 1 || Math.hypot(p[0] - last[0], p[1] - last[1]) >= CELL) { few.push(l[i]); last = p; } }
      const line = (yield* simplifySteps(few, perDot * 0.6)).map(f.at), mine: XY[] = [];
      let run: XY[] | null = null, n = 0;
      const end = () => { if (run) px.push(run); run = null; };
      for (let i = 1; i < line.length; i++) {
        const [a, b] = [line[i - 1], line[i]], k = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / CELL)), on = (j: number): XY => [a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k];
        let from = a;
        for (let j = 1; j <= k; j++) {
          if (++n % A_FEW === 0) yield;
          const p = j === k ? b : on(j);
          if (lit.has(cell(p[0], p[1]))) { if (run) { run.push(p); end(); } } else { mine.push(p); run ??= [from]; if (j === k) run.push(p); }
          from = p;
        }
      }
      end();
      // only now, so a line never hides its own next step
      for (const [i, [x, y]] of mine.entries()) { if (i % A_FEW === 0) yield; for (const dx of [-CELL, 0, CELL]) for (const dy of [-CELL, 0, CELL]) lit.add(cell(x + dx, y + dy)); }
    }
  }
  const far: number[] = [], words: string[] = [];
  for (const [i, l] of px.entries()) {
    if (i % 20 === 0) yield;
    far.push(l.reduce((a, p, k) => (k ? a + Math.hypot(p[0] - l[k - 1][0], p[1] - l[k - 1][1]) : 0), 0));
    words.push(l.map(([x, y], k) => `${k ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(''));
  }
  const lamps: LampSpot[] = [], order = px.map((_, k) => k).sort((a, b) => far[b] - far[a]);
  const stand = (l: XY[], most: number, apart: number, lines: XY[][]) => { for (const s of lampSpots(l, { most, apart, off: 9, lines, tall: 26, half: 2 })) if (lamps.length < 22 && !lamps.some((o) => Math.hypot(o.x - s.x, o.y - s.y) < 34)) lamps.push(s); };
  for (const i of order.slice(0, 12)) { yield; stand(px[i], 7, 46, px); }
  // seen from far away every road is short: then one each, clear of the rest if there is room anywhere
  for (const lines of [px, null]) for (const i of order.slice(0, 80)) { if (lamps.length >= 8) break; yield; stand(px[i], 1, 3, lines ?? [px[i]]); }
  return { f, d: words.join(''), lamps: lamps.sort((a, b) => a.y - b.y), px };
}
