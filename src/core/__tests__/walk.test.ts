import { looksLikeVehicle, walkDistance } from '../walk';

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
