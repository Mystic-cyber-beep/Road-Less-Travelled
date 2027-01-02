import { LonLat, bearing, haversine } from './geo';
import { Work, allOf } from './slices';
import { KEEP_OUT, NO_FOOT, NOT_BY_CAR, Way } from './roads';

/**
 * The road map as directions need it: junctions and the roads between them, one way or both, with the
 * turns that are banned. Kept in plain number arrays, because a long trip has hundreds of thousands of
 * roads and a phone has little room. Pure. (core/roads.ts cuts roads into 50 m pieces instead: that is for
 * what has been explored.)
 */
export interface TurnRule { from: number; via: number; to: number; /** "only this way" rather than "not this way" */ only?: boolean; /** which turn the sign shows. Needed where a road runs on through the junction, so "onto it" could be either way. Missing on rules saved before 2 Jan 2027 */ side?: 'l' | 'r' | 's' | 'u' }
/** A ban that runs through a short road rather than one point: mostly "no U-turn" across the gap in a divided road. */
export interface LongRule { from: number; through: number[]; to: number; only?: boolean }
export interface Rules { turns: TurnRule[]; /** ways that are part of a roundabout, for roads saved before that was kept */ round: number[]; long?: LongRule[]; /** points on a road no car gets past: bollards, a locked gate */ shut?: number[]; /** gates that may or may not be open */ gates?: number[] }
/** More rules onto these, each once. */
export function addRules(to: Rules, more: Rules, had: Set<string>): void {
  const once = (k: string) => !had.has(k) && !!had.add(k);
  for (const t of more.turns) if (once(`t${t.from},${t.via},${t.to},${t.only},${t.side}`)) to.turns.push(t);
  for (const i of more.round) if (once(`o${i}`)) to.round.push(i);
  for (const l of more.long ?? []) if (once(`l${l.from},${l.through},${l.to},${l.only}`)) (to.long ??= []).push(l);
  for (const k of ['shut', 'gates'] as const) for (const i of more[k] ?? []) if (once(`${k}${i}`)) (to[k] ??= []).push(i);
}
/** The rules that belong to these roads. */
export function rulesFor(all: Rules, ways: Way[]): Rules {
  const ids = new Set(ways.map((w) => w.id)), on = all.shut || all.gates ? new Set(ways.flatMap((w) => w.n)) : null, long = all.long?.filter((l) => ids.has(l.from) || l.through.some((t) => ids.has(t))), shut = all.shut?.filter((n) => on!.has(n)), gates = all.gates?.filter((n) => on!.has(n));
  return { turns: all.turns.filter((t) => ids.has(t.from)), round: all.round.filter((i) => ids.has(i)), ...(long?.length ? { long } : {}), ...(shut?.length ? { shut } : {}), ...(gates?.length ? { gates } : {}) };
}
const BLOCKS = /^(bollard|block|jersey_barrier|log|debris|chain|kissing_gate|stile|cycle_barrier|motorcycle_barrier|turnstile|full-height_turnstile|bus_trap|sump_buster|planter|wicket_gate|barrier_board)$/, GATES = /^(gate|lift_gate|swing_gate|sliding_gate|hampshire_gate)$/;
/** A barrier on the road, for a car: nothing gets past, a gate that may be shut, or nothing to worry about. Saying nothing isn't a yes at a bollard. */
function barrier(t: Record<string, string>): 'shut' | 'gates' | null {
  const car = (t.motorcar ?? t.motor_vehicle ?? t.vehicle ?? t.access)?.split(';')[0];
  if (/^(yes|permissive|designated|destination)$/.test(car ?? '') && t.locked !== 'yes') return null;
  if (BLOCKS.test(t.barrier ?? '')) return 'shut';
  return !GATES.test(t.barrier ?? '') ? null : t.locked === 'yes' || (car && NOT_BY_CAR.includes(car)) ? 'shut' : 'gates';
}
export const noRules = (): Rules => ({ turns: [], round: [] });

/** Straight from an Overpass answer. */
export function readRules(json: any): Rules {
  const out = noRules();
  for (const e of json?.elements ?? []) {
    if (e.type === 'way' && /^(roundabout|circular)$/.test(e.tags?.junction ?? (e.tags || e.nodes ? '' : 'roundabout'))) out.round.push(e.id);
    if (e.type === 'node' && e.tags?.barrier) { const b = barrier(e.tags); if (b) (out[b] ??= []).push(e.id); continue; }
    if (e.type !== 'relation') continue;
    const t = e.tags ?? {}, what: string | undefined = t['restriction:motorcar'] ?? t.restriction ?? t['restriction:conditional'];
    if (t.type !== 'restriction' || !what || /motorcar|motor_vehicle/.test(t.except ?? '')) continue;
    const of = (role: string, type: string) => (e.members ?? []).filter((m: any) => m.role === role && m.type === type).map((m: any) => m.ref as number);
    const via = of('via', 'node')[0], through = of('via', 'way'), only = what.startsWith('only') ? { only: true } : {};
    if (!/^(no|only)_/.test(what)) continue;
    if (through.length) { for (const from of of('from', 'way')) for (const to of of('to', 'way')) (out.long ??= []).push({ from, through, to, ...only }); continue; }
    if (via == null) continue;
    const side = /_left/.test(what) ? 'l' : /_right/.test(what) ? 'r' : /_straight/.test(what) ? 's' : /_u_turn/.test(what) ? 'u' : undefined;
    // banned only at some hours: kept as banned, because the app can't read the sign
    for (const from of of('from', 'way')) for (const to of of('to', 'way')) out.turns.push({ from, via, to, ...only, ...(side ? { side } : {}) });
  }
  return out;
}

const PATHS = ['footway', 'path', 'pedestrian', 'steps', 'cycleway', 'bridleway', 'corridor', 'service'];
/** Paths a person may walk: only what the map says is open to walkers. */
export function footWay(e: any): Way | null {
  const t = e.tags ?? {}, h = t.highway;
  if (!PATHS.includes(h) || !e.nodes || !e.geometry || e.nodes.length < 2 || e.nodes.length !== e.geometry.length || t.area === 'yes') return null;
  const foot = t.foot ?? t.access;
  if (foot && !['yes', 'designated', 'permissive', 'destination', 'official'].includes(foot)) return null;
  if ((h === 'cycleway' || h === 'bridleway') && !t.foot && t.segregated == null) return null;
  if (h === 'service' && t.service === 'driveway') return null;
  const w: Way = { id: e.id, n: e.nodes, c: e.geometry.map((g: any) => [Math.round(g.lon * 1e6) / 1e6, Math.round(g.lat * 1e6) / 1e6] as LonLat), h };
  if (t.name) w.nm = t.name;
  if (t.surface && !/paved|asphalt|concrete|paving|sett|metal|wood|cobble/.test(t.surface) || t.surface === 'unpaved') w.us = 1;
  return w;
}
export const isPath = (h: string) => PATHS.includes(h) && h !== 'service';

const KMH: Record<string, number> = {
  motorway: 105, trunk: 90, primary: 75, secondary: 65, tertiary: 58, unclassified: 55, residential: 40, living_street: 15,
  motorway_link: 60, trunk_link: 50, primary_link: 45, secondary_link: 40, tertiary_link: 35, track: 25, road: 40, service: 18,
};
const MAX_MS = 110 / 3.6, WALK_MS = 4.8 / 3.6;
const M_PER_DEG = (6_371_000 * Math.PI) / 180;
const LOOK = 18; // m: which way a road leaves a junction is judged over this much of it

/** What someone would like the way to be. Left out: simply the quickest sensible way. */
export interface Wish {
  /** share of a road already explored, 0 to 1: with it, roads never been on are preferred */
  been?: (way: Way, from: number, to: number) => number;
  /** 'welcome': gravel and dirt are part of the fun. 'avoid': only where there's no other way. Otherwise a little slower, as they are */
  dirt?: 'welcome' | 'avoid';
  /** how strongly the two above count, 0 to 1 */
  pull?: number;
}

export interface Leg { /** the road, as edge * 2 + (1 against the way it's drawn) */ d: number; line: LonLat[]; len: number }
export interface Found { legs: Leg[]; line: LonLat[]; distance: number; duration: number; unsealed: number; /** metres on roads never been on, when that was asked for */ fresh: number }
export interface Spot { edge: number; /** coordinate index within the way, and how far to the next one */ i: number; t: number; at: LonLat; /** metres off the road */ off: number; /** metres along the edge */ along: number }

export class WayGraph {
  readonly ways: Way[] = [];
  edges = 0;
  nodes = 0;
  private ea!: Int32Array; private eb!: Int32Array;
  private ew!: Int32Array; private ei!: Int32Array; private ej!: Int32Array;
  private el!: Float32Array; private es!: Float32Array;
  /** which way it leaves each end: worked out when a route first gets there, as most never do */
  private oa!: Float32Array; private ob!: Float32Array;
  /** 1: open along the way it's drawn, 2: open against it, 4: roundabout */
  private ef!: Uint8Array;
  private head!: Int32Array; private list!: Int32Array;
  /** junctions where main roads meet: there are usually lights, and a wait */
  private busy!: Uint8Array;
  private rules = new Map<number, TurnRule[]>();
  private shut = new Set<number>(); private gates = new Set<number>();
  /** by the road each goes through */
  private long = new Map<number, LongRule[]>();
  readonly walk: boolean;

  constructor(ways: Way[], rules: Rules = noRules(), o: { walk?: boolean } = {}, build = true) {
    this.walk = !!o.walk;
    if (build) allOf(this.build(ways, rules));
  }
  /** The same map, built in small pieces: use it once this has finished. */
  static *making(ways: Way[], rules: Rules, o: { walk?: boolean } = {}): Work<WayGraph> { const g = new WayGraph([], rules, o, false); yield* g.build(ways, rules); return g; }
  private *build(ways: Way[], rules: Rules): Work<void> {
    const walk = this.walk, uses = new Map<number, number>(), had = new Set<number>(), round = new Set(rules.round);
    let k = 0;
    for (const w of ways) {
      if (++k % 100 === 0) yield;
      if (had.has(w.id) || !usable(w, walk)) continue;
      had.add(w.id); this.ways.push(w);
      const last = w.n.length - 1;
      for (let i = 0; i <= last; i++) uses.set(w.n[i], (uses.get(w.n[i]) ?? 0) + (i === 0 || i === last ? 2 : 1));
    }
    for (const r of rules.turns) { const c = uses.get(r.via); if (c != null) uses.set(r.via, c + 2); }
    for (const n of walk ? [] : [...(rules.shut ?? []), ...(rules.gates ?? [])]) { const c = uses.get(n); if (c != null) uses.set(n, c + 2); }
    const ids = new Map<number, number>(), idOf = (n: number) => { let x = ids.get(n); if (x == null) ids.set(n, (x = ids.size)); return x; };
    let count = 0;
    for (const w of this.ways) { if (++k % 200 === 0) yield; for (let i = 1; i < w.n.length; i++) if (i === w.n.length - 1 || uses.get(w.n[i])! > 1) count++; }
    this.edges = count;
    const I = () => new Int32Array(count), F = () => new Float32Array(count);
    this.ea = I(); this.eb = I(); this.ew = I(); this.ei = I(); this.ej = I(); this.el = F(); this.es = F(); this.oa = F().fill(NaN); this.ob = F().fill(NaN); this.ef = new Uint8Array(count);
    let e = 0;
    for (let wi = 0; wi < this.ways.length; wi++) {
      const w = this.ways[wi];
      if (wi % 20 === 19) yield;
      const ring = w.rb || round.has(w.id) || (!!w.ow && /\bRoundabout$/i.test(w.nm ?? '')), ow = walk ? 0 : w.ow ?? (ring ? 1 : 0), v = speed(w, walk);
      // flat is close enough for one road (the route's own length is measured properly in lay), and far less work
      const kx = M_PER_DEG * Math.cos((((w.c[0][1] + w.c[w.c.length - 1][1]) / 2) * Math.PI) / 180);
      let from = 0;
      for (let i = 1; i < w.n.length; i++) {
        if (i !== w.n.length - 1 && uses.get(w.n[i])! <= 1) continue;
        let len = 0;
        for (let k = from + 1; k <= i; k++) { const a = w.c[k - 1], b = w.c[k], x = (b[0] - a[0]) * kx, y = (b[1] - a[1]) * M_PER_DEG; len += Math.sqrt(x * x + y * y); }
        this.ea[e] = idOf(w.n[from]); this.eb[e] = idOf(w.n[i]); this.ew[e] = wi; this.ei[e] = from; this.ej[e] = i; this.el[e] = len; this.es[e] = v;
        this.ef[e] = (ow >= 0 ? 1 : 0) | (ow <= 0 ? 2 : 0) | (ring ? 4 : 0);
        e++; from = i;
      }
    }
    yield;
    this.nodes = ids.size;
    const head = (this.head = new Int32Array(this.nodes + 1));
    for (e = 0; e < count; e++) { head[this.ea[e] + 1]++; head[this.eb[e] + 1]++; }
    for (let i = 0; i < this.nodes; i++) head[i + 1] += head[i];
    yield;
    const at = head.slice(); this.list = new Int32Array(head[this.nodes]);
    for (e = 0; e < count; e++) { this.list[at[this.ea[e]]++] = e * 2; this.list[at[this.eb[e]]++] = e * 2 + 1; }
    yield;
    const main = new Uint8Array(this.nodes); this.busy = new Uint8Array(this.nodes);
    for (e = 0; e < count; e++) { if (e % 1000 === 999) yield; const h = this.ways[this.ew[e]].h; if (RANK[h] < 2 || h.startsWith('motorway') || h.endsWith('_link') || this.ef[e] & 4) continue; for (const n of [this.ea[e], this.eb[e]]) if (++main[n] > 2) this.busy[n] = 1; }
    if (!walk) for (const r of rules.turns) { const n = ids.get(r.via); if (n == null) continue; const l = this.rules.get(n); if (l) l.push(r); else this.rules.set(n, [r]); }
    if (!walk) for (const [l, set] of [[rules.shut, this.shut], [rules.gates, this.gates]] as const) for (const r of l ?? []) { const n = ids.get(r); if (n != null) set.add(n); }
    if (!walk) for (const r of rules.long ?? []) for (const w of r.through) { const l = this.long.get(w); if (l) l.push(r); else this.long.set(w, [r]); }
  }

  way(d: number): Way { return this.ways[this.ew[d >> 1]]; }
  start(d: number): number { return d & 1 ? this.eb[d >> 1] : this.ea[d >> 1]; }
  end(d: number): number { return d & 1 ? this.ea[d >> 1] : this.eb[d >> 1]; }
  /** OpenStreetMap's own numbers for the points along a road, after the one it leaves from. */
  points(d: number): number[] { const e = d >> 1, n = this.ways[this.ew[e]].n; return d & 1 ? n.slice(this.ei[e], this.ej[e]).reverse() : n.slice(this.ei[e] + 1, this.ej[e] + 1); }
  open(d: number): boolean { return !!(this.ef[d >> 1] & (d & 1 ? 2 : 1)); }
  round(d: number): boolean { return !!(this.ef[d >> 1] & 4); }
  length(d: number): number { return this.el[d >> 1]; }
  /** the way it points as it sets off, and as it comes in */
  leaves(d: number): number {
    const e = d >> 1, at = d & 1 ? this.ob : this.oa;
    if (Number.isNaN(at[e])) { const c = this.ways[this.ew[e]].c; at[e] = d & 1 ? leaving(c, this.ej[e], this.ei[e], -1) : leaving(c, this.ei[e], this.ej[e], 1); }
    return at[e];
  }
  comes(d: number): number { return (this.leaves(d ^ 1) + 180) % 360; }
  /** Every road leaving a junction, whether or not it may be driven that way. */
  from(node: number): number[] { return Array.from(this.list.subarray(this.head[node], this.head[node + 1])); }
  /** May someone coming in on `a` go out on `b`? */
  allowed(a: number, b: number): boolean {
    if (!this.open(b) || b === (a ^ 1) || this.shut.has(this.end(a))) return false;
    const rules = this.rules.get(this.end(a));
    if (!rules) return true;
    const from = this.way(a).id, to = this.way(b).id, node = this.end(a);
    // a road that runs on through here can be left either way: then the turn on the sign says which one is meant
    const on = (id: number) => { let n = 0; for (let k = this.head[node]; k < this.head[node + 1]; k++) if (this.ways[this.ew[this.list[k] >> 1]].id === id) n++; return n > 1; };
    const meant = (r: TurnRule): boolean => {
      const by = turnBy(this.comes(a), this.leaves(b));
      if (r.from === r.to) return Math.abs(by) > 60;
      if (!r.side || !(on(from) || on(to))) return true;
      return r.side === 'l' ? by < 25 : r.side === 'r' ? by > -25 : r.side === 'u' ? Math.abs(by) > 100 : Math.abs(by) < 75;
    };
    let only = false;
    for (const r of rules) { if (r.from !== from) continue; const is = r.to === to && meant(r); if (!r.only) { if (is) return false; } else if (is) return true; else only = true; }
    return !only;
  }
  /** Is leaving `a` for `b` what a ban through a whole road forbids, having come the way `before` says (each road's road before it)? */
  private banned(a: number, b: number, before: Int32Array): boolean {
    const rules = this.long.get(this.way(a).id);
    if (!rules) return false;
    const to = this.way(b).id;
    for (const r of rules) {
      if (r.through.includes(to) || (r.only ? to === r.to : to !== r.to)) continue;
      let d = a; for (let n = 0; d >= 0 && n < 12 && r.through.includes(this.way(d).id); n++) d = before[d];
      if (d >= 0 && this.way(d).id === r.from) return true;
    }
    return false;
  }
  been(d: number, f: NonNullable<Wish['been']>): number { const e = d >> 1; return f(this.ways[this.ew[e]], this.ei[e], this.ej[e]); }
  /** The road from one end to the other, in the direction of travel. */
  line(d: number): LonLat[] { const e = d >> 1, l = this.ways[this.ew[e]].c.slice(this.ei[e], this.ej[e] + 1); return d & 1 ? l.reverse() : l; }

  /** The nearest roads to a point, nearest first, at most one spot for each. A road a little further off is worth having: the nearest may lead nowhere. */
  near(p: LonLat, max = 2000, most = 4, fast = false): Spot[] { return allOf(this.nearing(p, max, most, fast)); }
  private *nearing(p: LonLat, max = 2000, most = 4, /** the car may be on a motorway */ fast = false, /** how much further off than the nearest */ beside = 40): Work<Spot[]> {
    const kx = 111_320 * Math.cos((p[1] * Math.PI) / 180), ky = 110_574;
    let out: Spot[] = [], lim = max;
    for (let e = 0; e < this.edges; e++) {
      if (e % 500 === 499) yield;
      const w = this.ways[this.ew[e]], c = w.c;
      if (w.h === 'motorway' && !this.walk && !fast) continue; // nobody parks on one
      let best = lim, bi = -1, bt = 0, ba = 0;
      for (let i = this.ei[e]; i < this.ej[e]; i++) {
        const ax = (c[i][0] - p[0]) * kx, ay = (c[i][1] - p[1]) * ky, bx = (c[i + 1][0] - p[0]) * kx, by = (c[i + 1][1] - p[1]) * ky;
        if ((ax > best && bx > best) || (ax < -best && bx < -best) || (ay > best && by > best) || (ay < -best && by < -best)) continue;
        const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0, d = Math.hypot(ax + dx * t, ay + dy * t);
        if (d < best) { best = d; bi = i; bt = t; }
      }
      if (bi < 0) continue;
      for (let i = this.ei[e]; i < bi; i++) ba += haversine(c[i], c[i + 1]);
      const at: LonLat = [c[bi][0] + (c[bi + 1][0] - c[bi][0]) * bt, c[bi][1] + (c[bi + 1][1] - c[bi][1]) * bt];
      out.push({ edge: e, i: bi, t: bt, at, off: best, along: ba + haversine(c[bi], at) });
      out.sort((a, b) => a.off - b.off);
      out = out.filter((s) => s.off <= out[0].off + beside).slice(0, most);
      lim = Math.min(max, out[0].off + beside);
    }
    return out;
  }

  /** `pull` and wishes only choose between ways: time and distance given back are the real estimates. */
  find(from: LonLat, to: LonLat, o: { heading?: number | null; wish?: Wish } = {}): Found | null { return allOf(this.finding(from, to, o)); }
  *finding(from: LonLat, to: LonLat, o: { heading?: number | null; wish?: Wish } = {}): Work<Found | null> {
    const moving = !this.walk && o.heading != null && o.heading >= 0;
    let S = yield* this.nearing(from, 2000, 8, moving), E = this.kerbs(yield* this.nearing(to, 2000, 8));
    if (!moving) S = this.kerbs(S);
    if (!S.length || !E.length) return null;
    const first = yield* this.between(S, E, from, to, o);
    if (first) return first;
    // the roads closest to the place may lead nowhere a car can come from: then the next ones out
    // (never from another road than the one the car is on)
    if (!moving && S[0].off > 15) S = yield* this.nearing(from, Math.min(2000, S[0].off + 400), 40, false, 400);
    E = yield* this.nearing(to, Math.min(2000, E[0].off + 400), 40, false, 400);
    return (yield* this.between(S, E, from, to, o)) ?? (moving ? yield* this.between(S, E, from, to, o, true) : null);
  }
  /** Where a car may be standing: not in the gap of a median or on a slip road on the far side of a big road from the place. Those would take the places of real kerbs, and be charged for turning out of the gap. */
  private kerbs(l: Spot[]): Spot[] {
    const link = (s: Spot) => this.ways[this.ew[s.edge]].h.endsWith('_link'), big = l.find((s) => { const w = this.ways[this.ew[s.edge]]; return !!w.ow && RANK[w.h] >= 3 && !link(s); });
    return (this.walk || !big ? l : l.filter((s) => !link(s) || s.off < big.off)).slice(0, 4);
  }
  /** Another side of a big divided road from the place: a walk across the traffic, which the nearer side saves. */
  private across(l: Spot[], p: LonLat): (s: Spot) => number {
    const big = l.filter((s) => { const w = this.ways[this.ew[s.edge]]; return !!w.ow && RANK[w.h] >= 3 && !w.h.endsWith('_link'); });
    return (s) => (!this.walk && big.some((b) => b.off > 1 && s.off > b.off + 5 && Math.abs(turnBy(bearing(p, b.at), bearing(p, s.at))) < 60) ? 90 : 0);
  }
  /** `stuck`: nothing ahead leads there, so even a big road may be turned round on, if it goes both ways. */
  private *between(S: Spot[], E: Spot[], from: LonLat, to: LonLat, o: { heading?: number | null; wish?: Wish }, stuck = false): Work<Found | null> {
    const n = this.edges * 2, g = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), done = new Uint8Array(n), heap = new Heap();
    const w = o.wish ?? {}, pull = w.pull ?? 1, low = (w.been ? 1 - 0.6 * pull : 1) * (w.dirt === 'welcome' ? 1 - 0.75 * pull : 1) * (this.walk ? 0.85 : 1);
    const goalLat = to[1], goalLon = to[0], kx = 111_320 * Math.cos((goalLat * Math.PI) / 180) * 0.995, vmax = this.walk ? WALK_MS : MAX_MS;
    const ahead = (d: number) => { const e = d >> 1, c = this.ways[this.ew[e]].c[d & 1 ? this.ei[e] : this.ej[e]]; return (Math.hypot((c[0] - goalLon) * kx, (c[1] - goalLat) * 110_500) / vmax) * low * 0.98; };
    const cost = (d: number) => this.seconds(d) * this.taste(d, w, pull);
    // getting to and from the road itself counts, a little more than walking pace would
    const over = new Map<Spot, number>(), driving = o.heading != null && o.heading >= 0;
    for (const [l, p] of driving ? [[E, to] as const] : [[S, from] as const, [E, to] as const]) { const f = this.across(l, p); for (const s of l) over.set(s, f(s)); }
    const far = (s: Spot) => s.off / 1.2 + (over.get(s) ?? 0);
    const ends = new Map<number, Spot[]>();
    for (const s of E) { const l = ends.get(s.edge); if (l) l.push(s); else ends.set(s.edge, [s]); }
    let best = Infinity, last: { d: number; s: Spot; from: number; direct?: Spot } | null = null;
    // the way the car is going: never the other side of a divided road, and turning round is for a quiet street with no better way
    const facing = (d: number, s: Spot): number => {
      if (!driving || this.walk) return 0;
      const w = this.way(d), c = w.c, b = bearing(c[s.i], c[s.i + 1]), by = Math.abs(turnBy(o.heading!, d & 1 ? b + 180 : b));
      if (by <= 50) return 0;
      if (by <= 110) return 25; // more likely the road being crossed than the one being driven
      if (!this.open(d ^ 1) || (RANK[w.h] >= 4 && !stuck)) return Infinity;
      return w.ms && w.ms > 60 ? 900 : 300;
    };
    const on = driving ? Math.min(...S.map((s) => (facing(s.edge * 2, s) === 0 || facing(s.edge * 2 + 1, s) === 0 ? s.off : Infinity)), S[0].off + 15) : 0;
    const starts = new Map<number, Spot>();
    for (const s of S) for (const d of [s.edge * 2, s.edge * 2 + 1]) {
      if (!this.open(d)) continue;
      const len = this.el[s.edge] || 1, left = (d & 1 ? s.along : len - s.along) / len, begin = far(s) + facing(d, s) + (stuck || !driving || s.off - on < 10 ? 0 : s.off - on < 20 ? 60 : Infinity); // a moving car is on the road it's on, not the handy one behind the houses, or the ramp it has just missed
      if (begin === Infinity) continue;
      for (const t of ends.get(s.edge) ?? []) { // both on the same road
        const gone = d & 1 ? s.along - t.along : t.along - s.along;
        if (gone >= 0) { const c = begin + (cost(d) * gone) / len + far(t); if (c < best) { best = c; last = { d, s: t, from: -1, direct: s }; } }
      }
      const c = begin + cost(d) * left;
      if (c < g[d]) { g[d] = c; starts.set(d, s); heap.push(c + ahead(d), d); }
    }
    let n0 = 0;
    while (heap.size) {
      if (++n0 % 100 === 0) yield;
      const f = heap.top, d = heap.pop();
      if (f >= best) break;
      if (done[d]) continue;
      done[d] = 1;
      const node = this.end(d), gd = g[d];
      for (let k = this.head[node]; k < this.head[node + 1]; k++) {
        const b = this.list[k];
        if (!this.allowed(d, b)) continue;
        if (this.long.size && this.banned(d, b, prev)) continue;
        const turn = gd + this.turning(d, b) + this.doubling(d, b, prev, starts);
        for (const t of ends.get(b >> 1) ?? []) { const len = this.el[b >> 1] || 1, c = turn + (cost(b) * (b & 1 ? len - t.along : t.along)) / len + far(t); if (c < best) { best = c; last = { d: b, s: t, from: d }; } }
        if (done[b]) continue;
        const c = turn + cost(b);
        if (c < g[b]) { g[b] = c; prev[b] = d; heap.push(c + ahead(b), b); }
      }
    }
    if (!last) return null;
    const chain: number[] = [last.d];
    for (let d = last.from; d >= 0; d = prev[d]) chain.push(d);
    chain.reverse();
    return this.lay(chain, last.direct ?? starts.get(chain[0])!, last.s, w);
  }

  private lay(chain: number[], s: Spot, t: Spot, w: Wish): Found {
    const legs: Leg[] = [], line: LonLat[] = [];
    let distance = 0, duration = 0, unsealed = 0, fresh = 0;
    chain.forEach((d, k) => {
      let l = this.line(d);
      const e = d >> 1, first = k === 0, end = k === chain.length - 1, idx = (x: Spot) => (d & 1 ? this.ej[e] - x.i : x.i - this.ei[e] + 1); // first corner past the spot
      if (end) l = [...l.slice(0, idx(t)), t.at];
      if (first) { const cut = Math.min(l.length - 1, idx(s)); l = [s.at, ...l.slice(cut)]; }
      let len = 0;
      for (let i = 1; i < l.length; i++) len += haversine(l[i - 1], l[i]);
      const share = Math.min(1, len / (this.el[e] || 1));
      distance += len; duration += this.seconds(d) * share + (k ? this.turning(chain[k - 1], d) : 0);
      if (this.way(d).us) unsealed += len;
      if (w.been) fresh += len * (1 - w.been(this.way(d), this.ei[e], this.ej[e]));
      legs.push({ d, line: l, len });
      line.push(...(line.length ? l.slice(1) : l));
    });
    return { legs, line, distance, duration, unsealed, fresh };
  }

  seconds(d: number): number { return this.el[d >> 1] / this.es[d >> 1]; }
  private taste(d: number, w: Wish, pull: number): number {
    const e = d >> 1, way = this.ways[this.ew[e]];
    let k = 1;
    // nobody is sent down a road on purpose unless the map says it's plainly open (core/roads.ts roadCare)
    const fine = way.cr != null ? !(way.cr & KEEP_OUT) : isPath(way.h);
    if (this.walk) {
      k = isPath(way.h) ? 0.85 : way.h === 'trunk' || way.h === 'primary' ? 1.4 : 1;
      if (way.cr != null && way.cr & NO_FOOT) k *= 1.6; // no footpath on the map, and not a quiet street
    } else {
      if (way.x?.includes('d')) k *= 3; if (way.h === 'service') k *= 1.5; if (way.x?.includes('f')) k *= 2;
      if (way.us) k *= w.dirt === 'welcome' && fine ? 1 - 0.75 * pull : w.dirt === 'avoid' ? 8 : 1.25;
    }
    if (w.been && fine) k *= 1 - 0.6 * pull * (1 - w.been(way, this.ei[e], this.ej[e]));
    return k;
  }
  /** Turning back across the gap in a divided road: two square turns a few metres apart. Not allowed at lights in most of Australia without a sign, and the map doesn't say where the lights are, so it isn't chosen where main roads meet if there is any other way. */
  private doubling(a: number, b: number, prev: Int32Array, starts: Map<number, Spot>): number {
    const before = prev[a];
    if (this.walk || before < 0 || this.el[a >> 1] > 45 || this.round(a) || this.round(b) || this.round(before) || Math.abs(turnBy(this.comes(before), this.leaves(b))) < 150) return 0;
    // just after setting off there's no room to get from the kerb across to the gap: round the block instead, if that isn't far
    let d = before, run = 0; while (run < 80 && prev[d] >= 0) { run += this.el[d >> 1]; d = prev[d]; }
    const s = prev[d] < 0 ? starts.get(d) : undefined; if (s) run += d & 1 ? s.along : this.el[d >> 1] - s.along; else run = Infinity;
    return (this.busy[this.start(a)] || this.busy[this.end(a)] ? 240 : 40) + (run < 80 ? 30 : 0);
  }
  /** What a junction costs in seconds: waiting, and slowing for the turn. */
  gate(d: number): boolean { return this.gates.has(this.end(d)); }
  private turning(a: number, b: number): number {
    if (this.gates.has(this.end(a))) return 45;
    if (this.walk) return this.head[this.end(a) + 1] - this.head[this.end(a)] > 2 ? 3 : 0;
    if (this.round(a)) return 0;
    const wa = this.way(a), wb = this.way(b);
    if (this.head[this.end(a) + 1] - this.head[this.end(a)] <= 2 || wa.h === 'motorway') return 0;
    const by = Math.abs(turnBy(this.comes(a), this.leaves(b)));
    // about half a wait at a set of lights; a divided road is met twice, once each side
    // doubling back out of a slip lane is mostly forbidden, and never what a driver would do to miss the lights
    return (by > 100 && by <= 150 && wa.h.endsWith('_link') ? 30 : 0) + (by > 150 ? (this.busy[this.end(a)] ? 240 : 60) : by > 50 ? 9 : 2) + (this.busy[this.end(a)] ? (wa.ow ? 4 : 9) : 0) + (RANK[wb.h] - RANK[wa.h] > 1 ? 5 : 0);
  }
}
/** The ways out of a roundabout, up to the one taken, where every road around it is at hand: the small ones have no place in a map of main roads, but a driver counts them. */
export function countExits(nodes: number[], ways: Way[]): number {
  const out = new Set<number>(), is = new Set(nodes);
  for (const w of ways) if (!w.rb && usable(w, false)) w.n.forEach((n, i) => { if (is.has(n) && (((w.ow ?? 0) >= 0 && i < w.n.length - 1) || ((w.ow ?? 0) <= 0 && i > 0))) out.add(n); });
  return out.size;
}
const RANK: Record<string, number> = { track: 0, service: 0, living_street: 1, residential: 1, road: 1, unclassified: 1, tertiary: 2, tertiary_link: 2, secondary: 3, secondary_link: 3, primary: 4, primary_link: 4, trunk: 5, trunk_link: 5, motorway: 6, motorway_link: 6 };
export const turnBy = (from: number, to: number): number => ((((to - from) % 360) + 540) % 360) - 180;
function usable(w: Way, walk: boolean): boolean {
  if (walk) return w.h !== 'motorway' && w.h !== 'motorway_link' && !w.x?.includes('n');
  return !w.fw && !isPath(w.h) && !w.x?.includes('r') && !w.x?.includes('b');
}
function speed(w: Way, walk: boolean): number {
  if (walk) return w.h === 'steps' ? WALK_MS * 0.6 : WALK_MS;
  let v = KMH[w.h] ?? 40;
  if (w.ms) v = w.h.endsWith('_link') ? Math.min(v, w.ms) : w.ms >= 30 && !/^(track|service)$/.test(w.h) ? Math.min(w.ms * 0.92, 108) : Math.min(v, w.ms);
  // streets people live on are slower than their sign says, and are no short cut
  if (w.h === 'residential') v = Math.min(v, Math.max(40, (w.ms ?? 50) * 0.75));
  if (w.us && w.h !== 'track') v = Math.min(v, 55);
  return v / 3.6;
}
function leaving(c: LonLat[], from: number, to: number, step: 1 | -1): number {
  let d = 0, j = from;
  while (j !== to && d < LOOK) { d += haversine(c[j], c[j + step]); j += step; }
  return bearing(c[from], c[j]);
}

/** A plain binary heap of numbers with their costs. */
class Heap {
  private k: number[] = []; private v: number[] = [];
  get size() { return this.k.length; }
  get top() { return this.k[0]; }
  push(key: number, val: number) {
    const { k, v } = this; let i = k.length; k.push(key); v.push(val);
    while (i) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; }
    k[i] = key; v[i] = val;
  }
  pop(): number {
    const { k, v } = this, out = v[0], key = k.pop()!, val = v.pop()!, n = k.length;
    if (!n) return out;
    let i = 0;
    for (;;) { let c = i * 2 + 1; if (c >= n) break; if (c + 1 < n && k[c + 1] < k[c]) c++; if (k[c] >= key) break; k[i] = k[c]; v[i] = v[c]; i = c; }
    k[i] = key; v[i] = val;
    return out;
  }
}
