import { Gathered, gatherNow } from '../mapPins';
const at = (s: number, dx = 0, zoom = 9): Gathered => ({ bounds: [138 + dx, -35, 139 + dx, -34], zoom, at: 1_000_000 + s * 1000 });

test('following a trip zoomed well out: once every 15 seconds, however often the map settles', () => {
  let last: Gathered | null = null, times = 0;
  for (let s = 0; s < 60; s++) { const v = at(s, s * 0.0003); if (gatherNow(last, v, true)) { last = v; times++; } }
  expect(times).toBe(4);
});
test('at once when moved by hand, zoomed, taken somewhere else, or close in', () => {
  const last = at(0);
  expect(gatherNow(last, at(1, 0.001), true)).toBe(false);
  expect(gatherNow(last, at(1, 0.001), false)).toBe(true); // by hand, or no trip
  expect(gatherNow(last, at(1, 0, 10), true)).toBe(true);
  expect(gatherNow(last, at(1, 0.2), true)).toBe(true); // back to where you are, from elsewhere
  expect(gatherNow(at(0, 0, 14), at(1, 0, 14), true)).toBe(true);
  expect(gatherNow(null, at(0), true)).toBe(true);
  expect(gatherNow(last, at(-5), true)).toBe(true); // the clock went back
});
