import type { LonLat } from '../geo';
import { beenDown, towards } from '../lampRoad';

const north: LonLat[] = Array.from({ length: 11 }, (_, i) => [138.6 + (i % 2) * 0.0004, -34.9 + i * 0.004]);

test('lit only by going along it: not by crossing it, and not by being nearby', () => {
  expect(beenDown(north, [])).toBe(false);
  expect(beenDown(north, [north])).toBe(true);
  expect(beenDown(north, [[...north].reverse()])).toBe(true);
  expect(beenDown(north, [north.slice(0, 5)])).toBe(false);
  expect(beenDown(north, [[[138.59, -34.88], [138.6, -34.88], [138.61, -34.88]]])).toBe(false);
  expect(beenDown(north, [north.map(([x, y]): LonLat => [x + 0.001, y])])).toBe(false);
});
test('the road ends at the place', () => {
  expect(towards(north, north[0])[10]).toEqual(north[0]); expect(towards(north, north[10])).toBe(north);
});
