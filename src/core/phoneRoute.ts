import { LonLat, bearing, bearingDiff, haversine, lerp } from './geo';
import { RouteStep, SpeedLimit, Turn } from './navigation';
import { Way } from './roads';
import { Work, allOf } from './slices';
import { Found, WayGraph, Wish, countExits, isPath, turnBy } from './wayGraph';

/**
 * Turn-by-turn directions worked out on the phone, from the road map it keeps (OpenStreetMap). Nobody is
 * asked and nobody is told. Pure. What that map doesn't have (lanes, traffic, closures) the preview says.
 */
export interface PhoneWay {
  line: LonLat[]; distance: number; duration: number; steps: RouteStep[]; limits: SpeedLimit[];
  /** metres of it that are gravel or dirt, says the map, and metres on roads never been on (when asked for) */
  unsealed: number; fresh: number;
  toll: boolean; ford: boolean; /** a gate that may be shut, says the map */ gate: boolean;
  /** each roundabout: where along the way, where on the map, and its points from going in to coming out (`exitsAgain`) */
  rings: { at: number; lonlat: LonLat; nodes: number[] }[];
}

const isLink = (w: Way) => w.h.endsWith('_link'), isFast = (w: Way) => w.h === 'motorway' || w.h === 'trunk';
export const nameOf = (w: Way): string | undefined => w.nm?.split(';')[0].trim() || (isPath(w.h) ? (w.h === 'steps' ? 'the steps' : 'the path') : undefined);
const road = (w: Way): { road?: string } => { const n = nameOf(w); return n ? { road: n } : {}; };

export interface WayWish { walk?: boolean; heading?: number | null; wish?: Wish; /** how much longer than the quickest way a wish may make it: 0.5 is half as long again */ most?: number }
export const phoneWay = (g: WayGraph, from: LonLat, to: LonLat, o: WayWish = {}): PhoneWay | null => allOf(phoneWaySlowly(g, from, to, o));
/** The same, in small pieces. */
export function* phoneWaySlowly(g: WayGraph, from: LonLat, to: LonLat, o: WayWish = {}): Work<PhoneWay | null> {
  const { heading, wish } = o, plain = yield* g.finding(from, to, { heading, wish: wish?.dirt === 'avoid' ? { dirt: 'avoid' } : undefined });
  if (!plain) return null;
  let f = plain;
  // as much of what they asked for as fits in the extra time they'd give it
  if (wish?.been || wish?.dirt === 'welcome') for (const pull of [1, 0.65, 0.35]) {
    const x = yield* g.finding(from, to, { heading, wish: { ...wish, pull } });
    if (x && x.duration <= plain.duration * (1 + (o.most ?? 0.5)) + 120) { f = x; break; }
  }
  yield;
  const w = describe(g, f);
  // facing the other way, with no better choice: that has to be said
  if (heading != null && heading >= 0 && w.line.length > 1 && bearingDiff(heading, along(w.line, 18)) > 110 && bearingDiff(heading, along(w.line, 1)) > 110) w.steps[0] = { ...w.steps[0], turn: 'u-turn' };
  return w;
}
function along(line: LonLat[], m: number): number { let i = 0, d = 0; while (i + 1 < line.length && d < m) d += haversine(line[i], line[++i]); return bearing(line[0], line[i]); }

/** What to say about going from one road onto another, or null when there's nothing to do. */
export function turnAt(g: WayGraph, a: number, b: number): Turn | null {
  const wa = g.way(a), wb = g.way(b), alt = g.from(g.end(a)).filter((d) => d !== b && d !== (a ^ 1) && g.open(d) && !(g.round(d) && !g.round(a) && !g.round(b)));
  const by = turnBy(g.comes(a), g.leaves(b)), size = Math.abs(by), side = by < 0 ? 'left' : 'right';
  if (!g.walk && isLink(wa) && isFast(wb) && size < 60) return 'merge';
  // round the end of a median, from one side of a road to its other, is turning round however wide the angle
  if (size > 165 || (!g.walk && size > 140 && wa.ow && wb.ow && !isLink(wa) && !!nameOf(wa) && nameOf(wa) === nameOf(wb))) return 'u-turn';
  // the road only bends, or changes its name; a square corner into a street of another name is worth saying, and so is
  // any square corner where another road can be seen, though it may not be driven into
  const seen = () => g.from(g.end(a)).some((d) => d !== b && d !== (a ^ 1) && !g.round(d) && Math.abs(turnBy(g.comes(a), g.leaves(d))) < 120), changes = nameOf(wa) !== nameOf(wb) && !!nameOf(wb);
  if (!alt.length) return (size >= 60 && (changes || seen())) || (size >= 45 && changes && seen()) ? (size > 130 ? `sharp-${side}` : side) : null;
  const others = alt.map((d) => turnBy(g.comes(a), g.leaves(d))).sort((x, y) => Math.abs(x) - Math.abs(y));
  if (!g.walk && isLink(wb) && isFast(wa)) return by < others[0] ? 'exit-left' : 'exit-right';
  if (size >= 60) return size > 130 ? `sharp-${side}` : side;
  // nearly straight on: only worth a word when another road could be mistaken for it
  const same = !!wa.nm && nameOf(wa) === nameOf(wb), straightest = others[0];
  if (Math.abs(straightest) < 60 && (Math.abs(straightest) < size - 5 || !same) && Math.abs(straightest - by) > 8) return size >= 40 ? side : by < straightest ? 'slight-left' : 'slight-right';
  // a fork like a T, where one street's name goes round the corner
  if (size >= 45 && others.some((x) => x * by < 0 && Math.abs(x) < 120)) return side;
  return size >= 40 && !same ? side : null;
}

export function describe(g: WayGraph, f: Found): PhoneWay {
  const { legs } = f, at: number[] = [0];
  for (const l of legs) at.push(at[at.length - 1] + l.len);
  // a start or an end right at a corner: the few steps along the other street aren't a turn to announce
  const first = legs.length > 1 && legs[0].len < 8 ? 1 : 0, end = legs.length > first + 1 && legs[legs.length - 1].len < 8 ? legs.length - 1 : legs.length;
  const rings: PhoneWay['rings'] = [];
  const steps: RouteStep[] = [{ turn: 'start', at: 0, ...road(g.way(legs[first].d)) }];
  for (let i = first + 1; i < end; i++) {
    const a = legs[i - 1].d, b = legs[i].d;
    if (!g.walk && g.round(a)) continue; // the way out was part of going in
    if (!g.walk && g.round(b)) { // count the ways out, up to the one taken
      let j = i, exit = 0;
      for (; j < legs.length && g.round(legs[j].d); j++) if (g.from(g.end(legs[j].d)).some((d) => !g.round(d) && g.open(d))) exit++;
      let k = j; // out by a slip road: say the road it leads to
      while (k + 1 < legs.length && at[k + 1] - at[j] < 1500 && !nameOf(g.way(legs[k].d)) && !g.round(legs[k + 1].d)) k++;
      if (j < legs.length) rings.push({ at: at[i], lonlat: legs[i].line[0], nodes: legs.slice(i, j).flatMap((l) => g.points(l.d)) });
      steps.push({ turn: 'roundabout', at: at[i], ...(j < legs.length ? { exit, ...road(g.way(legs[k].d)) } : {}) });
      continue;
    }
    const turn = turnAt(g, a, b);
    if (!turn) continue;
    // a slip road has no name of its own: say the road it leads to
    let k = i;
    if (!g.walk && !nameOf(g.way(b)) && isLink(g.way(b))) while (k + 1 < end && at[k + 1] - at[i] < 1500 && !nameOf(g.way(legs[k].d)) && !g.round(legs[k + 1].d)) k++;
    // a slip lane cutting the corner is the turn itself, not "keep left" and then a corner nobody mentioned
    let m = i;
    while (!g.walk && isLink(g.way(legs[m].d)) && m + 1 < end && at[m + 1] - at[i] < 120) m++;
    const net = m > i && turn.startsWith('slight') && !isLink(g.way(legs[m].d)) && !g.round(legs[m].d) && !isFast(g.way(a)) ? turnBy(g.comes(a), g.leaves(legs[m].d)) : 0, side = net < 0 ? 'left' : 'right';
    if (Math.abs(net) >= 50 && Math.abs(net) < 150 && turn.endsWith(side)) { steps.push({ turn: side, at: at[i], ...road(g.way(legs[Math.max(k, m)].d)) }); i = m; continue; }
    steps.push({ turn, at: at[i], ...road(g.way(legs[k].d)) });
  }
  steps.push({ turn: 'arrive', at: at[at.length - 1] });
  const limits: SpeedLimit[] = [];
  if (!g.walk) legs.forEach((l, i) => {
    const kmh = g.way(l.d).ms, last = limits[limits.length - 1];
    if (!kmh) return;
    if (last && last.kmh === kmh && last.to === at[i]) last.to = at[i + 1]; else limits.push({ from: at[i], to: at[i + 1], kmh });
  });
  // really facing the other way by the second turn, not just round a kink
  const back = (p: number, s: number) => { const i = at.indexOf(p), j = at.indexOf(s); return i > 0 && j > 0 && Math.abs(turnBy(g.comes(legs[i - 1].d), g.leaves(legs[j].d))) > 150; };
  const has = (x: string) => legs.some((l) => g.way(l.d).x?.includes(x));
  return { line: f.line, distance: f.distance, duration: f.duration, steps: tidy(settle(g, f, at, steps), back), limits, unsealed: g.walk ? 0 : f.unsealed, fresh: f.fresh, toll: !g.walk && has('t'), ford: has('f'), gate: !g.walk && legs.slice(0, -1).some((l) => g.gate(l.d)), rings };
}

/**
 * Turns a few metres apart are often one thing to a driver: a road that bends round a small island, a crossing of
 * two divided roads, a gap in the median. What counts is where they come out: straight on along the same road is
 * nothing to say, on along another is a word, and otherwise it's one turn. Two real corners close together, into a
 * named street and out of it again, are still two.
 */
function settle(g: WayGraph, f: Found, at: number[], steps: RouteStep[]): RouteStep[] {
  const { legs, line } = f, far = [0], end = at[at.length - 1];
  for (let i = 1; i < line.length; i++) far.push(far[i - 1] + haversine(line[i - 1], line[i]));
  const spot = (m: number): LonLat => { let i = 1; while (i < line.length - 1 && far[i] < m) i++; const len = far[i] - far[i - 1] || 1; return lerp(line[i - 1], line[i], Math.min(1, Math.max(0, (m - far[i - 1]) / len))); };
  const named = (m: number, way: 1 | -1): string | undefined => { let i = Math.max(0, at.findIndex((x) => x > m) - 1); for (let n = 0; n < 60 && legs[i]; i += way, n += legs[i]?.len ?? 60) { const x = nameOf(g.way(legs[i].d)); if (x) return x; } return undefined; };
  const plain = (s: RouteStep, next?: RouteStep) => /left|right/.test(s.turn) && (!s.turn.startsWith('exit') || (!!next && next.at - s.at < 30));
  const out: RouteStep[] = [];
  for (let i = 0; i < steps.length; i++) {
    let j = i;
    if (plain(steps[i], steps[i + 1])) while (steps[j + 1] && steps[j + 1].at - steps[j].at <= 35 && steps[j + 1].at - steps[i].at <= 70 && plain(steps[j + 1], steps[j + 2])) j++;
    const a = steps[i].at, b = steps[j].at, run = steps.slice(i, j + 1), go = () => { out.push(...run); i = j; };
    if (!plain(steps[i], steps[i + 1]) || a < 20 || b > end - 20) { go(); continue; }
    const p = spot(a - 22), q = spot(b + 22), before = bearing(spot(a - 50), p), net = turnBy(before, bearing(q, spot(b + 50))), size = Math.abs(net);
    const aside = Math.abs(haversine(p, q) * Math.sin((turnBy(before, bearing(p, q)) * Math.PI) / 180));
    const was = named(a - 22, -1), is = named(b + 22, 1), same = !!was && was === is;
    if (size < 30 && aside < 14 && (same || run.length > 1)) { // out the other side
      if (!same && is) out.push({ turn: 'straight', at: a, road: is });
      i = j; continue;
    }
    if (run.length > 1 && size >= 35) {
      // onto the near side of a divided road and across its gap to the far side: the gap may carry the name of a street, but nobody drives down that
      const over = b - a <= 35 && !!is && nameOf(g.way(legs[at.indexOf(a)].d)) === is;
      const inner = over ? [] : legs.filter((_, k) => at[k] >= a - 1 && at[k + 1] <= b + 1).map((l) => nameOf(g.way(l.d))).filter((x) => x && x !== was && x !== is);
      const bends = legs.flatMap((l, k) => (k && at[k] >= a - 25 && at[k] <= b + 25 ? [turnBy(g.comes(legs[k - 1].d), g.leaves(l.d))] : [])), both = bends.some((x) => x > 20) && bends.some((x) => x < -20);
      if (!inner.length && (both || legs.every((l, k) => at[k] < a - 1 || at[k + 1] > b + 1 || !nameOf(g.way(l.d))))) {
        const side = net < 0 ? 'left' : 'right';
        out.push({ turn: size > 155 ? 'u-turn' : size > 130 ? `sharp-${side}` : size < 45 ? `slight-${side}` : side, at: a, ...(is ? { road: is } : {}) });
        i = j; continue;
      }
    }
    go();
  }
  return out;
}

/** Exit numbers put right from every road around each roundabout; no number at all where those roads aren't at hand (`ways` says null). */
export function exitsAgain(steps: RouteStep[], rings: PhoneWay['rings'], ways: (at: LonLat) => Way[] | null): RouteStep[] {
  return steps.map((s) => {
    const r = s.turn === 'roundabout' ? rings.find((x) => x.at === s.at) : undefined, all = r && ways(r.lonlat);
    if (!r) return s;
    const { exit: _, ...rest } = s;
    return all ? { ...rest, exit: countExits(r.nodes, all) } : rest;
  });
}

/** Two square turns the same way across a median are one turn back; two "keep left"s a few metres apart are one. */
function tidy(steps: RouteStep[], back: (from: number, to: number) => boolean): RouteStep[] {
  const out: RouteStep[] = [];
  for (const s of steps) {
    if (out.length === 1 && s.turn !== 'arrive' && s.at < 15) { out[0] = { ...out[0], ...(s.road ? { road: s.road } : {}) }; continue; } // setting off from a corner: there's no turn to make
    const p = out[out.length - 1], close = p && p.turn !== 'start' && s.at - p.at < 25;
    if (close && (s.turn === 'left' || s.turn === 'right') && p.turn === s.turn && back(p.at, s.at)) { out[out.length - 1] = { ...s, turn: 'u-turn', at: p.at }; continue; }
    if (s.turn === 'merge' && p && s.at - p.at < 200 && s.road && p.road === s.road) continue; // the slip road already said where it goes
    if (close && s.turn.startsWith('slight') && p.turn === s.turn) { out[out.length - 1] = { ...s, at: p.at }; continue; }
    out.push(s);
  }
  return out;
}

// ——— for "Left, right or straight" and "Come and get me" ———
export interface Choice { /** what to say: "left", "right", "straight", or keeping to one side */ turn: Turn; road?: string; /** degrees from the way you're going, left below zero */ by: number; dirt: boolean; /** share never been on, when that's known */ fresh: number | null; /** which way it points, and a place a little along it */ heading: number; to: LonLat }
export interface Junction { at: LonLat; /** metres to it along the road */ away: number; road?: string; choices: Choice[] }
/** The next real choice of road ahead of someone going this way. Null at a dead end, or with no road map here. */
export function nextJunction(g: WayGraph, here: LonLat, heading: number, o: { /** ignore one closer than this: too late to choose */ after?: number; within?: number; been?: Wish['been'] } = {}): Junction | null {
  const spot = g.near(here, 60, 6).map((s) => { const e = s.edge * 2, fwd = turnBy(heading, bearingAt(g, s.edge, s.i)); return { s, d: Math.abs(fwd) <= 90 ? e : e + 1, off: Math.min(Math.abs(fwd), 180 - Math.abs(fwd)) }; })
    .filter((x) => x.off < 50 && g.open(x.d)).sort((a, b) => a.s.off + a.off / 3 - (b.s.off + b.off / 3))[0];
  if (!spot) return null;
  let d = spot.d, away = d & 1 ? spot.s.along : g.length(d) - spot.s.along;
  for (let k = 0; k < 400 && away <= (o.within ?? 5000); k++) {
    const next = g.from(g.end(d)).filter((x) => g.allowed(d, x));
    if (!next.length) return null;
    if (next.length > 1 && away >= (o.after ?? 0) && !g.round(d)) {
      const l = g.line(d);
      return { at: l[l.length - 1], away, ...road(g.way(d)), choices: next.map((x): Choice => {
        const by = turnBy(g.comes(d), g.leaves(x)), size = Math.abs(by), side = by < 0 ? 'left' : 'right', line = g.line(x), w = g.way(x);
        return { turn: g.round(x) ? 'roundabout' : size < 30 ? 'straight' : size < 50 ? `slight-${side}` : size > 130 ? `sharp-${side}` : side, ...road(w), by, dirt: !!w.us, fresh: o.been ? 1 - g.been(x, o.been) : null, heading: g.leaves(x), to: line[Math.min(line.length - 1, 1)] };
      }).sort((a, b) => a.by - b.by) };
    }
    // straight on through anything there's no time, or no need, to choose at
    d = next.sort((x, y) => Math.abs(turnBy(g.comes(d), g.leaves(x))) - Math.abs(turnBy(g.comes(d), g.leaves(y))))[0];
    away += g.length(d);
  }
  return null;
}
const bearingAt = (g: WayGraph, edge: number, i: number) => { const c = g.way(edge * 2).c; return bearing(c[i], c[i + 1]); };
/** Where a car can stop nearest to someone standing here, and how far they are from it. */
export function kerbNear(g: WayGraph, at: LonLat): { lonlat: LonLat; away: number; road?: string } | null {
  const s = g.near(at, 500, 1)[0];
  return s ? { lonlat: s.at, away: s.off, ...road(g.way(s.edge * 2)) } : null;
}
