import { LonLat, haversine, projectToSegment } from '../geo';
import type { RoadBit } from '../driveTurns';
import { Fix, wayDriven } from '../wayDriven';

/** Made-up roads. What is passed on is the road, and standing still or a driveway leaves nothing on it. */
const M = 111_320, kx = M * Math.cos((33.3 * Math.PI) / 180), at = (x: number, y: number): LonLat => [139.5 + x / kx, -33.3 + y / M], xy = (p: LonLat) => [(p[0] - 139.5) * kx, (p[1] + 33.3) * M];
type XY = [number, number];
let S = 7; const R = () => { S = (S * 16807) % 2147483647; return S / 2147483647; }, g = () => Math.sqrt(-2 * Math.log(R() || 1e-9)) * Math.cos(6.283 * R());
beforeEach(() => { S = 7; });
/** Driven along these corners at `mps`, heard every two seconds, `noise` metres out; `stops`: at the corner with this number, for so many seconds. */
function drive(way: XY[], o: { mps?: number; noise?: number; stops?: Record<number, number>; wander?: number } = {}): Fix[] {
  const { mps = 10, noise = 2, stops = {}, wander = 3 } = o, l: Fix[] = []; let t = 1e12, left = 0;
  const put = (x: number, y: number, n = noise) => { l.push({ t, p: at(x + g() * n, y + g() * n) }); t += 2000; };
  for (let i = 1; i < way.length; i++) {
    const [a, b] = [way[i - 1], way[i]], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (; left <= d; left += mps * 2) put(a[0] + ((b[0] - a[0]) * left) / d, a[1] + ((b[1] - a[1]) * left) / d);
    left -= d; for (let s = 0; s < (stops[i] ?? 0); s += 2) put(...b, wander);
  }
  return l;
}
const road = (way: XY[], name: string, n: number): RoadBit[] => way.slice(1).flatMap((b, i) => { const a = way[i], k = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 50)); return Array.from({ length: k }, (_, j) => { const p = (f: number): LonLat => at(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f); return { a: p(j / k), b: p((j + 1) / k), name, unsealed: false, way: n }; }); });
const off = (p: LonLat, l: LonLat[]) => Math.min(...l.slice(1).map((b, i) => projectToSegment(p, l[i], b).dist));
/** how far either line goes from the other */
const apart = (a: LonLat[], b: LonLat[]) => { const walk = (l: LonLat[]) => l.slice(1).flatMap((q, i) => Array.from({ length: 10 }, (_, k): LonLat => [l[i][0] + ((q[0] - l[i][0]) * k) / 10, l[i][1] + ((q[1] - l[i][1]) * k) / 10])); return Math.max(...walk(a).map((p) => off(p, b)), ...walk(b).map((p) => off(p, a))); };
const long = (l: LonLat[]) => l.slice(1).reduce((m, p, i) => m + haversine(l[i], p), 0), line = (w: XY[]) => w.map(([x, y]) => at(x, y));
const main: XY[] = Array.from({ length: 61 }, (_, i) => [i * 50 - 1500, 60 * Math.sin(i / 5)]);
const via = (extra: XY[], k = 30): XY[] => [...main.slice(0, k + 1), ...extra, ...main.slice(k)], [mx, my] = main[30];
const inside = (l: LonLat[]) => l.map(xy).filter(([x]) => x > -1400 && x < 1400).map((p) => p.map((v) => Math.round(v * 10)).join());

describe('on a road the map has', () => {
  const bits = road(main, 'Long Road', 1), past = wayDriven([drive(main)], bits)[0];
  test('it is the road’s own line', () => { expect(apart(past.slice(1, -1), line(main))).toBeLessThan(1.5 + 50); expect(past.slice(1, -1).every((p) => off(p, line(main)) < 0.5)).toBe(true); });
  test.each<[string, XY[], Record<number, number>]>([
    ['a minute at the kerb', [[mx, my + 4]], { 31: 60 }], ['three minutes at the kerb', [[mx, my + 4]], { 31: 180 }], ['twenty-five minutes at the kerb', [[mx, my + 4]], { 31: 1500 }],
    ['a minute up a 15 m driveway', [[mx, my + 15]], { 31: 60 }], ['up a 30 m driveway', [[mx, my + 30]], { 31: 60 }], ['up a 50 m driveway', [[mx, my + 50]], { 31: 60 }],
    ['round a yard at the end of a driveway', [[mx, my + 20], [mx + 12, my + 30], [mx, my + 40], [mx - 12, my + 30], [mx, my + 20]], { 33: 40 }],
    ['in at one gate and out at the next', [[mx, my + 25], [mx + 20, my + 25]], { 32: 60 }], ['in and out without stopping', [[mx, my + 40]], {}],
  ])('%s is to the letter as if they had driven past', (_n, extra, stops) => {
    for (const noise of [0, 2, 4]) expect(inside(wayDriven([drive(via(extra), { stops, noise, mps: 8 })], bits)[0])).toEqual(inside(past));
  });
  test('positions that jump about for three minutes leave nothing either', () => { expect(inside(wayDriven([drive(main, { stops: { 30: 180 }, wander: 18 })], bits)[0])).toEqual(inside(past)); });
  test('turning round on the road: there and back is still there', () => { const l = wayDriven([drive([...main.slice(0, 41), ...main.slice(0, 40).reverse()])], bits)[0]; expect(Math.max(...l.map((p) => xy(p)[0]))).toBeGreaterThan(main[40][0] - 25); expect(long(l)).toBeGreaterThan(1900 * 2); });
  test('a corner from one road to another, and a stretch the map didn’t match', () => {
    const side: XY[] = [main[40], [main[40][0] + 30, main[40][1] + 400], [main[40][0] + 300, main[40][1] + 700]], way = [...main.slice(0, 41), ...side.slice(1)], all = [...bits, ...road(side, 'Side Road', 2)];
    expect(apart(wayDriven([drive(way)], all)[0], line(way))).toBeLessThan(12);
    expect(apart(wayDriven([drive(way)], all.filter((_, i) => i % 9))[0], line(way))).toBeLessThan(30);
  });
  test('two roads side by side: it doesn’t jump between them', () => { const l = wayDriven([drive(main, { noise: 5 })], [...bits, ...road(main.map(([x, y]) => [x, y + 16]), 'Other side', 3)])[0]; expect(long(l)).toBeLessThan(long(line(main)) * 1.02); });
});
describe('a roundabout, a loop that crosses itself and hairpins are still there', () => {
  const ring = (r: number, from: number, to: number, c: XY = [0, 0]): XY[] => Array.from({ length: 25 }, (_, i) => { const a = from + ((to - from) * i) / 24; return [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]; }), P = Math.PI;
  const ways: [string, XY[], number][] = [
    ['three quarters round a roundabout', [[0, -800], ...ring(18, -P / 2, P), [-800, 0]], 6], ['all the way round one and back', [[-2, -800], ...ring(18, -P / 2 - 0.1, P * 1.5 - 0.3), [3, -800]], 6],
    ['a loop that crosses itself', [[-800, 0], [0, 0], ...ring(60, -P / 2, P, [0, 60]), [-60, -600]], 9], ['hairpins', [[-300, 0], [200, 30], [210, 45], [200, 60], [-200, 90], [-210, 105], [-200, 120], [600, 160]], 7],
  ];
  test.each(ways)('%s', (_n, way, mps) => {
    for (const bits of [[], road(way, 'Bendy Road', 1)]) { const l = wayDriven([drive(way, { mps, noise: 1.5 })], bits)[0]; expect(apart(l, line(way))).toBeLessThan(12); expect(Math.abs(long(l) - long(line(way)))).toBeLessThan(long(line(way)) * 0.06); }
  });
  test('waiting to go in doesn’t cost the roundabout', () => { const way: XY[] = [[-2, -800], [-2, -30], ...ring(18, -P / 2 - 0.1, P * 1.5 - 0.3), [3, -800]]; expect(apart(wayDriven([drive(way, { mps: 6, stops: { 1: 30 } })], [])[0], line(way))).toBeLessThan(14); });
});
describe('where the map has no road', () => {
  test.each<[string, XY[], Record<number, number>]>([['a minute', [[mx, my]], { 31: 60 }], ['three minutes', [[mx, my]], { 31: 180 }], ['up a 15 m driveway', [[mx, my + 15]], { 31: 60 }], ['up a 30 m one', [[mx, my + 30]], { 31: 60 }], ['up a 50 m one', [[mx, my + 50]], { 31: 200 }]])('%s: a plain pass, evenly spaced', (_n, extra, stops) => {
    for (const noise of [0, 2]) {
      const l = wayDriven([drive(via(extra), { stops, noise, mps: 9 })], [])[0], gaps = l.slice(1, -1).map((p, i) => haversine(l[i], p));
      expect(Math.max(...l.map((p) => off(p, line(main))))).toBeLessThan(11); expect(Math.abs(long(l) - long(line(main)))).toBeLessThan(70); expect(Math.min(...gaps)).toBeGreaterThan(4); expect(Math.max(...gaps)).toBeLessThan(6.5);
    }
  });
});
