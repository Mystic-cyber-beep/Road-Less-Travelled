import { Moving, movingUntil, stepMoving } from '../moving';

const run = (fixes: [number, number][]) => {
  let m: Moving = { trip: null, fastAt: null };
  return fixes.map(([s, v]) => { const t = 1_000_000 + s * 1000; m = stepMoving(m, 'a', v, t); return t < movingUntil(m, t); });
};
test('readings that jump about keep one steady answer', () => {
  // the walkthrough's own readings, seconds and m/s
  expect(run([[0, 0.1], [2, 7.9], [4, 0.07], [6, 7.8], [8, 0.08], [12, 13.4], [18, 0.07], [23, 8.2]])).toEqual([false, true, true, true, true, true, true, true]);
});
test('really stopped: lets go after 15 seconds; no signal at all: after 30', () => {
  expect(run([[0, 12], [5, 0], [14, 0], [15, 0], [20, 0]])).toEqual([true, true, true, false, false]);
  const m = stepMoving({ trip: 'a', fastAt: null }, 'a', 12, 1000);
  expect(movingUntil(m, 1000)).toBe(31_000);
});
test('a new trip starts afresh, and a missing speed is not a fast one', () => {
  const m = stepMoving({ trip: 'a', fastAt: null }, 'a', 12, 1000);
  expect(stepMoving(m, 'b', 0, 2000)).toEqual({ trip: 'b', fastAt: null });
  expect(stepMoving(m, 'a', null, 2000)).toBe(m);
  expect(stepMoving({ trip: 'a', fastAt: null }, 'a', -1, 2000).fastAt).toBeNull();
});
