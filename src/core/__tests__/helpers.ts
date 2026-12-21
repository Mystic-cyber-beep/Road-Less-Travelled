import { LonLat } from '../geo';
import { GpsPoint } from '../matcher';
import { Way } from '../roads';

/** Local metric frame around Adelaide so tests read naturally in metres. */
export const ORIGIN: LonLat = [138.6, -34.92];
const KX = 111320 * Math.cos((ORIGIN[1] * Math.PI) / 180);
const KY = 110574;
export const m = (x: number, y: number): LonLat => [ORIGIN[0] + x / KX, ORIGIN[1] + y / KY];
export const toM = (p: LonLat): [number, number] => [(p[0] - ORIGIN[0]) * KX, (p[1] - ORIGIN[1]) * KY];

let nodeSeq = 1000;
/** Build a way through metric points; shared node ids can be passed to connect ways. */
export function way(id: number, pts: [number, number][], opts: Partial<Way> & { nodes?: number[] } = {}): Way {
  const nodes = opts.nodes ?? pts.map(() => nodeSeq++);
  return { id, n: nodes, c: pts.map(([x, y]) => m(x, y)), h: opts.h ?? 'residential', nm: opts.nm, ow: opts.ow, us: opts.us, fw: opts.fw };
}

/** Deterministic PRNG. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

export function gauss(r: () => number) {
  const u = Math.max(1e-9, r()), v = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/**
 * Simulate driving along a metric polyline at `speed` m/s, one fix per `dt` s, with
 * Gaussian noise of `noise` metres.
 */
export function drive(path: [number, number][], opts: { speed?: number; dt?: number; noise?: number; seed?: number; t0?: number } = {}): GpsPoint[] {
  const speed = opts.speed ?? 14, dt = opts.dt ?? 1, noise = opts.noise ?? 5;
  const r = rng(opts.seed ?? 42);
  const out: GpsPoint[] = [];
  let t = opts.t0 ?? 1_700_000_000_000;
  let carry = 0;
  for (let i = 1; i < path.length; i++) {
    const [x0, y0] = path[i - 1], [x1, y1] = path[i];
    const L = Math.hypot(x1 - x0, y1 - y0);
    let s = carry;
    while (s <= L) {
      const f = s / L;
      const x = x0 + (x1 - x0) * f + gauss(r) * noise;
      const y = y0 + (y1 - y0) * f + gauss(r) * noise;
      const [lon, lat] = m(x, y);
      out.push({ lon, lat, t, acc: noise * 1.5, speed });
      t += dt * 1000;
      s += speed * dt;
    }
    carry = s - L;
  }
  return out;
}
