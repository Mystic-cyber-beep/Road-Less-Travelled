import { LonLat, bearing, bearingDiff, haversine } from './geo';
import { RouteStep, SpeedLimit, Turn } from './navigation';
import { Piece, RoadNetwork } from './roads';
import { RouteResult, route } from './router';

/**
 * Turn-by-turn directions worked out on the phone, from the road map it already keeps for explored roads
 * (OpenStreetMap). Nobody is asked and nobody is told. Pure.
 *
 * What that map doesn't have, and the preview therefore says: banned turns, lanes, traffic, tolls, ferries,
 * footpaths and walking tracks. SIMULATED ONLY: nobody has driven or walked with it.
 */
export interface PhoneWay { line: LonLat[]; distance: number; duration: number; steps: RouteStep[]; limits: SpeedLimit[]; unsealed: boolean }

const isLink = (p: Piece) => p.highway.endsWith('_link'), isFast = (p: Piece) => p.highway === 'motorway' || p.highway === 'trunk';
/** How far the way turns, from -180 (left) to 180 (right). */
const turnBy = (from: number, to: number) => ((to - from + 540) % 360) - 180;
const LOOK = 18; // m: the angle is judged over this much road, so a kink in the drawing isn't a turn

/** The way it points over the first `LOOK` metres from a node, along a piece and whatever follows on the route. */
function heading(line: LonLat[], i: number, step: 1 | -1): number {
  let j = i, d = 0;
  while (j + step >= 0 && j + step < line.length && d < LOOK) { d += haversine(line[j], line[j + step]); j += step; }
  return step > 0 ? bearing(line[i], line[j]) : bearing(line[j], line[i]);
}
const nameOf = (p: Piece) => p.name?.split(';')[0].trim();

/** A walk goes along streets either way, whatever the arrows say, but never on a motorway. */
export function phoneWay(net: RoadNetwork, from: LonLat, to: LonLat, o: { walk?: boolean; allowUnsealed: boolean; heading?: number | null }): PhoneWay | null {
  const r = route(net, from, to, new Set(), { unexploredFactor: 1, allowUnsealed: o.walk || o.allowUnsealed, allow4wd: !!o.walk, walk: o.walk, heading: o.heading });
  if (!r || r.coords.length !== r.pieces.length + 1) return null;
  const w = describe(net, r, !!o.walk);
  // facing the other way, with no better choice: that has to be said
  if (o.heading != null && o.heading >= 0 && bearingDiff(o.heading, heading(w.line, 0, 1)) > 110) w.steps[0] = { ...w.steps[0], turn: 'u-turn' };
  return w;
}

function describe(net: RoadNetwork, r: RouteResult, walk: boolean): PhoneWay {
  const { coords: line } = r, ps = r.pieces.map((i) => net.pieces[i]), along = [0];
  for (let i = 1; i < line.length; i++) along.push(along[i - 1] + haversine(line[i - 1], line[i]));
  const open = (p: Piece, node: string) => (walk ? p.highway !== 'motorway' && p.highway !== 'motorway_link' : !p.fourWd && !(p.oneway === 1 && node === p.nb) && !(p.oneway === -1 && node === p.na));
  /** the node where piece i-1 ends and piece i begins */
  const joint = (i: number) => (ps[i].na === ps[i - 1].na || ps[i].na === ps[i - 1].nb ? ps[i].na : ps[i].nb);
  const others = (i: number) => (net.adj.get(joint(i)) ?? []).map((e) => net.pieces[e.piece]).filter((p) => p !== ps[i] && p !== ps[i - 1] && open(p, joint(i)));
  const leaves = (p: Piece, node: string) => (p.na === node ? bearing(p.a, p.b) : bearing(p.b, p.a));

  // a start or an end right at a corner: the few steps along the other street aren't a turn to announce
  const first = ps.length > 1 && along[1] < 8 ? 1 : 0, end = ps.length > 2 && along[ps.length] - along[ps.length - 1] < 8 ? ps.length - 1 : ps.length;
  const steps: RouteStep[] = [{ turn: 'start', at: 0, ...road(ps[first]) }];
  for (let i = first + 1; i < end; i++) {
    const a = ps[i - 1], b = ps[i];
    if (!walk && b.round && a.round) continue;
    if (!walk && b.round) { // into a roundabout: count the ways out, up to the one taken
      let j = i + 1, exit = 1;
      for (; j < ps.length && ps[j].round; j++) if (others(j).some((p) => !p.round)) exit++;
      steps.push(j < ps.length ? { turn: 'roundabout', at: along[i], exit, ...road(ps[j]) } : { turn: 'roundabout', at: along[i] });
      continue;
    }
    if (!walk && a.round) continue; // the way out was part of going in
    const by = turnBy(heading(line, i, -1), heading(line, i, 1)), size = Math.abs(by), alt = others(i);
    const step = (turn: Turn) => { steps.push({ turn, at: along[i], ...road(b) }); };
    if (size > 165) { step('u-turn'); continue; }
    if (!walk && isLink(a) && isFast(b) && size < 60) { step('merge'); continue; }
    if (!alt.length) continue; // the road only bends, or changes its name
    if (isLink(b) && isFast(a)) { step(by < alt.map((p) => turnBy(heading(line, i, -1), leaves(p, joint(i)))).sort((x, y) => Math.abs(x) - Math.abs(y))[0] ? 'exit-left' : 'exit-right'); continue; }
    const side = by < 0 ? 'left' : 'right';
    if (size >= 60) { step(size > 130 ? `sharp-${side}` : side); continue; }
    // nearly straight on: only worth a word when another road could be mistaken for it
    const same = !!nameOf(a) && nameOf(a) === nameOf(b);
    const straighter = alt.map((p) => ({ p, by: turnBy(heading(line, i, -1), leaves(p, joint(i))) })).filter((x) => Math.abs(x.by) < 60).sort((x, y) => Math.abs(x.by) - Math.abs(y.by))[0];
    if (straighter && (Math.abs(straighter.by) < size - 5 || !same) && Math.abs(straighter.by - by) > 8) step(size < 60 && size >= 40 ? side : by < straighter.by ? 'slight-left' : 'slight-right');
    else if (size >= 40 && !same) step(side);
  }
  steps.push({ turn: 'arrive', at: along[along.length - 1] });
  const limits: SpeedLimit[] = [];
  if (!walk) ps.forEach((p, i) => {
    if (!p.limit) return;
    const last = limits[limits.length - 1];
    if (last && last.kmh === p.limit && last.to === along[i]) last.to = along[i + 1]; else limits.push({ from: along[i], to: along[i + 1], kmh: p.limit });
  });
  return { line, distance: r.distance, duration: r.duration, steps: uTurns(steps), limits, unsealed: ps.some((p) => p.unsealed) };
}
const road = (p: Piece): { road?: string } => { const n = nameOf(p); return n ? { road: n } : {}; };

/** Two square turns the same way across a median are one turn back. */
function uTurns(steps: RouteStep[]): RouteStep[] {
  const out: RouteStep[] = [];
  for (const s of steps) {
    const p = out[out.length - 1];
    if (p && (s.turn === 'left' || s.turn === 'right') && p.turn === s.turn && s.at - p.at < 25) { out[out.length - 1] = { ...s, turn: 'u-turn', at: p.at }; continue; }
    out.push(s);
  }
  return out;
}
