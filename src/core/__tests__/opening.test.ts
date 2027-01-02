import { onScreen } from '../chase';
import { FAR_KM, kmAcross, OPENING_LEAN, STEM, aside, boldness, covered, drivingArea, openingCam, standing, standsClear, unlit, sameArea } from '../opening';
import { LonLat } from '../geo';

const phone = { width: 390, height: 844 }, free = { left: 10, right: 380, top: 270, bottom: 640 };
const km = (a: { s: number; n: number }) => (a.n - a.s) * 111.32;

describe('the opening view of the map', () => {
  test('close enough that streets can be told apart, round where they are, however far they have driven', () => {
    const cells = [...Array.from({ length: 40 }, (_, i) => ({ lon: 138.5 + (i % 8) * 0.03, lat: -35.2 + i * 0.01, m: 4000 })), { lon: 151.2, lat: -33.9, m: 90000 }];
    const a = drivingArea(cells, [138.6, -34.93])!, cam = openingCam(a, phone, free, OPENING_LEAN);
    expect((a.w + a.e) / 2).toBeCloseTo(138.6, 5); expect((a.s + a.n) / 2).toBeCloseTo(-34.93, 5);
    expect(kmAcross(cam.zoom, -34.93, phone.width)).toBeGreaterThan(9); expect(kmAcross(cam.zoom, -34.93, phone.width)).toBeLessThan(15);
  });
  test('no location: where they drive most. Nothing at all: no guess', () => {
    const a = drivingArea([{ lon: 10, lat: 50, m: 10 }, { lon: 2.3, lat: 48.8, m: 900 }], null)!;
    expect((a.w + a.e) / 2).toBeCloseTo(2.3, 1);
    expect(drivingArea([], null)).toBeNull();
    // a suburb driven every day, and one square of motorway with more road in it than any one square of the suburb
    const home = [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => ({ lon: 138.6 + i * 0.02, lat: -34.9 + j * 0.02, m: 5000 })));
    const b = drivingArea([{ lon: 140, lat: -36, m: 9000 }, ...home], null)!; expect((b.w + b.e) / 2).toBeCloseTo(138.62, 2);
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
  test('a town is near, a country is far: places step back from about 300 km', () => {
    expect(kmAcross(11, -35, 390)).toBeLessThan(13); expect(kmAcross(6.6, -35, 390)).toBeLessThan(FAR_KM); expect(kmAcross(6.2, -35, 390)).toBeGreaterThan(FAR_KM);
  });
  test('a light history is drawn bolder than a heavy one', () => {
    expect(boldness(18_000)).toBe(1.55); expect(boldness(2_568_000)).toBe(0.9);
    expect(boldness(200_000)).toBeLessThan(1.55); expect(boldness(200_000)).toBeGreaterThan(0.9); expect(boldness(null)).toBeGreaterThan(1);
  });
  test('the place to light up next is near their roads, but not on one, and never far off', () => {
    const cells = [{ lon: 138.6, lat: -34.93, m: 9000 }], p = (id: string, lon: number) => ({ id, lonlat: [lon, -34.93] as LonLat });
    expect(unlit([p('been', 138.61), p('far', 140), p('near', 138.7)], cells).map((x) => x.id)).toEqual(['near']);
    expect(unlit([p('been', 138.61), p('far', 140)], cells)).toEqual([]);
    expect(unlit([], cells)).toEqual([]);
  });
  describe('nothing stands on their roads or on a town', () => {
    const cam = openingCam({ w: 138.36, e: 138.84, s: -35.13, n: -34.73 }, phone, free, OPENING_LEAN), card = { width: 170, height: 60 };
    const put = (p: LonLat) => { const q = onScreen(cam, 844, p); return [195 + q.x, 422 + q.y]; };
    const boxOf = (at: LonLat, s: { dx: number; dy: number }) => { const [x, y] = put(at); const x0 = s.dx > 0 ? x + s.dx : x + s.dx - card.width, y0 = s.dy > 0 ? y + s.dy : y + s.dy - card.height; return { x0, y0, x1: x0 + card.width, y1: y0 + card.height }; };
    const apart = (a: any, b: any) => a.x1 <= b.x0 || a.x0 >= b.x1 || a.y1 <= b.y0 || a.y0 >= b.y1;
    test('the card goes to the side of the place, clear of both, on the screen', () => {
      const at: LonLat = [138.62, -34.95], blocks = covered([{ lon: 138.68, lat: -34.9, m: 1 }, { lon: 138.7, lat: -34.88, m: 1 }], [{ at: [138.5, -34.75], text: 'Adelaide', size: 23 }], cam, phone);
      expect(blocks).toHaveLength(5); // a square for each road; a name, and where it may have stepped to
      const s = aside(at, card, cam, phone, free, blocks)!;
      expect(s).not.toBeNull();
      const b = boxOf(at, s);
      expect(blocks.every((k) => apart(b, k))).toBe(true);
      expect(b.x0).toBeGreaterThanOrEqual(free.left); expect(b.x1).toBeLessThanOrEqual(free.right); expect(b.y0).toBeGreaterThanOrEqual(free.top); expect(b.y1).toBeLessThanOrEqual(free.bottom);
    });
    test('no clear spot, or a place under a name: not shown at all', () => {
      const all = Array.from({ length: 60 * 60 }, (_, i) => ({ lon: 138.1 + (i % 60) * 0.02, lat: -35.5 + Math.floor(i / 60) * 0.02, m: 1 }));
      expect(aside([138.62, -34.95], card, cam, phone, free, covered(all, [], cam, phone))).toBeNull();
      expect(aside([138.62, -34.95], card, cam, phone, free, covered([], [{ at: [138.62, -34.95], text: 'Town', size: 16 }], cam, phone))).toBeNull();
    });
    test('a standing photo is judged by the photo, not only its foot', () => {
      const at: LonLat = [138.62, -34.95], [x, y] = put(at);
      expect(standsClear(at, cam, phone, [{ x0: x - 10, y0: y - 60, x1: x + 10, y1: y - 50 }])).toBe(false);
      expect(standsClear(at, cam, phone, [{ x0: x + 60, y0: y - 60, x1: x + 90, y1: y }])).toBe(true);
    });
  });
});

test('a position that turns up late moves Home’s map only when they are somewhere else', () => {
  const at = { w: 138.4, e: 138.8, s: -35.1, n: -34.8 };
  expect(sameArea(at, { w: 138.45, e: 138.85, s: -35.12, n: -34.82 })).toBe(true);
  expect(sameArea(at, { w: 144.8, e: 145.2, s: -38, n: -37.7 })).toBe(false);
  expect(sameArea(at, { w: 137.6, e: 139.6, s: -35.7, n: -34.2 })).toBe(false); // the same middle, but much more of it
});
