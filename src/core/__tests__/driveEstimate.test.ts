import { driveEstimate, driveMinutes, driveReachKm, slowMinutes } from '../driveEstimate';
import { LonLat, haversine } from '../geo';
import { aboutMinutes } from '../live';
import { legEstimate } from '../outings';

const CITY: LonLat = [138.6007, -34.9285], UBUD: LonLat = [115.2625, -8.5069];
test('further never takes less time, from the door to 600 km', () => {
  for (const at of [undefined, UBUD]) for (let m = 0, was = 0; m <= 600_000; m += 250) { const min = driveEstimate(m, at).min; expect(min).toBeGreaterThanOrEqual(was); was = min; }
});
test('the same place says the same time wherever it is worked out', () => {
  for (const to of [[138.49987, -35.07326], [138.465, -35.262], [138.2186, -35.5115]] as LonLat[]) { const m = haversine(CITY, to); expect(aboutMinutes(m)).toBe(driveMinutes(m)); expect(legEstimate(CITY, to).min).toBe(driveMinutes(m)); }
});
test('about right for drives people around Adelaide know', () => {
  const min = (to: LonLat) => driveMinutes(haversine(CITY, to));
  for (const [to, lo, hi] of [[[138.4933, -34.9217], 18, 28], [[138.49987, -35.07326], 30, 40], [[138.465, -35.262], 48, 62], [[138.2186, -35.5115], 78, 95]] as [LonLat, number, number][]) { expect(min(to)).toBeGreaterThanOrEqual(lo); expect(min(to)).toBeLessThanOrEqual(hi); }
});
test('how far a time reaches is the same sum backwards; and a slow drive is always allowed for', () => {
  for (const min of [5, 20, 45, 120]) for (const at of [undefined, UBUD]) expect(driveEstimate(driveReachKm(min, at) * 1000, at).min).toBeCloseTo(min, 5);
  expect(driveReachKm(0)).toBe(0); expect(slowMinutes(31)).toBe(44);
});
