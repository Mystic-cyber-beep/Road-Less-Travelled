import { Steps, straight } from './bySteps';
import { LonLat, haversine, lerp, makeProjector, simplifySteps } from './geo';
import { Area, softArea } from './smallWalks';
import { fmtCount } from './units';

/**
 * Your circle: how the ground a person has covered has grown, however small it starts. It only ever grows.
 * Weeks when nothing was added aren't listed: there is no empty space to answer for.
 */
export interface Outing { id: string; walk: boolean; start: number; line: LonLat[] }
export interface Stage { from: number; /** square metres covered so far */ area: number }
export interface Patch { stage: number; /** without what can't be seen */ line?: LonLat[]; area?: Area }
export interface Circle { by: 'week' | 'month'; stages: Stage[]; patches: Patch[] }

/** Ground counted either side of the way walked or driven. */
export const REACH = { walk: 12, drive: 50 };
const CELL = { walk: 12, all: 60 };
const DAY = 86_400_000;

export function weekStart(t: number): number { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); }
export function monthStart(t: number): number { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(1); return d.getTime(); }

export const growCircle = (outings: Outing[], what: 'walk' | 'all'): Circle => straight(circleSteps(outings, what));
/** The same with places to stop: every road of every year is gone along. */
export function* circleSteps(outings: Outing[], what: 'walk' | 'all'): Steps<Circle> {
  const list = outings.filter((o) => o.line.length && (what === 'all' || o.walk)).sort((a, b) => a.start - b.start);
  if (!list.length) return { by: 'week', stages: [], patches: [] };
  const by = list[list.length - 1].start - list[0].start > 70 * DAY ? 'month' : 'week', periodOf = by === 'week' ? weekStart : monthStart;
  const cell = CELL[what], reach = what === 'walk' ? REACH.walk : REACH.drive, seen = new Set<number>(), stood = new Set<number>();
  const stages: Stage[] = [], patches: Patch[] = [];
  let area = 0;
  // squares of the ground, laid out in rows by latitude, so the same place is only ever counted once
  const step = cell / 111_195, wideAt = (y: number) => step / Math.max(0.05, Math.cos(((y + 0.5) * step * Math.PI) / 180)), keyOf = (x: number, y: number) => (y + 2e7) * 1e8 + x + 5e7;
  const cover = (p: LonLat, r: number) => {
    const k = Math.ceil(r / cell), row = Math.floor(p[1] / step), here = keyOf(Math.floor(p[0] / wideAt(row)), row);
    if (stood.has(here)) return; // the same few metres as before: years of the same road cost nothing
    stood.add(here);
    const ky = 111_195, kx = ky * Math.cos((p[1] * Math.PI) / 180);
    for (let y = row - k; y <= row + k; y++) {
      const wide = wideAt(y), col = Math.floor(p[0] / wide);
      for (let x = col - k; x <= col + k; x++) {
        const key = keyOf(x, y);
        if (seen.has(key) || Math.hypot(((x + 0.5) * wide - p[0]) * kx, ((y + 0.5) * step - p[1]) * ky) > r) continue;
        seen.add(key); area += cell * cell;
      }
    }
  };
  for (const o of list) {
    const from = periodOf(o.start), was = seen.size;
    const soft = o.walk ? softArea(o.line) : null;
    if (soft) cover(soft.center, Math.max(soft.radius, reach));
    else for (let i = 0; i < o.line.length; i++) {
      if (i % 20 === 0) yield;
      const a = o.line[Math.max(0, i - 1)], b = o.line[i], n = Math.max(1, Math.ceil(haversine(a, b) / cell));
      for (let k = 1; k <= n; k++) cover(lerp(a, b, k / n), reach);
    }
    if (seen.size > was && stages[stages.length - 1]?.from !== from) stages.push({ from, area });
    else if (stages.length) stages[stages.length - 1].area = area;
    patches.push({ stage: Math.max(0, stages.length - 1), ...(soft ? { area: soft } : { line: yield* simplifySteps(o.line, what === 'walk' ? 6 : 15) }) });
  }
  return { by, stages, patches };
}

/** An area in things people have stood on, then in square kilometres (or miles). Always "about": a phone isn't a tape measure. */
export function areaWords(m2: number, miles = false): string {
  const some = (n: number, one: string, many: string) => (n <= 1 ? `about ${one}` : `about ${n} ${many}`);
  if (m2 < 7000) return some(Math.round(m2 / 261), 'one tennis court', 'tennis courts');
  if (m2 < 500_000) return some(Math.round(m2 / 7140), 'one football pitch', 'football pitches');
  const v = m2 / (miles ? 2_589_988 : 1_000_000);
  return `about ${v < 10 ? v.toFixed(1) : fmtCount(v)} square ${miles ? 'miles' : 'kilometres'}`;
}

/** Everything drawn up to a stage, as points to fit on the screen. */
export function extentOf(c: Circle, stage: number): LonLat[] {
  return c.patches.filter((p) => p.stage <= stage).flatMap((p) => {
    if (p.line) return p.line;
    const { center, radius } = p.area!, P = makeProjector(center[1]), [x, y] = P.toXY(center);
    return [P.toLonLat(x - radius, y - radius), P.toLonLat(x + radius, y + radius)];
  });
}
