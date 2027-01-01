import { strFromU8 } from 'fflate';
import { Steps } from './bySteps';
import { LonLat, bboxIntersects, bboxOf, bearing, bearingDiff, decodePolyline, encodePolyline, expandBBox, haversine, lineLength, simplify } from './geo';
import { Reader, zig } from './postcard';

/**
 * Dirt roads in any area, read off the squares of the free map (services/findRoads.ts fetches them). Pure, and in small steps.
 *
 * What a square at zoom 12 holds, checked against zoom 13 and 14 on 1 January 2027: every road up to "minor" (the map's word for
 * unclassified and residential), paved or unpaved where somebody has marked it, and "no" where people are kept out. Road names are in a
 * layer of their own with lines of their own, so each named line is walked and asks the road under it. Zoom 12 leaves out the names of
 * short stretches (about half the dirt roads of 1 to 3 km), so it is used to see where the dirt is, a sixteenth of the squares zoom 14
 * needs; where much of it has no name, the four squares of zoom 13 are read instead. Only those hold tracks, which are counted, never given.
 * It never says what it can't know: whether a road is open, steep, rough, gated, or fine for an ordinary car.
 */
export const ZOOM = 12;
/** A public road in the map's own classes. Never a track, a service road or a path, whatever its surface. */
const ROADS = new Set(['minor', 'tertiary', 'secondary']);
/** Every so many metres along a road: what is under it? */
export const STEP = 50;
export const MIN_DIRT_KM = 2;

export interface FoundRoad { id: string; name: string; lonlats: LonLat[]; km: number; /** how much of it the map marks as unpaved, in percent */ dirtPct: number; /** one of the roads we checked by hand (data/dirtRoads.ts) */ checked: boolean; /** how much of it this person hasn't driven, in percent; null when this phone doesn't know */ newPct: number | null }

// ——— squares ———
export type Square = [x: number, y: number];
const N = 2 ** ZOOM;
/** The four closer squares of one. */
export const closer = ([x, y]: Square): Square[] => [[2 * x, 2 * y], [2 * x + 1, 2 * y], [2 * x, 2 * y + 1], [2 * x + 1, 2 * y + 1]];
export const squareX = (lon: number) => ((lon + 180) / 360) * N;
export const squareY = (lat: number) => { const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * N; };
const lonOf = (x: number, n = N) => (x / n) * 360 - 180, latOf = (y: number, n = N) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
/** How long the side of a square is there, in km: about 8 at Adelaide, 10 at the equator, 5 in Norway. */
export const squareKm = (lat: number) => (40_075 * Math.cos((Math.min(85, Math.abs(lat)) * Math.PI) / 180)) / N;
/**
 * The squares to look in, in rings outwards. Worked out from the square the middle is in, never from the middle itself, so what is
 * asked for, and in what order, says nothing closer than that square.
 */
export function squaresAround(center: LonLat, km: number): { at: Square; /** how far out it begins */ km: number }[] {
  const cx = Math.min(N - 1, Math.max(0, Math.floor(squareX(center[0])))), cy = Math.min(N - 1, Math.max(0, Math.floor(squareY(center[1])))), side = squareKm(latOf(cy + 0.5)), r = Math.ceil(km / side) + 1;
  const out: { at: Square; km: number; d: number }[] = [];
  for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
    const y = cy + dy, from = Math.hypot(Math.max(0, Math.abs(dx) - 1), Math.max(0, Math.abs(dy) - 1)) * side;
    if (y >= 0 && y < N && from < km) out.push({ at: [(((cx + dx) % N) + N) % N, y], km: from, d: Math.hypot(dx, dy) });
  }
  return out.sort((a, b) => a.d - b.d || a.at[0] - b.at[0] || a.at[1] - b.at[1]).map(({ at, km: k }) => ({ at, km: k }));
}

// ——— one square, read ———
/** One letter for each STEP of a road: dirt, paved, not marked, kept out. */
export type Mark = 'd' | 'p' | 'u' | 'x';
/** A named stretch of road within one square. */
export interface Piece { n: string; /** its line (core/geo.ts encodePolyline) */ l: string; m: string }
/** What is kept of a square. `t`: its towns. `d`: metres of dirt road in it with no name, and `g`: those stretches, which may be what is missing between two with the same name. `k`: names of tracks. */
export interface SquareRoads { v: 1; r: Piece[]; t: [lon: number, lat: number, big: 0 | 1][]; d: number; g: string[]; k: string[] }
export const joinSquares = (xs: SquareRoads[]): SquareRoads => ({ v: 1, r: xs.flatMap((x) => x.r), t: xs.flatMap((x) => x.t), d: xs.reduce((n, x) => n + x.d, 0), g: xs.flatMap((x) => x.g), k: [...new Set(xs.flatMap((x) => x.k))] });

type Lines = number[][]; // x, y, x, y … in the square's own units
interface Feature { tags: [number, number][]; kind: number; lines: Lines }
interface Layer { name: string; extent: number; feats: Reader[]; keys: string[]; value: (i: number) => string }

function* layerOf(r: Reader): Steps<Layer> {
  const out: Layer = { name: '', extent: 4096, feats: [], keys: [], value: () => '' }, raw: Reader[] = [], read: (string | undefined)[] = [];
  const text = (q: Reader) => strFromU8(q.b.subarray(q.i, q.end));
  let n = 0;
  while (r.more) {
    if (++n % 500 === 0) yield;
    const [f, t] = r.field();
    if (f === 1) { out.name = text(r.sub()); if (!['transportation', 'transportation_name', 'place'].includes(out.name)) return out; } else if (f === 2) out.feats.push(r.sub()); else if (f === 3) out.keys.push(text(r.sub())); else if (f === 4) raw.push(r.sub()); else if (f === 5) out.extent = Math.max(1, r.int()); else r.skip(t);
  }
  // a name comes in up to fifty languages, so a value is only read when it is asked for
  out.value = (i) => { if (read[i] !== undefined) return read[i]!; let s = ''; const v = raw[i]; if (v) while (v.more) { const [f, t] = v.field(); if (f === 1) s = text(v.sub()); else v.skip(t); } return (read[i] = s); };
  return out;
}
function* featureOf(q: Reader, wanted: (tags: [number, number][]) => boolean): Steps<Feature | null> {
  let kind = 0, geom: Reader | null = null; const tags: [number, number][] = [];
  while (q.more) { const [f, t] = q.field(); if (f === 2) { const g = q.sub(); while (g.more) tags.push([g.int(), g.int()]); } else if (f === 3) kind = q.int(); else if (f === 4) geom = q.sub(); else q.skip(t); }
  if (!geom || !wanted(tags)) return null;
  const lines: Lines = []; let x = 0, y = 0, line: number[] = [], n = 0;
  while (geom.more) {
    const c = geom.int(), cmd = c & 7;
    if (cmd === 7) continue;
    for (let j = c >> 3; j > 0; j--) { if (++n % 500 === 0) yield; x += zig(geom.int()); y += zig(geom.int()); if (cmd === 1) lines.push((line = [])); line.push(x, y); }
  }
  return { tags, kind, lines };
}

/** The part of a line inside the square. Squares draw a little past their edges: cut exactly there, a road meets itself in the next one. */
function inside(l: number[], size: number): Lines {
  const out: Lines = []; let cur: number[] = [];
  for (let i = 2; i < l.length; i += 2) {
    const ax = l[i - 2], ay = l[i - 1], dx = l[i] - ax, dy = l[i + 1] - ay; let lo = 0, hi = 1;
    for (const [a, d] of [[ax, dx], [ay, dy]]) { if (!d) { if (a < 0 || a > size) hi = -1; } else { const u = -a / d, v = (size - a) / d; lo = Math.max(lo, Math.min(u, v)); hi = Math.min(hi, Math.max(u, v)); } }
    if (hi <= lo) { if (cur.length > 2) out.push(cur); cur = []; continue; }
    if (!cur.length) cur.push(ax + dx * lo, ay + dy * lo);
    cur.push(ax + dx * hi, ay + dy * hi);
    if (hi < 1) { out.push(cur); cur = []; }
  }
  if (cur.length > 2) out.push(cur);
  return out;
}

/** The road lines of a square, to ask what is under a point. */
class Under {
  private cells = new Map<number, number[]>(); private s: number[] = []; private what: Mark[] = [];
  constructor(private cell: number) {}
  private key = (cx: number, cy: number) => cx * 4099 + cy;
  *add(l: number[], what: Mark): Steps<void> {
    for (let i = 2; i < l.length; i += 2) {
      if (i % 200 === 0) yield;
      const [ax, ay, bx, by] = [l[i - 2], l[i - 1], l[i], l[i + 1]], id = this.what.push(what) - 1, c = this.cell;
      this.s.push(ax, ay, bx, by);
      const n = Math.min(4000, Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (c / 2)))); let last = NaN;
      for (let j = 0; j <= n; j++) { const k = this.key(Math.floor((ax + ((bx - ax) * j) / n) / c), Math.floor((ay + ((by - ay) * j) / n) / c)); if (k === last) continue; last = k; const g = this.cells.get(k); if (g) g.push(id); else this.cells.set(k, [id]); }
    }
  }
  /** What the nearest road within `most` is that goes the same way; nothing there is "not marked". */
  at(x: number, y: number, dx: number, dy: number, most: number): Mark {
    let best = most, what: Mark = 'u'; const cx = Math.floor(x / this.cell), cy = Math.floor(y / this.cell), long = Math.hypot(dx, dy) || 1;
    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cy - 1; j <= cy + 1; j++) for (const id of this.cells.get(this.key(i, j)) ?? []) {
      const s = this.s, k = id * 4, ex = s[k + 2] - s[k], ey = s[k + 3] - s[k + 1], e2 = ex * ex + ey * ey;
      if (!e2 || Math.abs(ex * dx + ey * dy) < 0.7 * long * Math.sqrt(e2)) continue;
      const t = Math.max(0, Math.min(1, ((x - s[k]) * ex + (y - s[k + 1]) * ey) / e2)), d = Math.hypot(x - s[k] - t * ex, y - s[k + 1] - t * ey);
      if (d < best) { best = d; what = this.what[id]; }
    }
    return what;
  }
}

/** What is under a line, one letter for each STEP of it. */
function* walk(line: number[], unit: number, under: Under): Steps<string> {
  let long = 0; for (let i = 2; i < line.length; i += 2) long += Math.hypot(line[i] - line[i - 2], line[i + 1] - line[i - 1]);
  const count = Math.max(1, Math.round(long / unit / STEP)), step = long / count; let m = '', i = 2, before = 0;
  for (let k = 0; k < count; k++) {
    if (k % 20 === 0) yield;
    const want = (k + 0.5) * step;
    let dx = line[i] - line[i - 2], dy = line[i + 1] - line[i - 1], s = Math.hypot(dx, dy);
    while (before + s < want && i + 2 < line.length) { before += s; i += 2; dx = line[i] - line[i - 2]; dy = line[i + 1] - line[i - 1]; s = Math.hypot(dx, dy); }
    const u = s ? (want - before) / s : 0;
    m += under.at(line[i - 2] + dx * u, line[i - 1] + dy * u, dx, dy, 20 * unit);
  }
  return m;
}

/** Named roads and towns in one square. Anything that isn't a right square throws. */
export function* readSquare(bytes: Uint8Array, [sx, sy]: Square, zoom = ZOOM): Steps<SquareRoads> {
  const n = 2 ** zoom, side = (squareKm(latOf(sy + 0.5, n)) * N * 1000) / n, r = new Reader(bytes), layers: Layer[] = [];
  while (r.more) { const [f, t] = r.field(); if (f === 3) layers.push(yield* layerOf(r.sub())); else r.skip(t); }
  if (r.i > bytes.length) throw new Error('cut short'); // part of a square would be kept as if it were all of it
  const out: SquareRoads = { v: 1, r: [], t: [], d: 0, g: [], k: [] }, tracks = new Set<string>();
  const of = (name: string) => layers.filter((l) => l.name === name);
  const tag = (l: Layer, tags: [number, number][], key: string) => { for (const [k, v] of tags) if (l.keys[k] === key) return l.value(v); return ''; };
  for (const l of of('place')) for (const q of l.feats) {
    yield; let big: 0 | 1 = 0;
    const f = yield* featureOf(q, (t) => { const c = tag(l, t, 'class'); big = c === 'city' ? 1 : 0; return c === 'city' || c === 'town' || c === 'suburb'; }), p = f?.lines[0];
    if (p && p[0] >= 0 && p[1] >= 0 && p[0] < l.extent && p[1] < l.extent) out.t.push([+lonOf(sx + p[0] / l.extent, n).toFixed(4), +latOf(sy + p[1] / l.extent, n).toFixed(4), big]);
  }
  const names = of('transportation_name');
  if (!names.length) return out;
  const unit = names[0].extent / side, under = new Under(Math.max(1, 25 * unit)), named = new Under(Math.max(1, 25 * unit)), dirt: Lines = [];
  const place = (x: number, y: number): LonLat => [lonOf(sx + x / names[0].extent, n), latOf(sy + y / names[0].extent, n)];
  for (const l of of('transportation')) for (const q of l.feats) {
    yield; let what = 'u' as Mark;
    const f = yield* featureOf(q, (t) => {
      if (!ROADS.has(tag(l, t, 'class'))) return false;
      const s = tag(l, t, 'surface'), a = tag(l, t, 'access');
      what = a === 'no' || a === 'private' ? 'x' : s === 'unpaved' ? 'd' : s === 'paved' ? 'p' : 'u';
      return true;
    });
    if (f?.kind === 2) { const k = names[0].extent / l.extent; for (const raw of f.lines) {
      yield; const line = k === 1 ? raw : raw.map((v) => v * k); yield* under.add(line, what);
      if (what === 'd') dirt.push(...inside(line, names[0].extent));
    } }
  }
  for (const l of names) for (const q of l.feats) {
    yield; let name = '', track = false;
    // the name in letters this phone's owner can read where the map has one, else as it is on the signs
    const f = yield* featureOf(q, (t) => { const c = tag(l, t, 'class'); track = c === 'track'; return (track || ROADS.has(c)) && !!(name = (tag(l, t, 'name:latin') || tag(l, t, 'name') || tag(l, t, 'ref')).trim().slice(0, 90)); });
    if (f?.kind !== 2) continue;
    if (track) { tracks.add(name); continue; }
    for (const whole of f.lines) for (const line of inside(whole, l.extent)) {
      const m = yield* walk(line, unit, under), count = m.length; yield* named.add(line, 'p');
      // short bits of town street that are sealed end to end can't be part of a dirt road's story
      if (!m.includes('d') && !m.includes('x') && count * STEP < 300) continue;
      const pts: LonLat[] = []; for (let j = 0; j < line.length; j += 2) pts.push(place(line[j], line[j + 1]));
      out.r.push({ n: name, l: encodePolyline(pts), m });
    }
  }
  for (const line of dirt) {
    yield; const m = yield* walk(line, unit, named), pts: LonLat[] = []; if (!m.includes('u')) continue;
    for (let j = 0; j < line.length; j += 2) pts.push(place(line[j], line[j + 1]));
    const each = lineLength(pts) / m.length;
    for (let i = 0; i < m.length;) { let j = i; while (j < m.length && m[j] === m[i]) j++; if (m[i] === 'u') { out.d += (j - i) * each; const c = cutLine(pts, i * each, j * each); if (c.length > 1) out.g.push(encodePolyline(c)); } i = j; }
  }
  out.d = Math.round(out.d); out.k = [...tracks];
  return out;
}
/** Something kept from before, if it is right in every part. */
export const squareOk = (q: any): q is SquareRoads => q?.v === 1 && Array.isArray(q.r) && Array.isArray(q.t) && Number.isFinite(q.d) && Array.isArray(q.k) && Array.isArray(q.g) && q.g.every((g: any) => typeof g === 'string') && q.r.every((p: any) => typeof p?.n === 'string' && typeof p.l === 'string' && typeof p.m === 'string') && q.t.every((t: any) => Array.isArray(t) && t.length === 3 && t.every(Number.isFinite));

// ——— joined up ———
/** One road, or the dirt part of a longer one: sealed stretches at its two ends are cut off, those in between are not. */
export interface Joined { name: string; line: LonLat[]; marks: string; km: number; dirtKm: number; /** percent */ dirt: number; unsaid: number; /** degrees of turning in each km */ bends: number; score: number; /** squares not looked in yet that it runs on into */ on: Square[]; /** squares one of its ends is in, or stops at the edge of: a name left out there may be all that stops it */ ends: Square[] }
export interface Dropped { /** roads people are kept out of somewhere along them */ private: number; /** named tracks, which may be gated or need a four-wheel drive; only counted where the map was read closely, so there are more */ tracks: number; /** roads with no more than bits of dirt marked, and 2 km or more with no surface marked at all */ notKnown: number; /** inside somewhere an official page says is closed (services/closures.ts) */ closed: number }
/** Two ends this near are one road: a crossing where it jogs along another road for a moment. */
const JOIN_M = 130, GAP_M = 90;
/** A longer bit than this with no name, or a way round, may well be another road. */
const MOST_GAP_M = 2500;
/** The dirt with no name, by where it goes. */
class Nameless {
  private cells = new Map<string, { l: LonLat[]; p: LonLat; d: number }[]>();
  private cell = (p: LonLat) => [Math.floor(p[0] * 200), Math.floor(p[1] * 200)];
  add(l: LonLat[]) { const n = Math.max(1, Math.ceil(lineLength(l) / 40)), all = lineLength(l); dots(l, all / n).forEach((p, i) => { const k = this.cell(p).join(), g = this.cells.get(k), x = { l, p, d: Math.min(all, (i * all) / n) }; if (g) g.push(x); else this.cells.set(k, [x]); }); }
  /** the stretches that come by, and how far along each is nearest */
  at(p: LonLat): Map<LonLat[], { d: number; m: number }> {
    const [x, y] = this.cell(p), out = new Map<LonLat[], { d: number; m: number }>();
    for (let i = x - 1; i <= x + 1; i++) for (let j = y - 1; j <= y + 1; j++) for (const q of this.cells.get(`${i},${j}`) ?? []) { const m = haversine(p, q.p); if (m <= GAP_M && m < (out.get(q.l)?.m ?? Infinity)) out.set(q.l, { d: q.d, m }); }
    return out;
  }
}
const key = (q: Square) => `${q[0]}_${q[1]}`;
const worth = (m: string) => { let w = 0; for (const c of m) w += c === 'd' ? 1 : c === 'u' ? 0.5 : 0.3; return w; };
const flip = (s: string) => [...s].reverse().join('');

interface Edge { a: number; b: number; line: LonLat[]; m: string }
/** The stretches of one name that touch, end to end, as their longest way through. */
function* chains(pieces: { line: LonLat[]; m: string }[], nameless: Nameless): Steps<{ line: LonLat[]; marks: string }[]> {
  const nodes: LonLat[] = [], edges: Edge[] = [];
  const node = (p: LonLat) => { const i = nodes.findIndex((q) => Math.abs(q[1] - p[1]) < 0.0015 && haversine(p, q) <= JOIN_M); return i >= 0 ? i : nodes.push(p) - 1; };
  for (const p of pieces) { yield; edges.push({ a: node(p.line[0]), b: node(p.line[p.line.length - 1]), line: p.line, m: p.m }); }
  // where the map left the name out for a bit: dirt with no name that goes from one end of this name to another
  const touch = new Map<LonLat[], { i: number; d: number }[]>();
  for (let i = 0; i < nodes.length; i++) { yield; for (const [g, { d }] of nameless.at(nodes[i])) { const t = touch.get(g); if (t) t.push({ i, d }); else touch.set(g, [{ i, d }]); } }
  for (const [g, t] of touch) { yield; t.sort((a, b) => a.d - b.d); for (let k = 1; k < t.length; k++) { const a = t[k - 1], b = t[k], long = b.d - a.d, line = long > 1 && long <= MOST_GAP_M && long <= 3 * haversine(nodes[a.i], nodes[b.i]) + 2 * GAP_M ? cutLine(g, a.d, b.d) : []; if (line.length > 1) edges.push({ a: a.i, b: b.i, line, m: 'd'.repeat(Math.max(1, Math.round((b.d - a.d) / STEP))) }); } }
  const out: { line: LonLat[]; marks: string }[] = [], at: Edge[][] = nodes.map(() => []);
  for (const e of edges) { at[e.a].push(e); if (e.b !== e.a) at[e.b].push(e); }
  const seen = new Set<number>();
  for (let s = 0; s < nodes.length; s++) {
    yield;
    if (seen.has(s)) continue;
    const part = [s]; seen.add(s); for (let i = 0; i < part.length; i++) for (const e of at[part[i]]) for (const n of [e.a, e.b]) if (!seen.has(n)) { seen.add(n); part.push(n); }
    const way: { e: Edge; from: number }[] = [];
    if (part.every((n) => at[n].filter((e) => e.a !== e.b).length === 2)) { // a loop: all the way round
      const used = new Set<Edge>(); let n = s;
      for (let e = at[n].find((x) => !used.has(x) && x.a !== x.b); e; e = at[n].find((x) => !used.has(x) && x.a !== x.b)) { used.add(e); way.push({ e, from: n }); n = e.a === n ? e.b : e.a; }
    } else {
      const far = function* (from: number): Steps<{ end: number; by: Map<number, { e: Edge; from: number }> }> {
        const d = new Map([[from, 0]]), by = new Map<number, { e: Edge; from: number }>(), open = new Set([from]), done = new Set<number>(); let end = from;
        while (open.size) {
          yield; let n = -1; for (const x of open) if (n < 0 || d.get(x)! < d.get(n)!) n = x;
          open.delete(n); done.add(n); if (d.get(n)! > d.get(end)!) end = n;
          for (const e of at[n]) { const o = e.a === n ? e.b : e.a, v = d.get(n)! + worth(e.m); if (!done.has(o) && v < (d.get(o) ?? Infinity)) { d.set(o, v); by.set(o, { e, from: n }); open.add(o); } }
        }
        return { end, by };
      };
      const one = (yield* far(s)).end, { end, by } = yield* far(one);
      for (let n = end; n !== one;) { const b = by.get(n)!; way.unshift(b); n = b.from; }
    }
    if (!way.length) { const own = at[s][0]; if (own) way.push({ e: own, from: s }); } // a single piece that ends where it began
    const line: LonLat[] = []; let marks = '';
    for (const { e, from } of way) { const back = e.a !== from; line.push(...(back ? [...e.line].reverse() : e.line)); marks += back ? flip(e.m) : e.m; }
    if (line.length > 1) out.push({ line, marks });
  }
  return out;
}

/** The best run of dirt: sealed bits in the middle stay, sealed ends don't. */
function dirtRun(m: string): [from: number, to: number] {
  let best = 0, run = 0, at = 0, from = 0, to = 0;
  for (let i = 0; i < m.length; i++) { if (run <= 0) { run = 0; at = i; } run += m[i] === 'd' ? 1 : m[i] === 'u' ? -0.5 : -1; if (run > best) { best = run; from = at; to = i + 1; } }
  return [from, to];
}
/** A line from one distance along it to another, in metres. */
function cutLine(line: LonLat[], from: number, to: number): LonLat[] {
  const out: LonLat[] = []; let d = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], s = haversine(a, b), at = (v: number): LonLat => { const t = s ? (v - d) / s : 0; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
    if (d + s >= from && d <= to && s) { if (!out.length) out.push(at(Math.max(d, from))); out.push(at(Math.min(d + s, to))); }
    d += s;
  }
  return out;
}
/** How much it turns, in degrees to the km, by its shape to about 15 m: not by every wobble in the drawing of it. */
function bendsOf(line: LonLat[], km: number): number {
  const s = simplify(line, 15); let sum = 0;
  for (let i = 2; i < s.length; i++) sum += bearingDiff(bearing(s[i - 2], s[i - 1]), bearing(s[i - 1], s[i]));
  return sum / Math.max(1, km);
}

/** Every dirt road of 2 km or more in these squares, best first: mostly dirt, long, winding, and away from towns. */
export function* joinRoads(squares: { at: Square; q: SquareRoads }[], min = MIN_DIRT_KM): Steps<{ roads: Joined[]; dropped: Dropped }> {
  const names = new Map<string, { name: string; list: { line: LonLat[]; m: string }[]; d: number; x: boolean; u: number }>(), had = new Set(squares.map((s) => key(s.at))), towns = squares.flatMap((s) => s.q.t);
  const nameless = new Nameless(); for (const s of squares) for (const g of s.q.g) { yield; const l = decodePolyline(g); if (l.length > 1) nameless.add(l); }
  for (const s of squares) { yield; for (const p of s.q.r) { const k = p.n.toLowerCase(); let g = names.get(k); if (!g) names.set(k, (g = { name: p.n, list: [], d: 0, x: false, u: 0 })); g.list.push({ line: [], m: p.m }); (g.list[g.list.length - 1] as any).l = p.l; for (const c of p.m) if (c === 'd') g.d++; else if (c === 'x') g.x = true; else if (c === 'u') g.u++; } }
  const roads: Joined[] = [], dropped: Dropped = { private: 0, tracks: new Set(squares.flatMap((s) => s.q.k)).size, notKnown: 0, closed: 0 };
  for (const g of names.values()) {
    yield;
    if (g.d * STEP < min * 1000 * 0.9) { if (g.u * STEP >= min * 1000) dropped.notKnown++; continue; }
    for (const p of g.list) { yield; p.line = decodePolyline((p as any).l); }
    const own: Joined[] = [];
    for (const c of yield* chains(g.list.filter((p) => p.line.length > 1), nameless)) {
      yield;
      const [from, to] = dirtRun(c.marks), marks = c.marks.slice(from, to); if ((to - from) * STEP < min * 900) continue;
      const all = lineLength(c.line), each = all / c.marks.length, line = cutLine(c.line, from * each, to * each), km = lineLength(line) / 1000;
      const count = (x: Mark) => marks.split(x).length - 1, dirtKm = (km * count('d')) / marks.length;
      if (dirtKm < min || line.length < 2) continue;
      if (c.marks.split('x').length > 2) { dropped.private++; continue; }
      const on = [from === 0 ? beyond(c.line[0], had) : null, to === c.marks.length ? beyond(c.line[c.line.length - 1], had) : null].filter((q): q is Square => !!q);
      const ends = [from === 0 ? c.line[0] : null, to === c.marks.length ? c.line[c.line.length - 1] : null].flatMap((p) => (p ? squaresAt(p) : []));
      const bends = bendsOf(line, km), mid = line[Math.floor(line.length / 2)];
      let town = 1; for (const [lon, lat, big] of towns) town = Math.min(town, haversine(mid, [lon, lat]) / (big ? 15_000 : 6000));
      const dirt = Math.round((100 * count('d')) / marks.length), score = (0.3 * dirt) / 100 + 0.35 * Math.min(1, km / 10) + 0.2 * Math.min(1, bends / 200) + 0.15 * town;
      own.push({ name: g.name, line, marks, km, dirtKm, dirt, unsaid: Math.round((100 * count('u')) / marks.length), bends, score, on, ends });
    }
    // two stretches of one name within 10 km are one road to anybody reading the list: the better one stands for it
    own.sort((a, b) => b.score - a.score);
    for (const r of own) { yield; if (!roads.some((o) => o.name === r.name && haversine(middle(o.line), middle(r.line)) < 10_000)) roads.push(r); }
  }
  return { roads: roads.sort((a, b) => b.score - a.score || (a.name < b.name ? -1 : 1)), dropped };
}
/** The square a point is in, and the one it is at the very edge of. */
function squaresAt(p: LonLat): Square[] {
  const x = squareX(p[0]), y = squareY(p[1]), e = 0.0015, out = new Map<string, Square>();
  for (const [dx, dy] of [[0, 0], [-e, 0], [e, 0], [0, -e], [0, e]]) { const q: Square = [(Math.floor(x + dx) + N) % N, Math.floor(y + dy)]; out.set(key(q), q); }
  return [...out.values()];
}
/** The square a road goes on into, if it stops right at an edge and that one hasn't been looked in. */
function beyond(p: LonLat, had: Set<string>): Square | null {
  for (const q of squaresAt(p)) if (q[1] >= 0 && q[1] < N && !had.has(key(q))) return q;
  return null;
}
const middle = (l: LonLat[]) => l[Math.floor(l.length / 2)];

// ——— where it is, and what it is like for this person ———
/** Points along a line, about every `m` metres, with both ends. */
export function dots(line: LonLat[], m: number): LonLat[] {
  const out: LonLat[] = [line[0]]; let left = m;
  for (let i = 1; i < line.length; i++) { const a = line[i - 1], b = line[i], s = haversine(a, b); for (let d = left; d < s; d += m) out.push([a[0] + ((b[0] - a[0]) * d) / s, a[1] + ((b[1] - a[1]) * d) / s]); left = s >= left ? m - ((s - left) % m) : left - s; }
  out.push(line[line.length - 1]); return out;
}
/** At least half of it in the circle. */
export const inArea = (line: LonLat[], center: LonLat, km: number) => { const d = dots(line, 200); return d.filter((p) => haversine(p, center) <= km * 1000).length * 2 >= d.length; };

/** How much of `line`, 0 to 1, has one of these stretches within `m` going the same way: crossing a road isn't driving it. */
export function* covered(line: LonLat[], by: { a: LonLat; b: LonLat }[], m: number): Steps<number> {
  if (!by.length || line.length < 2) return 0;
  const box = expandBBox(bboxOf(line), m * 2), lat = line[0][1], kx = 111_320 * Math.max(0.02, Math.cos((lat * Math.PI) / 180)), ky = 111_320, cell = Math.max(60, m * 2), cells = new Map<string, number[][]>();
  const xy = (p: LonLat) => [(p[0] - line[0][0]) * kx, (p[1] - line[0][1]) * ky];
  let n = 0;
  for (const s of by) {
    if (++n % 100 === 0) yield;
    if (!bboxIntersects(box, bboxOf([s.a, s.b]))) continue;
    const [ax, ay] = xy(s.a), [bx, by2] = xy(s.b), seg = [ax, ay, bx, by2], k = Math.min(2000, Math.max(1, Math.ceil(Math.hypot(bx - ax, by2 - ay) / (cell / 2)))); let last = '';
    for (let j = 0; j <= k; j++) { const q = `${Math.floor((ax + ((bx - ax) * j) / k) / cell)},${Math.floor((ay + ((by2 - ay) * j) / k) / cell)}`; if (q === last) continue; last = q; const l = cells.get(q); if (l) l.push(seg); else cells.set(q, [seg]); }
  }
  if (!cells.size) return 0;
  const at = dots(line, STEP); let yes = 0;
  for (let i = 1; i < at.length; i++) {
    if (i % 50 === 0) yield;
    const [px, py] = xy(at[i - 1]), [qx, qy] = xy(at[i]), x = (px + qx) / 2, y = (py + qy) / 2, dx = qx - px, dy = qy - py, long = Math.hypot(dx, dy) || 1, cx = Math.floor(x / cell), cy = Math.floor(y / cell);
    let hit = false;
    for (let a = cx - 1; a <= cx + 1 && !hit; a++) for (let b = cy - 1; b <= cy + 1 && !hit; b++) for (const s of cells.get(`${a},${b}`) ?? []) {
      const ex = s[2] - s[0], ey = s[3] - s[1], e2 = ex * ex + ey * ey; if (!e2 || Math.abs(ex * dx + ey * dy) < 0.6 * long * Math.sqrt(e2)) continue;
      const t = Math.max(0, Math.min(1, ((x - s[0]) * ex + (y - s[1]) * ey) / e2)); if (Math.hypot(x - s[0] - t * ex, y - s[1] - t * ey) <= m) { hit = true; break; }
    }
    if (hit) yes++;
  }
  return at.length > 1 ? yes / (at.length - 1) : 0;
}
export const stretches = (line: LonLat[]) => line.slice(1).map((b, i) => ({ a: line[i], b }));

/** The same road gets the same id each time it is found, whichever way round it was read. */
export function roadId(r: Pick<Joined, 'name' | 'line'>): string {
  const b = bboxOf(r.line), at = (v: number) => v.toFixed(1);
  return `road:${r.name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-')}:${at((b.minLon + b.maxLon) / 2)},${at((b.minLat + b.maxLat) / 2)}`;
}
