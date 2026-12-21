import { LonLat, haversine, projectToSegment } from './geo';
import { Piece, RoadNetwork } from './roads';

/** A stored explored piece (local DB / server row). */
export interface ExploredPiece {
  id: string;
  wayId: number;
  seq: number;
  a: LonLat;
  b: LonLat;
  len: number;
  name?: string | null;
  highway?: string | null;
  unsealed?: boolean;
}

export function pieceToExplored(p: Piece): ExploredPiece {
  return { id: p.id, wayId: p.wayId, seq: p.seq, a: p.a, b: p.b, len: p.len, name: p.name ?? null, highway: p.highway, unsealed: p.unsealed };
}

const same = (p: LonLat, q: LonLat) => Math.abs(p[0] - q[0]) < 2e-6 && Math.abs(p[1] - q[1]) < 2e-6;

/**
 * Merge explored pieces into as few LineStrings as possible (per way, contiguous runs) so the
 * map draws thousands of kilometres of roads smoothly.
 */
export function mergeToLines(pieces: ExploredPiece[]): LonLat[][] {
  const byWay = new Map<number, ExploredPiece[]>();
  for (const p of pieces) {
    let l = byWay.get(p.wayId);
    if (!l) byWay.set(p.wayId, (l = []));
    l.push(p);
  }
  const lines: LonLat[][] = [];
  for (const list of byWay.values()) {
    list.sort((x, y) => x.seq - y.seq);
    let cur: LonLat[] | null = null;
    for (const p of list) {
      if (cur && same(cur[cur.length - 1], p.a)) cur.push(p.b);
      else if (cur && same(cur[cur.length - 1], p.b)) cur.push(p.a);
      else {
        if (cur) lines.push(cur);
        cur = [p.a, p.b];
      }
    }
    if (cur) lines.push(cur);
  }
  return lines;
}

/** Key identifying a "road" for unique-road counts: same name in the same ~20 km area. */
export function roadKey(p: { name?: string | null; wayId: number; a: LonLat }): string {
  if (p.name) return `${p.name.toLowerCase()}@${Math.floor(p.a[0] * 5)},${Math.floor(p.a[1] * 5)}`;
  return `way:${p.wayId}`;
}

export interface ExplorationTotals {
  uniqueKm: number;
  uniqueRoads: number;
  unsealedKm: number;
  pieces: number;
}

export function totals(pieces: Iterable<ExploredPiece>): ExplorationTotals {
  let m = 0, us = 0, n = 0;
  const roads = new Set<string>();
  for (const p of pieces) {
    m += p.len;
    if (p.unsealed || p.highway === 'track') us += p.len;
    roads.add(roadKey(p));
    n++;
  }
  return { uniqueKm: m / 1000, uniqueRoads: roads.size, unsealedKm: us / 1000, pieces: n };
}

/** Exploration of the cached network in an area: explored / eligible length. */
export function coverage(net: RoadNetwork, explored: Set<string>, inside?: (p: LonLat) => boolean) {
  let total = 0, done = 0;
  for (const p of net.pieces) {
    if (inside && !inside([(p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2])) continue;
    total += p.len;
    if (explored.has(p.id)) done += p.len;
  }
  return { totalKm: total / 1000, exploredKm: done / 1000, percent: total ? (100 * done) / total : 0 };
}

export interface SurpriseOptions {
  allowUnsealed: boolean;
  allow4wd: boolean;
  /** Preferred distance from here (m). */
  preferDistance: number;
  maxDistance: number;
  exclude?: Set<string>;
  random?: () => number;
}

export interface Suggestion {
  key: string;
  name: string;
  highway: string;
  unexploredLength: number;
  distance: number;
  /** Point to navigate to: start of the unexplored stretch nearest you. */
  target: LonLat;
  lines: LonLat[][];
  unsealed: boolean;
}

/**
 * Surprise Me: pick a nearby road with a decent unexplored stretch. Roads are grouped by name
 * when connected so "Old Coach Road" counts as one road even if OSM splits it into many ways.
 * Only roads in the network are considered, and the network only contains legally accessible
 * public roads. Motorways are skipped.
 */
export function suggestRoads(net: RoadNetwork, here: LonLat, explored: Set<string>, o: SurpriseOptions): Suggestion[] {
  // union-find ways that share a node and a name
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let r = x;
    while (parent.get(r) && parent.get(r) !== r) r = parent.get(r)!;
    parent.set(x, r);
    return r;
  };
  const union = (a: string, b: string) => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };
  const groupOf = (p: Piece) => `w${p.wayId}`;
  // Only look at pieces inside the search area: the network may cover far more (it grows as
  // the map is explored), and this runs on the UI thread.
  const reach = o.maxDistance + 1000;
  const dLat = reach / 111320, dLon = reach / (111320 * Math.cos((here[1] * Math.PI) / 180));
  const area: Piece[] = [];
  for (const p of net.pieces) {
    if (Math.abs(p.a[0] - here[0]) <= dLon && Math.abs(p.a[1] - here[1]) <= dLat) area.push(p);
  }
  for (const p of area) if (!parent.has(groupOf(p))) parent.set(groupOf(p), groupOf(p));
  const nodes = new Set<string>();
  for (const p of area) {
    nodes.add(p.na);
    nodes.add(p.nb);
  }
  for (const n of nodes) {
    const edges = net.adj.get(n);
    if (!edges) continue;
    for (let i = 0; i < edges.length; i++)
      for (let j = i + 1; j < edges.length; j++) {
        const a = net.pieces[edges[i].piece], b = net.pieces[edges[j].piece];
        if (a.wayId !== b.wayId && a.name && a.name === b.name && parent.has(groupOf(a)) && parent.has(groupOf(b))) union(groupOf(a), groupOf(b));
      }
  }

  type G = { pieces: Piece[]; unexplored: number; total: number; nearest: number; nearestPt: LonLat };
  const groups = new Map<string, G>();
  for (const p of area) {
    if (p.highway === 'motorway' || p.highway === 'motorway_link' || p.highway === 'trunk_link') continue;
    if (p.fourWd && !o.allow4wd) continue;
    if (!o.allowUnsealed && (p.unsealed || p.highway === 'track')) continue;
    const k = find(groupOf(p));
    let g = groups.get(k);
    if (!g) groups.set(k, (g = { pieces: [], unexplored: 0, total: 0, nearest: Infinity, nearestPt: p.a }));
    g.pieces.push(p);
    g.total += p.len;
    if (!explored.has(p.id)) {
      g.unexplored += p.len;
      const pr = projectToSegment(here, p.a, p.b);
      const d = haversine(here, pr.point);
      if (d < g.nearest) {
        g.nearest = d;
        g.nearestPt = pr.point;
      }
    }
  }

  const out: (Suggestion & { score: number })[] = [];
  for (const [key, g] of groups) {
    if (o.exclude?.has(key)) continue;
    if (g.unexplored < 250 || g.unexplored < g.total * 0.4) continue;
    if (g.nearest > o.maxDistance || g.nearest < 50) continue;
    const distScore = Math.exp(-(((g.nearest - o.preferDistance) / o.preferDistance) ** 2));
    const lenScore = Math.min(1, Math.sqrt(g.unexplored / 3000));
    const first = g.pieces[0];
    out.push({
      key,
      name: first.name ?? describeHighway(first.highway),
      highway: first.highway,
      unexploredLength: g.unexplored,
      distance: g.nearest,
      target: g.nearestPt,
      lines: g.pieces.filter((p) => !explored.has(p.id)).map((p) => [p.a, p.b]),
      unsealed: g.pieces.some((p) => p.unsealed),
      score: distScore * 0.6 + lenScore * 0.4,
    });
  }
  out.sort((a, b) => b.score - a.score);
  return out;
}

/** Weighted random pick from the best few suggestions, so each tap feels fresh. */
export function pickSurprise(list: Suggestion[], random: () => number = Math.random): Suggestion | null {
  const top = list.slice(0, 12);
  if (!top.length) return null;
  const w = top.map((_, i) => 1 / (i + 1));
  let r = random() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < top.length; i++) {
    r -= w[i];
    if (r <= 0) return top[i];
  }
  return top[0];
}

export function describeHighway(h: string): string {
  switch (h) {
    case 'track': return 'Unnamed track';
    case 'unclassified': return 'Unnamed country road';
    case 'residential': return 'Unnamed street';
    case 'service': return 'Access road';
    default: return 'Unnamed road';
  }
}
