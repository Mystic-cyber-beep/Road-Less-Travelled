import { A_FEW, Steps, straight } from './bySteps';
import { LonLat, bearing, bearingDiff, haversine, projectToSegment } from './geo';
import { MinHeap, Piece, RoadNetwork } from './roads';

/**
 * GPS → road map matching using a Hidden Markov Model (Newson & Krumm 2009) solved with
 * Viterbi. Emission scores how close a GPS fix is to a road (and whether the direction of
 * travel agrees with it); transition scores whether the distance along the road network
 * between consecutive candidates agrees with the straight-line distance between the fixes.
 *
 * That transition term is what stops parallel roads being marked: hopping from the road
 * you're on to a parallel road 30 m away requires a long detour through the network, so
 * it scores far worse than simply continuing along your actual road.
 */

export interface GpsPoint {
  lon: number;
  lat: number;
  /** epoch ms */
  t: number;
  /** horizontal accuracy (m) */
  acc?: number | null;
  /** m/s */
  speed?: number | null;
  /** degrees */
  heading?: number | null;
}

export interface MatchOptions {
  maxAccuracy: number; // ignore fixes worse than this
  minSpacing: number; // metres between used fixes
  searchRadius: number; // max candidate distance (m)
  maxCandidates: number;
  sigma: number; // GPS noise (m)
  beta: number; // transition tolerance (m)
  minCoverage: number; // fraction of a piece that must be covered to count it as explored
}

export const DEFAULT_MATCH: MatchOptions = {
  maxAccuracy: 40,
  minSpacing: 12,
  searchRadius: 40,
  maxCandidates: 8,
  sigma: 7,
  beta: 12,
  minCoverage: 0.5,
};

interface Candidate {
  piece: number;
  t: number; // 0..1 along piece a->b
  dist: number;
  emission: number;
}

export interface MatchResult {
  /** piece id -> covered length (m) */
  explored: Map<string, number>;
  /** pieces in travel order (deduplicated consecutive), for drawing the matched route */
  path: string[];
  /** number of GPS fixes that could not be matched to a road */
  unmatched: number;
  usedFixes: number;
}

/**
 * Remove bad fixes, impossible jumps and stationary jitter.
 *
 * The first fix of a recording is often an old one from wherever the phone last knew it was. Judged
 * against that, every real fix after it looks like an impossible jump, so a lone start (up to
 * `LONE` fixes) gives way once more fixes than it has agree with each other somewhere else.
 */
const LONE = 5;
export const cleanPoints = (points: GpsPoint[], opts: MatchOptions = DEFAULT_MATCH, maxSpeed = 70): GpsPoint[] => straight(cleanSteps(points, opts, maxSpeed));
/** The same, with places to stop: while a trip is recorded this runs over the whole of it, again and again. */
export function* cleanSteps(points: GpsPoint[], opts: MatchOptions = DEFAULT_MATCH, maxSpeed = 70): Steps<GpsPoint[]> {
  let seen = 0;
  let out: GpsPoint[] = [];
  let support = 0; // fixes that agreed with `out`, counting those skipped for being too close
  let away: GpsPoint[] = []; // consecutive fixes that contradict `out` but agree with each other
  const dist = (a: GpsPoint, b: GpsPoint) => haversine([a.lon, a.lat], [b.lon, b.lat]);
  const over = (m: number, a: GpsPoint, b: GpsPoint) => m / Math.max(0.5, (b.t - a.t) / 1000);
  const speed = (a: GpsPoint, b: GpsPoint) => over(dist(a, b), a, b);
  for (const p of points) {
    if (++seen % A_FEW === 0) yield;
    if (!isFinite(p.lat) || !isFinite(p.lon)) continue;
    if (p.acc != null && p.acc > opts.maxAccuracy) continue;
    const last = out[out.length - 1];
    if (!last) { out.push(p); support = 1; continue; }
    const moved = dist(last, p); // worked out once: this runs for every fix of a trip, again and again while recording
    const v = over(moved, last, p);
    const prev = away[away.length - 1];
    // a single first fix kilometres away is doubted a little below the limit (driving: 180 km/h), and stays doubted while
    // the fixes after it agree with each other (waiting makes any distance look reachable)
    const doubted = support === 1 && moved > 2000 && (v > maxSpeed * 0.7 || (prev != null && speed(prev, p) <= maxSpeed));
    if (v > maxSpeed || doubted) { // driving, > 250 km/h: GPS glitch
      if (prev && speed(prev, p) > maxSpeed) away = [];
      away.push(p);
      if (support <= LONE && away.length >= 3 && away.length > support) {
        support = away.length;
        out = [];
        for (const q of away) if (!out.length || dist(out[out.length - 1], q) >= opts.minSpacing) out.push(q);
        away = [];
      }
      continue;
    }
    away = [];
    support++;
    if (moved < opts.minSpacing) continue;
    out.push(p);
  }
  return out;
}

/** The fixes of a drive worth drawing and measuring (the raw ones stay in the database). */
export const drivenPoints = (points: GpsPoint[]) => straight(drivenPointsSteps(points));
export const drivenPointsSteps = (points: GpsPoint[]) => cleanSteps(points, { ...DEFAULT_MATCH, minSpacing: 3, maxAccuracy: 50 });

/** Across a gap this long and far (e.g. tracking off) no distance is invented. */
const bigGap = (ms: number, m: number) => ms > 5 * 60_000 && m > 5000;

/**
 * Total distance driven (m) from raw GPS, robust to glitches. Positions are lightly smoothed
 * first: summing raw fixes would add the GPS jitter's zig-zag to the distance.
 */
export const drivenDistance = (points: GpsPoint[]): number => drivenDistanceOf(drivenPoints(points));

/** The same, for fixes `drivenPoints` has already cleaned. */
export const drivenDistanceOf = (clean: GpsPoint[]): number => straight(drivenDistanceSteps(clean));
export function* drivenDistanceSteps(clean: GpsPoint[]): Steps<number> {
  const W = 2; // moving average over 5 fixes, not across time gaps
  const sm: { lon: number; lat: number; t: number }[] = [];
  for (let i = 0; i < clean.length; i++) {
    if (i % A_FEW === A_FEW - 1) yield;
    const p = clean[i];
    let lon = 0, lat = 0, n = 0;
    for (let k = Math.max(0, i - W); k <= Math.min(clean.length - 1, i + W); k++) {
      if (Math.abs(clean[k].t - p.t) > 30_000) continue;
      lon += clean[k].lon; lat += clean[k].lat; n++;
    }
    sm.push({ lon: lon / n, lat: lat / n, t: p.t });
  }
  let d = 0;
  for (let i = 1; i < sm.length; i++) {
    if (i % A_FEW === 0) yield;
    const a = sm[i - 1], b = sm[i];
    const seg = haversine([a.lon, a.lat], [b.lon, b.lat]);
    if (bigGap(b.t - a.t, seg)) continue;
    d += seg;
  }
  // smoothing shortens the very ends slightly; add back the raw end segments
  if (clean.length > 2 * W) {
    d += haversine([clean[0].lon, clean[0].lat], [sm[0].lon, sm[0].lat]);
    d += haversine([clean[clean.length - 1].lon, clean[clean.length - 1].lat], [sm[sm.length - 1].lon, sm[sm.length - 1].lat]);
  }
  return d;
}

/** Travel course at each point, from neighbouring fixes (more reliable than reported heading at low speed). */
function courses(pts: GpsPoint[]): (number | null)[] {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    if (a === b) return null;
    const d = haversine([a.lon, a.lat], [b.lon, b.lat]);
    if (d < 8) return null;
    return bearing([a.lon, a.lat], [b.lon, b.lat]);
  });
}

function candidatesFor(net: RoadNetwork, p: GpsPoint, course: number | null, opts: MatchOptions): Candidate[] {
  const ll: LonLat = [p.lon, p.lat];
  const radius = Math.min(opts.searchRadius + 20, Math.max(opts.searchRadius, (p.acc ?? 0) * 1.5));
  const sigma = Math.max(opts.sigma, Math.min(20, (p.acc ?? opts.sigma) * 0.6));
  const cands: Candidate[] = [];
  for (const idx of net.near(ll, radius)) {
    const pc = net.pieces[idx];
    const pr = projectToSegment(ll, pc.a, pc.b);
    if (pr.dist > radius) continue;
    let e = -0.5 * (pr.dist / sigma) ** 2;
    if (course != null) {
      if (pc.oneway !== 0) {
        const dir = pc.oneway === 1 ? pc.bearing : (pc.bearing + 180) % 360;
        const diff = bearingDiff(course, dir);
        if (diff > 100) e -= 12; // driving against a one-way: almost certainly the other carriageway
        else if (diff > 45) e -= ((diff - 45) / 25) ** 2;
      } else {
        const diff = bearingDiff(course, pc.bearing);
        const d = Math.min(diff, 180 - diff);
        if (d > 40) e -= ((d - 40) / 20) ** 2;
      }
    }
    cands.push({ piece: idx, t: pr.t, dist: pr.dist, emission: e });
  }
  cands.sort((x, y) => y.emission - x.emission);
  return cands.slice(0, opts.maxCandidates);
}

interface Reach {
  dist: Map<string, number>;
  prev: Map<string, { node: string; piece: number } | null>;
}

/**
 * Bounded Dijkstra from a position on a piece: as far as `limit`, or until `enough` says that nothing further out can
 * change the answer. It is told how far the search has come (every way still unknown is at least that long) and which
 * places are known for good. With positions far apart the limit is wide, and nearly all of it was never needed.
 */
function* reachFrom(net: RoadNetwork, c: Candidate, limit: number, enough: (d: number, done: Set<string>, dist: Map<string, number>) => boolean): Steps<Reach> {
  const p = net.pieces[c.piece];
  const dist = new Map<string, number>();
  const prev = new Map<string, { node: string; piece: number } | null>();
  const heap = new MinHeap<string>();
  const start = (node: string, d: number) => {
    if (d < (dist.get(node) ?? Infinity)) {
      dist.set(node, d);
      prev.set(node, null);
      heap.push(d, node);
    }
  };
  start(p.na, c.t * p.len);
  start(p.nb, (1 - c.t) * p.len);
  const done = new Set<string>();
  let n = 0;
  while (heap.size) {
    if (n++ % 32 === 0) yield;
    const [d, node] = heap.pop()!;
    if (done.has(node)) continue;
    done.add(node);
    if (d > limit) break;
    if (n % 4 === 0 && enough(d, done, dist)) break;
    for (const e of net.adj.get(node) ?? []) {
      if (e.piece === c.piece) continue;
      const nd = d + net.pieces[e.piece].len;
      if (nd < (dist.get(e.to) ?? Infinity)) {
        dist.set(e.to, nd);
        prev.set(e.to, { node, piece: e.piece });
        heap.push(nd, e.to);
      }
    }
  }
  return { dist, prev };
}

/** The shortest way to `t` along `q` is known: both its ends are reached, or one is and no way in by the other can be as short. */
function settled(q: Piece, t: number, d: number, done: Set<string>, dist: Map<string, number>): boolean {
  const a = done.has(q.na), b = done.has(q.nb);
  return (a && b) || (a && dist.get(q.na)! + t * q.len < d) || (b && dist.get(q.nb)! + (1 - t) * q.len < d);
}

/** Network distance from candidate `from` (with its reach) to candidate `to`, and via which end. */
function routeDist(net: RoadNetwork, from: Candidate, reach: Reach, to: Candidate): { d: number; via: 'same' | 'a' | 'b' } {
  const q = net.pieces[to.piece];
  if (from.piece === to.piece) return { d: Math.abs(to.t - from.t) * q.len, via: 'same' };
  const da = (reach.dist.get(q.na) ?? Infinity) + to.t * q.len;
  const db = (reach.dist.get(q.nb) ?? Infinity) + (1 - to.t) * q.len;
  return da <= db ? { d: da, via: 'a' } : { d: db, via: 'b' };
}

type Cover = Map<number, [number, number][]>; // piece -> covered t-intervals

function addCover(cover: Cover, piece: number, t0: number, t1: number) {
  const lo = Math.max(0, Math.min(t0, t1)), hi = Math.min(1, Math.max(t0, t1));
  let l = cover.get(piece);
  if (!l) cover.set(piece, (l = []));
  l.push([lo, hi]);
}

function coveredFraction(intervals: [number, number][]): number {
  const s = intervals.slice().sort((a, b) => a[0] - b[0]);
  let total = 0, curS = -1, curE = -1;
  for (const [a, b] of s) {
    if (a > curE) {
      if (curE > curS) total += curE - curS;
      curS = a;
      curE = b;
    } else curE = Math.max(curE, b);
  }
  if (curE > curS) total += curE - curS;
  return total;
}

/** Walk the Dijkstra predecessor chain from node back to the start piece, marking pieces. */
function markPath(net: RoadNetwork, reach: Reach, endNode: string, from: Candidate, cover: Cover, path: number[]) {
  const chain: number[] = [];
  let node: string | undefined = endNode;
  let guard = 0;
  while (node && guard++ < 100000) {
    const pr = reach.prev.get(node);
    if (!pr) break;
    chain.push(pr.piece);
    node = pr.node;
  }
  // `node` is now the end of the start piece we left from
  const sp = net.pieces[from.piece];
  if (node === sp.na) addCover(cover, from.piece, 0, from.t);
  else addCover(cover, from.piece, from.t, 1);
  chain.reverse();
  for (const pc of chain) {
    addCover(cover, pc, 0, 1);
    path.push(pc);
  }
}

/**
 * Match a sequence of GPS fixes to the network. Returns explored piece ids with covered length.
 */
export const matchTrack = (net: RoadNetwork, raw: GpsPoint[], opts: MatchOptions = DEFAULT_MATCH): MatchResult => straight(matchSteps(net, raw, opts));

/** The same, a few milliseconds at a time, for `inSteps` (services/pauses.ts): matching a drive in one go stopped the app for seconds. */
export function* matchSteps(net: RoadNetwork, raw: GpsPoint[], opts: MatchOptions = DEFAULT_MATCH): Steps<MatchResult> {
  const pts = cleanPoints(raw, opts);
  const course = courses(pts);
  const cover: Cover = new Map();
  const pathIdx: number[] = [];
  let unmatched = 0;

  // Viterbi state for the current unbroken chain
  let layers: { cands: Candidate[]; score: number[]; back: number[] }[] = [];
  let lastPt: GpsPoint | null = null;

  const flush = function* (): Steps<void> {
    if (!layers.length) return;
    // backtrack best path
    const last = layers[layers.length - 1];
    let bi = 0;
    for (let i = 1; i < last.score.length; i++) if (last.score[i] > last.score[bi]) bi = i;
    const seq: Candidate[] = [];
    for (let l = layers.length - 1; l >= 0; l--) {
      seq.push(layers[l].cands[bi]);
      bi = layers[l].back[bi];
    }
    seq.reverse();
    // (a single isolated fix proves nothing about which road was driven, so it marks nothing)
    for (let i = 1; i < seq.length; i++) {
      yield;
      const a = seq[i - 1], b = seq[i];
      if (a.piece === b.piece) {
        addCover(cover, a.piece, a.t, b.t);
        if (pathIdx[pathIdx.length - 1] !== a.piece) pathIdx.push(a.piece);
        continue;
      }
      const gc = haversine(candPoint(net, a), candPoint(net, b));
      const q = net.pieces[b.piece];
      const reach: Reach = yield* reachFrom(net, a, Math.min(6000, gc * 3 + 400), (d, done, dist) => settled(q, b.t, d, done, dist));
      const r = routeDist(net, a, reach, b);
      if (pathIdx[pathIdx.length - 1] !== a.piece) pathIdx.push(a.piece);
      const endNode = r.via === 'a' ? q.na : q.nb;
      markPath(net, reach, endNode, a, cover, pathIdx);
      if (r.via === 'a') addCover(cover, b.piece, 0, b.t);
      else addCover(cover, b.piece, b.t, 1);
      pathIdx.push(b.piece);
    }
    layers = [];
  };

  for (let i = 0; i < pts.length; i++) {
    yield;
    const p = pts[i];
    const cands = candidatesFor(net, p, course[i], opts);
    if (!cands.length) {
      unmatched++;
      yield* flush();
      lastPt = null;
      continue;
    }
    if (lastPt && (p.t - lastPt.t > 3 * 60_000 || haversine([lastPt.lon, lastPt.lat], [p.lon, p.lat]) > 3000)) {
      yield* flush();
    }
    if (!layers.length) {
      layers.push({ cands, score: cands.map((c) => c.emission), back: cands.map(() => -1) });
      lastPt = p;
      continue;
    }
    const prev = layers[layers.length - 1];
    const gc = haversine([lastPt!.lon, lastPt!.lat], [p.lon, p.lat]);
    const limit = Math.min(6000, gc * 3 + 400);
    const score = cands.map(() => -Infinity);
    const back = cands.map(() => -1);
    for (let j = 0; j < prev.cands.length; j++) {
      if (prev.score[j] === -Infinity) continue;
      const from = prev.score[j];
      // for each candidate: the shortest way there is known, or (the longer the way, the worse) it can't beat what it already has
      const reach = yield* reachFrom(net, prev.cands[j], limit, (d, done, dist) => {
        for (let k = 0; k < cands.length; k++) {
          if (d > gc && from - (d - gc) / opts.beta + cands[k].emission < score[k] - 1e-6) continue;
          if (cands[k].piece !== prev.cands[j].piece && !settled(net.pieces[cands[k].piece], cands[k].t, d, done, dist)) return false;
        }
        return true;
      });
      for (let k = 0; k < cands.length; k++) {
        const { d } = routeDist(net, prev.cands[j], reach, cands[k]);
        if (!isFinite(d)) continue;
        const trans = -Math.abs(d - gc) / opts.beta;
        const s = prev.score[j] + trans + cands[k].emission;
        if (s > score[k]) {
          score[k] = s;
          back[k] = j;
        }
      }
    }
    if (score.every((s) => s === -Infinity)) {
      // network discontinuity (e.g. unmapped road between fixes): close chain and restart here
      yield* flush();
      layers.push({ cands, score: cands.map((c) => c.emission), back: cands.map(() => -1) });
    } else {
      // normalise to avoid drift
      const mx = Math.max(...score);
      layers.push({ cands, score: score.map((s) => s - mx), back });
    }
    lastPt = p;
  }
  yield* flush();

  const explored = new Map<string, number>();
  for (const [pi, iv] of cover) {
    const frac = coveredFraction(iv);
    const piece = net.pieces[pi];
    if (frac >= opts.minCoverage || frac * piece.len >= PIECE_MIN_FULL) explored.set(piece.id, frac * piece.len);
  }
  const path: string[] = [];
  for (const i of pathIdx) {
    const id = net.pieces[i].id;
    if (path[path.length - 1] !== id) path.push(id);
  }
  return { explored, path, unmatched, usedFixes: pts.length };
}

function candPoint(net: RoadNetwork, c: Candidate): LonLat {
  const p = net.pieces[c.piece];
  return [p.a[0] + (p.b[0] - p.a[0]) * c.t, p.a[1] + (p.b[1] - p.a[1]) * c.t];
}

/** A piece covered for at least this many metres counts even if it's a long piece. */
const PIECE_MIN_FULL = 40;

export type { Piece };
