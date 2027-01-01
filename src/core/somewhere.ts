import { circle } from './comeGetMe';
import { LonLat, haversine } from './geo';
import { ALLOWANCE_PER_STOP, BUDGET_STEPS, Outing, OutingCandidate, OutingPrefs, OutingStop, arrivalOf, bestOrder, budgetShapeAt, cautionsFor, legEstimate, recompute, sameStop, scenicMin, stayFor, whyGo } from './outings';
import { Steps } from './bySteps';
import { placeLabel } from './places';

/**
 * "Somewhere to go": what fits the time, from where they start to where they finish, inside the area they drew. Nothing here
 * knows where the places come from. Getting there, the road or the place itself, and the way on to the finish all count.
 */
export interface Area { center: LonLat; km: number }
export interface Ask { minutes: number; start: LonLat; finish: LonLat; area: Area | null }
/** How far out from the pin, in steps of the bar. */
export const KM_STEPS = [2, 5, 10, 15, 20, 25, 30, 40, 50, 75, 100, 150];
export const FIRST_KM = 20;

export interface Candidate {
  place: OutingCandidate;
  /** everywhere on it that has to be inside the area: the whole road, or the place and where the drive to it ends */
  on: LonLat[];
  /** how many of the things they asked for it is */ hits: number;
  /** better to worse, from 0: a good photo, checked, new to them */ rank: number;
}
export const onIt = (p: OutingCandidate, line?: LonLat[] | null): LonLat[] => [p.lonlat, ...(p.route ? [...p.route.via, p.route.to] : [arrivalOf(p)]), ...(line ?? [])];
/** From the pin to the furthest bit of it, in km. */
export const kmOut = (c: Pick<Candidate, 'on'>, center: LonLat) => c.on.reduce((m, p) => Math.max(m, haversine(center, p)), 0) / 1000;
export const inArea = (c: Pick<Candidate, 'on'>, area: Area | null) => !area || kmOut(c, area.center) <= area.km;

const PREFS: OutingPrefs = { interests: [], effort: 'moderate', stepFree: false, sealedOnly: false, newRoads: false };
const stopOf = (p: OutingCandidate, main: boolean, minutes: number): OutingStop => ({ place: p, visitMin: stayFor(p, PREFS, main, minutes), legKm: 0, legMin: 0, why: whyGo(p, PREFS), cautions: cautionsFor(p, PREFS), main });
/** The whole of it, in minutes: there, along the road or a look around, and on to the finish. */
export const minutesFor = (p: OutingCandidate, { start, finish, minutes }: Pick<Ask, 'start' | 'finish' | 'minutes'>) => recompute(start, [stopOf(p, true, minutes)], finish).totalMin;
/** No road is shorter than this, so what is far too far is left out without working anything out. */
const quickest = (c: Candidate, { start, finish }: Ask) => { const p = c.place, r = p.route; return Math.min(...(r ? [p.lonlat, r.to] : [p.lonlat]).map((a) => legEstimate(start, a).min)) + (r ? scenicMin(r.km) : 0) + Math.min(...(r ? [p.lonlat, r.to] : [p.lonlat]).map((a) => legEstimate(a, finish).min)) + ALLOWANCE_PER_STOP; };

export interface Fitting extends Candidate { totalMin: number; /** to where it starts */ thereMin: number }
export interface Nearest { name: string; minutes: number; /** how far out, when there is an area */ km: number | null; /** which of the two has to change */ longer: boolean; wider: boolean }

/**
 * Everything that fits, best first. `drives`: a dirt road was asked for, so roads come before places on every page of six. Otherwise what answers
 * more of what was asked, then the better ones that make good use of the time, and never three of a kind in a row.
 */
export function* thatFit(all: Candidate[], ask: Ask, drives: boolean): Steps<Fitting[]> {
  const fits: (Fitting & { score: number })[] = [];
  for (const c of all) {
    yield;
    if (!inArea(c, ask.area) || quickest(c, ask) > ask.minutes) continue;
    const r = recompute(ask.start, [stopOf(c.place, true, ask.minutes)], ask.finish);
    if (r.totalMin > ask.minutes) continue;
    const good = Math.min(ask.minutes, 420) * 0.66, used = Math.abs(r.totalMin - good) / Math.max(60, good);
    fits.push({ ...c, totalMin: r.totalMin, thereMin: r.stops[0].legMin, score: c.rank + (c.place.route ? used / 2 : used) /* which road it is matters more than the minutes */ - c.hits * 1.5 });
  }
  const sorted = fits.sort((a, b) => a.score - b.score || a.totalMin - b.totalMin), roads = (x: Fitting) => !!x.place.route;
  if (!drives) return mixed(sorted);
  // a page of them at a time (six): roads first, and room for the other things they asked for
  const first = yield* spreadOut(sorted.filter(roads)), then = mixed(sorted.filter((x) => !roads(x))), out: Fitting[] = [];
  while (first.length && then.length) out.push(...first.splice(0, 4), ...then.splice(0, 2));
  return [...out, ...first, ...then];
}
/** Roads side by side are one idea: the next is the best that isn't next door to those before it. */
export function* spreadOut(list: Fitting[]): Steps<Fitting[]> {
  const left = list.slice(0, 80).map((x, i) => ({ x, i, mid: x.on[x.on.length >> 1], near: Infinity })), out: Fitting[] = [];
  while (left.length) {
    yield;
    const cost = (c: (typeof left)[number]) => c.i * 0.12 + Math.max(0, 1 - c.near / 12_000) * 1.2;
    const k = left.reduce((b, c, i) => (cost(c) < cost(left[b]) ? i : b), 0), [got] = left.splice(k, 1);
    out.push(got.x);
    for (const c of left) c.near = Math.min(c.near, haversine(c.mid, got.mid));
  }
  return [...out, ...list.slice(80)];
}
/** A road to look forward to, from 0 (best): long, with plenty of bends, and new to them. */
export function roadRank(line: LonLat[], km: number, newPct: number | null): number {
  const pts = line.filter((p, i) => !i || haversine(line[i - 1], p) > 5), to = (a: LonLat, b: LonLat) => Math.atan2(b[1] - a[1], (b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180));
  let turned = 0;
  for (let i = 2; i < pts.length; i++) { const d = Math.abs(to(pts[i - 1], pts[i]) - to(pts[i - 2], pts[i - 1])); turned += (Math.min(d, 2 * Math.PI - d) * 180) / Math.PI; }
  return 0.6 * (1 - Math.min(1, km / 12)) + 0.5 * (1 - Math.min(1, turned / Math.max(1, km) / 200)) + (newPct == null ? 0 : (1 - newPct / 100) * 0.5);
}
/** How far one look for dirt roads goes, in km. */
export const LOOK_KM = 25;
/**
 * Where to look for dirt roads with no area chosen: what the time reaches is far more than one look can cover. Close by, round the
 * start. Else up to three places well out from it, where there is most to see (`spots`); with another finish, along the way there.
 */
export function looksFor(a: Ask, reach: Area, spots: LonLat[]): Area[] {
  const far = haversine(a.start, a.finish) / 1000;
  if (far > 15) { const n = Math.min(3, Math.max(1, Math.round(far / 35))), km = Math.min(LOOK_KM, reach.km); return Array.from({ length: n }, (_, i) => { const f = (i + 1) / (n + 1); return { center: [a.start[0] + (a.finish[0] - a.start[0]) * f, a.start[1] + (a.finish[1] - a.start[1]) * f] as LonLat, km }; }); }
  if (reach.km <= LOOK_KM * 1.4) return [reach];
  const ring = circle(a.start, reach.km * 550, 8).slice(0, 8).map((center) => ({ center, n: spots.filter((p) => haversine(p, center) < LOOK_KM * 1000).length })).filter((x) => x.n).sort((x, y) => y.n - x.n), out: Area[] = [];
  for (const { center } of ring) if (out.length < 3 && out.every((o) => haversine(o.center, center) > LOOK_KM * 1200)) out.push({ center, km: LOOK_KM });
  return out.length ? out : [{ center: a.start, km: LOOK_KM }];
}
/** Two of a kind, then the others have a turn. */
function mixed<T extends Candidate>(list: T[]): T[] {
  const out: T[] = [];
  for (let left = list; left.length;) { const n = new Map<string, number>(), round = left.filter((x) => { const k = x.place.kind, i = (n.get(k) ?? 0) + 1; n.set(k, i); return i <= 2; }); out.push(...round); left = left.filter((x) => !round.includes(x)); }
  return out;
}

/** When nothing fits: the one that needs the least more time and the least more room, and how much. */
export function* nearestMiss(all: Candidate[], ask: Ask): Steps<Nearest | null> {
  let best: Nearest | null = null, least = Infinity;
  for (const c of all) {
    yield;
    const out = ask.area ? kmOut(c, ask.area.center) : 0, km = ask.area ? [ask.area.km, ...KM_STEPS].filter((k) => k >= ask.area!.km && k >= out).sort((a, b) => a - b)[0] : null;
    if (ask.area && km === undefined) continue;
    // a longer day is a longer look too, so each step is tried as it would be
    const from = quickest(c, ask), minutes = [ask.minutes, ...BUDGET_STEPS].filter((m) => m >= ask.minutes && m >= from).sort((a, b) => a - b).find((m) => minutesFor(c.place, { ...ask, minutes: m }) <= m);
    if (!minutes) continue;
    const cost = (minutes - ask.minutes) / ask.minutes + (ask.area ? (km! - ask.area.km) / ask.area.km : 0);
    if (cost < least) { least = cost; best = { name: placeLabel(c.place), minutes, km: km ?? null, longer: minutes > ask.minutes, wider: !!ask.area && km! > ask.area.km }; }
  }
  return best;
}

/**
 * The best few, each with what goes well with it on the way: a dirt road with a lookout and a beach. Every stop is inside the
 * area, and the whole of it is inside the time. Nothing that only has the one stop: that is in the list already.
 */
export function* together(fits: Fitting[], others: Candidate[], ask: Ask, most = 2): Steps<Outing[]> {
  const room = budgetShapeAt(ask.minutes, ask.start).stops, out: Outing[] = [], used = new Set<string>();
  if (!room) return out;
  for (const a of fits.slice(0, 8)) {
    if (out.length >= most) break;
    if (used.has(a.place.id)) continue;
    let stops = [stopOf(a.place, true, ask.minutes)], r = recompute(ask.start, stops, ask.finish);
    const near = others.filter((c) => inArea(c, ask.area) && !used.has(c.place.id) && !c.place.route).map((c) => ({ c, m: Math.min(...a.on.map((p) => haversine(p, c.place.lonlat))) })).filter((x) => x.m > 300 && x.m < 25_000).sort((x, y) => x.m / 12_000 + x.c.rank - x.c.hits - (y.m / 12_000 + y.c.rank - y.c.hits));
    yield;
    for (const { c } of near.slice(0, 25)) {
      if (stops.length > room) break;
      if (stops.some((s) => s.place.kind === c.place.kind || sameStop(s.place, c.place))) continue;
      const order = bestOrder(ask.start, [...stops, stopOf(c.place, false, ask.minutes)], ask.finish), t = recompute(ask.start, order, ask.finish);
      yield;
      if (t.totalMin <= ask.minutes) { stops = t.stops; r = t; }
    }
    if (stops.length < 2) continue;
    for (const s of stops) used.add(s.place.id);
    out.push(asOuting(r, a.place, ask));
  }
  return out;
}
const oneWay = (a: Ask) => haversine(a.start, a.finish) > 50;
const asOuting = (r: ReturnType<typeof recompute>, main: OutingCandidate, ask: Ask): Outing => ({ id: `find:${r.stops.map((s) => s.place.id).join('+')}`, title: placeLabel(main), style: 'Somewhere to go', ...r, budgetMin: ask.minutes, newRoads: 'familiar' /* so it says nothing about that */, score: 0, ...(oneWay(ask) ? { directMin: legEstimate(ask.start, ask.finish).min } : {}) });
/** Just the one, as a plan from the start to the finish: how a road we have no page for is opened and driven. */
export const onItsOwn = (p: OutingCandidate, ask: Ask): Outing => asOuting(recompute(ask.start, [stopOf(p, true, ask.minutes)], ask.finish), p, ask);
