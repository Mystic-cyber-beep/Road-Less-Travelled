import { A_FEW, Steps, straight } from './bySteps';
import type { RoadBit } from './driveTurns';
import { LonLat, bearing, haversine, projectToSegment } from './geo';
import { JOIN_M, Moment, pausesSteps } from './hidden';
import { nearIndex } from './nearIndex';
import { Stood, goes, silent } from './wayDriven';

/**
 * Where somebody stopped on a drive they want to pass on. The phone doesn't always know a home for what it is (a new phone, a friend's door), so
 * on a shared drive every stop is left out until they say otherwise: five minutes or more anywhere, a turn up a dead end and out again however
 * short, off a road and back to it with any stop on the way, and any stop at all where another trip of theirs began or ended. Only for that: postcards keep their own rule (core/hidden.ts).
 */
const MIN = 60_000;
/** A little under five minutes, as positions come every few seconds and not at the moment the car stops. */
const STOP = { pause: 4.5 * MIN, stay: 200, about: [{ m: 150, all: 4.5 * MIN, visit: 2 * MIN }] };
/** As near as this to a place is at it: a phone that woke up late begins a trip some way from the door. */
export const AT_M = 300;
const JOINED_M = 400 /* of one stop where they wandered about */, GOOD_M = 60;
export interface ShareStop { /** the same on every look at the trip */ id: string; at: LonLat; spots: LonLat[]; /** spent there, in all */ ms: number; /** metres from where the trip began, as driven */ along: number; /** false: always left out */ canShow: boolean; /** off the road, and not only just: to show it is to show the way in */ deep: boolean; /** when they stood there. Never leaves the phone */ times: Stood[]; /** where the recording went quiet there and where it went on, when those aren't the same */ sides: LonLat[]; /** nothing was recorded for a while, and no longer than the drive takes: left out like a stop, and isn't one */ gap?: boolean }
type Timed = Moment & { t: number; /** the stretch of the recording it is in: another one begins after a pause */ seg?: number };
/** Where the recording broke off, and where it went on. */
export type Broken = [Timed, Timed];
/** Quiet for this much longer than the drive between the two takes, at this speed (metres a second): they stood somewhere meanwhile. Further apart than the line is ever joined it is left out either way, so there a slow road isn't called a stop. */
const QUIET = { ms: 20_000, pace: 14, far: 10 };
const spare = ([a, b]: Broken) => { const d = haversine(a.p, b.p); return b.t - a.t - (d / (d > JOIN_M ? QUIET.far : QUIET.pace)) * 1000; };

/** The way they went, a point every ten metres: each time they stood still is one point of it. `src`: which position each came from. */
interface Path { l: LonLat[]; src: number[] }
const STEP = 10;
function* pathSteps(line: LonLat[]): Steps<Path> {
  const l: LonLat[] = [], src: number[] = [];
  let over = 0, n = 0, last: LonLat | null = null;
  for (let i = 0; i < line.length; i++) {
    if (!last) { last = line[i]; l.push(last); src.push(i); continue; }
    const d = haversine(last, line[i]); if (d < 6) continue; // wobbling on the spot isn't going anywhere
    for (let s = STEP - over; s <= d; s += STEP) { if (++n % A_FEW === 0) yield; l.push([last[0] + ((line[i][0] - last[0]) * s) / d, last[1] + ((line[i][1] - last[1]) * s) / d]); src.push(i); }
    over = (over + d) % STEP; last = line[i];
  }
  return { l, src };
}
/** Off a road and back to where they left it. `from` and `to`: where they left and came back, as far as it is told (`l` of the path). */
interface Aside { tip: LonLat; at: number; from: number; to: number }
/** As far back from where they turned as a dead end is looked along: further than that it is a road they went along twice. */
const NECK = 100;
const turnOf = (a: number, b: number) => Math.abs(((b - a + 540) % 360) - 180), lineOf = (a: number, b: number) => { const d = turnOf(a, b); return Math.min(d, 180 - d); };

/** In and out again the same way, whatever lies at the end of it: the far point of each. Bends, hairpins and crossings aren't. */
export const detours = (line: LonLat[]): LonLat[] => straight((function* () { return (yield* asidesSteps(yield* pathSteps(line))).map((x) => x.tip); })());
function* asidesSteps({ l }: Path): Steps<Aside[]> {
  const LOOP = 60 /* steps: as far as a car park at the end goes round */, BACK = 5, CLOSE = 18, MOUTH = 18;
  const by = nearIndex<number>(MOUTH), out: Aside[] = [];
  // which way they were going over each forty metres: after a point, and so before the one they led to
  const ways = new Float64Array(l.length); for (let i = 0; i < l.length; i++) { if (i % A_FEW === 0) yield; ways[i] = bearing(l[i], l[Math.min(l.length - 1, i + 4)]); }
  const beside = (p: LonLat, k: number) => { for (let i = Math.max(1, k - 2); i <= Math.min(l.length - 1, k + 3); i++) if (projectToSegment(p, l[i - 1], l[i]).dist <= CLOSE) return true; return false; };
  const put = (tip: number, from: number, to: number) => {
    // the same one, seen from further out
    const same = out.find((x) => Math.abs(x.at - tip) <= 20 && from <= x.to && to >= x.from);
    if (same) { same.from = Math.min(same.from, from); same.to = Math.max(same.to, to); } else out.push({ tip: l[tip], at: tip, from, to });
  };
  for (let j = 0; j < l.length; j++) {
    if (j % 50 === 0) yield;
    if (j >= 1) by.add(l[j - 1], j - 1);
    for (const i of by.about(l[j])) {
      if (j - i > LOOP || i < 1 || j - i < 4) continue;
      const gap = haversine(l[i], l[j]); if (gap > MOUTH) continue;
      if (i >= BACK && j + BACK < l.length && gap <= CLOSE) {
        let same = true; for (let s = 1; s <= BACK && same; s++) same = beside(l[j + s], i - s);
        if (same) { let s = BACK; while (s < NECK && i - s > 0 && j + s + 1 < l.length && beside(l[j + s + 1], i - s - 1)) s++; put((i + j) >> 1, i - s, j + s); break; }
      }
      // a short way in with a turning circle at the end: off to the side of the road, and then on along the same road
      if (j + 3 >= l.length || i < 4 || lineOf(ways[i - 4], ways[j]) > 40) continue;
      // (or round so near the road that no corner is seen: back where they were, going the way they were)
      const sharp = lineOf(ways[i - 4], ways[i]) >= 35 && lineOf(ways[j], ways[j - 4]) >= 35; if (!sharp && (j - i < 6 || turnOf(ways[i - 4], ways[j]) > 40)) continue;
      let tip = i, far = 0; for (let k = i; k <= j; k++) { const d = haversine(l[i], l[k]); if (d > far) { far = d; tip = k; } }
      if (far > (sharp ? 45 : 55)) put(tip, i, j);
    }
  }
  // the very end of each: the furthest from the way up to it
  for (const x of out) {
    yield;
    const a = l[Math.max(x.from, x.at - 14)], b = l[Math.min(x.to, x.at + 14)]; let far = -1, k = x.at;
    for (let i = Math.max(x.from, x.at - 12); i <= Math.min(x.to, x.at + 12); i++) { const d = haversine(a, l[i]) + haversine(b, l[i]); if (d > far) { far = d; k = i; } }
    x.at = k; x.tip = l[k];
  }
  return out;
}

/** How far from the road a place is before it isn't at the road any more, and how far on they may come back to it. */
const OFF_M = 35, BACK_M = 450, /** the same for a way that they left the road for and came back from */ BESIDE_M = 20, WAY_ROUND = 150, /** degrees: one end of a crescent may run almost along the road */ GENTLE = 15;
/**
 * They left a road, stood at `k` of the path, and came back to the same road not far on: a crescent, or round a block. By the map's roads,
 * and where it has none (or calls the two ends by different names) by the turns: off it, and on again along the same line.
 */
function* leftRoadSteps({ l }: Path, at: number[], bits: RoadBit[]): Steps<Set<number>> {
  const out = new Set<number>(); if (!at.length) return out;
  const by = nearIndex<RoadBit>(60); let n = 0;
  for (const r of bits) { if (++n % 200 === 0) yield; for (let k = 0, m = Math.max(1, Math.ceil(haversine(r.a, r.b) / 40)); k <= m; k++) by.add([r.a[0] + ((r.b[0] - r.a[0]) * k) / m, r.a[1] + ((r.b[1] - r.a[1]) * k) / m], r); }
  const names = new Map<number, string | null>(), road = (k: number): string | null => {
    const was = names.get(k); if (was !== undefined) return was;
    let best: RoadBit | null = null, d = 25; const way = bearing(l[Math.max(0, k - 1)], l[Math.min(l.length - 1, k + 1)]);
    for (const r of by.about(l[k])) { if (lineOf(way, bearing(r.a, r.b)) > 40) continue; const x = projectToSegment(l[k], r.a, r.b).dist; if (x < d) { d = x; best = r; } }
    const name = best ? best.name ?? `#${best.way}` : null; names.set(k, name); return name;
  };
  const sharp = (k: number, m: number) => turnOf(bearing(l[Math.max(0, k - 5)], l[Math.max(0, k - 1)]), bearing(l[Math.min(l.length - 1, k + 1)], l[Math.min(l.length - 1, k + 5)])) >= m;
  for (const k of at) {
    yield;
    const lo = Math.max(1, k - WAY_ROUND), hi = Math.min(l.length - 2, k + WAY_ROUND), away = (i: number, j: number) => haversine(l[i], l[j]) <= BACK_M && projectToSegment(l[k], l[i], l[j]).dist > BESIDE_M, here = bits.length ? road(k) : null;
    if (bits.length) {
      const last = new Map<string, number>(); let run = 0;
      for (let i = k - 1; i >= lo; i--) { const r = road(i); run = r && r === road(i + 1) ? run + 1 : 0; if (r && r !== here && run >= 2 && !last.has(r)) last.set(r, i + 2); }
      run = 0;
      for (let j = k + 1; j <= hi && !out.has(k); j++) { const r = road(j); run = r && r === road(j - 1) ? run + 1 : 0; if (r && run >= 2 && last.has(r) && away(last.get(r)!, j - 2)) out.add(k); }
      if (out.has(k)) continue;
    }
    const off: number[] = [], on: number[] = []; for (let i = lo; i < k; i++) if (sharp(i, GENTLE)) off.push(i); for (let j = k + 1; j <= hi; j++) if (sharp(j, GENTLE)) on.push(j);
    for (const i of off) { if (out.has(k)) break; yield; for (const j of on) { if (!away(i, j) || !(sharp(i, 45) || sharp(j, 45))) continue; /* a bend of the road itself */ if (here && road(Math.max(0, i - 4)) === here && road(Math.min(l.length - 1, j + 4)) === here) continue; const a = bearing(l[Math.max(0, i - 6)], l[Math.max(0, i - 2)]), b = bearing(l[Math.min(l.length - 1, j + 2)], l[Math.min(l.length - 1, j + 6)]), c = haversine(l[i], l[j]) > 40 ? bearing(l[i], l[j]) : a; if (lineOf(a, b) <= 40 && lineOf(a, c) <= 45 && lineOf(b, c) <= 45) { out.add(k); break; } } }
  }
  return out;
}

/** A stop of any length where another trip began or ended: eight seconds is a door opened and shut. */
function* shortSteps(l: Timed[], ends: LonLat[]): Steps<LonLat[]> {
  const by = nearIndex<LonLat>(AT_M), out: LonLat[] = [];
  for (const p of ends) by.add(p, p);
  const near = (p: LonLat) => { for (const e of by.about(p)) if (haversine(e, p) <= AT_M) return e; return null; };
  for (const [m, ms] of [[25, 8000], [60, 20_000]]) for (let i = 0, s = 0; i < l.length; i++) {
    if (i % A_FEW === 0) yield;
    while (haversine(l[s].p, l[i].p) > m) s++;
    // nothing heard for a while between two places close together is a stop as well
    const slow = l[i].t - l[s].t >= ms || (i > 0 && l[i].t - l[i - 1].t >= 8000 && haversine(l[i - 1].p, l[i].p) < (2 * (l[i].t - l[i - 1].t)) / 1000);
    if (!slow) continue;
    const e = near(l[i].p); if (e && !out.some((p) => haversine(p, l[i].p) < 60)) out.push(l[i].p, e);
  }
  return out;
}

/** They stood at `p` for so long. `gap`: nothing was recorded between two places apart, so which of them it was can't be told. */
interface Stand { p: LonLat; from: number; to: number; ms: number; visits: { from: number; to: number }[]; /** its positions jump about */ jumps?: boolean; /** both sides of each time nothing was recorded there */ sides: { t: number; p: LonLat }[] }
/** The two sides of a silence further apart than this are each looked at, and not only the middle of them. */
const SIDES_M = 10;
/** Half the positions of one stop further out than this: they jump about, as they do indoors. */
const JUMPS_M = 12;
/** Each place they stood at for a while: by where every twenty seconds were spent, which a position that jumps doesn't change. */
function* standsSteps(l: Timed[]): Steps<Stand[]> {
  const w: { p: LonLat; a: number; b: number; i: number; j: number; goes: boolean }[] = [], middle = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1];
  for (let i = 0, j = 0; i < l.length; i = j) { yield; const k = Math.floor(l[i].t / 20_000); while (j < l.length && Math.floor(l[j].t / 20_000) === k) j++; const x = l.slice(i, j); w.push({ p: [middle(x.map((y) => y.p[0])), middle(x.map((y) => y.p[1]))], a: l[i].t, b: l[j - 1].t, i, j: j - 1, goes: goes(x) }); }
  const out: Stand[] = [], add = (p: LonLat, from: number, to: number) => {
    const same = out.find((s) => haversine(s.p, p) <= STAND.same || s.visits.some((v) => from <= v.to && to >= v.from));
    if (same) { if (same.visits.some((v) => from <= v.to && to >= v.from)) return; same.ms += to - from; same.visits.push({ from, to }); } else out.push({ p, from, to, ms: to - from, visits: [{ from, to }], sides: [] });
  };
  for (let i = 0, j = 0; i < w.length; i = j) {
    yield;
    // the middle follows the first minute, so a slow walk away isn't the same place any more
    let p = w[i].p, n = 1; j = i + 1;
    if (w[i].goes) continue;
    while (j < w.length && !w[j].goes && haversine(p, w[j].p) <= 30) { if (n < 6) { p = [(p[0] * n + w[j].p[0]) / (n + 1), (p[1] * n + w[j].p[1]) / (n + 1)]; n++; } j++; }
    // not the getting there and the going away in the same twenty seconds: up to the end of the road and back may be in them
    const far = (k: number) => haversine(l[k].p, p) > 30; let a = w[i].i, b = w[j - 1].j;
    const s = l[a].t + 20_000, e = l[b].t - 20_000; let c = a, d = b;
    for (let k = a + 1; k < b && l[k].t <= s; k++) if (far(k) && far(k - 1)) c = k + 1;
    for (let k = b - 1; k > a && l[k].t >= e; k--) if (far(k) && far(k + 1)) d = k - 1;
    while (c < d && far(c)) c++; while (d > c && far(d)) d--;
    // positions that jump about there are all of them there
    if (c < d && middle(l.slice(a, b + 1).map((x) => haversine(x.p, p))) <= JUMPS_M) { a = c; b = d; }
    const from = l[a].t, to = l[b].t; if (to - from >= STAND.least) add(p, from, to);
  }
  // and a short one that fell between two of those
  for (let i = 0, j = 0; i < l.length; i = Math.max(i + 1, j)) {
    if (i % A_FEW === 0) yield;
    for (j = i; j + 1 < l.length && haversine(l[i].p, l[j + 1].p) <= 20; ) j++;
    if (l[j].t - l[i].t >= STAND.least - 2000 && !goes(l.slice(i, j + 1))) add([middle(l.slice(i, j + 1).map((x) => x.p[0])), middle(l.slice(i, j + 1).map((x) => x.p[1]))], l[i].t, l[j].t); else j = i;
  }
  // and every silence: what was heard either side of it may be slow driving, and isn't what they did meanwhile
  for (let i = 1; i < l.length; i++) {
    if (i % A_FEW === 0) yield; const a = l[i - 1], b = l[i];
    if (!silent(a, b)) continue;
    add([(a.p[0] + b.p[0]) / 2, (a.p[1] + b.p[1]) / 2], a.t, b.t);
    if (haversine(a.p, b.p) > SIDES_M) for (const s of out) if (s.visits.some((v) => a.t <= v.to && b.t >= v.from)) s.sides.push(a, b);
  }
  // positions that jumped about in between, and never went anywhere, are the same visit
  const index = (t: number) => { let a = 0, b = l.length - 1; while (a < b) { const m = (a + b) >> 1; if (l[m].t < t) a = m + 1; else b = m; } return a; };
  for (const s of out) {
    yield; s.visits.sort((a, b) => a.from - b.from); const v = [s.visits[0]], there = s.visits.flatMap((x) => l.slice(index(x.from), index(x.to) + 1)).map((y) => haversine(y.p, s.p)), jumps = there.length > 7 /* a few either side of a silence say nothing */ && middle(there) > JUMPS_M;
    for (const x of s.visits.slice(1)) { const was = v[v.length - 1], mid = l.slice(index(was.to) + 1, index(x.from)); if (jumps && mid.length < 300 && mid.every((y) => haversine(y.p, s.p) <= 90) && !goes(mid)) { s.ms += x.from - was.to; was.to = x.to; } else v.push(x); }
    s.visits = v; s.from = v[0].from; s.jumps = jumps;
  }
  return out;
}
/** Standing at all; long enough to be a place of its own beside another; the same place; and nearer than this, which of two it was can't be told. */
const STAND = { least: 20_000, ms: 90_000, same: 25, /** the same place as the end of the way in it is on */ end: 40, blur: 60 };

/**
 * Every stop on the way, in the order they came: each place they stood at by itself, however near the next one is. `ends`: where any other trip
 * began or ended; `broken`: where the line that will be sent breaks off and goes on, as far as that is known; `always`: what can never be shown (home, work, usual places, this trip's own ends, and stops of half an hour or more).
 */
export function* shareStopsSteps(l: Timed[], ends: LonLat[], always: LonLat[], bits: RoadBit[] = [], broken: Broken[] = []): Steps<{ stops: ShareStop[]; /** stood at for a moment, and the line goes past */ past: LonLat[] }> {
  const good = l.filter((x) => (x.acc ?? 0) <= GOOD_M), some = good.length > l.length / 4 ? good : l, near = (a: LonLat, b: LonLat, m: number) => haversine(a, b) <= m;
  const stays = yield* pausesSteps(l, undefined, STOP), short = yield* shortSteps(some, ends), stands = yield* standsSteps(some);
  // the way they went, where each time they stood is one point
  const when = stands.flatMap((s) => s.visits.map((v) => ({ ...v, s }))).sort((a, b) => a.from - b.from), line: LonLat[] = [], times: number[] = [];
  for (let i = 0, k = 0; i < some.length; i++) { if (i % A_FEW === 0) yield; while (k < when.length && when[k].to < some[i].t) k++; const v = when[k]; if (v && some[i].t >= v.from) { if (line[line.length - 1] !== v.s.p) { line.push(v.s.p); times.push(some[i].t); } continue; } line.push(some[i].p); times.push(some[i].t); }
  const path = yield* pathSteps(line), asides = yield* asidesSteps(path), on = (v: { from: number; to: number }, path_ = path, times_ = times) => { let a = 0, b = path_.src.length - 1; while (a < b) { const m = (a + b) >> 1; if (times_[path_.src[m]] < v.from) a = m + 1; else b = m; } while (a + 1 < path_.src.length && path_.src[a + 1] === path_.src[a]) a++; /* the steps up to it carry its number as well */ return a; };
  const places = when.map((v) => ({ s: v.s, k: on(v) })), left = yield* leftRoadSteps(path, [...new Set(places.map((x) => x.k))], bits);
  /** is it away from where they turned off: waiting there to go on isn't a stop */
  const within = (p: LonLat, k: number, x: Aside, path_ = path) => k >= x.from - 2 && k <= x.to + 2 && haversine(p, path_.l[x.from]) > OFF_M && haversine(p, path_.l[x.to]) > OFF_M;
  // the same again with each silence at either side of it: what one of them says counts
  const far = new Set<Stand>();
  if (stands.some((s) => s.sides.length)) for (const other of [false, true]) {
    const of = when.map((v) => {
      const at = v.s.sides.filter((x) => x.t >= v.from && x.t <= v.to).map((x) => x.p); if (!at.length) return v.s.p;
      const most = (from: LonLat) => at.reduce((a, b) => (haversine(b, from) > haversine(a, from) ? b : a)), one = most(v.s.p); return other ? most(one) : one;
    });
    const l: LonLat[] = [], t: number[] = []; for (let i = 0, k = 0, was = -1; i < some.length; i++) { if (i % A_FEW === 0) yield; while (k < when.length && when[k].to < some[i].t) k++; const v = when[k]; if (v && some[i].t >= v.from) { if (was !== k) { l.push(of[k]); t.push(some[i].t); was = k; } continue; } l.push(some[i].p); t.push(some[i].t); }
    const way = yield* pathSteps(l), off = yield* asidesSteps(way), ks = when.map((v) => on(v, way, t)), mine = when.map((v, i) => (v.s.sides.length ? ks[i] : -1)).filter((k) => k >= 0), gone = yield* leftRoadSteps(way, [...new Set(mine)], bits);
    for (const [i, v] of when.entries()) if (v.s.sides.length && (gone.has(ks[i]) || off.some((a) => within(of[i], ks[i], a, way)))) far.add(v.s);
  }
  type Entry = { at: LonLat; spots: LonLat[]; stand: Stand | null; unsure: boolean; deep: boolean; quiet?: number; gap?: boolean };
  const list: Entry[] = [];
  // each place they stood at, by itself: for long, off the road on a way they came back from, or where something else was found
  for (const s of stands) {
    yield;
    const mine = places.filter((x) => x.s === s);
    const deep = far.has(s) || mine.some((x) => left.has(x.k) || asides.some((a) => within(s.p, x.k, a)));
    if (s.ms >= STOP.pause || deep || (s.ms >= STAND.ms && stays.some((p) => near(p, s.p, 40))) || short.some((p) => near(p, s.p, 40))) list.push({ at: s.p, spots: [s.p, ...s.sides.map((x) => x.p)], stand: s, unsure: false, deep });
  }
  // creeping up a short way to where they then stood isn't a place beside it
  for (const e of list.slice()) { const at = e.stand!, big = at.ms < 45_000 ? list.find((x) => x !== e && x.stand!.ms > 2 * at.ms && near(x.at, e.at, 45)) : null; if (big) { big.spots.push(e.at); big.deep ||= e.deep; list.splice(list.indexOf(e), 1); } }
  // each place they turned round at. Where they also stood is one place with it only when that was on the same way in and out
  const stood = list.slice(), seen: Entry[] = [];
  for (const a of asides) {
    yield;
    const e = stood.filter((x) => { const far = x.stand!.jumps ? 30 : 2; return near(x.at, a.tip, x.stand!.jumps ? STAND.blur : STAND.end) && places.some((y) => y.s === x.stand && y.k >= a.from - far && y.k <= a.to + far); }).sort((x, y) => haversine(x.at, a.tip) - haversine(y.at, a.tip))[0] ?? seen.find((x) => near(x.at, a.tip, STAND.same));
    if (e) { e.spots.push(a.tip); e.deep = true; } else { const x = { at: a.tip, spots: [a.tip], stand: null, unsure: false, deep: true }; list.push(x); seen.push(x); }
  }
  // two ends of one way in and out are never in doubt
  const oneWay = (a: LonLat, b: LonLat) => asides.some((x) => [a, b].some((p) => near(p, x.tip, 1)) && [a, b].some((p) => places.some((y) => y.s.p === p && y.k >= x.from && y.k <= x.to)));
  for (const p of short) { const e = list.find((x) => near(x.at, p, STAND.blur)); if (e) e.spots.push(p); else list.push({ at: p, spots: [p], stand: null, unsure: true, deep: false }); }
  const nearest = (a: Entry, b: Entry) => Math.min(...[a, b].map((e) => [e.at, ...(e.stand?.sides.map((x) => x.p) ?? [])]).reduce<number[]>((_, l, i, two) => (i ? two[0].flatMap((p) => l.map((q) => haversine(p, q))) : _), []));
  for (const a of list) for (const b of list) if (a !== b && nearest(a, b) <= (a.stand && b.stand || !oneWay(a.at, b.at) ? STAND.blur : STAND.end)) a.unsure = true;
  // what is left is at a stop already listed; or they stood there, and it is one of its own; or nobody stood there and it is only the last of the way to one; or they wandered about, and it is a stop of its own with what is round it
  // where the recording broke off or said nothing, and they were somewhere else when it went on: where they stood may be at either side, or between them
  const breaks = broken.slice();
  for (let i = 1; i < some.length; i++) { if (i % A_FEW === 0) yield; const a = some[i - 1], b = some[i]; if (!near(a.p, b.p, STAND.blur) && (a.seg !== b.seg || spare([a, b]) >= QUIET.ms)) breaks.push([a, b]); }
  const stoodBy = (x: Broken) => x[0].seg !== x[1].seg || spare(x) >= QUIET.ms, quiet = breaks.filter(stoodBy);
  const rest: LonLat[][] = [], own = list.length;
  for (const p of stays) {
    yield;
    if (quiet.some((x) => x.some((y) => near(y.p, p, STAND.blur)))) continue; // listed below, both sides as one
    const by = list.slice(0, own).map((e) => ({ e, d: haversine(e.at, p) })).sort((a, b) => a.d - b.d)[0];
    const s = by && by.d > STAND.blur ? stands.filter((x) => near(x.p, p, STAND.blur)).sort((x, y) => haversine(x.p, p) - haversine(y.p, p))[0] : null;
    if (s) { const e = list.slice(own).find((x) => x.stand === s); if (e) e.spots.push(p); else list.push({ at: s.p, spots: [s.p, p, ...s.sides.map((x) => x.p)], stand: s, unsure: list.some((x) => near(x.at, s.p, STAND.blur)), deep: false }); continue; }
    if (by && by.d < JOINED_M) { by.e.spots.push(p); continue; }
    const with_ = rest.filter((g) => g.some((q) => near(p, q, JOINED_M)));
    if (!with_.length) { rest.push([p]); continue; }
    with_[0].push(p); for (const g of with_.slice(1)) { with_[0].push(...g); rest.splice(rest.indexOf(g), 1); }
  }
  for (const g of rest) list.push({ at: g[0], spots: g, stand: null, deep: true, unsure: g.some((p) => !near(p, g[0], STAND.blur * 2)) });
  for (const x of [...quiet, ...breaks.filter((y) => !stoodBy(y))]) {
    yield;
    const ms = Math.max(0, spare(x)), at = x.map((y) => list.map((e) => ({ e, d: Math.min(haversine(e.at, y.p), ...(e.stand || e.quiet != null /* where the last one went on again is where this one may begin: two stops */ ? [] : e.spots.map((q) => haversine(q, y.p)))) })).filter((z) => z.d <= STAND.blur).sort((a, b) => a.d - b.d)[0]?.e), one = at[0] ?? (at[1]?.stand ? undefined : at[1]);
    if (!one) { list.push({ at: x[0].p, spots: [x[0].p, x[1].p], stand: null, unsure: true, deep: true, quiet: ms, gap: !stoodBy(x) }); if (at[1]) at[1].unsure = true; /* they stood there as well */ continue; }
    if (!at[0] && !one.stand) { one.spots.push(one.at); one.at = x[0].p; } // most likely where they paused it
    x.forEach((y, i) => { const e = at[i] ?? one; e.spots.push(y.p); e.unsure = true; }); one.quiet = Math.max(one.quiet ?? 0, ms);
  }
  // the phone said nothing for a long while, and then was somewhere else: either side of it may be the place
  for (let i = 1; i < some.length; i++) { if (i % A_FEW === 0) yield; const a = some[i - 1], b = some[i]; if (b.t - a.t >= STOP.pause && !near(a.p, b.p, STAND.blur)) for (const e of list) if (near(e.at, a.p, JOINED_M) || near(e.at, b.p, JOINED_M)) e.unsure = true; }
  const by = nearIndex<LonLat>(AT_M); for (const p of [...ends, ...always]) by.add(p, p);
  const gone = [0]; for (let i = 1; i < some.length; i++) { if (i % A_FEW === 0) yield; gone.push(gone[i - 1] + haversine(some[i - 1].p, some[i].p)); }
  const out: (ShareStop & { first: number })[] = [];
  for (const e of list) {
    let first = e.stand?.from ?? Infinity, along = 0, ms = e.stand?.ms ?? 0;
    for (let i = 0; i < some.length; i++) {
      if (i % A_FEW === 0) yield;
      if (e.stand ? some[i].t < first : !near(some[i].p, e.at, 60)) continue;
      if (e.stand) { along = gone[i]; break; }
      if (first === Infinity) { first = some[i].t; along = gone[i]; } ms += i + 1 < some.length ? some[i + 1].t - some[i].t : 0;
    }
    if (e.quiet != null) ms = e.stand ? Math.max(ms, e.quiet) : e.quiet;
    const never = e.spots.some((p) => { for (const q of by.about(p)) if (near(p, q, AT_M)) return true; return false; });
    out.push({ id: `${e.at[0].toFixed(5)},${e.at[1].toFixed(5)}`, at: e.at, spots: e.spots, ms, along, canShow: !never && !e.unsure, deep: e.deep, times: e.stand?.visits.map((v) => ({ ...v, jumps: e.stand!.jumps })) ?? [], sides: e.stand?.sides.map((x) => x.p) ?? [], ...(e.gap ? { gap: true } : {}), first });
  }
  return { stops: out.sort((a, b) => a.first - b.first).map(({ first: _, ...s }) => s), past: stands.filter((s) => !list.some((e) => e.stand === s || e.spots.some((p) => near(p, s.p, STAND.blur)))).map((s) => s.p) };
}
