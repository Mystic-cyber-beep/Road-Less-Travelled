import { closest, shapeOf, postcards, wallColumns } from '../pinWall';

const ids = Array.from({ length: 41 }, (_, i) => ({ id: `pin-${i}` }));
const nth = (id: string) => ids.findIndex((i) => i.id === id);
test('every pin is on the wall once, in order down each column, and the columns end close together', () => {
  for (const cols of [2, 3]) {
    const c = wallColumns(ids, cols);
    expect(c.flat().map((x) => x.pin.id).sort()).toEqual(ids.map((x) => x.id).sort());
    for (const list of c) { const ns = list.map((x) => nth(x.pin.id)); expect(ns).toEqual([...ns].sort((a, b) => a - b)); }
    const hs = c.map((l) => l.reduce((n, x) => n + x.ratio + 0.3, 0));
    expect(Math.max(...hs) - Math.min(...hs)).toBeLessThan(2);
  }
});
test('a pin keeps its shape, and the wall really is uneven', () => {
  expect(shapeOf('abc')).toBe(shapeOf('abc'));
  expect(new Set(ids.map((x) => shapeOf(x.id))).size).toBeGreaterThan(3);
});
test('near me: closest first, with places you have been after the ones you have not', () => {
  const p = (id: string, lon: number, visitedAt?: number) => ({ id, place: { id, name: id, kind: 'beach', lonlat: [lon, -34.9] }, origin: 'place', createdAt: 0, visitedAt } as any);
  expect(closest([p('far', 140), p('been', 138.61, 5), p('near', 138.7), p('mid', 139)], [138.6, -34.9]).map((x) => x.pin.id)).toEqual(['near', 'mid', 'far', 'been']);
});

describe('postcards on the wall', () => {
  const pins = (n: number, been: number[] = []) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, visitedAt: been.includes(i) ? 1 : null }));
  const at = (s: Set<string>) => [...s].map((id) => Number(id.slice(1)));
  test('they are few, and never close together, even when you’ve been everywhere', () => {
    for (const list of [pins(40), pins(40, Array.from({ length: 40 }, (_, i) => i))]) {
      const a = at(postcards(list));
      expect(a.length).toBeGreaterThan(3); expect(a.length).toBeLessThanOrEqual(10);
      expect(a.every((x, i) => !i || x - a[i - 1] >= 4)).toBe(true);
    }
  });
  test('a place you’ve been gets one sooner', () => expect(at(postcards(pins(12, [7]))).includes(7)).toBe(true));
});
