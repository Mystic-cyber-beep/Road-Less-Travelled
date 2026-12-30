import { ownFrom } from '../firstFix';
import { GpsPoint } from '../matcher';
import { m } from './helpers';

/** Fixes at [seconds, metres along, accuracy]; the speed as a phone gives it (0 when it doesn't know). */
const at = (rows: [number, number, number?][], speed?: number): GpsPoint[] => rows.map(([s, x, acc]) => { const [lon, lat] = m(x, 0); return { lon, lat, t: 1_790_000_000_000 + s * 1000, acc: acc ?? 5, speed: speed ?? null }; });
/** From `s0` seconds and `x0` metres, `n` fixes `dt` apart at this speed. */
const on = (s0: number, x0: number, speed: number, n = 12, dt = 2): [number, number][] => Array.from({ length: n }, (_, i) => [s0 + i * dt, x0 + i * dt * speed]);
const cut = (f: GpsPoint[], walk = false) => { const t = ownFrom(f, walk); return t == null ? 0 : f.findIndex((p) => p.t === t); };

describe('an old place given as the first position', () => {
  test('the one the walkthrough recorded: 414 m away, 4 s before the car at 15 m/s', () => {
    expect(cut(at([[0, -414], ...on(4.4, 0, 15)]))).toBe(1);
    expect(cut(at([[0, -414], ...on(4.4, 0, 15)], 0))).toBe(1); // speeds not known: worked out from the fixes
  });
  test('given several times over, and from kilometres away', () => {
    expect(cut(at([[0, -414], [1, -414], [2, -412], ...on(5, 0, 15)]))).toBe(3);
    expect(cut(at([[0, -9000], ...on(20, 0, 15)]))).toBe(1);
  });
  test('a car that is standing, or in a queue', () => {
    expect(cut(at([[0, -300], ...on(3, 0, 0)]))).toBe(1);
    expect(cut(at([[0, -300], ...on(5, 0, 2)]))).toBe(1);
  });
  test('walks: 120 m away, 5 s before', () => {
    expect(cut(at([[0, -120], ...on(5, 0, 1.4, 12, 5)]), true)).toBe(1);
    expect(cut(at([[0, -414], ...on(20, 0, 1.4, 12, 5)]), true)).toBe(1);
  });
});

describe('a real start is kept', () => {
  const kept: [string, GpsPoint[], boolean?][] = [
    ['pulling out and driving off', at([[0, 0], [2, 3], [4, 12], [6, 27], [8, 48], [10, 75], ...on(12, 105, 15)])],
    ['a tunnel straight away: 1.2 km without a position, then town traffic', at([[0, 0], ...on(55, 1200, 12)])],
    ['a gap of 10 s after pulling out', at([[0, 0], ...on(10, 90, 14)])],
    ['a motorway on-ramp: from standing to 30 m/s in 10 s without a position', at([[0, 0], ...on(10, 160, 30)])],
    ['on a motorway, then a red light at its end', at([[0, 0], ...on(8, 200, 0)])],
    ['an emergency stop from 160 km/h', at([[0, 0], ...on(6, 140, 0)])],
    ['a fast road from the first moment, no speeds given', at([[0, 0], ...on(5, 180, 36)])],
    ['a train at 60 m/s', at([[0, 0], ...on(5, 300, 60)])],
    ['poor reception: the first position 45 m out', at([[0, -80, 45], ...on(3, 45, 10)])],
    ['one wild position after a real start', at([[0, 0], [2, 600], ...on(4, 20, 10)])],
    ['a few wild positions, then back where it was', at([[0, 0], [2, 600], [4, 605], [6, 610], [8, 615], ...on(10, 40, 5)])],
    ['too little to tell', at([[0, -414], [4, 0], [6, 30]])],
    ['a long wait where it is parked', at([...on(0, 0, 0, 10), ...on(60, 500, 15)])],
    ['a walk', at(on(0, 0, 1.4, 12, 5)), true],
    ['a jog to the corner, then walking', at([[0, 0], ...on(20, 75, 1.3, 12, 5)]), true],
    ['a walk with a minute’s gap', at([[0, 0], ...on(50, 90, 1.4, 12, 5)]), true],
    ['a walk that began indoors: 30 m out', at([[0, -40, 30], ...on(4, 0, 1.4, 12, 5)]), true],
  ];
  for (const [name, f, walk] of kept) test(name, () => expect(ownFrom(f, !!walk)).toBeNull());

  test('any start a car can make, with no position for up to a minute', () => {
    let worst = 0;
    for (const top of [8, 14, 22, 30, 40]) for (const gap of [2, 4, 6, 8, 10, 15, 20, 30, 45, 60]) for (const from of [0, 0.5, 1]) for (const brake of [2, 4, 6, 8]) for (const end of [0, 5, 15, top]) {
      // drives off at 4 m/s² (or is already moving), and brakes as late as it can to be at `end` when the positions return
      let x = 0, v = from * top;
      for (let s = 0; s < gap; s += 0.05) { const needed = (v - end) / brake; v = gap - s <= needed ? Math.max(end, v - brake * 0.05) : Math.min(top, v + 4 * 0.05); x += v * 0.05; }
      const f = at([[0, 0], ...on(gap, x, v, 14)]);
      worst++;
      if (ownFrom(f, false) != null) throw new Error(`cut: up to ${top} m/s, ${gap} s, braking ${brake}, to ${end}`);
    }
    expect(worst).toBeGreaterThan(1000);
  });
});
