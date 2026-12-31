/** What is hidden round a spot needs this phone's own number, and a cut road never ends at the circle. Made-up spots. */
import { createHash } from 'crypto';
import { LonLat, haversine } from '../geo';
import { JOIN_M, crosses, hideZone, sha256 } from '../hidden';
import { cutOut, holes } from '../tripCard';
import { HIDE, m } from './helpers';

const key = (i: number) => createHash('sha256').update(`k${i}`).digest('hex').slice(0, 32), KM = 1000;
test('SHA-256 is the real one', () => {
  for (const t of ['', 'abc', 'a'.repeat(55), 'b'.repeat(56), 'c'.repeat(64), 'd'.repeat(300), `${HIDE} 13850 -3485`]) expect(sha256(t)).toBe(createHash('sha256').update(t).digest('hex'));
});
test('without a proper number there is no circle at all', () => {
  for (const bad of ['', 'abc', '0'.repeat(32), HIDE.toUpperCase() + '1', undefined as never, null as never]) expect(() => hideZone(m(0, 0), 500, bad)).toThrow();
});
test('another phone moves it another way; this one always the same way, and a car parked a little further along gets the same circle', () => {
  const way = (i: number, p: LonLat = m(0, 0)) => { const z = hideZone(p, 1030, key(i)); return Math.atan2(z.c[0] - p[0], z.c[1] - p[1]); };
  const four = [0, 0, 0, 0]; for (let i = 0; i < 400; i++) four[Math.floor(((way(i) + Math.PI) / (2 * Math.PI)) * 4) % 4]++;
  for (const n of four) expect(n).toBeGreaterThan(60); // any direction, about as often
  let far = 0;
  for (let i = 0; i < 400; i++) { const at = m(i * 137, i * 91), z = hideZone(at, 1030, key(1)), y = hideZone([at[0] + 0.0001, at[1] + 0.0001], 1030, key(1)); expect(hideZone(at, 1030, key(1))).toEqual(z); if (haversine(z.c, y.c) > 60) far++; }
  expect(far).toBeLessThan(8);
});
test('however big the circle, its middle says no more than another size would', () => {
  for (let i = 0; i < 40; i++) {
    const p = m(i * 700, -i * 300), a = hideZone(p, 500, HIDE), b = hideZone(p, 1000, HIDE), c = hideZone(p, 1030, HIDE), big = hideZone(p, 2000, HIDE), q = hideZone(m(9000, 9000), 2000, HIDE), r = hideZone(m(9000, 9000), 1030, HIDE);
    expect(b.c).toEqual(a.c); expect(c.c).toEqual(a.c);
    for (const [z, d] of [[a, 500], [b, 1000], [c, 1030], [big, 2000]] as const) expect(z.r - haversine(z.c, p)).toBeGreaterThan(d - 6);
    // from the smaller to the bigger is the same step at every spot
    expect(big.c[1] - c.c[1]).toBeCloseTo(q.c[1] - r.c[1], 9);
  }
});
test('where a road is cut has nothing to do with where the circle is', () => {
  const past: number[] = [];
  for (let i = 0; i < 300; i++) {
    const home = m(i * 53, i * 31), turn = i * 0.7, l = Array.from({ length: 300 }, (_, k) => [home[0] + (k * 30 * Math.sin(turn)) / 91_000, home[1] + (k * 30 * Math.cos(turn)) / 111_195] as LonLat);
    const [z] = holes({ secret: key(i % 7), ends: [home] }), out = cutOut([l], [z]);
    for (const p of out) { past.push(haversine(z.c, p[0]) - z.r); expect(haversine(home, p[0])).toBeGreaterThan(KM); }
  }
  past.sort((a, b) => a - b);
  expect(past.length).toBeGreaterThan(280); expect(past[0]).toBeGreaterThanOrEqual(-1);
  expect(past.filter((d) => d < 40).length / past.length).toBeLessThan(0.25); // it was all of them
  expect(past[Math.floor(past.length * 0.9)]).toBeGreaterThan(300);
  expect(crosses([138.6001, -34.9001], [138.6002, -34.9002])).toBe(false); expect(crosses([138.6001, -34.8999], [138.6001, -34.9002])).toBe(true);
});
test('two positions missed at 110 km/h are still a road; more is a gap', () => {
  const l = (gap: number) => [...Array.from({ length: 60 }, (_, i) => m(i * 90, 0)), ...Array.from({ length: 60 }, (_, i) => m(59 * 90 + gap + i * 90, 0))];
  expect(3 * 3 * (110 / 3.6)).toBeLessThan(JOIN_M);
  expect(cutOut([l(276)], [])).toHaveLength(1); expect(cutOut([l(320)], [])).toHaveLength(2);
});
