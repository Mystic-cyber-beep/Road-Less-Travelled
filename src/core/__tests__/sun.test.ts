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
