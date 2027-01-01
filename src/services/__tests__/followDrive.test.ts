import type { LonLat } from '../../core/geo';

jest.mock('expo-location', () => ({ Accuracy: { BestForNavigation: 6 }, watchPositionAsync: () => new Promise(() => {}) }));
jest.mock('../tracking', () => ({ onLiveFixes: () => () => {} }));
import { followDrive, following, onPosition, stopFollowing } from '../followDrive';

// 20 km due east along the equator, and then 10 km north
const KM = 1 / 111.32, LINE: LonLat[] = [[0, 0], [20 * KM, 0], [20 * KM, 10 * KM]], drive = { name: 'x', parts: [LINE], dirt: null, turns: [] };
const fix = (x: number, y: number, o: { acc?: number; speed?: number; heading?: number } = {}) => ({ lonlat: [x * KM, y * KM] as LonLat, acc: o.acc ?? 8, speed: o.speed ?? 0, heading: o.heading ?? null });
const T = 1_800_000_000_000;
afterEach(stopFollowing);

test('the place the phone last knew is an old one: where to join is worked out again from the first live position', () => {
  followDrive('d', drive, [-80 * KM, 0]); expect(following()!.is.along).toBe(0);
  onPosition(T, fix(8, 0.1));
  expect(following()!.is.phase).toBe('to'); expect(Math.round(following()!.is.along / 1000)).toBe(8);
});
test('the old place comes as the first live one as well, and then the real one: again from that', () => {
  followDrive('d', drive, null);
  onPosition(T, fix(-80, 0)); expect(following()!.is.along).toBe(0);
  onPosition(T + 2000, fix(8, 0.1)); expect(Math.round(following()!.is.along / 1000)).toBe(8);
});
test('driving to the start, past the middle of it on the way: it doesn’t change its mind', () => {
  followDrive('d', drive, [9 * KM, 30 * KM]); const first = following()!.is.along;
  onPosition(T, fix(9, 30)); const along = following()!.is.along;
  // from far above its middle down towards it, and then off to the west, at 25 m/s
  for (let i = 1; i <= 1100; i++) onPosition(T + i * 1000, fix(9 - Math.max(0, i * 0.025 - 27), Math.max(3, 30 - i * 0.025), { speed: 25, heading: i * 0.025 > 27 ? 270 : 180 }));
  expect(following()!.is).toMatchObject({ phase: 'to', along }); expect(along).toBeCloseTo(first, 0);
});
test('a poor position changes nothing, and once on the line a leap never starts it over', () => {
  followDrive('d', drive, [0, 0]);
  onPosition(T, fix(8, 0, { acc: 900 })); expect(following()!.is.along).toBe(0);
  for (let i = 1; i < 12; i++) onPosition(T + i * 1000, fix(i * 0.02, 0, { speed: 20, heading: 90 }));
  expect(following()!.is.phase).toBe('on'); const along = following()!.is.along;
  onPosition(T + 13_000, fix(9, 5, { speed: 20, heading: 90 })); expect(following()!.is).toMatchObject({ phase: 'on', along });
});
