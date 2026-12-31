import { Place, droveOff, movingUntil, newWatch, standing, stepWatch } from '../moving';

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

describe('driven off, with a page open: a place that wobbles as it does indoors', () => {
  let k = 7; const r = () => (k = (k * 16807) % 2147483647) / 2147483647, g = () => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(6.2832 * r());
  /** Readings drift about their true place, each like the one before it; `tau`: seconds until that is forgotten. */
  const wobble = (acc: number, tau: number, dt: number) => { const f = acc / 1.5, a = Math.exp(-dt / tau), b = Math.sqrt(1 - a * a); let x = g() * f, y = g() * f; return () => { x = x * a + g() * b * f; y = y * a + g() * b * f; return [x, y]; }; };
  /** Seconds until it says so in each of 60 tries, soonest first; `most` when it never does. */
  const tries = (acc: number, tau: number, dt: number, most: number, way: (s: number) => number, from = 0) => Array.from({ length: 60 }, () => {
    const n = wobble(acc, tau, dt), h: Place[] = [];
    for (let s = 0; s < most; s += dt) { const [x, y] = n(); h.push({ t: T + s * 1000, lon: 138.6 + (x + way(Math.max(0, s - from))) / 91_290, lat: -34.9 + y / 111_320, speed: null, acc }); if (s >= from && droveOff(h)) return s - from; }
    return most;
  }).sort((a, b) => a - b);
  const away = (u: number) => (u < 9.3 ? 0.75 * u * u : 65 + (u - 9.3) * 14);
  test('on the sofa for three minutes: next to never', () => { k = 7; for (const acc of [5, 12, 20, 35]) for (const tau of [15, 40]) for (const dt of [1, 4]) expect([acc, tau, dt, tries(acc, tau, dt, 180, () => 0).filter((s) => s < 180).length <= 2]).toEqual([acc, tau, dt, true]); });
  test('driving off without a speed: soon, also with a reading only every 3 to 5 seconds', () => {
    k = 7; const got = [5, 12, 20, 40].map((acc) => [1, 3, 5].map((dt) => { const a = tries(acc, 15, dt, 90, away, 30); return [a[30], a[59]]; }));
    for (const x of got) for (const [half, worst] of x) { expect(half).toBeLessThanOrEqual(25); expect(worst).toBeLessThanOrEqual(35); }
  });
  test('a steady crawl without a speed', () => {
    k = 7; const got = [2.2, 4].map((v) => [5, 12, 20].map((acc) => { const a = tries(acc, 15, 1, 180, (u) => u * v, 30); return [a[30], a[59]]; }));
    for (const x of got) for (const [half] of x) expect(half).toBeLessThanOrEqual(60);
  });
});
test('a pretend iPhone put a metre north and back every two seconds is standing still; one that says it once and goes quiet isn’t known to be', () => {
  const sway = Array.from({ length: 12 }, (_, i) => at([i * 2, 0, i % 2])).map((p) => ({ ...p, speed: null }));
  expect(standing(sway, sway[11].t)).toBe(true); expect(standing(sway.slice(0, 2), sway[1].t + 40_000)).toBe(false); expect(standing(sway.slice(0, 2), sway[1].t)).toBe(false);
});
