import { countOnce } from '../overlap';
import { legs, sumDriveTime } from '../driveTime';
import { m as metres } from './helpers';

const min = 60_000;
const j = (from: number, to: number, distance_m: number) => ({ started_at: from * min, ended_at: to * min, distance_m });
const km = (rows: any[]) => countOnce(rows, (r) => r.distance_m).total;

test('separate trips add up exactly, including ones that only touch', () => {
  expect(km([j(0, 30, 20_000), j(30, 60, 10_000), j(59.5, 90, 5000)])).toBe(35_000);
});
test('the same drive recorded twice counts once', () => {
  const r = countOnce([j(0, 30, 20_000), j(0, 30, 20_000)], (x) => x.distance_m);
  expect(r).toEqual({ total: 20_000, overlapping: 2 });
});
test('a drive inside a trip left running, and partly overlapping trips', () => {
  // 6 h left running with 1 km, a 30 km drive inside it
  const t = km([j(0, 360, 1000), j(60, 90, 30_000)]);
  expect(t).toBeGreaterThan(30_000); expect(t).toBeLessThan(31_000);
  expect(km([j(0, 60, 60_000), j(30, 90, 60_000)])).toBeCloseTo(90_000);
});
test('trips with no length in time still count', () => {
  expect(km([j(5, 5, 300), { started_at: 1, ended_at: null, distance_m: 200 }, j(0, 30, 1000)])).toBe(1500);
});
test('trips with impossible dates never swallow the others', () => {
  expect(km([j(0, 60 * 24 * 900, 5000), j(100, 130, 20_000), j(200, 230, 7000)])).toBe(32_000);
});
test('driving time: overlap counted once, estimates never more than the total', () => {
  const row = { started_at: 0, ended_at: 40 * min, moving_ms: 30 * min, est_ms: 10 * min };
  expect(sumDriveTime([row, { ...row }])).toEqual({ movingMs: 30 * min, estMs: 10 * min, unknown: 0, overlapping: 2 });
});
test('5,000 journeys total quickly', () => {
  const rows = Array.from({ length: 5000 }, (_, i) => j(i * 60, i * 60 + (i % 3 ? 40 : 70), 10_000));
  const t0 = Date.now(); km(rows); expect(Date.now() - t0).toBeLessThan(300);
});

test('an outing: each drive and stop, not the shuffling at the car park', () => {
  let t = 0; const pts: any[] = [];
  const at = (x: number) => { const [lon, lat] = metres(x, 0); pts.push({ t, lat, lon }); };
  const drive = (a: number, b: number) => { for (let x = a; x <= b; x += 60) { at(x); t += 4000; } };
  const park = (x: number, mins: number) => { for (let i = 0; i < mins * 6; i++) { at(x + (i % 2) * 5); t += 10_000; } };
  drive(0, 9000); park(9000, 40); drive(9000, 9120); park(9120, 5); drive(9120, 15_120);
  const l = legs(pts);
  expect(l).toHaveLength(2);
  expect(l[0].meters).toBeGreaterThan(8800); expect(l[0].meters).toBeLessThan(9200);
  expect(l[0].stopMs! / min).toBeGreaterThan(44); expect(l[0].stopMs! / min).toBeLessThan(47);
  expect(l[1].stopMs).toBeNull();
  expect(legs([])).toEqual([]);
});
