import { A_FEW, Steps } from './bySteps';
import { LonLat, haversine } from './geo';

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

/** Lines fixed on the ground, some 550 m apart. A road cut by a circle ends where it crosses one of these, never where the circle does: ends all round a circle would draw it. */
const MARK = 0.005;
const across = (lat: number) => MARK / Math.max(0.05, Math.cos((Math.round(lat) * Math.PI) / 180));
/** The line with a point wherever it crosses one of them, and which points those are. */
export function* marksSteps(l: LonLat[]): Steps<{ line: LonLat[]; marks: Set<LonLat> }> {
  const line: LonLat[] = l.slice(0, 1), marks = new Set<LonLat>();
  for (let i = 1; i < l.length; i++) {
    if (i % A_FEW === 0) yield;
    const a = l[i - 1], b = l[i], g = [across(a[1]), MARK], at: number[] = [];
    for (const k of [0, 1]) for (let v = Math.ceil(Math.min(a[k], b[k]) / g[k]); v * g[k] <= Math.max(a[k], b[k]); v++) { const f = (v * g[k] - a[k]) / (b[k] - a[k]); if (f > 0 && f < 1) at.push(f); if (at.length % 200 === 199) yield; }
    for (const f of at.sort((p, q) => p - q)) { const p: LonLat = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; marks.add(p); line.push(p); }
    line.push(b);
  }
  return { line, marks };
}
/** Is one of them between these two? For what is drawn from the recorded positions themselves (core/tripFilm.ts). */
export const crosses = (a: LonLat, b: LonLat): boolean => { const g = across(a[1]); return Math.floor(a[0] / g) !== Math.floor(b[0] / g) || Math.floor(a[1] / MARK) !== Math.floor(b[1] / MARK); };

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
