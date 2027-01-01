import { sunTimes } from '../sun';

test('sunrise and sunset in Adelaide on Christmas Day are about 6:00 am and 8:25 pm (ACDT, UTC+10:30)', () => {
  const s = sunTimes(138.6, -34.93, new Date(2026, 11, 25))!;
  const local = (d: Date) => (d.getUTCHours() * 60 + d.getUTCMinutes() + 630) % 1440;
  expect(Math.abs(local(s.rise) - (5 * 60 + 58))).toBeLessThan(12);
  expect(Math.abs(local(s.set) - (20 * 60 + 25))).toBeLessThan(12);
});
test('no sunset at midsummer above the Arctic Circle', () => {
  expect(sunTimes(18.9, 69.6, new Date(2026, 5, 21))).toBeNull();
});

test('dark or light, whichever way round the world', () => {
  const { sunDown } = require('../sun') as typeof import('../sun'), at = (t: string) => new Date(t);
  expect(sunDown([138.6, -34.93], at('2026-12-30T03:00:00Z'))).toBe(false); // half past one in the afternoon in Adelaide
  expect(sunDown([138.6, -34.93], at('2026-12-30T13:00:00Z'))).toBe(true);
  expect(sunDown([-0.12, 51.5], at('2026-12-30T12:00:00Z'))).toBe(false); expect(sunDown([-0.12, 51.5], at('2026-12-30T18:00:00Z'))).toBe(true);
  expect(sunDown([25, 78], at('2026-06-21T00:00:00Z'))).toBe(false); // midnight sun
});

test('sun up: the same minute as sunrise and sunset, and right where there is neither', () => {
  const { sunUp, upByClock } = require('../sun') as typeof import('../sun'), min = (d: Date, n: number) => new Date(d.getTime() + n * 60_000);
  for (const [lon, lat] of [[138.6, -34.93], [-0.12, 51.5], [115.2, -8.7], [174.8, -41.3], [-122.4, 37.8]] as const) for (const day of [new Date(2026, 11, 25), new Date(2026, 5, 21), new Date(2027, 2, 30)]) {
    const s = sunTimes(lon, lat, day)!;
    expect([sunUp([lon, lat], min(s.rise, -6)), sunUp([lon, lat], min(s.rise, 6)), sunUp([lon, lat], min(s.set, -6)), sunUp([lon, lat], min(s.set, 6))]).toEqual([false, true, true, false]);
  }
  for (let h = 0; h < 24; h++) { const t = (m: number) => new Date(Date.UTC(2026, m, 21, h)); expect(sunUp([18.9, 69.6], t(5))).toBe(true); expect(sunUp([18.9, 69.6], t(11))).toBe(false); }
  expect([2, 6, 12, 18, 19, 23].map((h) => upByClock(new Date(2026, 0, 1, h)))).toEqual([false, true, true, false, false, false]);
});
