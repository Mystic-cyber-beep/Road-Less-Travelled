import { A_FEW, Steps, straight } from './bySteps';
import type { RoadBit } from './driveTurns';
import { LonLat, bearing, haversine, projectToSegment } from './geo';
import { nearIndex } from './nearIndex';

/**
 * The way of a drive for somebody else, without the phone's own positions in it. Those say more than where the road goes: a few minutes at a
 * kerb are a knot of points, a driveway is a spike, and how many there are says how long. So what is given back is the road itself, corner by
 * corner as the map has it, wherever the trip was matched to one; standing still, and anything short driven into and out of again, is as if it
 * hadn't been. Where the map has no road it is their own line, without those and with its points evenly spaced: by distance, never by time.
 */
export interface Fix { t: number; p: LonLat }
/** When they stood somewhere. `jumps`: with positions that jump about. */
export interface Stood { from: number; to: number; jumps?: boolean }
const STILL = { ms: 8000, m: 20 }, SLOW = { ms: 20_000, m: 25 }, STEP = 6, NEAR = 30, TURNED = 40;
/** In and out again within this is left out. */
export const IN_OUT_M = 60;
/** As far out as positions indoors are. */
const WANDER_M = 90;
const REACH = Math.ceil((IN_OUT_M * 4) / STEP);
const off = (a: number, b: number) => Math.abs(((b - a + 540) % 360) - 180);
/** Metres between two places near each other, quickly: this is asked many times for every few metres of a trip. */
const quick = (at: LonLat) => { const kx = 111_195 * Math.cos((at[1] * Math.PI) / 180); return (a: LonLat, b: LonLat) => Math.hypot((a[0] - b[0]) * kx, (a[1] - b[1]) * 111_195); };
/** How far two ways are from being along the same line, whichever way each goes. */
const along = (a: number, b: number) => { const d = off(a, b); return Math.min(d, 180 - d); };
const mid = (a: LonLat, b: LonLat, f: number): LonLat => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
const middle = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1];

/** Nothing recorded for a while, and then still about there: paused, or the phone slept while they stood. With no signal on the way they are further on by then. */
export const silent = (a: Fix, b: Fix) => b.t - a.t >= SLOW.ms && haversine(a.p, b.p) <= IN_OUT_M;
/** Driving, whatever its middle says: up a dead end and back has its middle in one place for a good while. Positions that jump about don't go on the same way. */
export function goes(l: Fix[]): boolean {
  let on = 0, n = 0; const fast: number[] = [];
  for (let i = 1; i < l.length; i++) if (silent(l[i - 1], l[i])) return false;
  for (let i = 1; i < l.length; i++) { const d = haversine(l[i - 1].p, l[i].p), s = (l[i].t - l[i - 1].t) / 1000; fast.push(s > 0 ? d / s : 0); if (i > 1) { n++; if (d > 2 && haversine(l[i - 2].p, l[i - 1].p) > 2) on += Math.cos((off(bearing(l[i - 2].p, l[i - 1].p), bearing(l[i - 1].p, l[i].p)) * Math.PI) / 180); } }
  return n > 0 && fast.sort((a, b) => a - b)[fast.length >> 1] >= 1.2 && on / n > 0.5;
}
/** Every so many metres along it, its two ends included. */
function* evenSteps(l: LonLat[], every: number): Steps<LonLat[]> {
  if (l.length < 2) return l;
  const out = [l[0]]; let left = every, n = 0;
  for (let i = 1; i < l.length; i++) {
    if (i % A_FEW === 0) yield;
    const d = haversine(l[i - 1], l[i]); let s = left;
    for (; s <= d; s += every) { if (++n % A_FEW === 0) yield; out.push(mid(l[i - 1], l[i], s / d)); }
    left = s - d;
  }
  const end = l[l.length - 1]; if (haversine(out[out.length - 1], end) > 1) out.push(end);
  return out;
}

/** Without the positions of standing still, and where that was. `at`: times they are known to have stood somewhere. */
function* goingSteps(l: Fix[], at: Stood[], shown: LonLat[]): Steps<{ line: LonLat[]; stood: LonLat[] }> {
  const gone = new Uint8Array(l.length), stood: LonLat[] = [];
  const drop = (a: number, b: number) => { stood.push([middle(l.slice(a, b + 1).map((x) => x.p[0])), middle(l.slice(a, b + 1).map((x) => x.p[1]))]); gone.fill(1, a, b + 1); };
  // slowly along the way up to a stop they show isn't standing still
  const slowly = (a: number, b: number) => shown.some((s) => haversine(l[a].p, s) < 600) && goes(l.slice(a, b + 1));
  for (let i = 0, j = 0; i < l.length; i++) {
    if (i % A_FEW === 0) yield;
    for (j = i; j + 1 < l.length && haversine(l[i].p, l[j + 1].p) <= STILL.m; ) j++;
    if (l[j].t - l[i].t >= STILL.ms && !slowly(i, j)) { drop(i, j); i = j; }
  }
  // the same when its positions jump about: where each twenty seconds were spent. Three of them, as one round a roundabout has its middle in one place too
  let was: { a: number; b: number; p: LonLat } | null = null, first: { a: number; b: number; p: LonLat } | null = null;
  for (let i = 0, j = 0; i < l.length; i = j) {
    yield;
    const w = Math.floor(l[i].t / SLOW.ms); while (j < l.length && Math.floor(l[j].t / SLOW.ms) === w) j++;
    const now = { a: i, b: j - 1, p: [middle(l.slice(i, j).map((x) => x.p[0])), middle(l.slice(i, j).map((x) => x.p[1]))] as LonLat };
    if (slowly(i, j - 1)) { was = first = null; continue; }
    if (!was || haversine(was.p, now.p) >= SLOW.m) first = now;
    else if (first && first !== was && haversine(first.p, now.p) < SLOW.m * 2) {
      // not the going there and the going away in the same twenty seconds
      let a = first.a, b = now.b; for (let k = now.a; k < b; k++) if (haversine(l[k].p, first.p) > 35 && haversine(l[k + 1].p, first.p) > 35) { b = k; break; }
      while (a < b && haversine(l[a].p, first.p) > SLOW.m) a++; while (b > a && haversine(l[b].p, now.p) > SLOW.m) b--;
      // up to a stop they show and out again is wanted, however quick; standing there is left out below
      const wanted = shown.some((s) => { const d = l.slice(a, b + 1).map((x) => haversine(x.p, s)); return Math.min(...d) < 30 && Math.max(...d) > 35; }) && goes(l.slice(a, b + 1));
      if (b > a && !wanted) drop(a, b);
    }
    was = now;
  }
  const jumpy = new Set<LonLat>();
  for (const s of at) {
    let a = -1, b = -1; for (let i = 0; i < l.length; i++) { if (i % A_FEW === 0) yield; if (l[i].t >= s.from - 2000 && l[i].t <= s.to + 2000) { if (a < 0) a = i; b = i; } } if (a < 0) continue;
    let p: LonLat = [middle(l.slice(a, b + 1).map((x) => x.p[0])), middle(l.slice(a, b + 1).map((x) => x.p[1]))], m = IN_OUT_M;
    // one they show: only the standing itself, so that the way in and out is still there
    const from = p; for (const q of shown.slice().sort((x, y) => haversine(x, from) - haversine(y, from))) { let c = a; for (let i = a; i <= b; i++) { if (i % A_FEW === 0) yield; if (haversine(l[i].p, q) < haversine(l[c].p, q)) c = i; } if (haversine(l[c].p, q) > 20) continue; p = q; m = s.jumps ? WANDER_M : SLOW.m; if (m === WANDER_M) jumpy.add(q); while (a < c && haversine(l[a].p, q) > m) a++; while (b > c && haversine(l[b].p, q) > m) b--; break; }
    // and the last metres there and the first away
    const ms = m === WANDER_M ? SLOW.ms * 3 : SLOW.ms;
    while (a > 0 && l[a - 1].t >= s.from - ms && haversine(l[a - 1].p, p) <= m) a--; while (b + 1 < l.length && l[b + 1].t <= s.to + ms && haversine(l[b + 1].p, p) <= m) b++;
    if (b > a) drop(a, b);
  }
  // wandering about at one they show, and never away from it: how long that was is theirs to know
  for (let i = 1; shown.length && i < l.length; i++) {
    if (i % A_FEW === 0) yield; if (gone[i] || !gone[i - 1]) continue;
    let j = i; while (j + 1 < l.length && !gone[j + 1]) j++; if (j + 1 === l.length) break;
    const x = l.slice(i, j + 1), at_ = (s: LonLat) => x.every((y) => haversine(y.p, s) <= WANDER_M) && haversine(l[i - 1].p, s) <= WANDER_M && haversine(l[j + 1].p, s) <= WANDER_M;
    if (x.length < 200 && shown.some((s) => at_(s) && (jumpy.has(s) || !shown.some((o) => o !== s && haversine(o, s) > 40 && x.some((y) => haversine(y.p, o) < 30) && (x.length < 3 || goes(x)))))) gone.fill(1, i, j + 1);
    i = j;
  }
  const line: LonLat[] = [];
  for (let i = 0; i < l.length; i++) {
    if (!gone[i]) { line.push(l[i].p); continue; }
    let j = i; while (j + 1 < l.length && gone[j + 1]) j++;
    // all of it is one place, and that only matters where they turned round there, or it is where the line begins or ends
    // (where they stood, and not halfway there, as few positions are kept of standing still)
    const all = l.slice(i, j + 1), then = (ms: number) => all.filter((x) => at.some((s) => x.t >= s.from - ms && x.t <= s.to + ms)), here = then(0), by = here.length ? here : then(5000), of = by.length ? by : all;
    const p: LonLat = [middle(of.map((x) => x.p[0])), middle(of.map((x) => x.p[1]))];
    if (!i || j + 1 === l.length) line.push(p);
    else {
      const a = l[i - 1].p, b = l[j + 1].p, far = projectToSegment(p, a, b).dist, to = bearing(i > 1 ? l[i - 2].p : a, i > 1 ? a : b), on = bearing(j + 2 < l.length ? b : a, j + 2 < l.length ? l[j + 2].p : b);
      // each one they show that it went to, in the order they came
      const stops = shown.map((s) => ({ s, k: haversine(s, p) < 40 ? all.length >> 1 : all.findIndex((x) => haversine(x.p, s) < 30) })).filter((x) => x.k >= 0).sort((x, y) => x.k - y.k);
      if (stops.length) { for (const { s } of stops) if (projectToSegment(s, a, b).dist > 12) line.push(s); } else if (far > 12 && (far > IN_OUT_M || off(to, on) > 60)) line.push(p);
    }
    i = j;
  }
  return { line, stood };
}

/** Without what was driven into and straight out of again. Turning round on the road and going back isn't that, and neither is a roundabout or a loop. */
function* withoutSpurs(l: LonLat[], stood: LonLat[], shown: LonLat[]): Steps<LonLat[]> {
  const by = nearIndex<LonLat>(IN_OUT_M), out: LonLat[] = []; for (const p of stood) by.add(p, p);
  const ways = new Float64Array(l.length); for (let i = 0; i < l.length; i++) { if (i % A_FEW === 0) yield; ways[i] = bearing(l[i], l[Math.min(l.length - 1, i + 4)]); }
  for (let i = 0; i < l.length; i++) {
    if (i % 20 === 0) yield;
    out.push(l[i]); const gapOf = quick(l[i]);
    let cut = 0, far = l[i], reach = 0; const reaches = [0], fars = [far];
    for (let j = i + 1; j <= Math.min(l.length - 1, i + REACH); j++) { const d = gapOf(l[i], l[j]); if (d > IN_OUT_M) break; if (d > reach) { reach = d; far = l[j]; } reaches.push(reach); fars.push(far); }
    const here = stood.length ? [...by.about(l[i])] : [], before = i >= 4 ? ways[i - 4] : null;
    for (let n = reaches.length - 1; n >= 3 && !cut; n--) {
      const j = i + n; if (reaches[n] < 9) continue;
      const gap = gapOf(l[i], l[j]); if (gap > (here.length ? IN_OUT_M : 16)) continue;
      const after = j + 4 < l.length ? ways[j] : null, way = bearing(l[i], fars[n]);
      if (before != null && after != null && off(before, way) < 45 && off(after, way) > 135) continue;
      // they stood off to the side of it, came away from there again and went on the same way: positions come too seldom to show the mouth of a driveway
      const aside = before != null && after != null && off(before, after) < 50 && here.some((s) => projectToSegment(s, l[i], l[j]).dist > Math.max(8, gap / 5) && l.slice(i, j).some((p) => { const d = gapOf(p, s); return d < 15 && d + 6 < Math.min(gapOf(l[j], s), gapOf(l[i], s)); }));
      if (aside) { cut = n; break; }
      // a few metres in, round a turning circle and out: off to the side of the road, and then on along the same one. Or back where they were and going the way they were
      const side = before != null && after != null && gap <= 16 && along(before, after) < 40 && n > 4 && ((along(before, ways[i]) > 35 && along(after, ways[j - 4]) > 35) || (n >= 10 && off(before, after) < 40));
      if (side) { cut = n; break; }
      if (gap > 8) continue;
      let thin = true; for (let s = 1; s < n / 2 && thin; s++) thin = gapOf(l[i + s], l[j - s]) <= 14;
      if (!thin) { const kx = 111_320 * Math.cos((l[i][1] * Math.PI) / 180); let a = 0; for (let k = i; k <= j; k++) { const p = l[k], q = k === j ? l[i] : l[k + 1]; a += ((p[0] - l[i][0]) * (q[1] - l[i][1]) - (q[0] - l[i][0]) * (p[1] - l[i][1])) * kx * 111_320; } thin = Math.abs(a / 2) < 150; }
      if (!thin) for (const s of here) { const d = gapOf(s, l[i]); if (d > 8 && d <= reaches[n] + 10 && l.slice(i, j + 1).some((p) => gapOf(p, s) < 20)) { thin = true; break; } }
      if (thin) cut = n;
    }
    // the way up to a stop they show
    if (cut && shown.length && l.slice(i, i + cut + 1).some((p) => shown.some((s) => haversine(p, s) < 30))) cut = 0;
    if (cut) i += cut;
  }
  return out;
}

type Bit = RoadBit & { ka: string; kb: string; len: number; dir: number; c: LonLat };
type On = { bit: Bit | null; ahead: boolean; from: number; to: number };
const key = (p: LonLat) => `${p[0].toFixed(6)} ${p[1].toFixed(6)}`;
/** The map's roads that this trip was on, ready to be looked up. */
function* roadsSteps(bits: RoadBit[]) {
  const by = nearIndex<Bit>(60), at = new Map<string, Bit[]>();
  let n = 0;
  for (const r of bits) {
    if (++n % 200 === 0) yield;
    const b: Bit = { ...r, ka: key(r.a), kb: key(r.b), len: haversine(r.a, r.b), dir: bearing(r.a, r.b), c: mid(r.a, r.b, 0.5) };
    for (const k of [b.ka, b.kb]) { const l = at.get(k); if (l) l.push(b); else at.set(k, [b]); }
    for (let k = 0, m = Math.max(1, Math.ceil(b.len / 50)); k <= m; k++) by.add(mid(b.a, b.b, k / m), b);
  }
  return { by, at };
}
type Roads = ReturnType<typeof roadsSteps> extends Generator<unknown, infer R> ? R : never;
/** From one corner to another along those roads, when that is no further than `most`. */
function between(roads: Roads, from: string, to: string, most: number): LonLat[] | null {
  if (from === to) return [];
  const best = new Map<string, { m: number; by: string | null; p: LonLat }>([[from, { m: 0, by: null, p: [0, 0] }]]), open = [from], shut = new Set<string>();
  while (open.length && shut.size < 200) {
    let i = 0; for (let k = 1; k < open.length; k++) if (best.get(open[k])!.m < best.get(open[i])!.m) i = k;
    const k = open.splice(i, 1)[0], here = best.get(k)!;
    if (k === to) { const out: LonLat[] = []; for (let c: string = k; best.get(c)!.by != null; c = best.get(c)!.by!) out.push(best.get(c)!.p); return out.reverse(); }
    if (shut.has(k)) continue; shut.add(k);
    for (const b of roads.at.get(k) ?? []) { const [o, p] = b.ka === k ? [b.kb, b.b] : [b.ka, b.a], m = here.m + b.len; if (m > most || (best.get(o)?.m ?? Infinity) <= m) continue; best.set(o, { m, by: k, p }); open.push(o); }
  }
  return null;
}

/** A line, evenly spaced, as the roads it was on. */
function* onRoadsSteps(l: LonLat[], roads: Roads, stood: LonLat[], shown: LonLat[]): Steps<LonLat[]> {
  const runs: On[] = [], foot = (k: number, b: Bit) => projectToSegment(l[k], b.a, b.b).point;
  let last: Bit | null = null, about: Bit[] = [], from: LonLat | null = null;
  for (let i = 0; i < l.length; i++) {
    if (i % 30 === 0) yield;
    const way = bearing(l[Math.max(0, i - 2)], l[Math.min(l.length - 1, i + 2)]);
    if (!from || haversine(from, l[i]) > 24) { from = l[i]; about = [...new Set(roads.by.about(from))]; } // it gives all within 60 m, and only those within 30 are wanted
    const gapOf = quick(l[i]); let bit: Bit | null = null, d = Infinity, ahead = true;
    for (const b of about) {
      if (gapOf(l[i], b.c) > b.len / 2 + NEAR) continue;
      const o = off(way, b.dir); if (Math.min(o, 180 - o) > TURNED) continue;
      const m = projectToSegment(l[i], b.a, b.b).dist; if (m > NEAR) continue;
      // two roads side by side: it stays on the one it was on unless the other is clearly nearer
      const c = m + (last && b !== last && b.way !== last.way && ![b.ka, b.kb].some((k) => k === last!.ka || k === last!.kb) ? 10 : 0);
      if (c < d) { d = c; bit = b; ahead = o < 90; }
    }
    if (bit) last = bit;
    const r = runs[runs.length - 1];
    if (r && r.bit === bit && (!bit || r.ahead === ahead)) r.to = i; else runs.push({ bit, ahead, from: i, to: i });
  }
  // a moment on a road that only crosses or runs beside it
  const meet = (a: Bit, b: Bit) => (a === b ? a.ka : [a.ka, a.kb].find((k) => k === b.ka || k === b.kb) ?? null);
  for (let k = 1; k + 1 < runs.length; k++) { const a = runs[k - 1], b = runs[k], c = runs[k + 1]; if (b.to - b.from > 1 || !a.bit || !c.bit || !b.bit || !meet(a.bit, c.bit) || (a.bit === c.bit && a.ahead !== c.ahead)) continue; runs.splice(k, 1); if (a.bit === c.bit) { a.to = c.to; runs.splice(k, 1); } k = Math.max(0, k - 2); }
  if (!runs.some((r) => r.bit)) return l;
  const out: LonLat[] = [], put = (...ps: LonLat[]) => { for (const p of ps) if (!out.length || haversine(out[out.length - 1], p) > 0.5) out.push(p); };
  const own = (r: On) => l.slice(r.from, r.to + 1), nodeOf = (b: Bit, k: string) => (b.ka === k ? b.a : b.b);
  let was: On | null = null, apart: On | null = null;
  for (const r of runs) {
    yield;
    if (!r.bit) { if (was) apart = r; else put(...own(r)); continue; }
    if (!was) put(foot(r.from, r.bit));
    else {
      const a = was.bit!, b = r.bit, off: On | null = apart, path: number = (r.from - was.to) * STEP;
      // off the road for a while: nothing of it is told when they stood there, or when it is no more than a gap in what the map matched
      const wanted: boolean = !!off && path > 30 && shown.length > 0 && own(off).some((p) => shown.some((s) => haversine(p, s) < 30));
      const short: boolean = !wanted && (!off || path <= 30 || (path <= IN_OUT_M * 3 && own(off).every((p) => haversine(p, l[was!.to]) <= IN_OUT_M + 20) && own(off).some((p) => stood.some((s) => haversine(p, s) < 25))));
      if (a === b && was.ahead === r.ahead && short) { /* the same road, on they go */ }
      else if (a === b && short) put(foot(was.to, a)); // turned round
      else {
        const same = a === b ? null : meet(a, b), way: LonLat[] | null = same ? [nodeOf(a, same)] : a === b ? null : (() => { const e = was!.ahead ? a.kb : a.ka, s = r.ahead ? b.ka : b.kb, x = between(roads, e, s, path * 1.5 + 40 + a.len / 2); return x && [nodeOf(a, e), ...x]; })();
        if (way && !wanted && (short || path < IN_OUT_M * 3)) put(...way);
        else if (off && !short) put(foot(was.to, a), ...own(off), foot(r.from, b));
        else put(foot(was.to, a), foot(r.from, b));
      }
    }
    was = r; apart = null;
  }
  if (was) { put(foot(was.to, was.bit!)); if (apart) put(...own(apart)); }
  return out;
}

/** `runs`: the positions, each stretch recorded without a gap by itself. `at`: when they are known to have stood somewhere. `shown`: stops off the road whose way in is wanted. */
export function* wayDrivenSteps(runs: Fix[][], bits: RoadBit[], at: Stood[] = [], shown: LonLat[] = []): Steps<LonLat[][]> {
  const roads = yield* roadsSteps(bits), out: LonLat[][] = [];
  for (const l of runs) {
    const { line, stood } = yield* goingSteps(l, at, shown);
    if (line.length < 2) continue;
    const even = yield* evenSteps(yield* withoutSpurs(yield* evenSteps(line, STEP), stood, shown), STEP);
    const way = yield* onRoadsSteps(even, roads, stood, shown); if (way.length > 1) out.push(way);
  }
  return out;
}
export const wayDriven = (runs: Fix[][], bits: RoadBit[], at?: Stood[]) => straight(wayDrivenSteps(runs, bits, at));
