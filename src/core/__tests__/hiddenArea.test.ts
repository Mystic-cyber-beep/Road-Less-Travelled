import { LonLat, haversine } from '../geo';
import { EARLY_M, HiddenArea, INSIDE_M, hiddenAreas, inHidden, newArea } from '../hiddenArea';
import { shouldSend, Sent } from '../live';

/** Chance that comes out the same every time. */
const dice = (n: number) => () => { n = (n + 0x6d2b79f5) | 0; let t = Math.imul(n ^ (n >>> 15), 1 | n); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const HOME: LonLat = [138.6, -34.9], K = Math.cos((HOME[1] * Math.PI) / 180);
const at = (x: number, y: number): LonLat => [HOME[0] + x / (111_320 * K), HOME[1] + y / 110_574];
const xy = (p: LonLat): [number, number] => [(p[0] - HOME[0]) * 111_320 * K, (p[1] - HOME[1]) * 110_574];

test('somewhere private is always well inside, and never in the middle', () => {
  const d = dice(1);
  for (let i = 0; i < 2000; i++) {
    const a = newArea(HOME, d), off = haversine(a.at, HOME);
    expect(a.r - off).toBeGreaterThanOrEqual(INSIDE_M - 3); expect(off).toBeGreaterThan(240); expect(off).toBeLessThan(460);
  }
});
test('once made it stays: the same place again, a few doors away, or after being gone, never makes a new one', () => {
  for (let i = 0; i < 300; i++) {
    const d = dice(i), one = hiddenAreas([HOME], [], d);
    expect(hiddenAreas([HOME], one.all, d)).toEqual(one);
    for (const [x, y] of [[100, 0], [-100, 0], [0, 100], [0, -100], [20, 30]]) expect(hiddenAreas([HOME, at(x, y)], one.all, d)).toEqual(one);
    const away = hiddenAreas([at(9000, 0)], one.all, d); expect(away.now).toHaveLength(1); expect(away.all).toHaveLength(2);
    expect(hiddenAreas([HOME], away.all, d).now).toEqual(one.now);
  }
});
test('an area already there is used again only for somewhere at least 450 m inside its edge: otherwise one is made for it', () => {
  const had: HiddenArea[] = [{ at: HOME, r: 1000 }];
  expect(hiddenAreas([at(545, 0)], had, dice(3)).all).toEqual(had);
  const more = hiddenAreas([at(560, 0)], had, dice(3)); expect(more.all).toHaveLength(2); expect(more.now).toEqual([more.all[1]]);
  const d = dice(4); let all: HiddenArea[] = [];
  for (let i = 0; i < 400; i++) { const p = at((d() - 0.5) * 6000, (d() - 0.5) * 6000), x = hiddenAreas([p], all, d); all = x.all; expect(Math.max(...x.now.map((a) => a.r - haversine(a.at, p)))).toBeGreaterThanOrEqual(450); }
});
test('a position that might be inside counts as inside', () => {
  const a: HiddenArea = { at: HOME, r: 800 };
  expect(inHidden(at(850, 0), 10, [a])).toBe(false); expect(inHidden(at(850, 0), 60, [a])).toBe(true); expect(inHidden(at(850, 0), null, [a])).toBe(true);
});

// ───────── How far out is the best guess at home from where people are last seen and first seen?
/** Twenty ways to or from home. `grid`: streets at right angles, as in a suburb. `straight`: straight in. */
function road(kind: 'grid' | 'straight', d: () => number): [number, number][] {
  const far = 2600;
  if (kind === 'straight') { const w = d() * 2 * Math.PI; return [[Math.sin(w) * far, Math.cos(w) * far], [0, 0]]; }
  // the last turns are on streets 90 to 200 m apart
  const out: [number, number][] = [[0, 0]]; let x = 0, y = 0, across = d() < 0.5; const sx = d() < 0.5 ? -1 : 1, sy = d() < 0.5 ? -1 : 1;
  while (Math.hypot(x, y) < far) { const go = 90 + Math.floor(d() * 5) * 110; if (across) x += sx * go; else y += sy * go; out.push([x, y]); across = !across; }
  return out.reverse();
}
/** What the other person gets to see of one trip: the last point before home, or the first one after it. */
function edge(line: [number, number][], hidden: (p: LonLat, acc: number) => boolean, d: () => number, leaving: boolean): [number, number] | null {
  const pts: [number, number][] = [], speed = 11 + d() * 6;
  for (let i = 1; i < line.length; i++) { const [a, b] = [line[i - 1], line[i]], m = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(m / speed)); for (let k = 0; k < n; k++) pts.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); }
  if (leaving) pts.reverse();
  let last: Sent | null = null; const seen: [number, number][] = [];
  pts.forEach((p, i) => {
    const acc = 5 + d() * 12, q = at(p[0] + (d() - 0.5) * acc, p[1] + (d() - 0.5) * acc), now = i * 1000 + 1e12;
    if (hidden(q, acc)) return;
    if (!shouldSend(last, now, { lat: q[1], lon: q[0], moving: true })) return;
    last = { at: now, lat: q[1], lon: q[0], moving: true }; seen.push(xy(q));
  });
  // (somebody watching all the time has written the last point down before it is deleted: it counts)
  return (leaving ? seen[0] : seen[seen.length - 1]) ?? null;
}
/** The circle that fits the edges best: its middle. */
function middle(es: [number, number][]): [number, number] {
  let m = [0, 0, 0, 0, 0, 0, 0, 0, 0]; const v = [0, 0, 0];
  for (const [x, y] of es) { const r = [x, y, 1], z = x * x + y * y; for (let i = 0; i < 3; i++) { v[i] += r[i] * z; for (let j = 0; j < 3; j++) m[i * 3 + j] += r[i] * r[j]; } }
  const det = (q: number[]) => q[0] * (q[4] * q[8] - q[5] * q[7]) - q[1] * (q[3] * q[8] - q[5] * q[6]) + q[2] * (q[3] * q[7] - q[4] * q[6]), D = det(m);
  const put = (c: number) => { const q = [...m]; for (let i = 0; i < 3; i++) q[i * 3 + c] = v[i]; return det(q) / D; };
  return [put(0) / 2, put(1) / 2];
}
function measure(kind: 'grid' | 'straight', way: 'before' | 'now') {
  const fit: number[] = [], near: number[] = [];
  for (let home = 0; home < 120; home++) {
    const d = dice(home * 77 + 5), areas = [newArea(HOME, d)], hidden = way === 'before' ? (p: LonLat) => haversine(p, HOME) < 500 : (p: LonLat, acc: number) => inHidden(p, acc, areas);
    // coming home, it ends a little before the edge, by chance. Going out, it can be started from that far away and not before
    const es = Array.from({ length: 20 }, (_, i) => { const out = i % 2 === 1, early = way === 'before' ? 0 : out ? EARLY_M : d() * EARLY_M; return edge(road(kind, d), (p, acc) => hidden(p, acc + early), d, out); }).filter((e) => e != null);
    fit.push(Math.hypot(...middle(es))); near.push(Math.min(...es.map((e) => Math.hypot(...e))));
  }
  const half = (x: number[], q = 0.5) => Math.round(x.sort((a, b) => a - b)[Math.floor(x.length * q)]);
  return { circle: half(fit), circleBest: half(fit, 0.1), nearest: half(near, 0) };
}
test('after twenty comings and goings, how far out the best guess at home is', () => {
  const r = { before: { grid: measure('grid', 'before'), straight: measure('straight', 'before') }, now: { grid: measure('grid', 'now'), straight: measure('straight', 'now') } };
  if (process.env.SAY) console.log(JSON.stringify(r, null, 1));
  // the middle of the circle said where home was; now it doesn't
  expect(r.before.grid.circle).toBeLessThan(60); expect(r.before.straight.circle).toBeLessThan(60);
  expect(r.now.grid.circle).toBeGreaterThan(200); expect(r.now.straight.circle).toBeGreaterThan(200);
  expect(r.now.grid.nearest).toBeGreaterThan(INSIDE_M - 30);
  // (hard to find, never impossible: docs/LIVE_SWITCH_ON.md says so)
});
