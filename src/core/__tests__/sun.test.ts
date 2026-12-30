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
