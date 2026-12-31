import { A_FEW, Steps, straight } from './bySteps';
import { LonLat, bearing, bearingDiff, haversine, lerp, projectToSegment, simplifySteps } from './geo';
import { Piece, RoadNetwork } from './roads';

/**
 * "Left, right or straight": a drive or walk with no plan. A passenger calls the way, or the app offers one a
 * good while before a junction. Everything here is a suggestion made from the road map on the phone. When
 * anything is unclear (a roundabout, two lefts together, a weak position, the edge of the map) it says nothing.
 */
export type Dir = 'left' | 'right' | 'straight';
export interface Spot { t: number; p: LonLat; speed: number | null; acc: number | null }
export interface Exit { dir: Dir; piece: number; to: string; name?: string; dirt: boolean; /** how much of the first stretch isn't on this person's map yet, 0 to 1 */ fresh: number }
export interface Call { node: string; dir: Dir | 'choose'; among: Dir[]; name?: string; dirt: boolean; at: number }
export interface Options { walk: boolean; dirt: boolean; random?: () => number }

export const CALL = {
  /** seconds before the junction: never later than the first, never earlier than the second */
  late: 8, early: 18, walkLate: 9, walkEarly: 30,
  leastM: 70, gapMs: 45_000, fastest: 25, acc: 25,
};
const FAST_ROADS = new Set(['motorway', 'trunk', 'motorway_link', 'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link']);

const leaving = (p: Piece, from: string) => (p.na === from ? bearing(p.a, p.b) : bearing(p.b, p.a));
const mayEnter = (p: Piece, from: string, walk: boolean) => walk || !p.oneway || (p.oneway === 1) === (p.na === from);
const signed = (from: number, to: number) => ((to - from + 540) % 360) - 180;

/** The road someone is on and which end they are heading for, or null when it isn't clear. */
export function onRoad(net: RoadNetwork, p: LonLat, heading: number, walk: boolean): { piece: number; to: string; left: number } | null {
  let best: { piece: number; to: string; left: number } | null = null, bestCost = Infinity;
  for (const i of net.near(p, 30)) {
    const r = net.pieces[i], d = projectToSegment(p, r.a, r.b), fwd = bearingDiff(r.bearing, heading) <= 90;
    const off = bearingDiff(fwd ? r.bearing : (r.bearing + 180) % 360, heading);
    if (d.dist > 25 || off > 40 || !mayEnter(r, fwd ? r.na : r.nb, walk)) continue;
    const cost = d.dist + off / 3;
    if (cost < bestCost) { bestCost = cost; best = { piece: i, to: fwd ? r.nb : r.na, left: haversine(p, fwd ? r.b : r.a) }; }
  }
  return best;
}

/** The bearing a road takes once it is properly under way (its first metres can bend oddly at a corner). */
function wayOut(net: RoadNetwork, piece: number, from: string, metres = 25): number {
  let i = piece, node = from, gone = 0;
  const start = net.pieces[i].na === node ? net.pieces[i].a : net.pieces[i].b;
  for (;;) {
    const p = net.pieces[i], to = p.na === node ? p.nb : p.na, end = p.na === node ? p.b : p.a;
    gone += p.len;
    const next = (net.adj.get(to) ?? []).filter((e) => e.piece !== i);
    if (gone >= metres || next.length !== 1) return haversine(start, end) < 1 ? leaving(net.pieces[piece], from) : bearing(start, end);
    node = to; i = next[0].piece;
  }
}
/** A one-way road that comes back to where it started, soon: a roundabout. */
function circles(net: RoadNetwork, piece: number, from: string): boolean {
  let edges = [{ piece, node: from, gone: 0 }];
  const seen = new Set<number>();
  while (edges.length) {
    const e = edges.pop()!, p = net.pieces[e.piece];
    if (!p.oneway || seen.has(e.piece) || !mayEnter(p, e.node, false)) continue;
    seen.add(e.piece);
    const to = p.na === e.node ? p.nb : p.na, gone = e.gone + p.len;
    if (to === from) return true;
    if (gone < 260) edges = edges.concat((net.adj.get(to) ?? []).filter((x) => x.piece !== e.piece).map((x) => ({ piece: x.piece, node: to, gone })));
  }
  return false;
}
/** What lies down a road, for the first 500 metres, and how far it goes without coming back through here. */
function beyond(net: RoadNetwork, piece: number, from: string, explored: ReadonlySet<string>, o: Options): { fresh: number; reach: number } {
  const need = o.walk ? 250 : 700, ways = [{ piece, node: from, d: 0 }], seen = new Set<number>(), nodes = new Set([from]);
  let len = 0, fresh = 0, reach = 0;
  while (ways.length && seen.size < 400) {
    const w = ways.shift()!, p = net.pieces[w.piece];
    if (seen.has(w.piece) || !mayEnter(p, w.node, o.walk)) continue;
    seen.add(w.piece);
    const to = p.na === w.node ? p.nb : p.na, d = w.d + p.len;
    if (d <= 500) { len += p.len; if (!explored.has(p.id)) fresh += p.len; }
    if (nodes.has(to)) continue;
    nodes.add(to); reach = Math.max(reach, d);
    if (d < need) for (const e of net.adj.get(to) ?? []) if (e.piece !== w.piece) ways.push({ piece: e.piece, node: to, d });
  }
  return { fresh: len ? fresh / len : 0, reach };
}

/** The next junction where there is a real, clear choice. Stops at the first place roads meet, whatever it is. */
export function junctionAhead(net: RoadNetwork, at: { piece: number; to: string; left: number }, explored: ReadonlySet<string>, o: Options, max = 700): { node: string; away: number; exits: Exit[] } | null {
  let { piece, to: node, left: away } = at;
  for (let n = 0; n < 200 && away <= max; n++) {
    const others = (net.adj.get(node) ?? []).filter((e) => e.piece !== piece);
    if (!others.length) return null;
    const here = net.pieces[piece];
    if (others.length === 1) {
      const p = net.pieces[others[0].piece];
      if (!mayEnter(p, node, o.walk)) return null;
      piece = others[0].piece; away += p.len; node = others[0].to; continue;
    }
    const none = { node, away, exits: [] as Exit[] };
    if (circles(net, piece, here.na === node ? here.nb : here.na) || others.some((e) => circles(net, e.piece, node))) return none;
    const coming = (leaving(here, node) + 180) % 360, exits: Exit[] = [], taken = new Map<Dir, number>();
    for (const e of others) {
      const p = net.pieces[e.piece], turn = signed(coming, wayOut(net, e.piece, node)), size = Math.abs(turn);
      if (size > 150) continue; // back the way they came
      const dir: Dir = size < 35 ? 'straight' : turn < 0 ? 'left' : 'right';
      taken.set(dir, (taken.get(dir) ?? 0) + 1); // counted even when it can't be taken: "left" must mean one road
      if (!mayEnter(p, node, o.walk) || FAST_ROADS.has(p.highway) || p.fourWd || (p.unsealed && !o.dirt)) continue;
      const b = beyond(net, e.piece, node, explored, o);
      if (b.reach < (o.walk ? 250 : 700)) continue; // a dead end, or the edge of the road map
      exits.push({ dir, piece: e.piece, to: e.to, name: p.name, dirt: p.unsealed, fresh: b.fresh });
    }
    return { node, away, exits: exits.filter((e) => taken.get(e.dir) === 1) };
  }
  return null;
}

/** Leans to roads not on this person's map yet, and to dirt when they asked for it. */
export function choose(exits: Exit[], o: Options): Pick<Call, 'dir' | 'among' | 'name' | 'dirt'> | null {
  if (exits.length < 2) return null; // nothing to choose between
  const score = (e: Exit) => e.fresh + (o.dirt && e.dirt ? 0.6 : 0);
  const list = [...exits].sort((a, b) => score(b) - score(a)), among = (['left', 'right', 'straight'] as Dir[]).filter((d) => exits.some((e) => e.dir === d));
  if (score(list[0]) - score(list[1]) < 0.15) {
    // as good as each other: mostly theirs to choose, now and then one is picked for fun
    if ((o.random ?? Math.random)() < 0.6) return { dir: 'choose', among, dirt: false };
    const same = list.filter((e) => score(list[0]) - score(e) < 0.15), pick = same[Math.floor((o.random ?? Math.random)() * same.length) % same.length];
    return { dir: pick.dir, among, name: pick.name, dirt: pick.dirt };
  }
  return { dir: list[0].dir, among, name: list[0].name, dirt: list[0].dirt };
}

const WORD: Record<Dir, string> = { left: 'left', right: 'right', straight: 'straight' };
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
export const listed = (d: Dir[]) => (d.length < 2 ? WORD[d[0]] ?? '' : `${d.slice(0, -1).map((x) => WORD[x]).join(', ')} or ${WORD[d[d.length - 1]]}`);
/** Said early and calmly, always as an offer. */
export function callWords(c: Pick<Call, 'dir' | 'among' | 'name' | 'dirt'>): string {
  if (c.dir === 'choose') return `Coming up: ${listed(c.among)}. You choose!`;
  const name = c.name?.split(/[;/]/)[0].trim();
  return `${c.dir === 'straight' ? 'Straight on' : name ? `Coming up, ${c.dir} at ${name}` : `Coming up, ${c.dir}`}, if you like.${c.dirt ? ' It’s a dirt road on the map.' : ''}`;
}
export const callBig = (c: Pick<Call, 'dir' | 'among'>) => (c.dir === 'choose' ? 'You choose' : c.dir === 'straight' ? 'Straight on' : cap(c.dir));

// ───────────────────────── while going

export interface Going { last: Spot | null; anchor: LonLat | null; heading: number | null; call: Call | null; calledAt: number; counted: Set<string>; newM: number }
export const newGoing = (): Going => ({ last: null, anchor: null, heading: null, call: null, calledAt: 0, counted: new Set(), newM: 0 });

/** One more position from the recording. `said` is a call to make now, or null. Nothing is ever said about one that was missed. */
export function step(g: Going, f: Spot, net: RoadNetwork | null, explored: ReadonlySet<string>, o: Options & { calls: boolean }): { g: Going; said: Call | null } {
  if (g.last && f.t <= g.last.t) return { g, said: null };
  const gap = g.last ? f.t - g.last.t : Infinity, weak = (f.acc ?? 99) > CALL.acc;
  const next: Going = { ...g, last: weak ? g.last : f };
  if (g.call && f.t - g.call.at > 40_000) next.call = null;
  if (weak) return { g: next, said: null };
  // the way they are going comes from where they have been: a phone's own heading is poor when slow
  if (!g.anchor || gap > 60_000) { next.anchor = f.p; next.heading = null; return { g: next, said: null }; }
  if (haversine(g.anchor, f.p) >= Math.max(12, Math.min(25, f.acc ?? 0))) { next.heading = bearing(g.anchor, f.p); next.anchor = f.p; }
  if (next.heading == null || !net) return { g: next, said: null };
  // new road, as it is driven (counted properly when the trip is saved). Walks don't colour roads.
  if (!o.walk && g.last) {
    const d = haversine(g.last.p, f.p), n = d > 400 ? 0 : Math.max(1, Math.ceil(d / 20));
    for (let i = 1; i <= n; i++) {
      const r = onRoad(net, lerp(g.last.p, f.p, i / n), next.heading, false);
      if (!r) continue;
      const p = net.pieces[r.piece];
      if (next.counted.has(p.id)) continue;
      next.counted.add(p.id); if (!explored.has(p.id)) next.newM += p.len;
    }
  }
  const at = onRoad(net, f.p, next.heading, o.walk);
  if (!at) return { g: next, said: null };
  const j = junctionAhead(net, at, explored, o);
  if (next.call && j?.node !== next.call.node) next.call = null; // passed it, or went another way: either is fine
  const v = f.speed != null && f.speed >= 0 ? f.speed : d2s(g.last, f);
  if (!o.calls || !j || next.call || f.t - g.calledAt < CALL.gapMs || v < (o.walk ? 0.5 : 2) || v > CALL.fastest || FAST_ROADS.has(net.pieces[at.piece].highway)) return { g: next, said: null };
  const late = Math.max(o.walk ? 12 : CALL.leastM, v * (o.walk ? CALL.walkLate : CALL.late)), early = Math.max(late + 25, v * (o.walk ? CALL.walkEarly : CALL.early));
  if (j.away < late || j.away > early) return { g: next, said: null };
  const c = choose(j.exits, o);
  if (!c) return { g: next, said: null };
  const said: Call = { ...c, node: j.node, at: f.t };
  return { g: { ...next, call: said, calledAt: f.t }, said };
}
const d2s = (a: Spot | null, b: Spot) => (a ? haversine(a.p, b.p) / Math.max(0.5, (b.t - a.t) / 1000) : 0);

// ───────────────────────── afterwards

/** The corners in a line: about how many times they went left and right. */
export const turnsOf = (line: LonLat[]): { left: number; right: number } => straight(turnsSteps(line));
/** The same with places to stop, for a long trip. */
export function* turnsSteps(line: LonLat[]): Steps<{ left: number; right: number }> {
  const s = yield* simplifySteps(line, 18), out = { left: 0, right: 0 };
  for (let i = 1; i < s.length - 1; i++) {
    if (i % A_FEW === 0) yield;
    const turn = signed(bearing(s[i - 1], s[i]), bearing(s[i], s[i + 1]));
    if (Math.abs(turn) >= 50 && Math.abs(turn) <= 150) out[turn < 0 ? 'left' : 'right']++;
  }
  return out;
}
const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
/** The title of the picture. */
export function shapeWords(t: { left: number; right: number }): string {
  if (!t.left && !t.right) return 'Straight on, all the way.';
  return `${[t.left ? many(t.left, 'left') : '', t.right ? many(t.right, 'right') : ''].filter(Boolean).join(', ')}.`;
}
/** What may be sent on: no place, road name, date or time. */
export const shapeShare = (t: { left: number; right: number }, newRoads: number) =>
  `No plan, just left, right or straight. ${shapeWords(t)}${newRoads ? ` ${newRoads === 1 ? 'One road' : `${newRoads} roads`} I’d never been on.` : ''}`;
