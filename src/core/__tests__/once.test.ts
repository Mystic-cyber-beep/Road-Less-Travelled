import { LonLat, haversine } from '../geo';
import { SAME, onceEach } from '../once';

const M = 1 / 111_195, K = M / Math.cos((-35 * Math.PI) / 180), at = (x: number, y: number): LonLat => [138.6 + x * K, -35 + y * M];
const way = (from: number, to: number, y = 0, step = 1.5): LonLat[] => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => at(from + i * step, y));
const long = (l: LonLat[]) => l.reduce((s, p, i) => (i ? s + haversine(l[i - 1], p) : 0), 0), all = (ls: LonLat[][]) => ls.reduce((s, l) => s + long(l), 0);

test('the first time along is whole, to the point; again a few metres off adds nothing', () => {
  const o = onceEach(), a = way(0, 400); expect(o(a)).toEqual([a]);
  for (const off of [0, 3, -5]) expect(o(way(0, 400, off))).toEqual([]);
  expect(o(way(0, 400, 1).reverse())).toEqual([]);
});
test('a walk that goes on somewhere new keeps that part, joined to what is there', () => {
  const o = onceEach(); o(way(0, 200)); const b = [...way(0, 200), ...Array.from({ length: 100 }, (_, i) => at(200, i * 1.5))], out = o(b);
  expect(out).toHaveLength(1); expect(all(out)).toBeGreaterThan(130); expect(haversine(out[0][0], at(200, 0))).toBeLessThan(3 * SAME); expect(out[0][out[0].length - 1]).toEqual(b[b.length - 1]);
});
test('another street is another street; a wobble between is not', () => {
  const o = onceEach(); o(way(0, 400)); expect(all(o(way(0, 400, 45)))).toBeCloseTo(all([way(0, 400, 45)]), 0);
  expect(o([...way(0, 200), at(203, 19), at(206, 19), ...way(210, 400)])).toEqual([]);
});
test('out and back, a walk of long straight steps, and too short a one', () => {
  const o = onceEach(), a = [...way(0, 100), ...way(0, 100).reverse()]; expect(o(a)).toEqual([a]);
  expect(all(o([at(0, 0), at(900, 0)]))).toBeGreaterThan(740); expect(o([at(5, 5)])).toEqual([]);
});
test('years of it: a long walk is quick, and what the map draws stays what the streets come to', () => {
  const o = onceEach(); let kept = 0, longest = 0;
  for (let w = 0; w < 300; w++) { const l = Array.from({ length: 2000 }, (_, i) => at((i * 1.5 + w) % 3000, (w % 6) * 60 + ((w * 7) % 5))), t = performance.now(); kept += all(o(l)); if (w > 6) longest = Math.max(longest, performance.now() - t); }
  expect(kept).toBeLessThan(6 * 3000 * 2.6); expect(longest).toBeLessThan(40);
});
