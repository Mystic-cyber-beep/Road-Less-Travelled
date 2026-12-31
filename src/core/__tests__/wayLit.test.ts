import { stretches } from '../wayLit';

test('each lamp has its own stretch of the way, nearest first, and none reaches past the next', () => {
  const s = stretches([138.6, -34.93], [138.22, -35.51], 7), mid = s.map((b) => (b.s + b.n) / 2);
  expect(s).toHaveLength(7);
  expect([...mid].sort((a, b) => b - a)).toEqual(mid);
  expect(mid[0]).toBeLessThan(-34.93); expect(mid[6]).toBeGreaterThan(-35.51);
  s.slice(2).forEach((b, i) => expect(b.n).toBeLessThan(s[i].s));
});
test('a place far away does not light a lamp for roads a long way off its line', () => {
  for (const b of stretches([138.6, -34.93], [115.2, -8.4], 7)) expect(b.n - b.s).toBeLessThan(0.22);
});
