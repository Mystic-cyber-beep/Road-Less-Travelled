import { LonLat, bearing, bearingDiff, haversine, projectToSegment } from './geo';
import { fmtKm, fmtShort, unitsAreMiles } from './units';

/**
 * Following a route: what to do next, how far to it, and whether the car is still on it. Pure: it is given
 * a route and GPS readings and says what they mean. It never records, never asks for anything itself
 * (`wantsRoute` says when a new route is worth asking for) and never makes a route up.
 *
 * SIMULATED ONLY. Tested with made-up GPS; nobody has driven with it.
 */
export type Turn = 'start' | 'straight' | 'slight-left' | 'left' | 'sharp-left' | 'slight-right' | 'right' | 'sharp-right' | 'u-turn' | 'merge' | 'exit-left' | 'exit-right' | 'roundabout' | 'ferry' | /** a stop on the way, named as its road */ 'stop' | 'arrive';
export interface RouteStep { turn: Turn; /** metres from the start of the route */ at: number; road?: string; /** which way out of a roundabout */ exit?: number }

/**
 * Something on the road ahead, from a road authority whose data may be used in a paid app
 * (docs/NAVIGATION_FEASIBILITY.md lists them). Nothing fills this in yet. Police, breath testing, checkpoints and cameras are not kinds of notice, and are never to be
 * added or routed around.
 */
export interface RoadNotice { kind: 'congestion' | 'roadworks' | 'closure' | 'hazard'; lonlat: LonLat; text: string; source: string; /** when the source said so */ at: number }

export interface SpeedLimit { from: number; to: number; kmh: number }
export type RoadFact = 'unsealed' | 'gate' | 'toll' | 'ferry' | 'ford';

export interface Route {
  line: LonLat[];
  /** metres and seconds, as the route service estimates them */
  distance: number; duration: number;
  steps: RouteStep[];
  notices: RoadNotice[];
  /** the speed limits the map has, between two distances along the route. Stretches it doesn't have are simply missing */
  limits?: SpeedLimit[];
  /** things the map says about the roads used, worth knowing before leaving */
  about?: RoadFact[];
  /** metres of it that are gravel or dirt, and metres on roads never been on, where that's known */
  unsealed?: number; fresh?: number;
  /** places it goes by way of, and how far along the line each is */
  stops?: { at: LonLat; name?: string; along: number }[];
  /** on foot */
  walk?: boolean;
  /** what this route can't know, said before leaving */
  note?: string;
  /** whose route it is, shown with it */
  by: string; credit: string;
  at: number;
}
export interface RoutePlan { route: Route; /** where the person is really going: a checked car park or entrance when there is one */ to: LonLat; /** metres along the line at each of its points */ along: number[] }

export function planOf(route: Route, to: LonLat): RoutePlan {
  const along = [0];
  for (let i = 1; i < route.line.length; i++) along.push(along[i - 1] + haversine(route.line[i - 1], route.line[i]));
  return { route, to, along };
}
const lengthOf = (p: RoutePlan) => p.along[p.along.length - 1];

export interface NavFix { t: number; lonlat: LonLat; acc: number | null; speed: number | null; heading: number | null }
export interface NavState {
  phase: 'waiting' | 'following' | 'off' | 'arrived';
  /** metres along the route at the last reading that could be trusted */
  along: number;
  /** the last reading of any kind, and the last one good enough to use */
  fixAt: number | null; goodAt: number | null; poor: boolean;
  /** readings in a row away from the route, and since when */
  strays: number; strayAt: number | null;
  /** sure readings in a row driving away from it: how many, since when, and how far off at the last */
  leaving?: { n: number; since: number; dist: number } | null;
  /** where they were when this way was given: until they have left there, they aren't off it */
  begun?: LonLat | null;
  /** new routes asked for while off this one, and when */
  asks: number[];
  /** tries in a row that couldn't reach the service, and when to try next: these don't use up the asks */
  missed: number; retryAt: number | null;
  /** the road ended short of the place, by this many metres */
  short: number;
}
export const newNav = (asks: number[] = []): NavState => ({ phase: 'waiting', along: 0, fixAt: null, goodAt: null, poor: false, strays: 0, strayAt: null, asks, missed: 0, retryAt: null, short: 0 });

const POOR = 50;            // m: a reading less sure than this says nothing about which road it is
const OFF = 40;             // m from the line, or more when the reading is vague
/**
 * Somebody parked well off the road (a servo, a big car park) is given a way from there, and then seems to be off it whenever the
 * reading sways: a new way again and again, without having moved. So not until they are this far (m) from where it was given.
 */
const LEFT = 60, BEGAN = 150; // and only when that way does begin near them
const STRAYS = 3, STRAY_MS = 6_000; // this many readings over this long, so one bad one never says "off route"
/** A wrong turn is plain sooner: sure readings, at speed, facing another way, each further off than the last, and further than the reading may be out. */
const GONE = { n: 3, ms: 1_900, acc: 20, speed: 5, from: 10, vague: 1.2, turned: 60 };
/** Not where the route turns more than this (degrees) from `back` metres behind to `ahead` metres on: one corner is about 90, hairpins, roundabouts and back lanes more. */
const WINDING = { back: 50, ahead: 70, most: 130 };
const STILL = 0.3;          // m/s
export const THERE = 40;           // m from the place
export const STALE_MS = 10_000;

interface Near { along: number; dist: number; heading: number }
/** The nearest part of the route between two distances along it. */
function nearest(p: RoutePlan, at: LonLat, from: number, to: number, ok?: (n: Near) => boolean): Near | null {
  let best: Near | null = null;
  const { line } = p.route;
  for (let i = 1; i < line.length; i++) {
    if (p.along[i] < from) continue;
    if (p.along[i - 1] > to) break;
    if (p.along[i] - p.along[i - 1] < 0.3 && line.length > 2) continue; // the same point twice has no direction
    const r = projectToSegment(at, line[i - 1], line[i]);
    if (best && r.dist >= best.dist) continue;
    const here = { along: p.along[i - 1] + (p.along[i] - p.along[i - 1]) * r.t, dist: r.dist, heading: bearing(line[i - 1], line[i]) };
    if (!ok || ok(here)) best = here;
  }
  return best;
}

/** A road that winds: a reading a little out there looks just like a wrong turn, so only the slower rule (STRAYS) counts. Another reading or two isn't enough (__tests__/offRoute.test.ts). */
function winds(p: RoutePlan, at: number): boolean {
  const { line } = p.route;
  let turned = 0, was: number | null = null;
  for (let i = 1; i < line.length && p.along[i - 1] < at + WINDING.ahead; i++) {
    if (p.along[i] <= at - WINDING.back || p.along[i] - p.along[i - 1] < 1) continue;
    const h = bearing(line[i - 1], line[i]);
    if (was != null) turned += bearingDiff(was, h);
    was = h;
  }
  return turned > WINDING.most;
}
/** Driving away from the route: past a missed corner, or the wrong way at one. A bad reading or a bend the map draws loosely doesn't keep growing. */
function goneFrom(p: RoutePlan, s: NavState, f: NavFix, on: Near | null): NavState['leaving'] {
  if ((s.phase !== 'following' && s.phase !== 'off') || !on || on.dist < Math.max(GONE.from, f.acc! * GONE.vague) || f.acc! > GONE.acc || (f.speed ?? 0) < GONE.speed || f.heading == null || f.heading < 0) return null;
  // which way the route goes from there: just past a corner, that is round it
  const i = Math.max(1, p.along.findIndex((d) => d > Math.min(on.along + 15, lengthOf(p) - 0.01)));
  if (bearingDiff(f.heading, bearing(p.route.line[i - 1], p.route.line[i])) < GONE.turned || winds(p, on.along)) return null;
  const was = s.leaving;
  return was && on.dist > was.dist + 2 ? { n: was.n + 1, since: was.since, dist: on.dist } : { n: 1, since: f.t, dist: on.dist };
}

export function stepNav(p: RoutePlan, s: NavState, f: NavFix): NavState {
  if (s.phase === 'arrived' || (s.fixAt != null && f.t <= s.fixAt)) return s;
  const seen = { ...s, fixAt: f.t };
  if (f.acc == null || f.acc > POOR) return { ...seen, poor: true }; // keep what was known; don't guess from it
  const begun = s.begun !== undefined ? s.begun : haversine(f.lonlat, p.route.line[0]) < BEGAN ? f.lonlat : null;
  const next: NavState = { ...seen, goodAt: f.t, poor: false, begun };
  const tolerance = Math.max(OFF, f.acc * 1.5), end = lengthOf(p);
  // look close to where it was first: a route may cross or double back over itself
  const gap = s.goodAt == null ? 0 : (f.t - s.goodAt) / 1000;
  const reach = Math.max(300, gap * 40);
  const moving = (f.speed ?? 0) > 3 && f.heading != null && f.heading >= 0;
  const facing = (n: Near) => !moving || bearingDiff(f.heading!, n.heading) < 100;
  // a way that ends where it began: at the start, the end is just as near
  const round = end > 500 && haversine(p.route.line[0], p.to) < THERE, early = round && s.along < end / 2;
  const begin = s.phase === 'waiting' && round ? nearest(p, f.lonlat, 0, 300) : null;
  let on = s.phase === 'waiting' ? begin && begin.dist <= tolerance ? begin : nearest(p, f.lonlat, 0, end) : nearest(p, f.lonlat, s.along - 60, s.along + reach);
  if (!on || on.dist > tolerance || !facing(on)) {
    const ahead = nearest(p, f.lonlat, s.along, round && s.along < 300 ? end / 2 : end); // cut a corner and joined it further on
    if (ahead && ahead.dist <= tolerance && facing(ahead)) on = ahead;
    // turned around at a stop: the road back is the road in, so only which way they face tells the two apart
    const back = moving && p.route.stops?.find((x) => Math.abs(x.along - s.along) < 100), home = back ? nearest(p, f.lonlat, back.along, back.along + reach, facing) : null;
    if (home && home.dist <= tolerance && (!on || !facing(on) || on.dist > tolerance)) on = home;
  }
  const direct = haversine(f.lonlat, p.to), away = goneFrom(p, s, f, on), gone = !!away && away.n >= GONE.n && f.t - away.since >= GONE.ms;
  next.leaving = away;
  const fits = !!on && on.dist <= tolerance && facing(on) && !gone && !(s.phase === 'off' && away);
  if (fits) {
    next.along = Math.max(s.phase === 'waiting' ? 0 : s.along - 60, on!.along);
    // the phone says it stands still, and it seems to be a few metres on or back: that is the reading, and following it swung the map to and fro at a corner
    if (s.phase === 'following' && f.speed != null && f.speed < STILL && Math.abs(next.along - s.along) < Math.max(25, f.acc * 2)) next.along = s.along;
    next.strays = 0; next.strayAt = null; next.phase = 'following';
    if (s.phase === 'off') { next.missed = 0; next.retryAt = null; next.asks = s.asks.filter((t) => f.t - t < 600_000); }
    if (end - next.along < 25 && direct > THERE) return { ...next, phase: 'arrived', along: end, short: direct };
  } else if (s.phase !== 'off' && !gone && begun && haversine(f.lonlat, begun) < Math.max(LEFT, f.acc * 2)) {
    next.strays = 0; next.strayAt = null;
  } else if (s.phase !== 'waiting' || (f.speed ?? 0) > 3) { // parked off the road before setting out isn't off the route
    next.strays = s.strays + 1; next.strayAt = s.strayAt ?? f.t;
    if (s.phase !== 'off' && (gone || (next.strays >= STRAYS && f.t - next.strayAt >= STRAY_MS))) next.phase = 'off';
  }
  // near the place itself, whichever way in was taken; but not while passing it on the way somewhere further round
  if (direct <= THERE && !(early && next.along < end / 2) && (!fits || end - next.along < 200)) return { ...next, phase: 'arrived', along: end, short: 0 };
  return next;
}

/**
 * How fast they are going when the phone doesn't say, from where they have been in the last few seconds. Without it a wrong turn is
 * noticed late and the next turn is said late. Null while it can't be told: a few metres may only be the reading being out.
 */
export function trueSpeed(before: readonly NavFix[], f: NavFix): number | null {
  if (f.speed != null || f.acc == null || f.acc > 25) return f.speed;
  for (let i = before.length - 1; i >= 0 && f.t - before[i].t <= 6_000; i--) {
    const b = before[i], s = (f.t - b.t) / 1000, far = haversine(b.lonlat, f.lonlat);
    if (b.acc == null || b.acc > 25) return null;
    if (s >= 2 && far >= Math.max(15, f.acc * 1.5)) return far / s <= 70 ? far / s : null;
  }
  return null;
}
/**
 * Which way they are really going. Some phones give a direction that is old or simply wrong; where they have been in the last few
 * seconds isn't. So when they have plainly moved in a straight line another way, that is believed instead.
 */
export function trueHeading(before: readonly NavFix[], f: NavFix): number | null {
  const said = f.heading != null && f.heading >= 0 ? f.heading : null;
  if (f.acc == null || f.acc > 25) return said;
  let gone = 0, next = f;
  for (let i = before.length - 1; i >= 0 && f.t - before[i].t <= 6_000; i--) {
    const b = before[i]; if (b.acc == null || b.acc > 25) return said;
    gone += haversine(b.lonlat, next.lonlat); next = b;
    const straight = haversine(b.lonlat, f.lonlat);
    if (straight < Math.max(15, f.acc * 1.5)) continue;
    if (straight < gone * 0.95) return said; // round a corner, or back the way they came
    const way = bearing(b.lonlat, f.lonlat);
    return said == null || bearingDiff(said, way) > 60 ? way : said;
  }
  return said;
}

/** Asking costs signal, battery and maybe money: wait longer each time, and stop after six. */
export const MAX_ASKS = 6;
/** One the phone works out itself costs nobody anything: as often as they turn off, this long apart. Somebody who likes to wander turns off a lot. */
const FREE_MS = 5_000;
export function wantsRoute(s: NavState, now: number, free = false): boolean {
  if (s.phase !== 'off' || s.poor || s.goodAt == null || now - s.goodAt > STALE_MS || (!free && s.asks.length >= MAX_ASKS)) return false;
  if (s.retryAt != null) return now >= s.retryAt;
  if (free) return !s.asks.length || now - s.asks[s.asks.length - 1] >= FREE_MS;
  const last = s.asks[s.asks.length - 1];
  return last == null || now - last >= Math.min(300_000, 15_000 * 2 ** (s.asks.length - 1));
}
export const asked = (s: NavState, now: number): NavState => ({ ...s, asks: [...s.asks, now], retryAt: null });
/** No reception: that try doesn't count, and it goes on trying, less and less often, for as long as it takes. */
export const unanswered = (s: NavState, now: number): NavState => ({ ...s, asks: s.asks.slice(0, -1), missed: s.missed + 1, retryAt: now + Math.min(300_000, 15_000 * 2 ** s.missed) });
/** A new route begins afresh, but remembers how often it has asked; ten quiet minutes wipe the slate. */
export const rerouted = (s: NavState, now: number): NavState => newNav(s.asks.filter((t) => now - t < 600_000));

export interface NavView {
  phase: NavState['phase'];
  next: RouteStep | null; toNext: number | null; then: RouteStep | null;
  /** metres and seconds to go: estimates */
  left: number; leftSec: number;
  /** good, or why what's shown may be wrong */
  gps: 'good' | 'poor' | 'stale' | 'none';
  /** seconds since a reading that could be used */
  age: number | null;
  ahead: (RoadNotice & { /** metres to it */ away: number })[];
  /** what the map has as the speed limit here, in km/h. It may be wrong: the signs are what counts */
  limit: number | null;
}
/** A report nobody has renewed for this long says nothing about the road now. */
export const OLD_NOTICE = 6 * 3_600_000;
export function viewNav(p: RoutePlan, s: NavState, now: number): NavView {
  const end = lengthOf(p), left = Math.max(0, end - s.along);
  const coming = p.route.steps.filter((x) => x.turn !== 'start' && x.at > s.along + 8);
  const round = p.route.steps[0]?.turn === 'u-turn' && p.route.steps[0].at === 0 && s.along < 30; // the route sets off behind the car
  if (round) coming.unshift(p.route.steps[0]);
  const next = s.phase === 'arrived' ? null : coming[0] ?? null;
  const good = s.goodAt != null && !s.poor && now - s.goodAt <= STALE_MS;
  return {
    phase: s.phase, next, toNext: next ? Math.max(0, next.at - s.along) : null,
    then: next && coming[1] && coming[1].at - next.at < 200 ? coming[1] : null,
    left, leftSec: end ? (p.route.duration * left) / end : 0,
    gps: s.fixAt == null ? 'none' : s.goodAt == null || now - s.goodAt > STALE_MS ? (s.poor && now - s.fixAt <= STALE_MS ? 'poor' : 'stale') : 'good',
    age: s.goodAt == null ? null : Math.max(0, Math.round((now - s.goodAt) / 1000)),
    ahead: p.route.notices.flatMap((n) => { const at = now - n.at > OLD_NOTICE ? null : nearest(p, n.lonlat, s.along, end); return at && at.dist < 100 ? [{ ...n, away: Math.max(0, at.along - s.along) }] : []; }).sort((a, b) => a.away - b.away),
    limit: s.phase === 'following' && good ? p.route.limits?.find((l) => s.along >= l.from && s.along < l.to)?.kmh ?? null : null,
  };
}

const FACTS: Record<RoadFact, string> = { unsealed: 'Part of it is unsealed', gate: 'There’s a gate on the way', toll: 'It uses a toll road', ferry: 'It takes a ferry', ford: 'It crosses a ford, which may be under water' };
/** "Part of it is unsealed. It takes a ferry." Only what the map says, so silence isn't a promise. */
export const factWords = (r: Pick<Route, 'about'>): string | null => (r.about?.length ? `${r.about.map((f) => FACTS[f]).join('. ')}, says the map.` : null);
/** "80 km/h", or the same in miles where the signs are. */
export const limitWords = (kmh: number): string => (unitsAreMiles() ? `${Math.round(kmh / 1.609344 / 5) * 5} mph` : `${kmh} km/h`);
/** "Roadworks in 2.1 km: one lane closed (Traffic SA, 40 min ago)". */
export function noticeWords(n: NavView['ahead'][number], now: number): string {
  const min = Math.max(0, Math.round((now - n.at) / 60_000));
  return `${{ congestion: 'Slow traffic', roadworks: 'Roadworks', closure: 'Road closed', hazard: 'Hazard' }[n.kind]} ${n.away < 100 ? 'here' : `in ${awayWords(n.away)}`}: ${n.text} (${n.source}, ${min < 60 ? `${min} min` : `${Math.round(min / 60)} h`} ago)`;
}

const DO: Record<Turn, string> = {
  start: 'Head off', straight: 'Continue', 'slight-left': 'Keep left', left: 'Turn left', 'sharp-left': 'Turn sharp left',
  'slight-right': 'Keep right', right: 'Turn right', 'sharp-right': 'Turn sharp right', 'u-turn': 'Turn around when it’s safe and allowed',
  merge: 'Merge', 'exit-left': 'Take the exit on the left', 'exit-right': 'Take the exit on the right', roundabout: 'Enter the roundabout', ferry: 'Take the ferry', stop: 'Your stop', arrive: 'Arrive',
};
export function turnWords(s: RouteStep): string {
  if (s.turn === 'roundabout' && s.exit) return `At the roundabout, take exit ${s.exit}${s.road ? ` onto ${s.road}` : ''}`;
  if (s.turn === 'roundabout' && s.road) return `At the roundabout, take the exit onto ${s.road}`;
  if (s.turn === 'stop') return s.road ? `${DO.stop}: ${s.road}` : DO.stop;
  return `${DO[s.turn]}${s.road && s.turn !== 'arrive' && s.turn !== 'u-turn' ? ` ${s.turn === 'straight' || s.turn === 'start' ? 'on' : 'onto'} ${s.road}` : ''}`;
}
/** "300 m", "1.4 km": rounded so the number doesn't flicker, and never closer than GPS can tell. */
export function awayWords(m: number): string {
  if (m < 30) return 'Now';
  if (m >= (unitsAreMiles() ? 320 : 950)) return fmtKm(m);
  return fmtShort(Math.max(30, Math.round(m / (m < 200 ? 10 : 50)) * (m < 200 ? 10 : 50)));
}
