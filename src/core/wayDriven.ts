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
const STILL = { ms: 8000, m: 20 }, SLOW = { ms: 20_000, m: 25 }, STEP = 6, NEAR = 30, TURNED = 40;
/** In and out again within this is left out. */
export const IN_OUT_M = 60;
const REACH = Math.ceil((IN_OUT_M * 3) / STEP);
const off = (a: number, b: number) => Math.abs(((b - a + 540) % 360) - 180);
/** Metres between two places near each other, quickly: this is asked many times for every few metres of a trip. */
const quick = (at: LonLat) => { const kx = 111_195 * Math.cos((at[1] * Math.PI) / 180); return (a: LonLat, b: LonLat) => Math.hypot((a[0] - b[0]) * kx, (a[1] - b[1]) * 111_195); };
const mid = (a: LonLat, b: LonLat, f: number): LonLat => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
const middle = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1];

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
function* goingSteps(l: Fix[], at: { from: number; to: number }[]): Steps<{ line: LonLat[]; stood: LonLat[] }> {
  const gone = new Uint8Array(l.length), stood: LonLat[] = [];
  const drop = (a: number, b: number) => { stood.push([middle(l.slice(a, b + 1).map((x) => x.p[0])), middle(l.slice(a, b + 1).map((x) => x.p[1]))]); gone.fill(1, a, b + 1); };
  for (let i = 0, j = 0; i < l.length; i++) {
    if (i % A_FEW === 0) yield;
    for (j = i; j + 1 < l.length && haversine(l[i].p, l[j + 1].p) <= STILL.m; ) j++;
    if (l[j].t - l[i].t >= STILL.ms) { drop(i, j); i = j; }
  }
  // the same when its positions jump about: where each twenty seconds were spent. Three of them, as one round a roundabout has its middle in one place too
  let was: { a: number; b: number; p: LonLat } | null = null, first: { a: number; b: number; p: LonLat } | null = null;
  for (let i = 0, j = 0; i < l.length; i = j) {
    yield;
    const w = Math.floor(l[i].t / SLOW.ms); while (j < l.length && Math.floor(l[j].t / SLOW.ms) === w) j++;
    const now = { a: i, b: j - 1, p: [middle(l.slice(i, j).map((x) => x.p[0])), middle(l.slice(i, j).map((x) => x.p[1]))] as LonLat };
    if (!was || haversine(was.p, now.p) >= SLOW.m) first = now;
    else if (first && first !== was && haversine(first.p, now.p) < SLOW.m * 2) {
      // not the going there and the going away in the same twenty seconds
      let a = first.a, b = now.b; while (a < b && haversine(l[a].p, first.p) > SLOW.m) a++; while (b > a && haversine(l[b].p, now.p) > SLOW.m) b--;
      if (b > a) drop(a, b);
    }
    was = now;
  }
  for (const s of at) { let a = -1, b = -1; for (let i = 0; i < l.length; i++) { if (i % A_FEW === 0) yield; if (l[i].t >= s.from - SLOW.ms && l[i].t <= s.to + SLOW.ms) { if (a < 0) a = i; b = i; } } if (a < 0) continue;
    const p: LonLat = [middle(l.slice(a, b + 1).map((x) => x.p[0])), middle(l.slice(a, b + 1).map((x) => x.p[1]))]; while (a < b && haversine(l[a].p, p) > IN_OUT_M) a++; while (b > a && haversine(l[b].p, p) > IN_OUT_M) b--;
    if (b > a) drop(a, b); }
  const line: LonLat[] = [];
  for (let i = 0; i < l.length; i++) {
    if (!gone[i]) { line.push(l[i].p); continue; }
    let j = i; while (j + 1 < l.length && gone[j + 1]) j++;
    // all of it is one place, and that only matters where they turned round there, or it is where the line begins or ends
    const p: LonLat = [middle(l.slice(i, j + 1).map((x) => x.p[0])), middle(l.slice(i, j + 1).map((x) => x.p[1]))];
    if (!i || j + 1 === l.length) line.push(p);
    else {
      const a = l[i - 1].p, b = l[j + 1].p, far = projectToSegment(p, a, b).dist, to = bearing(i > 1 ? l[i - 2].p : a, i > 1 ? a : b), on = bearing(j + 2 < l.length ? b : a, j + 2 < l.length ? l[j + 2].p : b);
      if (far > 12 && (far > IN_OUT_M || off(to, on) > 60)) line.push(p);
    }
    i = j;
  }
  return { line, stood };
}

/** Without what was driven into and straight out of again. Turning round on the road and going back isn't that, and neither is a roundabout or a loop. */
function* withoutSpurs(l: LonLat[], stood: LonLat[]): Steps<LonLat[]> {
  const by = nearIndex<LonLat>(IN_OUT_M), out: LonLat[] = []; for (const p of stood) by.add(p, p);
  for (let i = 0; i < l.length; i++) {
    if (i % 20 === 0) yield;
    out.push(l[i]); const gapOf = quick(l[i]);
    let cut = 0, far = l[i], reach = 0; const reaches = [0], fars = [far];
    for (let j = i + 1; j <= Math.min(l.length - 1, i + REACH); j++) { const d = gapOf(l[i], l[j]); if (d > IN_OUT_M) break; if (d > reach) { reach = d; far = l[j]; } reaches.push(reach); fars.push(far); }
    for (let n = reaches.length - 1; n >= 3 && !cut; n--) {
      const j = i + n; const gap = gapOf(l[i], l[j]); if (reaches[n] < 9 || gap > IN_OUT_M) continue;
      const way = bearing(l[i], fars[n]), before = i >= 4 ? bearing(l[i - 4], l[i]) : null, after = j + 4 < l.length ? bearing(l[j], l[j + 4]) : null;
      if (before != null && after != null && off(before, way) < 45 && off(after, way) > 135) continue;
      // they stood off to the side of it and then went on the same way: positions come too seldom to show the mouth of a driveway
      const aside = before != null && after != null && off(before, after) < 50 && [...by.about(l[i])].some((s) => projectToSegment(s, l[i], l[j]).dist > Math.max(8, gap / 2.2) && l.slice(i, j + 1).some((p) => gapOf(p, s) < 15));
      if (aside) { cut = n; break; }
      if (gap > 8) continue;
      let thin = true; for (let s = 1; s < n / 2 && thin; s++) thin = gapOf(l[i + s], l[j - s]) <= 14;
      if (!thin) { const kx = 111_320 * Math.cos((l[i][1] * Math.PI) / 180); let a = 0; for (let k = i; k <= j; k++) { const p = l[k], q = k === j ? l[i] : l[k + 1]; a += ((p[0] - l[i][0]) * (q[1] - l[i][1]) - (q[0] - l[i][0]) * (p[1] - l[i][1])) * kx * 111_320; } thin = Math.abs(a / 2) < 150; }
      if (!thin) for (const s of by.about(l[i])) { const d = gapOf(s, l[i]); if (d > 8 && d <= reaches[n] + 10 && l.slice(i, j + 1).some((p) => gapOf(p, s) < 20)) { thin = true; break; } }
      if (thin) cut = n;
    }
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
function* onRoadsSteps(l: LonLat[], roads: Roads, stood: LonLat[]): Steps<LonLat[]> {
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
      const short: boolean = !off || path <= 30 || (path <= IN_OUT_M * 3 && own(off).every((p) => haversine(p, l[was!.to]) <= IN_OUT_M + 20) && own(off).some((p) => stood.some((s) => haversine(p, s) < 25)));
      if (a === b && was.ahead === r.ahead && short) { /* the same road, on they go */ }
      else if (a === b && short) put(foot(was.to, a)); // turned round
      else {
        const same = a === b ? null : meet(a, b), way: LonLat[] | null = same ? [nodeOf(a, same)] : a === b ? null : (() => { const e = was!.ahead ? a.kb : a.ka, s = r.ahead ? b.ka : b.kb, x = between(roads, e, s, path * 1.5 + 40 + a.len / 2); return x && [nodeOf(a, e), ...x]; })();
        if (way && (short || path < IN_OUT_M * 3)) put(...way);
        else if (off && !short) put(foot(was.to, a), ...own(off), foot(r.from, b));
        else put(foot(was.to, a), foot(r.from, b));
      }
    }
    was = r; apart = null;
  }
  if (was) { put(foot(was.to, was.bit!)); if (apart) put(...own(apart)); }
  return out;
}

/** `runs`: the positions, each stretch recorded without a gap by itself. `at`: when they are known to have stood somewhere. */
export function* wayDrivenSteps(runs: Fix[][], bits: RoadBit[], at: { from: number; to: number }[] = []): Steps<LonLat[][]> {
  const roads = yield* roadsSteps(bits), out: LonLat[][] = [];
  for (const l of runs) {
    const { line, stood } = yield* goingSteps(l, at);
    if (line.length < 2) continue;
    const even = yield* evenSteps(yield* withoutSpurs(yield* evenSteps(line, STEP), stood), STEP);
    const way = yield* onRoadsSteps(even, roads, stood); if (way.length > 1) out.push(way);
  }
  return out;
}
export const wayDriven = (runs: Fix[][], bits: RoadBit[], at?: { from: number; to: number }[]) => straight(wayDrivenSteps(runs, bits, at));
