import { cleanPoints, drivenDistance, drivenPoints, GpsPoint } from '../matcher';
import { walkDistance } from '../walk';

const t0 = 1_800_000_000_000;
const fix = (lat: number, lon: number, t: number): GpsPoint => ({ lat, lon, t, acc: 5, speed: null, heading: null });
const drive = Array.from({ length: 62 }, (_, i) => fix(-34.95, 138.7 + i * 0.00024, t0 + i * 2300));
const real = drivenDistance(drive);

describe('an old first fix from somewhere else (build 113)', () => {
  test.each([0, 5, 30, 60, 120, 170, 200, 400, 4000])('%i s old: the drive keeps its own distance', (age) => {
    const d = drivenDistance([fix(-35.02, 138.8, t0 - age * 1000), ...drive]);
    expect(Math.abs(d - real)).toBeLessThan(60);
  });
  test('the same old fix delivered three times', () => {
    const old = [9, 6, 3].map((s) => fix(-35.02, 138.8, t0 - s * 1000));
    expect(Math.abs(drivenDistance([...old, ...drive]) - real)).toBeLessThan(60);
  });
  test('it is not drawn on the route either', () => {
    expect(drivenPoints([fix(-35.02, 138.8, t0 - 20_000), ...drive])[0].lon).toBeCloseTo(138.7, 3);
  });
});

describe('what already worked still does', () => {
  test('a glitch in the middle of a drive is dropped, however long it lasts', () => {
    const bad = [1, 2, 3, 4, 5, 6].map((k) => fix(-35.3, 139.2, t0 + 30 * 2300 + k * 300));
    const mixed = [...drive.slice(0, 31), ...bad, ...drive.slice(31)];
    expect(cleanPoints(mixed).some((p) => p.lon > 139)).toBe(false);
    expect(Math.abs(drivenDistance(mixed) - real)).toBeLessThan(60);
  });
  test('one bad fix just after the start does not replace the start', () => {
    expect(cleanPoints([drive[0], fix(-35.3, 139.2, t0 + 1000), ...drive.slice(1)]).some((p) => p.lon > 139)).toBe(false);
  });
  test('sparse fixes at road speed from the first one on are all kept', () => {
    const sparse = Array.from({ length: 6 }, (_, i) => fix(-34.95, 138.7 + i * 0.03, t0 + i * 100_000)); // 2.7 km every 100 s
    expect(cleanPoints(sparse)).toHaveLength(6);
  });
});

test.each([0, 10, 60, 300, 1200])('a walk with a %i s old first fix keeps its own distance', (age) => {
  const walk = Array.from({ length: 200 }, (_, i) => ({ lat: -34.95, lon: 138.7 + i * 0.000045, t: t0 + i * 3000, acc: 5 }));
  const own = walkDistance(walk);
  expect(own).toBeGreaterThan(700);
  expect(Math.abs(walkDistance([{ lat: -35.02, lon: 138.8, t: t0 - age * 1000, acc: 5 }, ...walk]) - own)).toBeLessThan(40);
});
