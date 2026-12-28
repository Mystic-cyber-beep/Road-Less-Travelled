import { Place, movingUntil, newWatch, stepWatch } from '../moving';

const T = 1_000_000;
// [seconds, reported m/s, metres travelled so far]
const at = ([s, speed, m = 0]: number[], acc = 5): Place => ({ t: T + s * 1000, speed, lat: -35 + m / 111_195, lon: 138, acc });
const run = (fixes: number[][], acc = 5) => { let w = newWatch(); return fixes.map((x) => { const f = at(x, acc); w = stepWatch(w, f); return f.t < movingUntil(w.fastAt, f.t); }); };

test('readings that jump about keep one steady answer', () => {
  expect(run([[0, 0.1], [2, 7.9], [4, 0.07], [6, 7.8], [8, 0.08], [12, 13.4], [18, 0.07], [23, 8.2]])).toEqual([false, true, true, true, true, true, true, true]);
});
test('a fast reading that is not the last of its batch still counts', () => {
  const w = [[0, 12], [1, 0.3]].map((x) => at(x)).reduce(stepWatch, newWatch());
  expect(w.fastAt).toBe(T);
});
test('moving 15 m/s while the reported speed is near zero is still moving', () => {
  const seen = run(Array.from({ length: 40 }, (_, s) => [s, 0.3, s * 15]));
  expect(seen.indexOf(true)).toBe(6);
  expect(seen.slice(6).every(Boolean)).toBe(true);
});
test('really stopped: lets go 15 seconds after the last fast reading; no signal at all: after 30', () => {
  expect(run([[0, 12], [5, 0], [14, 0], [15, 0], [20, 0]])).toEqual([true, true, true, false, false]);
  expect(movingUntil(1000, 1000)).toBe(31_000);
  // drives 10 s, then parks: open again within 25 s
  const seen = run(Array.from({ length: 50 }, (_, s) => [s, s < 10 ? 15 : 0, Math.min(s, 10) * 15]));
  expect(seen.indexOf(false)).toBeLessThanOrEqual(35);
  expect(seen[49]).toBe(false);
});
test('a parked phone whose position drifts, and a walk, are not driving', () => {
  expect(run(Array.from({ length: 60 }, (_, s) => [s, 0, s % 7 < 3 ? 0 : 18])).some(Boolean)).toBe(false);
  expect(run(Array.from({ length: 60 }, (_, s) => [s, 0, s % 9 < 4 ? 0 : 60]), 45).some(Boolean)).toBe(false); // poor signal decides nothing
  expect(run(Array.from({ length: 60 }, (_, s) => [s, 1.4, s * 1.4])).some(Boolean)).toBe(false);
});
