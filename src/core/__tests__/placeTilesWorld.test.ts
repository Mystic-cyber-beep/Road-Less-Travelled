import { placeTilesFor } from '../places';

// Regression (Samsung, 24 Dec 2026): with the map zoomed out to the world, every map move listed
// and sorted millions of tiles, freezing the app so no button responded.
test('a whole-world map view picks the nearest tiles quickly', () => {
  const t0 = Date.now();
  for (let i = 0; i < 50; i++) placeTilesFor([-180, -85, 180, 85], 40);
  expect(Date.now() - t0).toBeLessThan(200);
  expect(placeTilesFor([-180, -85, 180, 85], 40)).toHaveLength(40);
});

test('same nearest tiles as listing every tile, for a small box', () => {
  const b: [number, number, number, number] = [138.5, -35.1, 138.9, -34.8];
  const all: { k: string; d: number }[] = [];
  const [x0, x1, y0, y1] = [Math.floor(b[0] / 0.1), Math.floor(b[2] / 0.1), Math.floor(b[1] / 0.1), Math.floor(b[3] / 0.1)];
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) all.push({ k: `${x}_${y}`, d: (x - cx) ** 2 + (y - cy) ** 2 });
  const expected = all.sort((a, c) => a.d - c.d).slice(0, 12).map((k) => k.k);
  expect(new Set(placeTilesFor(b, 12))).toEqual(new Set(expected.slice(0, 12)));
  expect(placeTilesFor(b, 2000).length).toBe(all.length);
});
