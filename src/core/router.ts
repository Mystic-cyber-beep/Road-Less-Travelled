import { LonLat, bearingDiff, haversine, projectToSegment } from './geo';
import { MinHeap, Piece, RoadNetwork } from './roads';

/**
 * On-device router used for "exploration routes": a route to a destination that deliberately
 * prefers roads you haven't driven yet, within a sensible detour budget. Only legally
 * accessible roads are in the network; one-way restrictions are respected.
 */

export interface RouteOptions {
  /** Cost multiplier applied to unexplored road (lower = stronger preference). 1 = fastest. */
  unexploredFactor: number;
  allowUnsealed: boolean;
  allow4wd: boolean;
  /** on foot: either way along any street, never on a motorway, at walking pace */
  walk?: boolean;
  /** the way the car is facing, so the route doesn't begin by turning round */
  heading?: number | null;
}

export interface RouteResult {
  coords: LonLat[];
  pieces: number[];
  distance: number; // m
  duration: number; // s
  unexploredDistance: number; // m
}

const SPEED_KMH: Record<string, number> = {
  motorway: 100, trunk: 90, primary: 80, secondary: 70, tertiary: 60, unclassified: 55,
  residential: 40, living_street: 15, motorway_link: 60, trunk_link: 50, primary_link: 50,
  secondary_link: 45, tertiary_link: 40, track: 30, road: 40, service: 20,
};

export function pieceSpeed(p: Piece): number {
  let kmh = SPEED_KMH[p.highway] ?? 40;
  if (p.unsealed && p.highway !== 'track') kmh = Math.min(kmh, 60);
  if (p.fourWd) kmh = Math.min(kmh, 15);
  return kmh / 3.6;
}

export function pieceTime(p: Piece): number {
  return p.len / pieceSpeed(p);
}

const WALK_MS = 4.8 / 3.6;
function usable(p: Piece, o: RouteOptions) {
  if (o.walk) return p.highway !== 'motorway' && p.highway !== 'motorway_link';
  if (p.fourWd && !o.allow4wd) return false;
  if (!o.allowUnsealed && (p.unsealed || p.highway === 'track')) return false;
  return true;
}

/** Nearest usable piece to a point (within maxDist). */
export function snap(net: RoadNetwork, p: LonLat, o: RouteOptions, maxDist = 2000): { piece: number; t: number; dist: number } | null {
  let best: { piece: number; t: number; dist: number } | null = null;
  for (const r of [100, 400, maxDist]) {
    for (const i of net.near(p, r)) {
      const pc = net.pieces[i];
      if (!usable(pc, o) || pc.highway === 'motorway') continue;
      const pr = projectToSegment(p, pc.a, pc.b);
      if (pr.dist <= r && (!best || pr.dist < best.dist)) best = { piece: i, t: pr.t, dist: pr.dist };
    }
    if (best) return best;
  }
  return best;
}

/**
 * A* over directed pieces. `explored` contains piece ids already explored by the user (or
 * family, depending on the view).
 */
export function route(net: RoadNetwork, from: LonLat, to: LonLat, explored: Set<string>, o: RouteOptions): RouteResult | null {
  const s = snap(net, from, o);
  const e = snap(net, to, o);
  if (!s || !e) return null;
  const sp = net.pieces[s.piece], ep = net.pieces[e.piece];
  const way = (p: Piece) => (o.walk ? 0 : p.oneway), time = (p: Piece) => (o.walk ? p.len / WALK_MS : pieceTime(p));
  // turning round straight away costs two minutes, so it's only for when there's no other sensible way
  const back = (toB: boolean) => (o.heading != null && o.heading >= 0 && bearingDiff(o.heading, toB ? sp.bearing : sp.bearing + 180) > 110 ? 120 : 0);
  if (s.piece === e.piece && (way(sp) === 0 || (sp.oneway === 1) === e.t >= s.t)) {
    const frac = Math.abs(e.t - s.t);
    const lerpP = (t: number): LonLat => [sp.a[0] + (sp.b[0] - sp.a[0]) * t, sp.a[1] + (sp.b[1] - sp.a[1]) * t];
    return { coords: [lerpP(s.t), lerpP(e.t)], pieces: [s.piece], distance: sp.len * frac, duration: time(sp) * frac, unexploredDistance: explored.has(sp.id) ? 0 : sp.len * frac };
  }
  const cost = (p: Piece) => time(p) * (explored.has(p.id) ? 1 : o.unexploredFactor);
  const minFactor = Math.min(1, o.unexploredFactor);
  const target = ep.a;
  const h = (node: string, pos: LonLat) => (haversine(pos, target) / (o.walk ? WALK_MS : 110 / 3.6)) * minFactor;

  const g = new Map<string, number>();
  const prev = new Map<string, { node: string; piece: number } | null>();
  const pos = new Map<string, LonLat>();
  const heap = new MinHeap<string>();
  const seed = (node: string, c: number, at: LonLat) => {
    if (c < (g.get(node) ?? Infinity)) {
      g.set(node, c);
      prev.set(node, null);
      pos.set(node, at);
      heap.push(c + h(node, at), node);
    }
  };
  // leave the start piece in any allowed direction
  if (way(sp) !== -1) seed(sp.nb, cost(sp) * (1 - s.t) + back(true), sp.b);
  if (way(sp) !== 1) seed(sp.na, cost(sp) * s.t + back(false), sp.a);

  const goal = new Set([ep.na, ep.nb]);
  const closed = new Set<string>();
  let reached: string | null = null;
  let expansions = 0;
  while (heap.size) {
    const [, node] = heap.pop()!;
    if (closed.has(node)) continue;
    closed.add(node);
    if (goal.has(node)) {
      // entering the end piece from this node must respect its one-way direction
      const okA = node === ep.na && way(ep) !== -1;
      const okB = node === ep.nb && way(ep) !== 1;
      if (okA || okB) {
        reached = node;
        break;
      }
    }
    if (++expansions > 400000) break;
    const gc = g.get(node)!;
    for (const edge of net.adj.get(node) ?? []) {
      const p = net.pieces[edge.piece];
      if (edge.piece === s.piece || !usable(p, o)) continue; // both ways out of it are already begun
      const forward = edge.to === p.nb;
      if (forward && way(p) === -1) continue;
      if (!forward && way(p) === 1) continue;
      const nc = gc + cost(p);
      if (nc < (g.get(edge.to) ?? Infinity)) {
        g.set(edge.to, nc);
        prev.set(edge.to, { node, piece: edge.piece });
        const at = forward ? p.b : p.a;
        pos.set(edge.to, at);
        heap.push(nc + h(edge.to, at), edge.to);
      }
    }
  }
  if (!reached) return null;

  const chain: number[] = [];
  let n: string | undefined = reached;
  while (n) {
    const pr = prev.get(n);
    if (!pr) break;
    chain.push(pr.piece);
    n = pr.node;
  }
  chain.reverse();
  const pieces = [s.piece, ...chain, e.piece].filter((v, i, a) => i === 0 || a[i - 1] !== v);

  // Build geometry following travel direction
  const coords: LonLat[] = [];
  const startPt: LonLat = [sp.a[0] + (sp.b[0] - sp.a[0]) * s.t, sp.a[1] + (sp.b[1] - sp.a[1]) * s.t];
  coords.push(startPt);
  let cur = n!; // node we left the start piece from
  coords.push(cur === sp.na ? sp.a : sp.b);
  for (const pi of chain) {
    const p = net.pieces[pi];
    const fwd = cur === p.na;
    coords.push(fwd ? p.b : p.a);
    cur = fwd ? p.nb : p.na;
  }
  const endPt: LonLat = [ep.a[0] + (ep.b[0] - ep.a[0]) * e.t, ep.a[1] + (ep.b[1] - ep.a[1]) * e.t];
  coords.push(endPt);

  let distance = 0, duration = 0, unexploredDistance = 0;
  const add = (p: Piece, frac: number) => {
    distance += p.len * frac;
    duration += time(p) * frac;
    if (!explored.has(p.id)) unexploredDistance += p.len * frac;
  };
  add(sp, n === sp.na ? s.t : 1 - s.t);
  for (const pi of chain) add(net.pieces[pi], 1);
  if (e.piece !== s.piece) add(ep, reached === ep.na ? e.t : 1 - e.t);
  return { coords, pieces, distance, duration, unexploredDistance };
}

export interface ExplorationPlan {
  fastest: RouteResult;
  explore: RouteResult;
  /** Up to 8 via points that make Google Maps follow the exploration route. */
  waypoints: LonLat[];
}

/**
 * Fastest route plus an exploration route whose duration stays within `maxDetour` (e.g. 0.5
 * = at most 50% longer than fastest). Tries progressively weaker preferences for new roads.
 */
export function planExploration(
  net: RoadNetwork,
  from: LonLat,
  to: LonLat,
  explored: Set<string>,
  opts: { allowUnsealed: boolean; allow4wd: boolean; maxDetour: number },
): ExplorationPlan | null {
  const base = { allowUnsealed: opts.allowUnsealed, allow4wd: opts.allow4wd };
  const fastest = route(net, from, to, explored, { ...base, unexploredFactor: 1 });
  if (!fastest) return null;
  let explore = fastest;
  for (const f of [0.3, 0.45, 0.6, 0.75, 0.9]) {
    const r = route(net, from, to, explored, { ...base, unexploredFactor: f });
    if (r && r.duration <= fastest.duration * (1 + opts.maxDetour)) {
      explore = r;
      break;
    }
  }
  return { fastest, explore, waypoints: chooseWaypoints(net, explore, explored) };
}

/** Pick via points in the middle of the longest unexplored stretches, in route order. */
export function chooseWaypoints(net: RoadNetwork, r: RouteResult, explored: Set<string>, max = 8): LonLat[] {
  type Stretch = { start: number; end: number; len: number };
  const stretches: Stretch[] = [];
  let cur: Stretch | null = null;
  r.pieces.forEach((pi, idx) => {
    const p = net.pieces[pi];
    if (!explored.has(p.id)) {
      if (!cur) cur = { start: idx, end: idx, len: 0 };
      cur.end = idx;
      cur.len += p.len;
    } else if (cur) {
      stretches.push(cur);
      cur = null;
    }
  });
  if (cur) stretches.push(cur);
  const chosen = stretches
    .filter((s) => s.len > 150 && s.start > 0 && s.end < r.pieces.length - 1)
    .sort((a, b) => b.len - a.len)
    .slice(0, max)
    .sort((a, b) => a.start - b.start);
  return chosen.map((s) => {
    const p = net.pieces[r.pieces[Math.floor((s.start + s.end) / 2)]];
    return [(p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2] as LonLat;
  });
}

/** Google Maps directions URL (opens the Google Maps app on Android/iOS). */
export function googleMapsUrl(dest: LonLat, opts: { origin?: LonLat; waypoints?: LonLat[]; navigate?: boolean; walk?: boolean } = {}): string {
  // Built by hand: React Native's URLSearchParams is incomplete.
  const f = (p: LonLat) => `${p[1].toFixed(6)},${p[0].toFixed(6)}`;
  const q: [string, string][] = [['api', '1'], ['destination', f(dest)], ['travelmode', opts.walk ? 'walking' : 'driving']];
  if (opts.origin) q.push(['origin', f(opts.origin)]);
  if (opts.waypoints?.length) q.push(['waypoints', opts.waypoints.map(f).join('|')]);
  if (opts.navigate) q.push(['dir_action', 'navigate']);
  return `https://www.google.com/maps/dir/?${q.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`;
}
