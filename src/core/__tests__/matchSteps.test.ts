/** Matching in small steps, and searching no further than can change the answer: the very same roads as before, for far less work. */
import { createHash } from 'crypto';
import { gauss, rng } from './helpers';
import { GpsPoint, matchSteps, matchTrack } from '../matcher';
import { MinHeap, RoadNetwork, Way } from '../roads';

const N = 26;
/** A made-up town: bent streets, dead ends, one-ways, roads in two halves, and streets that don't join. */
function town(r: () => number) {
  const S = 0.0018, jig = Array.from({ length: N * N }, () => [(r() - 0.5) * 0.0009, (r() - 0.5) * 0.0009]);
  const at = (i: number, j: number): [number, number] => [138.6 + i * S + jig[i * N + j][0], -34.95 + j * S + jig[i * N + j][1]];
  const ways: Way[] = []; let id = 1, extra = 1e6;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) for (const [a, b] of [[1, 0], [0, 1]]) {
    if (i + a >= N || j + b >= N || r() < 0.12) continue;
    const p = at(i, j), q = at(i + a, j + b), mid: [number, number] = [(p[0] + q[0]) / 2 + (r() - 0.5) * 0.0004, (p[1] + q[1]) / 2 + (r() - 0.5) * 0.0004];
    const n0 = i * N + j + 1, n1 = (i + a) * N + j + b + 1, ow = r() < 0.1 ? (r() < 0.5 ? 1 as const : -1 as const) : undefined;
    ways.push({ id: id++, n: [n0, extra++, n1], c: [p, mid, q], h: 'residential', ow });
    if (r() < 0.08) ways.push({ id: id++, n: [n0, extra++, n1], c: [[p[0] + 1e-4, p[1] + 1e-4], [mid[0] + 1.5e-4, mid[1] + 1.5e-4], [q[0] + 1e-4, q[1] + 1e-4]], h: 'primary', ow: 1 });
  }
  return { net: new RoadNetwork(ways), at };
}
/** Wandering through it, a position every `gap` metres, some of them well off and now and then none for a while. */
function trip(seed: number, gap: number): { net: RoadNetwork; pts: GpsPoint[] } {
  const r = rng(seed * 100 + gap), { net, at } = town(r), pts: GpsPoint[] = [];
  let i = 3 + Math.floor(r() * 20), j = 3 + Math.floor(r() * 20), t = 1.7e12, left = 0, p = at(i, j);
  for (let k = 0; k < 60 && pts.length < 250; k++) {
    const [di, dj] = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(r() * 4)];
    if (i + di < 0 || j + dj < 0 || i + di >= N || j + dj >= N) continue;
    i += di; j += dj;
    const q = at(i, j), L = Math.hypot((q[0] - p[0]) * 91_000, (q[1] - p[1]) * 110_900); let s = left;
    for (; s < L; s += gap) { const f = s / L, bad = r() < 0.02 ? 12 : 1; pts.push({ lon: p[0] + (q[0] - p[0]) * f + gauss(r) * 5e-5 * bad, lat: p[1] + (q[1] - p[1]) * f + gauss(r) * 5e-5 * bad, t, acc: 4 + r() * 25, speed: 15, heading: null }); t += (gap / 15) * 1000 * (r() < 0.01 ? 40 : 1); }
    left = s - L; p = q;
  }
  return { net, pts };
}
const all = [8, 25, 60, 110, 170, 260, 500, 900].flatMap((gap) => [1, 2, 3].map((seed) => trip(seed, gap)));

test('24 trips light exactly the roads they did when every search went to its limit', () => {
  const h = createHash('sha256');
  for (const { net, pts } of all) { const r = matchTrack(net, pts); h.update(JSON.stringify([[...r.explored], r.path, r.unmatched, r.usedFixes])); }
  // made by the version before (build 157)
  expect(h.digest('hex').slice(0, 32)).toBe('8e44c2aa1ff117e8692e6c5fa807cd60');
});

test('never far between two places to stop, however far apart the positions are', () => {
  const pop = MinHeap.prototype.pop; let n = 0, most = 0, total = 0;
  MinHeap.prototype.pop = function (this: MinHeap<unknown>) { n++; total++; return pop.call(this); } as typeof pop;
  try { for (const { net, pts } of all) for (const it = matchSteps(net, pts); !it.next().done;) { most = Math.max(most, n); n = 0; } } finally { MinHeap.prototype.pop = pop; }
  expect(total).toBeGreaterThan(20_000);
  expect(most).toBeLessThanOrEqual(64);
});
