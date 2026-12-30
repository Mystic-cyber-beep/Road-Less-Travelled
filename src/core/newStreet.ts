import { LonLat, bearing, bearingDiff, haversine, projectToSegment } from './geo';
import { KEEP_OUT, MinHeap, NO_FOOT, Piece, RoadNetwork } from './roads';

/**
 * "New street": the nearest streets that aren't on someone's map, and a simple loop to try from where they are.
 * Worked out on the phone from the road map. Only streets the map shows as plainly open to the public are used
 * (roadCare in roads.ts): a road nobody has said enough about is left out, and no loop is better than a bad one.
 */
export type StreetMode = 'walk' | 'drive';
export const LOOP = {
  walk: { min: 1000, aim: 2200, max: 3400, reach: 1500, start: 120, again: 0.2, turns: 12, kmh: 4.5 },
  drive: { min: 3500, aim: 7000, max: 11000, reach: 3500, start: 200, again: 0.12, turns: 12, kmh: 28 },
} as const;
/** An everyday size, 10 to 25 minutes on foot: a smaller loop, or less of one. */
export const SMALL = { min: 700, aim: 1300, max: 1750 } as const;
type Size = { min: number; aim: number; max: number };

export interface NewStreet { name: string; /** straight-line metres to its nearest part */ away: number; at: LonLat; newM: number; /** in a loop: each piece of it that is new, in the order it is met */ parts?: [LonLat, LonLat][]; /** in a loop: the kind of road */ highway?: string }
export interface StreetLoop {
  line: LonLat[]; meters: number; newM: number; minutes: number;
  /** the streets along the way, in order */
  names: string[];
  /** the new streets in it, first met first */
  fresh: NewStreet[];
}

const OFF = /^(motorway|trunk)/;
export function openFor(p: Piece, mode: StreetMode, allowUnsealed: boolean): boolean {
  if (p.care == null || p.care & KEEP_OUT || p.fourWd || OFF.test(p.highway)) return false;
  return mode === 'walk' ? !(p.care & NO_FOOT) : allowUnsealed || !p.unsealed;
}

/** Streets already walked. Walks are kept as lines, not as road pieces, so a street counts when the walk ran along it, not across it. */
export function walkedPieces(net: RoadNetwork, walks: LonLat[][]): Set<string> {
  const out = new Set<string>();
  for (const w of walks) for (let i = 1; i < w.length; i++) {
    const a = w[i - 1], b = w[i], len = haversine(a, b);
    if (len < 1 || len > 1000) continue; // a gap in the recording isn't a walk down every street between
    const dir = bearing(a, b), n = Math.ceil(len / 30);
    for (let k = 0; k <= n; k++) {
      const p: LonLat = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
      for (const ix of net.near(p, 45)) {
        const r = net.pieces[ix];
        if (out.has(r.id)) continue;
        const d = bearingDiff(dir, r.bearing);
        if (Math.min(d, 180 - d) > 35) continue;
        if (projectToSegment([(r.a[0] + r.b[0]) / 2, (r.a[1] + r.b[1]) / 2], a, b).dist <= 20) out.add(r.id);
      }
    }
  }
  return out;
}

/** The nearest named streets that are mostly not on the map yet. */
export function newStreets(net: RoadNetwork, here: LonLat, done: Set<string>, mode: StreetMode, allowUnsealed = true, limit = 5): NewStreet[] {
  const reach = LOOP[mode].reach, by = new Map<string, NewStreet & { all: number }>();
  for (const p of net.pieces) {
    if (!p.name || !openFor(p, mode, allowUnsealed)) continue;
    const q = projectToSegment(here, p.a, p.b);
    if (q.dist > reach) continue;
    let s = by.get(p.name);
    if (!s) by.set(p.name, (s = { name: p.name, away: Infinity, at: p.a, newM: 0, all: 0 }));
    s.all += p.len;
    if (done.has(p.id)) continue;
    s.newM += p.len;
    if (q.dist < s.away) { s.away = q.dist; s.at = q.point; }
  }
  return [...by.values()].filter((s) => s.newM >= 80 && s.newM >= s.all * 0.6).sort((a, b) => a.away - b.away).slice(0, limit).map(({ all, ...s }) => s);
}

interface Step { node: string; piece: number }
interface Reach { g: number; m: number; fresh: number; at: LonLat; from: Step | null; name?: string }
/** Each change of street costs this many metres, so a loop is a few long streets and not a maze. */
const TURN = 90;

/** The cheapest ways out from a junction, up to `max` metres. `cost` may refuse a road (Infinity). */
function spread(net: RoadNetwork, start: string, at: LonLat, max: number, done: Set<string>, mode: StreetMode, cost: (i: number, p: Piece) => number, first?: number, goal?: string): Map<string, Reach> {
  const best = new Map<string, Reach>([[start, { g: 0, m: 0, fresh: 0, at, from: null }]]);
  const heap = new MinHeap<string>(), shut = new Set<string>();
  heap.push(0, start);
  while (heap.size) {
    const [, n] = heap.pop()!;
    if (shut.has(n)) continue;
    shut.add(n);
    if (n === goal) break;
    const r = best.get(n)!;
    for (const e of net.adj.get(n) ?? []) {
      const p = net.pieces[e.piece], fwd = e.to === p.nb;
      if (mode === 'drive' && ((fwd && p.oneway === -1) || (!fwd && p.oneway === 1))) continue;
      if (n === start && e.piece === first) continue; // no turning straight round
      const c = cost(e.piece, p) + (r.from && p.name !== r.name ? TURN : 0), m = r.m + p.len;
      if (!Number.isFinite(c) || m > max) continue;
      if (r.g + c < (best.get(e.to)?.g ?? Infinity)) {
        best.set(e.to, { g: r.g + c, m, fresh: r.fresh + (done.has(p.id) ? 0 : p.len), at: fwd ? p.b : p.a, from: { node: n, piece: e.piece }, name: p.name });
        heap.push(r.g + c, e.to);
      }
    }
  }
  return best;
}
function path(best: Map<string, Reach>, to: string): Step[] {
  const out: Step[] = [];
  for (let r = best.get(to); r?.from; r = best.get(r.from.node)) out.push(r.from);
  return out.reverse();
}

/** The end of the nearest open road to set off from. */
function startOf(net: RoadNetwork, here: LonLat, mode: StreetMode, unsealed: boolean): { node: string; at: LonLat } | null {
  const near = LOOP[mode].start;
  let s: { d: number; p: Piece } | null = null;
  for (const i of net.near(here, near)) {
    const p = net.pieces[i], d = projectToSegment(here, p.a, p.b).dist;
    if (d <= near && openFor(p, mode, unsealed) && (!s || d < s.d)) s = { d, p };
  }
  if (!s) return null;
  const toB = mode === 'drive' && s.p.oneway ? s.p.oneway === 1 : haversine(here, s.p.b) <= haversine(here, s.p.a);
  return toB ? { node: s.p.nb, at: s.p.b } : { node: s.p.na, at: s.p.a };
}

/** Loops from here and back, the most new street first, each heading a different way. None when nothing suits. */
export async function streetLoops(net: RoadNetwork, here: LonLat, done: Set<string>, mode: StreetMode, o: { allowUnsealed?: boolean; limit?: number; size?: Size; breathe?: () => Promise<void> } = {}): Promise<StreetLoop[]> {
  const L = { ...LOOP[mode], ...o.size }, unsealed = o.allowUnsealed ?? true;
  const s = startOf(net, here, mode, unsealed);
  if (!s) return [];
  const { node: start, at } = s;
  const base = (p: Piece) => (openFor(p, mode, unsealed) && haversine(at, p.a) <= L.reach ? p.len * (done.has(p.id) ? 1 : 0.6) : Infinity);
  const out = spread(net, start, at, L.max * 0.6, done, mode, (_, p) => base(p));
  // the best turning points in each direction
  const far: { n: string; r: Reach; way: number }[] = [];
  for (const [n, r] of out) if (r.m >= L.aim * 0.3 && r.fresh > 0) far.push({ n, r, way: Math.floor(bearing(at, r.at) / 45) });
  const worth = (r: Reach) => r.fresh - Math.abs(r.m - L.aim / 2) * 1.6;
  far.sort((a, b) => worth(b.r) - worth(a.r));
  const tries: typeof far = [], per = new Map<number, number>();
  for (const f of far) {
    const n = per.get(f.way) ?? 0;
    if (n >= 3 || tries.some((x) => haversine(x.r.at, f.r.at) < L.aim * 0.08)) continue;
    per.set(f.way, n + 1); tries.push(f);
    if (tries.length >= 18) break;
  }
  const found: (StreetLoop & { score: number; way: number; ids: Set<string> })[] = [];
  for (const f of tries) {
    await o.breathe?.();
    const go = path(out, f.n), used = new Set(go.map((x) => net.pieces[x.piece].id));
    const back = spread(net, f.n, f.r.at, L.max * 1.2, done, mode, (_, p) => base(p) * (used.has(p.id) ? 10 : 1), go[go.length - 1]?.piece, start);
    if (!back.has(start)) continue;
    const steps = [...go, ...path(back, start)];
    let meters = 0, again = 0, newM = 0, cur = start;
    const line: LonLat[] = [at], runs: { name?: string; m: number }[] = [], seen = new Set<string>(), fresh = new Map<string, NewStreet>();
    for (const x of steps) {
      const p = net.pieces[x.piece], fwd = cur === p.na;
      line.push(fwd ? p.b : p.a); cur = fwd ? p.nb : p.na; meters += p.len;
      if (runs[runs.length - 1]?.name === p.name && runs.length) runs[runs.length - 1].m += p.len; else runs.push({ name: p.name, m: p.len });
      if (seen.has(p.id)) { again += p.len; continue; }
      seen.add(p.id);
      if (done.has(p.id)) continue;
      newM += p.len;
      if (p.name) { const s0 = fresh.get(p.name); if (s0) { s0.newM += p.len; s0.parts!.push(fwd ? [p.a, p.b] : [p.b, p.a]); } else fresh.set(p.name, { name: p.name, away: projectToSegment(here, p.a, p.b).dist, at: [(p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2], newM: p.len, highway: p.highway, parts: [fwd ? [p.a, p.b] : [p.b, p.a]] }); }
    }
    // a few metres of one street on the way across to the next isn't worth a mention
    const names = runs.filter((r) => r.name && r.m >= 45).map((r) => r.name!).filter((x, i, a) => x !== a[i - 1]);
    if (names.length > L.turns || meters < L.min || meters > L.max || again > meters * L.again || newM < Math.max(o.size ? 120 : 250, meters * (o.size ? 0.12 : 0.25))) continue;
    const met = new Set<string>(); let crosses = 0;
    for (const q of line.slice(1)) { const k = q.join(); if (met.has(k)) crosses++; met.add(k); }
    const streets = [...fresh.values()].filter((x) => x.newM >= 60);
    if (!streets.length) continue;
    found.push({ line, meters, newM, minutes: (meters / 1000 / L.kmh) * 60, names, fresh: streets, way: f.way, ids: seen, score: newM / meters - again / meters - Math.abs(meters - L.aim) / L.aim / 3 - names.length * 0.04 - Math.min(3, crosses) * 0.15 });
  }
  found.sort((a, b) => b.score - a.score);
  const kept: typeof found = [];
  for (const x of found) {
    if (kept.length >= (o.limit ?? 3)) break;
    if (kept.some((k) => [...x.ids].filter((i) => k.ids.has(i)).length > x.ids.size * 0.5)) continue; // the same walk, more or less
    kept.push(x);
  }
  return kept.map(({ score, way, ids, ...l }) => l);
}

/** Where there is no loop: the way to a new street, along it, and back by road. None when the roads on the phone don't join up. */
export function thereAndBack(net: RoadNetwork, here: LonLat, street: string, done: Set<string>, mode: StreetMode, allowUnsealed = true, size?: Size): StreetLoop | null {
  const L = { ...LOOP[mode], ...size }, s = startOf(net, here, mode, allowUnsealed);
  if (!s) return null;
  const cost = (_: number, p: Piece) => (openFor(p, mode, allowUnsealed) ? p.len * (p.name === street && !done.has(p.id) ? 0.3 : 1) : Infinity);
  const out = spread(net, s.node, s.at, L.max / 2, done, mode, cost);
  const on = (r: Reach) => { let m = 0; for (let q: Reach | undefined = r; q?.from; q = out.get(q.from.node)) { const p = net.pieces[q.from.piece]; if (p.name === street && !done.has(p.id)) m += p.len; } return m; };
  let far: { n: string; r: Reach; m: number } | null = null;
  for (const [n, r] of out) if (r.name === street && r.fresh > 0) { const m = on(r); if (!far || m > far.m) far = { n, r, m }; }
  if (!far || far.m < 80) return null;
  const home = spread(net, far.n, far.r.at, L.max, done, mode, (_, p) => (openFor(p, mode, allowUnsealed) ? p.len : Infinity), undefined, s.node).get(s.node);
  if (!home) return null; // one-way streets, and no way home that we can see
  const line: LonLat[] = [s.at], parts: [LonLat, LonLat][] = [], names: string[] = [];
  let cur = s.node, highway: string | undefined;
  for (const x of path(out, far.n)) {
    const p = net.pieces[x.piece], fwd = cur === p.na;
    line.push(fwd ? p.b : p.a); cur = fwd ? p.nb : p.na;
    if (p.name && names[names.length - 1] !== p.name) names.push(p.name);
    if (p.name === street && !done.has(p.id)) { parts.push(fwd ? [p.a, p.b] : [p.b, p.a]); highway ??= p.highway; }
  }
  const meters = far.r.m + home.m, away = Math.min(...parts.map(([a, b]) => projectToSegment(here, a, b).dist));
  if (meters > L.max || (size && meters < size.min)) return null;
  return { line, meters, newM: far.m, minutes: (meters / 1000 / L.kmh) * 60, names, fresh: [{ name: street, away, at: parts[Math.floor(parts.length / 2)][0], newM: far.m, highway, parts }] };
}

/** How much of the streets within `radius` of here is on the map. */
export function around(net: RoadNetwork, here: LonLat, done: Set<string>, radius: number): { totalM: number; doneM: number; streets: number; doneStreets: number } {
  let totalM = 0, doneM = 0;
  const all = new Set<string>(), some = new Set<string>();
  for (const p of net.pieces) {
    if (OFF.test(p.highway) || (p.care != null && p.care & KEEP_OUT) || haversine(here, [(p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2]) > radius) continue;
    totalM += p.len;
    if (p.name) all.add(p.name);
    if (done.has(p.id)) { doneM += p.len; if (p.name) some.add(p.name); }
  }
  return { totalM, doneM, streets: all.size, doneStreets: some.size };
}

/** A kind word for the share. Never a mark out of a hundred on its own. */
export function shareWords(x: { totalM: number; doneM: number }): { share: number; title: string; text: string } {
  const share = x.totalM ? x.doneM / x.totalM : 0, pc = Math.round(share * 100);
  const title = !x.doneM ? 'A fresh start' : share < 0.01 ? 'Your first streets' : share > 0.995 ? 'All of it' : `About ${Math.max(1, pc)}%`;
  const text = !x.doneM ? 'Every street here is still to discover. The first one counts.'
    : share < 0.1 ? 'You’ve begun. There’s plenty of new close to home.'
      : share < 0.4 ? 'Your map is growing. One more street is one more.'
        : share < 0.8 ? 'You know this place well, and it still has surprises.'
          : 'You know nearly every street here. That’s rare.';
  return { share, title, text };
}

/** Points on the loop for a maps app: a quarter, a half and three quarters of the way round. Never its start, which may be somebody's front door. */
export function loopStops(line: LonLat[]): { via: LonLat[]; to: LonLat } {
  const along = [0];
  for (let i = 1; i < line.length; i++) along.push(along[i - 1] + haversine(line[i - 1], line[i]));
  const at = (f: number) => line[Math.max(0, along.findIndex((m) => m >= along[along.length - 1] * f))];
  return { via: [at(0.25), at(0.5)], to: at(0.75) };
}
