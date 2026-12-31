/** Profile's map with years of trips on it: every road is there, and the app is never held up while it is made. Made-up roads. */
import { LonLat, encodePolyline } from '../../core/geo';
import { straight } from '../../core/bySteps';
import { daysOut, lifeSummary, periodRange } from '../../core/lifeMapped';
import { cornersSteps, litSteps, routesOf, sameRoutes } from '../../core/litRoads';
import { inSteps } from '../pauses';
import { frameOf } from '../placeMaps';
import { longest } from './ownTime';

jest.mock('@maplibre/maplibre-react-native', () => ({ StaticMapImageManager: {} }), { virtual: true });
jest.setTimeout(120_000);
const HELD = 50, W = 390, H = 360;
/** One trip: `n` positions 60 m apart, wandering, from a place. The same seed is the same road. */
const trip = (seed: number, from: LonLat, n: number): LonLat[] => { let k = seed * 7919 + 1, a = seed, [x, y] = from; const r = () => (k = (k * 16807) % 2147483647) / 2147483647 - 0.5; return Array.from({ length: n }, () => { a += r() * 0.5; x += (Math.cos(a) * 60) / 91_000; y += (Math.sin(a) * 60) / 111_000; return [x, y] as LonLat; }); };
const row = (l: LonLat[]) => ({ status: 'complete', route: JSON.stringify([encodePolyline(l)]) });
// 900: two in three are the same few ways to work; the others go everywhere, and the very oldest is the furthest away
const lines = Array.from({ length: 900 }, (_, i) => (i === 899 ? trip(5000, [141, -37], 400) : i % 3 ? trip(i % 5, [138.6, -34.9], 200) : trip(100 + i, [138.6 + (i % 7) * 0.2, -34.9 + (i % 11) * 0.15], 400)));
const routes = routesOf(lines.map(row));
const make = async (r: string[]) => { const f = frameOf((await inSteps('measuring a trip', cornersSteps(r)))!, W, H, 60); return (await inSteps('measuring a trip', litSteps(r, f)))!; };
const dots = (d: string) => d.split('M').filter(Boolean).map((s) => s.split('L').map((p) => p.split(',').map(Number)));
const far = (p: number[], a: number[], b: number[]) => { const dx = b[0] - a[0], dy = b[1] - a[1], k = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p[0] - a[0] - k * dx, p[1] - a[1] - k * dy); };

test('900 trips: framed, thinned and its lamps placed without holding the app up', async () => {
  await make(routes.slice(0, 50)); // the first run of anything is slower
  let got: any; const t = await longest(async () => { got = await make(routes); });
  if (process.env.LONG_NOTE) console.log(t, 'path', got.d.length, 'lines', dots(got.d).length, 'lamps', got.lamps.length);
  expect(t.most).toBeLessThan(HELD);
  expect(got.lamps.length).toBeGreaterThan(5); expect(got.lamps.length).toBeLessThanOrEqual(22);
  const f = got.f; expect((await longest(async () => { straight(litSteps(routes, f)); })).most).toBeGreaterThan(HELD); // in one go it would be noticed
});
test('every road of every trip is on it, the oldest too, and none that was never driven', async () => {
  const { d, f } = await make(routes), on = dots(d).flatMap((l) => l.slice(1).map((b, i) => [l[i], b] as const));
  const near = (p: number[]) => Math.min(...on.map(([a, b]) => far(p, a, b)));
  for (const i of [899, 898, 600, 301, 300, 299, 3, 0]) expect(Math.max(...lines[i].filter((_, k) => k % 10 === 0).map((p) => near(f.at(p))))).toBeLessThan(4); // about as wide as the line itself
  const all = lines.flat().map(f.at), grid = new Set(all.map(([x, y]) => `${Math.round(x / 4)} ${Math.round(y / 4)}`));
  for (const [, b] of on) expect([-1, 0, 1].some((i) => [-1, 0, 1].some((j) => grid.has(`${Math.round(b[0] / 4) + i} ${Math.round(b[1] / 4) + j}`)))).toBe(true);
});
test('a road driven every day is drawn once', async () => {
  const l = trip(3, [138.6, -34.9], 300), one = await make(routesOf([row(l)])), many = await make(routesOf(Array.from({ length: 400 }, () => row(l))));
  expect(many.d).toBe(one.d);
});
test('nothing is made again for a new name or photo; a new trip, or one gone, is', () => {
  const rows = lines.slice(0, 5).map(row), was = routesOf(rows);
  expect(sameRoutes(was, routesOf(rows.map((r) => ({ ...r, title: 'New name' }))))).toBe(was);
  expect(sameRoutes(was, routesOf(rows.slice(1)))).toHaveLength(4);
  expect(sameRoutes(was, routesOf([...rows, row(lines[9])]))).toHaveLength(6);
});
test('a trip that can’t be read is left out, and only that one', async () => {
  const bad = [{ status: 'complete', route: '{broken' }, { status: 'complete', route: '[]' }, { status: 'recording', route: row(lines[1]).route }];
  expect(routesOf(bad)).toEqual(['{broken']); expect(straight(cornersSteps(routesOf(bad)))).toBeNull();
  expect((await make(routesOf([...bad, row(lines[0])]))).d).toBe((await make([routes[0]])).d);
});
test('the numbers beside it, for 900 trips, are quick too', async () => {
  const rows = lines.map((l, i) => ({ ...row(l), id: `${i}`, started_at: 1.7e12 + i * 4e7, ended_at: 1.7e12 + i * 4e7 + 1e6, places: JSON.stringify([`Town ${i % 40}`]), distance_m: 9000, activity: 'drive', role: 'driver' })) as any[];
  expect((await longest(async () => { daysOut(rows); lifeSummary(rows, periodRange('all')); sameRoutes(routes, routesOf(rows)); })).most).toBeLessThan(HELD);
});
