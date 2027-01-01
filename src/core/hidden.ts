import { A_FEW, Steps } from './bySteps';
import { LonLat, haversine } from './geo';
import { nearIndex } from './nearIndex';

/**
 * What is hidden round a private spot on anything that leaves the phone, and where a road that runs into it ends.
 *
 * The circle isn't centred on the spot. Which way it is moved depends on a random number that only this phone has
 * (services/hideSecret.ts): worked out from the spot alone, anybody could undo it. There is no way to ask for a circle without it.
 */
export interface Zone { c: LonLat; r: number }
/** 32 hex digits, from the phone's secure source. */
export const isHideNumber = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f]{32}$/.test(s) && !/^0+$/.test(s);

/** How far the circle's middle is moved: always this far and the same way, however big the circle, or two sizes would tell where the spot is. */
const OFF_M = 412, MOST_M = 1030, FAR_M = 1130, CELL = 0.01;
const M = 111_195;

/** Up to four corners round the spot each have a direction of their own, and what is between them turns smoothly: a car parked a few metres further along gets the same circle, never a second one to compare. */
function towards(spot: LonLat, secret: string): [number, number] {
  const x = spot[0] / CELL, y = spot[1] / CELL, i = Math.floor(x), j = Math.floor(y), ease = (f: number) => f * f * (3 - 2 * f), u = ease(x - i), v = ease(y - j);
  let e = 0, n = 0;
  for (const [a, b, w] of [[i, j, (1 - u) * (1 - v)], [i + 1, j, u * (1 - v)], [i, j + 1, (1 - u) * v], [i + 1, j + 1, u * v]] as const) { const t = turn(`${secret} ${a} ${b}`); e += w * Math.sin(t); n += w * Math.cos(t); }
  const l = Math.hypot(e, n);
  return l > 1e-9 ? [e / l, n / l] : [0, 1];
}
const turn = (text: string) => (parseInt(sha256(text).slice(0, 12), 16) / 2 ** 48) * 2 * Math.PI;

/** A circle that surely covers `r` metres round the spot, but isn't centred on it. The same spot always gets the same circle on this phone. */
export function hideZone(spot: LonLat, r: number, secret: string): Zone {
  if (!isHideNumber(secret)) throw new Error('nothing can be hidden without this phone’s own number');
  const [e, n] = towards(spot, secret);
  let x = OFF_M * e, y = OFF_M * n, off = OFF_M;
  // a very big one is moved further, by a step that is the same everywhere: next to a smaller one it tells nothing more about the spot
  if (r > MOST_M) { const t = turn(`${secret} far`); x += FAR_M * Math.sin(t); y += FAR_M * Math.cos(t); off += FAR_M; }
  return { c: [spot[0] + x / (M * Math.max(0.05, Math.cos((spot[1] * Math.PI) / 180))), spot[1] + y / M], r: r + off };
}

/**
 * On anything shared, positions further apart than this aren't joined: nobody recorded the way between them. A drive is recorded
 * every 2 to 3 seconds, so at 110 km/h they are up to 92 m apart: two missed in a row still make a road (275 m), a tunnel or a lost signal doesn't.
 */
export const JOIN_M = 300;
export function* joinedSteps(line: LonLat[]): Steps<LonLat[][]> {
  const out: LonLat[][] = [];
  let run: LonLat[] = [], n = 0;
  for (const p of line) { if (++n % A_FEW === 0) yield; if (run.length && haversine(run[run.length - 1], p) > JOIN_M) { out.push(run); run = []; } run.push(p); }
  if (run.length) out.push(run);
  return out;
}

/**
 * What a circle hides is never cut out as a circle: every square of the ground it touches is hidden whole. The squares are the same for
 * everybody, about 2.2 km each way, so where roads stop says which squares, and no more, however many trips are looked at together.
 */
const SQUARE = 0.02;
const rowOf = (lat: number) => Math.floor(lat / SQUARE);
const wide = (row: number) => SQUARE / Math.max(0.05, Math.cos((Math.round((row + 0.5) * SQUARE) * Math.PI) / 180));
export interface Area { has: (p: LonLat) => boolean; size: number }
export function areaOf(zones: Zone[]): Area {
  const squares = new Set<string>();
  for (const { c, r } of zones) {
    const dy = r / M, k = M * Math.max(0.05, Math.cos((c[1] * Math.PI) / 180)), dx = r / k;
    for (let j = rowOf(c[1] - dy); j <= rowOf(c[1] + dy); j++) for (let w = wide(j), i = Math.floor((c[0] - dx) / w); i <= Math.floor((c[0] + dx) / w); i++) {
      const x = Math.max(i * w, Math.min((i + 1) * w, c[0])), y = Math.max(j * SQUARE, Math.min((j + 1) * SQUARE, c[1]));
      if (Math.hypot((x - c[0]) * k, (y - c[1]) * M) <= r * 1.002) squares.add(`${i} ${j}`);
    }
  }
  return { size: squares.size, has: (p) => { const j = rowOf(p[1]); return squares.has(`${Math.floor(p[0] / wide(j))} ${j}`); } };
}

/** A stretch of a line outside the area; `from` and `to`: it begins, or ends, because of the area. */
export interface Stretch<L = LonLat[]> { line: L; from: boolean; to: boolean }
const between = (a: LonLat, b: LonLat, f: number): LonLat => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
/** Where a step crosses the squares' edges one way (`k` 0: those running north, 1: those running east). */
const edges = (a: LonLat, b: LonLat, k: 0 | 1, g: number): LonLat[] => {
  const at: number[] = [];
  for (let v = Math.ceil(Math.min(a[k], b[k]) / g); v * g <= Math.max(a[k], b[k]); v++) { const f = (v * g - a[k]) / (b[k] - a[k]); if (f > 0 && f < 1) at.push(f); }
  return at.sort((x, y) => x - y).map((f) => between(a, b, f));
};
export function* outsideSteps(l: LonLat[], area: Area): Steps<Stretch[]> {
  if (!area.size) return l.length > 1 ? [{ line: l, from: false, to: false }] : [];
  const out: Stretch[] = [];
  let line: LonLat[] = [], from = false, n = 0;
  for (let i = 1; i < l.length; i++) {
    if (i % A_FEW === 0) yield;
    const rows = [l[i - 1], ...edges(l[i - 1], l[i], 1, SQUARE), l[i]];
    for (let r = 1; r < rows.length; r++) {
      const w = wide(rowOf((rows[r - 1][1] + rows[r][1]) / 2)), all = [rows[r - 1], ...edges(rows[r - 1], rows[r], 0, w), rows[r]];
      for (let x = 1; x < all.length; x++) {
        if (++n % (A_FEW * 5) === 0) yield;
        // where it crosses into the next square is only a point of the line when it stops or starts there
        if (area.has(between(all[x - 1], all[x], 0.5))) { if (line.length) { if (line[line.length - 1] !== all[x - 1]) line.push(all[x - 1]); if (line.length > 1) out.push({ line, from, to: true }); } line = []; from = true; }
        else { if (!line.length) line = [all[x - 1]]; if (all[x] === l[i]) line.push(all[x]); }
      }
    }
  }
  if (line.length > 1) out.push({ line, from, to: false });
  return out;
}

/** A road running straight out of the area points back into it. So it starts at its first real turn: this many degrees, looked at over so many metres; or so far on, when it has none. */
const TURN = 30, LOOK_M = 200;
export const MOST_ON_M = 2000;
const heading = (a: LonLat, b: LonLat) => Math.atan2((b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180), b[1] - a[1]);
/** How far along it that is, in metres. Null when the line is over before it. */
export function turnAt(l: LonLat[]): number | null {
  const s = [0]; for (let i = 1; i < l.length && s[i - 1] < MOST_ON_M + 2 * LOOK_M; i++) s.push(s[i - 1] + haversine(l[i - 1], l[i]));
  const total = s[s.length - 1]; let k = 1, q = 1;
  if (l.length < 2 || total <= LOOK_M) return null;
  const upTo = (m: number, i: number) => between(l[i - 1], l[i], Math.min(1, (m - s[i - 1]) / (s[i] - s[i - 1] || 1)));
  while (q < s.length - 1 && s[q] < LOOK_M) q++;
  const first = heading(l[0], upTo(LOOK_M, q));
  for (let m = 0; m < MOST_ON_M; m += 50) {
    if (m + LOOK_M > total) return null;
    while (k < s.length - 1 && s[k] < m) k++;
    while (q < s.length - 1 && s[q] < m + LOOK_M) q++;
    const d = heading(upTo(m, k), upTo(m + LOOK_M, q)) - first;
    if (Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) > (TURN * Math.PI) / 180) return m;
  }
  return total > MOST_ON_M ? MOST_ON_M : null;
}
/** The line from so many metres on. */
export function onFrom(l: LonLat[], m: number): LonLat[] {
  if (!m) return l;
  for (let i = 1, s = 0; i < l.length; i++) { const d = haversine(l[i - 1], l[i]); if (s + d > m) return [between(l[i - 1], l[i], (m - s) / d), ...l.slice(i)]; s += d; }
  return [];
}
/** The stretches of a trip, in order, each begun and ended at a turn where the area cut it. One that is over before it turns goes, and the next, after a gap, is taken to go on the same way. */
export const turnedSteps = (all: Stretch[]): Steps<LonLat[][]> => turnedBy(all, function* (l) { const m = turnAt(l); return m == null ? null : onFrom(l, m); });
/** The same for lines of anything: `turned` gives one from its first turn on, or null when it is over before it. */
export function* turnedBy<T>(all: Stretch<T[]>[], turned: (line: T[]) => Steps<T[] | null>): Steps<T[][]> {
  let list = all;
  for (let way = 0; way < 2; way++) { // from the start, then from the end
    let on = false; const next: Stretch<T[]>[] = [];
    for (const x of list) {
      yield;
      if (!x.from && !on) { on = false; next.push(x); continue; }
      const line = yield* turned(x.line); on = line == null && !x.to;
      if (line) next.push({ ...x, line });
    }
    list = next.map((x) => ({ line: x.line.slice().reverse(), from: x.to, to: x.from })).reverse();
  }
  return list.map((x) => x.line).filter((l) => l.length > 1);
}

// ───────────────────────── long stops inside a trip
/** Stopped for this long, it may have been at somebody's door: both sides are hidden, as the ends of a trip are. */
export const PAUSE_MS = 30 * 60_000;
const STAY_M = 150, POOR_M = 60, MIN = 60_000;
/** Time near one spot is added up over the whole trip: this near it, for this long altogether, in visits long enough that it wasn't just passed. The second is for wandering about one place, as on a farm. */
const ABOUT = [{ m: STAY_M, all: PAUSE_MS, visit: 8 * MIN }, { m: 300, all: 105 * MIN, visit: 12 * MIN }], WIDEST = 300, AWAY_MS = 3.5 * MIN;
export interface Moment { t: number | null; p: LonLat; acc?: number | null }
type Timed = Moment & { t: number };
const isGood = (x: Moment) => (x.acc ?? 0) <= POOR_M;
/**
 * Where a trip stood still for half an hour or more, or wasn't recorded for as long: the places on both sides of it, whatever is nearby.
 * In the order they were recorded; with no times, every place where one recording ends and the next begins (`part`) counts.
 * `rule`: how long is long; everything shared goes by half an hour, and a drive passed on by less as well (core/shareStops.ts).
 * `minutes`: where each minute was spent, when that has been worked out already (services/tripEnds.ts); `l` may then be only the first and last of each.
 */
export function* pausesSteps(l: (Moment & { part?: unknown })[], minutes?: Timed[], rule: { pause: number; stay: number; about: { m: number; all: number; visit: number }[] } = { pause: PAUSE_MS, stay: STAY_M, about: ABOUT }): Steps<LonLat[]> {
  const out: LonLat[] = [], add = (ps: LonLat[], apart = 5) => { for (const p of ps) if (!out.some((q) => haversine(p, q) < apart)) out.push(p); };
  const timed = l.filter((x): x is Timed => x.t != null), good = timed.filter(isGood), each = minutes ?? (yield* minutesSteps(timed));
  for (const some of [l, good] as (Moment & { part?: unknown })[][]) for (let i = 1; i < some.length; i++) {
    if (i % A_FEW === 0) yield;
    const a = some[i - 1], b = some[i];
    if (a.t == null || b.t == null ? a.part !== b.part : b.t - a.t >= rule.pause) add([a.p, b.p]);
  }
  // standing there with the recording going: by the good positions alone, and again by where each minute was spent, which one that jumps away doesn't change
  yield* stoodSteps(good, add, rule);
  yield* stoodSteps(each, add, rule);
  const about = nearIndex<number>(WIDEST), tried = nearIndex<LonLat>(15), there = new Uint8Array(each.length);
  for (const [i, x] of each.entries()) { if (i % A_FEW === 0) yield; about.add(x.p, i); }
  for (const x of each) {
    yield;
    if ([...tried.about(x.p)].some((p) => haversine(p, x.p) < 15)) continue;
    tried.add(x.p, x.p);
    const close = [...about.about(x.p)].map((k) => ({ k, d: haversine(each[k].p, x.p) })).sort((a, b) => a.k - b.k);
    for (const r of rule.about) {
      const visits: { from: number; to: number }[] = [];
      for (const { k, d } of close) {
        if (d > r.m) continue;
        const v = visits[visits.length - 1];
        // with nothing recorded between the two it never left
        if (v && (k === v.to + 1 || each[k].t - each[v.to].t <= AWAY_MS)) v.to = k; else visits.push({ from: k, to: k });
      }
      const long = visits.filter((v) => each[v.to].t - each[v.from].t + MIN >= r.visit);
      if (long.reduce((n, v) => n + each[v.to].t - each[v.from].t + MIN, 0) < r.all) continue;
      for (const v of long) for (let k = v.from; k <= v.to; k++) there[k] = 1;
    }
  }
  for (const [i, x] of each.entries()) if (there[i]) { if (i % A_FEW === 0) yield; add([x.p], 60); }
  return out;
}
/** Where each minute was spent: the middle of its good positions, or of the poor ones when it has no other. */
function* minutesSteps(l: Timed[]): Steps<Timed[]> {
  const out: Timed[] = [], middle = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1];
  for (let i = 0, j = 0; i < l.length; i = j) {
    const minute = Math.floor(l[i].t / MIN);
    while (j < l.length && Math.floor(l[j].t / MIN) === minute) { if (++j % A_FEW === 0) yield; }
    const all = l.slice(i, j), good = all.filter(isGood), some = good.length ? good : all;
    out.push({ t: some[some.length >> 1].t, p: [middle(some.map((x) => x.p[0])), middle(some.map((x) => x.p[1]))] });
  }
  return out;
}
/** Half an hour or more without leaving the same spot. */
function* stoodSteps(l: Timed[], add: (ps: LonLat[]) => void, { pause, stay }: { pause: number; stay: number }): Steps<void> {
  let s = 0, held: { from: number; to: number } | null = null;
  const done = () => { if (held) add([l[held.from].p, l[(held.from + held.to) >> 1].p, l[held.to].p]); held = null; };
  for (let i = 0, n = 0; i < l.length; i++) {
    if (i % A_FEW === 0) yield;
    while (haversine(l[s].p, l[i].p) > stay) { s++; if (++n % A_FEW === 0) yield; }
    if (l[i].t - l[s].t >= pause) { if (held && s <= held.to) held.to = i; else { done(); held = { from: s, to: i }; } }
  }
  done();
}
/** With only the line and the times of a trip left: did it take much longer than going that far does? Then it stood somewhere, and where can't be told. */
export const stoodSomewhere = (metres: number, ms: number, walk: boolean) => ms > 20 * MIN + 3600_000 * (walk ? metres / 4000 : Math.min(metres, 20_000) / 50_000 + Math.max(0, metres - 20_000) / 90_000);

// ───────────────────────── SHA-256 (FIPS 180-4), at once: the phone's own only answers later, and circles are worked out inside small steps
const K: number[] = [], H: number[] = [];
for (let n = 2; K.length < 64; n++) { let prime = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; } if (!prime) continue; const part = (x: number) => ((x - Math.floor(x)) * 2 ** 32) | 0; if (H.length < 8) H.push(part(Math.sqrt(n))); K.push(part(Math.cbrt(n))); }
/** Of plain letters and digits, as hex. */
export function sha256(text: string): string {
  const bytes = Array.from(text, (c) => c.charCodeAt(0) & 255), bits = bytes.length * 8, h = H.slice(), w = new Int32Array(64), rot = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  bytes.push(0x80); while (bytes.length % 64 !== 56) bytes.push(0);
  bytes.push(0, 0, 0, 0, (bits >>> 24) & 255, (bits >>> 16) & 255, (bits >>> 8) & 255, bits & 255);
  for (let o = 0; o < bytes.length; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = (bytes[o + i * 4] << 24) | (bytes[o + i * 4 + 1] << 16) | (bytes[o + i * 4 + 2] << 8) | bytes[o + i * 4 + 3];
    for (let i = 16; i < 64; i++) { const a = w[i - 15], b = w[i - 2]; w[i] = (w[i - 16] + (rot(a, 7) ^ rot(a, 18) ^ (a >>> 3)) + w[i - 7] + (rot(b, 17) ^ rot(b, 19) ^ (b >>> 10))) | 0; }
    let [a, b, c, d, e, f, g, z] = h;
    for (let i = 0; i < 64; i++) {
      const t = (z + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0, s = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      z = g; g = f; f = e; e = (d + t) | 0; d = c; c = b; b = a; a = (t + s) | 0;
    }
    [a, b, c, d, e, f, g, z].forEach((x, i) => { h[i] = (h[i] + x) | 0; });
  }
  return h.map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
}
