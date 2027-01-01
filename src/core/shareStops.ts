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
export interface ShareStop { /** the same on every look at the trip */ id: string; at: LonLat; spots: LonLat[]; /** spent there, in all */ ms: number; /** metres from where the trip began, as driven */ along: number; /** false: always left out */ canShow: boolean }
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

/**
 * Every stop on the way, in the order they came. `ends`: where any other trip began or ended; `always`: what can never be shown (home, work,
 * usual places, this trip's own ends, and stops of half an hour or more).
 */
export function* shareStopsSteps(l: Timed[], ends: LonLat[], always: LonLat[]): Steps<ShareStop[]> {
  const good = l.filter((x) => (x.acc ?? 0) <= GOOD_M), some = good.length > l.length / 4 ? good : l;
  const spots = [...yield* pausesSteps(l, undefined, STOP), ...yield* detoursSteps(some.map((x) => x.p)), ...yield* shortSteps(some, ends)];
  const groups: LonLat[][] = [];
  for (const p of spots) { yield; const near = groups.filter((g) => g.some((q) => haversine(p, q) < JOINED_M)); if (!near.length) { groups.push([p]); continue; } near[0].push(p); for (const g of near.slice(1)) { near[0].push(...g); groups.splice(groups.indexOf(g), 1); } }
  const by = nearIndex<LonLat>(AT_M); for (const p of [...ends, ...always]) by.add(p, p);
  const out: (ShareStop & { first: number })[] = [];
  const gone = [0]; for (let i = 1; i < some.length; i++) { if (i % A_FEW === 0) yield; gone.push(gone[i - 1] + haversine(some[i - 1].p, some[i].p)); }
  for (const g of groups) {
    yield;
    // most of the time was spent at one of them: that is where it was
    const spent = g.slice(0, 40).map(() => 0); let first = Infinity, along = 0, ms = 0, n = 0;
    for (let i = 0; i < some.length; i++) {
      if (++n % A_FEW === 0) yield;
      const d = g.slice(0, 40).map((q) => haversine(q, some[i].p)), k = d.indexOf(Math.min(...d)); if (d[k] > 150) continue;
      const dt = i + 1 < some.length ? some[i + 1].t - some[i].t : 0; if (first === Infinity) { first = some[i].t; along = gone[i]; } spent[k] += dt; ms += dt;
    }
    const at = g[spent.indexOf(Math.max(...spent))], canShow = !g.some((p) => { for (const q of by.about(p)) if (haversine(p, q) <= AT_M) return true; return false; });
    out.push({ id: `${at[0].toFixed(5)},${at[1].toFixed(5)}`, at, spots: g, ms, along, canShow, first });
  }
  return out.sort((a, b) => a.first - b.first).map(({ first: _, ...s }) => s);
}
