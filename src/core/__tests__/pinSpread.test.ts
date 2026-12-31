import { spread } from '../pinSpread';
const clash = (l: { x: number; y: number; size: number }[]) => l.some((a, i) => l.some((b, j) => j > i && Math.abs(a.x - b.x) < (a.size + b.size) / 2 && Math.abs(a.y - b.y) < (a.size + b.size) / 2));
test('seven photos all in the middle of the city end up beside each other, clear of the person and inside the map', () => {
  const out = spread(Array.from({ length: 7 }, (_, i) => ({ x: i, y: -i, size: i ? 50 : 70 })), { width: 360, height: 280 });
  expect(clash(out)).toBe(false);
  for (const p of out) { expect(Math.abs(p.x) + p.size / 2).toBeLessThanOrEqual(180.01); expect(Math.abs(p.y) + p.size / 2).toBeLessThanOrEqual(140.01); expect(Math.max(Math.abs(p.x), Math.abs(p.y))).toBeGreaterThan(26); }
});
test('photos already apart stay where they are', () => {
  for (const [a, b] of [spread([{ x: -100, y: 60, size: 50 }, { x: 90, y: -70, size: 50 }], { width: 360, height: 280 })]) { expect(Math.abs(a.x + 100)).toBeLessThan(1); expect(Math.abs(b.y + 70)).toBeLessThan(1); }
});
