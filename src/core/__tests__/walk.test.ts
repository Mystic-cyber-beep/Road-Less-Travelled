import { looksLikeVehicle, walkDistance } from '../walk';
import { gauss, m as metres, rng } from './helpers';

const M = 1 / 111_320; // degrees of latitude per metre
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);

test('a 1 km walk with GPS noise measures about 1 km', () => {
  const fixes = [];
  for (let i = 0; i <= 700; i++) fixes.push({ lon: 138.6 + rnd() * 6 * M, lat: -34.9 + (i * 1000 / 700) * M + rnd() * 6 * M, t: i * 1000, acc: 8 });
  const d = walkDistance(fixes);
  expect(d).toBeGreaterThan(900);
  expect(d).toBeLessThan(1150);
});

test('standing still for ten minutes adds almost nothing', () => {
  const fixes = [];
  for (let i = 0; i <= 600; i++) fixes.push({ lon: 138.6 + rnd() * 10 * M, lat: -34.9 + rnd() * 10 * M, t: i * 1000, acc: 12 });
  expect(walkDistance(fixes)).toBeLessThan(60);
});

test('jumps and poor fixes are ignored; vehicle speeds are noticed', () => {
  const fixes = [
    ...Array.from({ length: 10 }, (_, i) => ({ lon: 138.6, lat: -34.9, t: i * 1000, acc: 5 })),
    { lon: 138.6, lat: -34.9 + 500 * M, t: 12000, acc: 5 }, // 100 m/s jump
    { lon: 138.6, lat: -34.9 + 200 * M, t: 30000, acc: 80 }, // poor fix
    ...Array.from({ length: 10 }, (_, i) => ({ lon: 138.6, lat: -34.9 + 20 * M, t: 40000 + i * 1000, acc: 5 })),
  ];
  expect(walkDistance(fixes)).toBeCloseTo(20, 0);
  expect(looksLikeVehicle(5000, 10 * 60_000)).toBe(true);
  expect(looksLikeVehicle(800, 10 * 60_000)).toBe(false);
});

test.each([1, 3])('short walks measure right with a fix every %i s: the ends aren’t cut off', (dt) => {
  // GPS wobble that drifts, 4 m, over many made-up walks: the average must be right, not 20 m short
  for (const secs of [60, 120, 300]) {
    let sum = 0;
    for (let s = 1; s <= 30; s++) {
      const r = rng(s * 77), k = 0.98 ** dt, w = 4 * Math.sqrt(1 - k * k);
      let ex = gauss(r) * 4, ey = gauss(r) * 4;
      sum += walkDistance(Array.from({ length: secs / dt + 1 }, (_, i) => {
        ex = ex * k + gauss(r) * w; ey = ey * k + gauss(r) * w;
        const [lon, lat] = metres(i * dt * 1.3 + ex, ey);
        return { lon, lat, t: 1.7e12 + i * dt * 1000, acc: 7 };
      }));
    }
    expect(Math.abs(sum / 30 - secs * 1.3)).toBeLessThan(3);
  }
});
