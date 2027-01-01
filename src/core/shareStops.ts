import { A_FEW, Steps, straight } from './bySteps';
import { LonLat, haversine, projectToSegment } from './geo';
import { Moment, pausesSteps } from './hidden';
import { nearIndex } from './nearIndex';

/**
 * Where somebody stopped on a drive they want to pass on. The phone doesn't always know a home for what it is (a new phone, a friend's door), so
 * on a shared drive every stop is left out until they say otherwise: five minutes or more anywhere, a turn up a dead end and out again however
 * short, and any stop at all where another trip of theirs began or ended. Only for that: postcards keep their own rule (core/hidden.ts).
 */
const MIN = 60_000;
/** A little under five minutes, as positions come every few seconds and not at the moment the car stops. */
const STOP = { pause: 4.5 * MIN, stay: 200, about: [{ m: 150, all: 4.5 * MIN, visit: 2 * MIN }] };
/** As near as this to a place is at it: a phone that woke up late begins a trip some way from the door. */
export const AT_M = 300;
const JOINED_M = 400, GOOD_M = 60;
export interface ShareStop { /** the same on every look at the trip */ id: string; at: LonLat; spots: LonLat[]; /** spent there, in all */ ms: number; /** metres from where the trip began, as driven */ along: number; /** false: always left out */ canShow: boolean; /** when they stood there. Never leaves the phone */ times: { from: number; to: number }[] }
type Timed = Moment & { t: number };

/** In and out again the same way, whatever lies at the end of it: the far point of each. Bends, hairpins and crossings aren't. */
export const detours = (line: LonLat[]): LonLat[] => straight(detoursSteps(line));
export function* detoursSteps(line: LonLat[]): Steps<LonLat[]> {
  const STEP = 10, LOOP = 60 /* steps: as far as a car park at the end goes round */, BACK = 5, CLOSE = 14;
  const l: LonLat[] = [];
  let over = 0, n = 0;
  for (let i = 0, last: LonLat | null = null; i < line.length; i++) {
    if (!last) { last = line[i]; l.push(last); continue; }
    const d = haversine(last, line[i]); if (d < 6) continue; // wobbling on the spot isn't going anywhere
    for (let s = STEP - over; s <= d; s += STEP) { if (++n % A_FEW === 0) yield; l.push([last[0] + ((line[i][0] - last[0]) * s) / d, last[1] + ((line[i][1] - last[1]) * s) / d]); }
    over = (over + d) % STEP; last = line[i];
  }
  const by = nearIndex<number>(CLOSE), out: LonLat[] = [];
  const beside = (p: LonLat, k: number) => { for (let i = Math.max(1, k - 2); i <= Math.min(l.length - 1, k + 3); i++) if (projectToSegment(p, l[i - 1], l[i]).dist <= CLOSE) return true; return false; };
  for (let j = 0; j < l.length; j++) {
    if (j % 50 === 0) yield;
    if (j >= 1) by.add(l[j - 1], j - 1);
    if (j + BACK >= l.length) break;
    for (const i of by.about(l[j])) {
      if (j - i > LOOP || i < BACK || haversine(l[i], l[j]) > CLOSE) continue;
      let same = true; for (let s = 1; s <= BACK && same; s++) same = beside(l[j + s], i - s);
      if (!same) continue;
      const tip = l[(i + j) >> 1]; if (!out.some((p) => haversine(p, tip) < 150)) out.push(tip);
      break;
    }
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
interface Stand { p: LonLat; from: number; to: number; ms: number; visits: { from: number; to: number }[] }
/** Each place they stood at for a while: by where every twenty seconds were spent, which a position that jumps doesn't change. */
function* standsSteps(l: Timed[]): Steps<Stand[]> {
  const w: { p: LonLat; a: number; b: number }[] = [], middle = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1];
  for (let i = 0, j = 0; i < l.length; i = j) { yield; const k = Math.floor(l[i].t / 20_000); while (j < l.length && Math.floor(l[j].t / 20_000) === k) j++; const x = l.slice(i, j); w.push({ p: [middle(x.map((y) => y.p[0])), middle(x.map((y) => y.p[1]))], a: l[i].t, b: l[j - 1].t }); }
  const out: Stand[] = [];
  for (let i = 0, j = 0; i < w.length; i = j) {
    yield;
    // the middle follows the first minute, so a slow walk away isn't the same place any more
    let p = w[i].p, n = 1; j = i + 1;
    while (j < w.length && haversine(p, w[j].p) <= 30) { if (n < 6) { p = [(p[0] * n + w[j].p[0]) / (n + 1), (p[1] * n + w[j].p[1]) / (n + 1)]; n++; } j++; }
    const from = w[i].a, to = w[j - 1].b; if (to - from < STAND.ms) continue;
    const same = out.find((s) => haversine(s.p, p) <= STAND.same);
    if (same) { same.ms += to - from; same.visits.push({ from, to }); } else out.push({ p, from, to, ms: to - from, visits: [{ from, to }] });
  }
  return out;
}
/** Long enough to be a place of its own beside another; the same place; and nearer than this, which of two it was can't be told. */
const STAND = { ms: 90_000, same: 25, blur: 60 };

/**
 * Every stop on the way, in the order they came: each place they stood at by itself, however near the next one is. `ends`: where any other trip
 * began or ended; `always`: what can never be shown (home, work, usual places, this trip's own ends, and stops of half an hour or more).
 */
export function* shareStopsSteps(l: Timed[], ends: LonLat[], always: LonLat[]): Steps<ShareStop[]> {
  const good = l.filter((x) => (x.acc ?? 0) <= GOOD_M), some = good.length > l.length / 4 ? good : l;
  const stays = yield* pausesSteps(l, undefined, STOP), tips = yield* detoursSteps(some.map((x) => x.p)), short = yield* shortSteps(some, ends), spots = [...stays, ...tips, ...short];
  const stands = yield* standsSteps(some), near = (a: LonLat, b: LonLat, m: number) => haversine(a, b) <= m;
  type Entry = { at: LonLat; spots: LonLat[]; stand: Stand | null; unsure: boolean };
  const list: Entry[] = [];
  // where something was found to hide and they stood, each by itself
  for (const s of stands) { yield; if (s.ms >= STOP.pause || spots.some((p) => near(p, s.p, 40))) list.push({ at: s.p, spots: [s.p], stand: s, unsure: false }); }
  for (const a of list) for (const b of list) if (a !== b && near(a.at, b.at, STAND.blur)) a.unsure = true;
  // what is left goes with the stop it is at; or is one by itself, with what is round it
  const rest: LonLat[][] = [], own = list.length;
  for (const p of spots) {
    yield;
    const by = list.slice(0, own).map((e) => ({ e, d: haversine(e.at, p) })).sort((a, b) => a.d - b.d)[0];
    if (by && by.d < JOINED_M) { by.e.spots.push(p); continue; }
    const with_ = rest.filter((g) => g.some((q) => near(p, q, JOINED_M)));
    if (!with_.length) { rest.push([p]); continue; }
    with_[0].push(p); for (const g of with_.slice(1)) { with_[0].push(...g); rest.splice(rest.indexOf(g), 1); }
  }
  for (const g of rest) list.push({ at: g[0], spots: g, stand: null, unsure: g.some((p) => !near(p, g[0], STAND.blur * 2)) });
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
    const never = e.spots.some((p) => { for (const q of by.about(p)) if (near(p, q, AT_M)) return true; return false; });
    out.push({ id: `${e.at[0].toFixed(5)},${e.at[1].toFixed(5)}`, at: e.at, spots: e.spots, ms, along, canShow: !never && !e.unsure, times: e.stand?.visits ?? [], first });
  }
  return out.sort((a, b) => a.first - b.first).map(({ first: _, ...s }) => s);
}
