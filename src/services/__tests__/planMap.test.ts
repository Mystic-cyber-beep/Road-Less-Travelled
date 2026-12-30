import { frameOf } from '../placeMaps';

jest.mock('@maplibre/maplibre-react-native', () => ({ StaticMapImageManager: {} }));

test('every point of a plan is on its map, with room around it, and the middle is the middle', () => {
  const pts: [number, number][] = [[138.6, -34.93], [138.75, -34.9], [138.71, -35.02]], f = frameOf(pts, 353, 233, 40);
  for (const p of pts) {
    const [x, y] = f.at(p);
    expect(x).toBeGreaterThanOrEqual(39.9); expect(x).toBeLessThanOrEqual(313.1);
    expect(y).toBeGreaterThanOrEqual(39.9); expect(y).toBeLessThanOrEqual(193.1);
  }
  expect(f.at(f.center)[0]).toBeCloseTo(176.5, 3);
  expect(f.at(f.center)[1]).toBeCloseTo(116.5, 3);
  expect(f.at([138.75, -34.9])[1]).toBeLessThan(f.at([138.71, -35.02])[1]); // north is up
});
test('one place alone, or two in the same street, is never closer than a neighbourhood', () => {
  expect(frameOf([[138.6, -34.93], [138.6, -34.93]], 353, 233, 40).zoom).toBe(14);
});
