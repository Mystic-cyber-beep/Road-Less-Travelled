import { onScreen } from '../chase';
import { OPENING_LEAN, STEM, boldness, drivingArea, openingCam, standing, unlit } from '../opening';
import { LonLat } from '../geo';

const phone = { width: 390, height: 844 }, free = { left: 10, right: 380, top: 270, bottom: 640 };
const km = (a: { s: number; n: number }) => (a.n - a.s) * 111.32;

describe('the opening view of the map', () => {
  test('their own part of the world, not one long trip away from it', () => {
    const cells = [...Array.from({ length: 40 }, (_, i) => ({ lon: 138.5 + (i % 8) * 0.03, lat: -35.2 + i * 0.01, m: 4000 })), { lon: 151.2, lat: -33.9, m: 90000 }];
    const a = drivingArea(cells, [138.6, -34.93])!;
    expect(a.w).toBeGreaterThan(137.8); expect(a.e).toBeLessThan(139.4);
    expect(km(a)).toBeGreaterThanOrEqual(43.9); expect(km(a)).toBeLessThanOrEqual(100.1);
  });
  test('a garden walker still sees the country around them', () => {
    const a = drivingArea([{ lon: 138.516, lat: -34.981, m: 200 }], [138.516, -34.981])!;
    expect(km(a)).toBeCloseTo(44, 0);
  });
  test('no location: where they drive most. Nothing at all: no guess', () => {
    const a = drivingArea([{ lon: 10, lat: 50, m: 10 }, { lon: 2.3, lat: 48.8, m: 900 }], null)!;
    expect((a.w + a.e) / 2).toBeCloseTo(2.3, 1);
    expect(drivingArea([], null)).toBeNull();
  });
  test('either side of the date line', () => {
    const a = drivingArea([{ lon: -179.9, lat: -17, m: 500 }, { lon: 179.8, lat: -17, m: 500 }], [179.9, -17])!;
    expect(a.e - a.w).toBeLessThan(1); expect((a.w + a.e) / 2).toBeCloseTo(179.95, 0);
  });
  test.each([[OPENING_LEAN, 390, 844], [0, 390, 844], [OPENING_LEAN, 320, 640], [OPENING_LEAN, 1024, 768]])('the area sits in the free part, leaning %s on %sx%s', (lean, width, height) => {
    const a = drivingArea([], [138.6, -34.93])!, f = { left: 10, right: width - 10, top: height * 0.32, bottom: height * 0.75 }, cam = openingCam(a, { width, height }, f, lean);
    const y = (p: LonLat) => height / 2 + onScreen(cam, height, p).y, mid = (a.w + a.e) / 2;
    expect(cam.zoom).toBeGreaterThan(7); expect(cam.zoom).toBeLessThan(11.5);
    expect(y([mid, a.n])).toBeGreaterThan(f.top - 6); expect(y([mid, a.s])).toBeLessThan(f.bottom + 6);
  });
  test('up to six photos, never touching, all in view, and they stay put', () => {
    const cam = openingCam(drivingArea([], [138.6, -34.93])!, phone, free, OPENING_LEAN);
    const all = Array.from({ length: 300 }, (_, i) => ({ id: `p${i}`, lonlat: [138.2 + ((i * 37) % 80) / 100, -35.3 + ((i * 53) % 75) / 100] as LonLat }));
    const got = standing(all, cam, phone, free);
    expect(got.length).toBeGreaterThanOrEqual(3); expect(got.length).toBeLessThanOrEqual(6);
    const at = got.map((p) => { const q = onScreen(cam, 844, p.lonlat); return [195 + q.x, 422 + q.y]; });
    at.forEach(([x, y], i) => {
      expect(y - STEM.photo - STEM.stem).toBeGreaterThanOrEqual(free.top); expect(y).toBeLessThanOrEqual(free.bottom);
      at.slice(i + 1).forEach(([x2, y2]) => expect(Math.hypot(x - x2, y - y2)).toBeGreaterThan(STEM.photo));
    });
    expect(standing([...all].reverse(), cam, phone, free, got.map((g) => g.id)).map((g) => g.id).sort()).toEqual(got.map((g) => g.id).sort());
  });
  test('a few days of roads fill the picture instead of being scraps in it', () => {
    const a = drivingArea([{ lon: 138.48, lat: -35.27, m: 6000 }, { lon: 138.5, lat: -35.2, m: 9000 }], [138.49, -35.24])!;
    expect(km(a)).toBeGreaterThanOrEqual(12.9); expect(km(a)).toBeLessThan(30);
  });
  test('a light history is drawn bolder than a heavy one', () => {
    expect(boldness(18_000)).toBe(1.55); expect(boldness(2_568_000)).toBe(0.9);
    expect(boldness(200_000)).toBeLessThan(1.55); expect(boldness(200_000)).toBeGreaterThan(0.9); expect(boldness(null)).toBeGreaterThan(1);
  });
  test('the place to light up next is near their roads, but not on one, and never far off', () => {
    const cells = [{ lon: 138.6, lat: -34.93, m: 9000 }], p = (id: string, lon: number) => ({ id, lonlat: [lon, -34.93] as LonLat });
    expect(unlit([p('been', 138.61), p('far', 140), p('near', 138.7)], cells)?.id).toBe('near');
    expect(unlit([p('been', 138.61), p('far', 140)], cells)).toBeNull();
    expect(unlit([], cells)).toBeNull();
  });
});
