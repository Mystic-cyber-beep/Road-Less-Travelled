import { LonLat, bearing, bearingDiff, haversine, lerp, projectToSegment } from './geo';
import { CLEAR_OF, clearOf } from './lampClear';
import type { Way } from './roads';

/**
 * Street lamps along the road while a trip is recorded: off ahead, and each comes on as it is reached. Decoration only. A few at a
 * time, further apart the faster the road (so they never flicker past), and worked out from the last one: a new position looks at
 * the four or so ahead and nothing else. Where the road ahead isn't known, one is simply lit beside them now and then.
 */
export interface RoadLamp { id: number; p: LonLat; /** the spot on the road it stands beside, where that is known */ on?: LonLat; /** the way from the lamp to the middle of the road, in degrees: it leans over it */ over: number; lit: boolean; /** drawn a little smaller */ small?: boolean; /** 0 is shown from far out, 1 a little closer, 2 only close up: so they are never thick on the map */ rank: number }
export interface LampRun { lamps: RoadLamp[]; /** the road ahead, and how far along it each waiting lamp is */ line: LonLat[] | null; waits: { id: number; m: number }[]; at: LonLat | null; gone: number; last: number; asked: number; n: number }
export const newRun = (): LampRun => ({ lamps: [], line: null, waits: [], at: null, gone: 0, last: 0, asked: -Infinity, n: 0 });
/** At most this many lit, the newest, and this many waiting. */
export const LIT_KEPT = 36, WAITING = 4;
export const apartAt = (walk: boolean, speed: number | null) => (walk ? 70 : speed == null ? /* a phone that doesn't say how fast: as on an open road, so they aren't drawn every moment */ 130 : Math.min(300, Math.max(75, speed * 5.2)));
const beside = (p: LonLat, way: number, side: number, m: number): LonLat => { const a = ((way + 90 * side) * Math.PI) / 180; return [p[0] + (Math.sin(a) * m) / (111_320 * Math.cos((p[1] * Math.PI) / 180)), p[1] + (Math.cos(a) * m) / 110_900]; };
/** One beside the road at `p`, which runs `way`: every other one on the other side. */
export const lampBeside = (id: number, p: LonLat, way: number, walk: boolean, lit: boolean): RoadLamp => { const side = id % 2 ? -1 : 1; return { id, on: p, p: beside(p, way, side, walk ? 7 : 10), over: (way - 90 * side + 360) % 360, lit, rank: walk ? (id % 4 === 0 ? 0 : id % 2 === 0 ? 1 : 2) : id % 2 }; };
const lamp = (r: LampRun, p: LonLat, way: number, walk: boolean, lit: boolean) => lampBeside(r.n++, p, way, walk, lit);

/** From further up, seven metres is nothing: each moves out to stand `OUT` points beside the way, on its other side if that is where the way goes on, or not at all. `mpp`: metres a point. */
export const OUT = 15;
export function standClear(lamps: RoadLamp[], lines: LonLat[][], mpp: number): RoadLamp[] {
  if (!lamps.length) return lamps;
  const off = Math.max(7, mpp * OUT), free = clearOf(lines, off * CLEAR_OF);
  return lamps.flatMap((l) => {
    if (!l.on) return [l];
    for (const over of [l.over, (l.over + 180) % 360]) { const p = beside(l.on, over + 90, 1, off); if (free(p)) return [{ ...l, p, over }]; }
    return [];
  });
}

/** The nearest spot of a line: how far off it, and how far along. */
function placeOn(line: LonLat[], p: LonLat): { dist: number; m: number } {
  let best = { dist: Infinity, m: 0 }, m = 0;
  for (let i = 1; i < line.length; i++) { const a = line[i - 1], b = line[i], len = haversine(a, b), q = projectToSegment(p, a, b); if (q.dist < best.dist) best = { dist: q.dist, m: m + len * q.t }; m += len; }
  return best;
}

/** The next position. The same run comes back when nothing changed, so nothing is drawn again. `wants`: time to look for the road ahead. */
export function stepLamps(r: LampRun, p: LonLat, o: { walk: boolean; speed: number | null }): { run: LampRun; wants: boolean } {
  const d = r.at ? haversine(r.at, p) : 0;
  if (r.at && d < 2) return { run: r, wants: false };
  const n: LampRun = { ...r, at: p, gone: r.gone + d };
  if (n.line) {
    const best = placeOn(n.line, p);
    if (best.dist > 40) { // they turned off: those ahead go, and none was ever lit for them
      const gone = new Set(n.waits.map((w) => w.id));
      n.lamps = n.lamps.filter((l) => !gone.has(l.id)); n.waits = []; n.line = null; n.asked = -Infinity;
    } else {
      const on = new Set(n.waits.filter((w) => w.m <= best.m + 6).map((w) => w.id));
      if (on.size) { n.lamps = n.lamps.map((l) => (on.has(l.id) ? { ...l, lit: true } : l)); n.waits = n.waits.filter((w) => !on.has(w.id)); n.last = n.gone; }
    }
  }
  if (!n.waits.length && r.at && n.gone - n.last >= apartAt(o.walk, o.speed)) { n.lamps = [...n.lamps, lamp(n, p, bearing(r.at, p), o.walk, true)]; n.last = n.gone; }
  const lit = n.lamps.filter((l) => l.lit).length;
  if (lit > LIT_KEPT) { let drop = lit - LIT_KEPT; n.lamps = n.lamps.filter((l) => !l.lit || drop-- <= 0); }
  const wants = n.waits.length < 2 && n.gone - n.asked >= (o.walk ? 60 : 150);
  if (wants) n.asked = n.gone;
  return { run: n, wants };
}
/** The road ahead has been found: more lamps along it, off. */
export function addAhead(r: LampRun, line: LonLat[], o: { walk: boolean; speed: number | null }): LampRun {
  if (!r.at || line.length < 2) return r;
  const n: LampRun = { ...r, line, waits: [], lamps: r.lamps }, apart = apartAt(o.walk, o.speed), gone = new Set<number>();
  // those already waiting stay exactly where they are, so none ever jumps; one the new way doesn't pass goes
  for (const w of r.waits) { const l = r.lamps.find((x) => x.id === w.id)!, q = placeOn(line, l.p); if (q.dist < 20) n.waits.push({ id: w.id, m: q.m }); else gone.add(w.id); }
  if (gone.size) n.lamps = n.lamps.filter((l) => !gone.has(l.id));
  let next = n.waits.length ? Math.max(...n.waits.map((w) => w.m)) + apart : Math.max(25, apart - (r.gone - r.last)), m = 0;
  for (let i = 1; i < line.length && n.waits.length < WAITING; i++) {
    const a = line[i - 1], b = line[i], len = haversine(a, b);
    while (next <= m + len && n.waits.length < WAITING) { const l = lamp(n, lerp(a, b, (next - m) / len), bearing(a, b), o.walk, false); n.lamps = [...n.lamps, l]; n.waits.push({ id: l.id, m: next }); next += apart; }
    m += len;
  }
  return n;
}
/** After the app was away, or on opening the map in the middle of a trip: lit ones along the last of the way already gone. */
export function lampsBehind(track: LonLat[], o: { walk: boolean; speed: number | null }): LampRun {
  let r = newRun();
  for (const p of track.slice(-600)) r = stepLamps(r, p, o).run;
  return { ...r, asked: -Infinity };
}

/** The road they are on, from here on: along it and straight over junctions, as far as `far`. Null when it isn't clear which road that is. */
export function roadAhead(ways: Way[], here: LonLat, heading: number, far: number, walk = false): LonLat[] | null {
  const dy = 45 / 110_900, dx = dy / Math.cos((here[1] * Math.PI) / 180);
  let on: { w: Way; i: number; fwd: boolean; p: LonLat; score: number } | null = null;
  for (const w of ways) for (let i = 1; i < w.c.length; i++) {
    const a = w.c[i - 1], b = w.c[i];
    if (Math.min(a[0], b[0]) > here[0] + dx || Math.max(a[0], b[0]) < here[0] - dx || Math.min(a[1], b[1]) > here[1] + dy || Math.max(a[1], b[1]) < here[1] - dy) continue;
    const q = projectToSegment(here, a, b), off = bearingDiff(heading, bearing(a, b)), fwd = off <= 90, turn = Math.min(off, 180 - off), score = q.dist + turn / 2;
    if (q.dist > 30 || turn > 40 || (!walk && w.ow && (w.ow === 1) !== fwd)) continue;
    if (!on || score < on.score) on = { w, i, fwd, p: lerp(a, b, q.t), score };
  }
  if (!on) return null;
  const out: LonLat[] = [on.p], used = new Set<number>();
  let { w, fwd } = on, i = fwd ? on.i : on.i - 1, m = 0;
  for (let hop = 0; hop < 12 && m < far; hop++) {
    used.add(w.id);
    for (; i >= 0 && i < w.c.length && m < far; i += fwd ? 1 : -1) { const c = w.c[i] as LonLat; m += haversine(out[out.length - 1], c); if (haversine(out[out.length - 1], c) > 0.5) out.push(c); }
    if (m >= far || out.length < 2) break;
    const end = w.n[fwd ? w.n.length - 1 : 0], came = bearing(out[out.length - 2], out[out.length - 1]);
    let best: { w: Way; fwd: boolean; i: number; score: number } | null = null;
    for (const x of ways) {
      if (used.has(x.id)) continue;
      const k = x.n.indexOf(end);
      if (k < 0) continue;
      for (const f of [true, false]) {
        const to = x.c[f ? k + 1 : k - 1];
        if (!to || (!walk && x.ow && (x.ow === 1) !== f)) continue;
        const turn = bearingDiff(came, bearing(x.c[k] as LonLat, to as LonLat)), score = turn - (x.nm && x.nm === w.nm ? 25 : 0);
        if (turn < 50 && (!best || score < best.score)) best = { w: x, fwd: f, i: f ? k + 1 : k - 1, score };
      }
    }
    if (!best) break;
    ({ w, fwd, i } = best);
  }
  return out.length > 1 ? out : null;
}
