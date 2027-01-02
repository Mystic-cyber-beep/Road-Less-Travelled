import { A_FEW, Steps } from './bySteps';
import { ChasePath, MoveItem, pathSteps } from './chase';
import { LonLat } from './geo';
import { lampMode } from './replayLamps';
import { Item, Timeline, between } from './tripStory';

/**
 * The dashes down the middle of a road they drove, once for every road. There and home again along one street is two recordings a few metres
 * apart, and two rows of dashes on top of each other look like a wriggling chain. Here the first time along it has the paint, and the
 * others go without it where they run beside it. Only what is drawn: the lines themselves and everything recorded are as they were.
 */
export interface Painted { line: LonLat[]; /** how far along its part of the trip each corner is, in metres */ m: number[] }
/** Two ways no further apart than this, going the same way or straight back, are one road. A street that crosses it isn't. */
export const ONE_ROAD = 22;
const STEP = 12, CELL = 40, SLANT = 0.5, /** not itself just now, round a bend */ ITSELF = 60, /** shorter than this it is a bend beside a bend: painted */ BRIEF = 80, /** and a scrap of paint between two such is left out */ SCRAP = 60, LONGEST = 2_000_000;
const KY = 110_900, kx = (lat: number) => 111_320 * Math.max(0.05, Math.cos((lat * Math.PI) / 180));
export const paints = (i: Item): i is MoveItem => i.kind === 'move' && i.pts.length > 1 && i.leg.mode !== 'walk' && lampMode(i.leg.mode);
/** All of it, for a way nobody has compared yet. */
export const allOf = (p: ChasePath): Painted[] => [{ line: p.line, m: p.idx.map((i) => p.run[i]) }];

/** For each part of the trip that is a drive, by its place in the trip. */
export function* paintSteps(tl: Timeline): Steps<Map<number, Painted[]>> {
  const out = new Map<number, Painted[]>(), ways: { n: number; p: ChasePath }[] = []; let total = 0;
  for (let n = 0; n < tl.items.length; n++) { const i = tl.items[n]; if (!paints(i)) continue; const p = yield* pathSteps(i); ways.push({ n, p }); total += p.run[p.run.length - 1]; }
  if (total > LONGEST) { for (const { n, p } of ways) out.set(n, allOf(p)); return out; }
  const step = Math.min(20, Math.max(STEP, total / 50_000)), cells = new Map<string, number[]>(), at: number[] = []; let done = 0; // at: lon, lat, which way it goes (east, north), which part, how far along
  const row = (lat: number) => Math.floor((lat * KY) / CELL), col = (lon: number, r: number) => Math.floor((lon * kx((r * CELL) / KY)) / CELL);
  const again = (lon: number, lat: number, e: number, n: number, part: number, m: number): boolean => {
    const r0 = row(lat), k = kx(lat);
    for (let r = r0 - 1; r <= r0 + 1; r++) { const c0 = col(lon, r); for (let c = c0 - 1; c <= c0 + 1; c++) for (const q of cells.get(`${r},${c}`) ?? []) {
      if (at[q + 4] === part && m - at[q + 5] < ITSELF) continue;
      if (Math.hypot((at[q] - lon) * k, (at[q + 1] - lat) * KY) < ONE_ROAD && Math.abs(at[q + 2] * n - at[q + 3] * e) < SLANT) return true;
    } }
    return false;
  };
  for (const { n, p } of ways) {
    const m = p.idx.map((i) => p.run[i]), spots: number[] = [], twice: boolean[] = [];
    for (let i = 1; i < p.line.length; i++) {
      const a = p.line[i - 1], b = p.line[i], k = kx(a[1]), e = (b[0] - a[0]) * k, u = (b[1] - a[1]) * KY, d = Math.hypot(e, u); if (!(d > 0) || Math.abs(b[0] - a[0]) > 180) continue;
      const some = Math.max(1, Math.ceil(d / step));
      for (let j = 0; j < some; j++) {
        if (++done % A_FEW === 0) yield;
        const f = (j + 0.5) / some, lon = a[0] + (b[0] - a[0]) * f, lat = a[1] + (b[1] - a[1]) * f, x = m[i - 1] + (m[i] - m[i - 1]) * f;
        spots.push(x); twice.push(again(lon, lat, e / d, u / d, n, x));
        const q = at.length, r = row(lat), key = `${r},${col(lon, r)}`, had = cells.get(key); at.push(lon, lat, e / d, u / d, n, x); if (had) had.push(q); else cells.set(key, [q]);
      }
    }
    // stretches of it, in turn painted and not
    const all = p.run[p.run.length - 1]; let runs: { on: boolean; a: number; b: number }[] = [];
    twice.forEach((t, i) => { const a = i ? (spots[i - 1] + spots[i]) / 2 : 0, b = i < spots.length - 1 ? (spots[i] + spots[i + 1]) / 2 : all, last = runs[runs.length - 1]; if (last && last.on === !t) last.b = b; else runs.push({ on: !t, a, b }); });
    const join = () => { const r: typeof runs = []; for (const x of runs) { const last = r[r.length - 1]; if (last && last.on === x.on) last.b = x.b; else r.push(x); } runs = r; };
    for (const x of runs) if (!x.on && x.b - x.a < BRIEF) x.on = true; join();
    for (const x of runs) if (x.on && x.b - x.a < SCRAP && runs.length > 1) x.on = false; join();
    const whole = allOf(p)[0]; out.set(n, runs.length ? runs.filter((x) => x.on).flatMap((x) => cutOut([whole], x.a, x.b)) : [whole]);
    yield;
  }
  return out;
}
/** What of it lies between here and there, in metres along. */
export function cutOut(l: Painted[], from: number, to: number): Painted[] {
  const out: Painted[] = [];
  for (const { line, m } of l) {
    const a = Math.max(from, m[0]), b = Math.min(to, m[m.length - 1]); if (!(b > a)) continue;
    if (a === m[0] && b === m[m.length - 1]) { out.push({ line, m }); continue; }
    const first = (x: number, over: boolean) => { let lo = 0, hi = m.length; while (lo < hi) { const k = (lo + hi) >> 1; if (over ? m[k] > x : m[k] >= x) hi = k; else lo = k + 1; } return lo; };
    const spot = (x: number): LonLat => { const i = Math.max(1, Math.min(m.length - 1, first(x, false))), d = m[i] - m[i - 1]; return between(line[i - 1], line[i], d > 0 ? (x - m[i - 1]) / d : 0); };
    const i = first(a, true), j = first(b, false);
    out.push({ line: [spot(a), ...line.slice(i, j), spot(b)], m: [a, ...m.slice(i, j), b] });
  }
  return out;
}
