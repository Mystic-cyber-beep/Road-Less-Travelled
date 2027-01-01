/** A walk known by its steps (FOOT.sure): how much sooner, and what it must not turn into a walk. The phone is pretended: see footReplay.ts. */
import { walkBySteps } from '../driveDetect';
import { FOOT, StepReading, surelyWalking } from '../onFoot';
import { Leg, Out, START, XY, live, loop, world } from './footReplay';
import { rng } from './helpers';

const phases = [0, 7, 13, 19, 26, 31, 38, 44, 50, 57], mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const all = (legs: Leg[], sooner: boolean, long = true, o = {}) => phases.map((phase, i) => live(world(legs), 'feet', { ...o, phase, seed: i + 1, ...(sooner ? { soon: (s, r) => !!walkBySteps({ ...s, foot: { ...s.foot!, long } }, r, 8) } : {}) }));
const after = (xs: Out[]) => mean(xs.map((x) => x.decided! - START)), walks = (xs: Out[]) => xs.filter((x) => x.kept === 'walk').length;
const dog: Leg[] = Array.from({ length: 30 }, (_, i) => [{ to: [Math.min(i + 1, 14) * 32, Math.max(0, i - 13) * 32] as XY, s: 28, spm: 95 }, { s: 20, spm: 6 }]).flat();
const errand = (d: number): Leg[] => [{ to: [d, 0], s: Math.round(d / 1.3), spm: 105 }, { s: 120, spm: 5 }, { to: [0, 0], s: Math.round(d / 1.3), spm: 105 }, { s: 900, spm: 0, gps: 30 }];

test.each<[string, Leg[], boolean, number, number]>([
  ['an ordinary walk from home', loop(1.35, 108), true, 180, 100], ['a slow one', loop(0.8, 80), true, 300, 165], ['a dog walk with stops', dog, true, 350, 225],
  ['to the post box 130 m off and home', errand(130), true, 400, 105], ['from the car, just parked', loop(1.35, 108), false, 180, 160],
])('%s: known in seconds, from the same first place', (_, legs, long, was, now) => {
  const old = all(legs, false), soon = all(legs, true, long);
  expect([walks(old), walks(soon)]).toEqual([10, 10]);
  expect(after(old)).toBeGreaterThan(was); expect(after(soon)).toBeLessThan(now);
  expect(soon.map((x) => x.from)).toEqual(old.map((x) => x.from));
});

test('no more walks than before about the house, the garden or at work, and in a shop one in ten at the very most', () => {
  const r = rng(9), at = (w: number, d: number, n: number, s: number, o: Partial<Leg>): Leg[] => Array.from({ length: n }, (_, i) => ({ to: [r() * w, r() * d] as XY, s, spm: i % 3 ? 60 : 5, ...o }));
  const shop = (d: number): Leg[] => [{ to: [d, 0], s: Math.round(d / 1.3), spm: 105 }, ...Array.from({ length: 60 }, () => [{ to: [d + 10 + r() * 80, r() * 60] as XY, s: 22, spm: 85, wifi: 40, gps: 35 }, { s: 28, spm: 5, wifi: 40, gps: 35 }]).flat()];
  const mowing: Leg[] = Array.from({ length: 60 }, (_, i) => ({ to: [i % 2 ? 0 : 40, i / 2] as XY, s: 42, spm: 95 }));
  const bins: Leg[] = Array.from({ length: 6 }, () => [{ s: 600, spm: 0, gps: 35 }, { to: [60, 0] as XY, s: 46, spm: 100 }, { s: 20, spm: 10 }, { to: [0, 0] as XY, s: 46, spm: 100 }]).flat();
  for (const [legs, long, most] of [[at(12, 10, 60, 60, { gps: 35 }), true, 0], [at(30, 20, 40, 40, { gps: 12 }), true, 0], [mowing, true, 0], [bins, true, 0], [at(55, 40, 240, 60, { wifi: 35, gps: 40 }), true, 0], ...[30, 60, 80, 110, 110, 110].map((d) => [shop(d), false, 1] as const)] as const) {
    const old = all([...legs], false), soon = all([...legs], true, long);
    expect(walks(soon)).toBeLessThanOrEqual(walks(old) + most);
    expect(mean(soon.map((x) => x.gps))).toBeLessThanOrEqual(mean(old.map((x) => x.gps)));
  }
});

test('after four checks for nothing within the hour a walk is still noticed', () => {
  const misses = [1e5, 2e5, 3e5, 4e5], x = all(loop(1.35, 108), true, false, { misses });
  expect(walks(x)).toBe(10); expect(Math.max(...x.map((y) => y.missedM))).toBeLessThan(260);
});

test('standing still, a place that jumps, or too few steps: not plainly a walk', () => {
  const r: StepReading[] = Array.from({ length: 40 }, (_, i) => ({ t: i * 5000, n: i * 9 })), foot = { from: 0, long: true }, t = 195_000;
  expect(surelyWalking(r, foot, 150, 8, t)).toBe(true);
  expect(surelyWalking(r, foot, 150, 80, t)).toBe(false); expect(surelyWalking(r, foot, 900, 8, t)).toBe(false); expect(surelyWalking(r, foot, 100, 8, t)).toBe(false);
  expect(surelyWalking(r, { from: 0 }, 150, 8, t)).toBe(false); // just parked
  expect(surelyWalking(r, foot, 150, 8, t + 60_000)).toBe(false); expect(surelyWalking([], foot, 150, 8, t)).toBe(false);
  expect(FOOT.sure.home.away).toBeGreaterThan(100);
});
