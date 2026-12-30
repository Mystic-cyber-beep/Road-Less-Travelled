import { onScreen } from '../chase';
import { OPENING_LEAN, STEM, drivingArea, openingCam, standing } from '../opening';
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
});
