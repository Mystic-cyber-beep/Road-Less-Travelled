import { darkAt, sunTurns } from '../tripSun';
import type { Item, Timeline } from '../tripStory';
import { LonLat } from '../geo';

// a made-up drive in the Adelaide hills, 28 December: the sun goes down there at about 8:30 pm (UTC+10:30), but the map is the night one from six
const AT = (h: number) => Date.UTC(2026, 11, 28) + (h - 10.5) * 3_600_000, HILLS: LonLat = [138.72, -34.95];
const move = (at: number, from: number, hours: number, o: { p?: LonLat; timed?: boolean; start?: number | null; mode?: string; tz?: string } = {}): Item => {
  const n = Math.round(hours * 900), pts = Array.from({ length: n + 1 }, (_, i) => ({ o: i * 4000, t: o.timed === false ? null : AT(from) + i * 4000, p: [(o.p ?? HILLS)[0] + i * 1e-5, (o.p ?? HILLS)[1]] as LonLat }));
  return { kind: 'move', at, len: n * 4000, leg: { mode: o.mode ?? 'car', startTz: o.tz ?? 'Australia/Adelaide' } as any, start: o.start === undefined ? AT(from) : o.start, end: null, pts };
};
const H = 3_600_000, tl = (...items: Item[]): Pick<Timeline, 'items'> => ({ items });

test('by day it is light all the way, after sunset dark all the way', () => {
  expect(sunTurns(tl(move(0, 10, 2)))).toEqual([{ at: 0, down: false }]);
  expect(sunTurns(tl(move(0, 21, 2)))).toEqual([{ at: 0, down: true }]);
});
test('through the evening it turns once, at six on the clock there, in broad daylight; through the night and into the morning once more', () => {
  const t = sunTurns(tl(move(0, 17, 2)));
  expect(t.map((x) => x.down)).toEqual([false, true]);
  expect(Math.abs(t[1].at - H)).toBeLessThan(61_000);
  expect([0, t[1].at - 1, t[1].at, 2 * H].map((p) => darkAt(t, p))).toEqual([false, false, true, true]);
  expect(sunTurns(tl(move(0, 17, 14))).map((x) => x.down)).toEqual([false, true, false]);
});
test('a pause over six o’clock: dark from where it carries on, and the pause itself keeps the light there was', () => {
  const gap = { kind: 'gap', at: H, len: 4000, leg: { mode: 'car' }, start: AT(17), end: AT(18.5), why: 'paused', from: HILLS, to: HILLS, ms: 1.5 * H } as any;
  const t = sunTurns(tl(move(0, 16, 1), gap, move(H + 4000, 18.5, 1)));
  expect(t).toEqual([{ at: 0, down: false }, { at: H + 4000, down: true }]); expect(darkAt(t, H + 2000)).toBe(false);
});
test('by the sun and the clock of the place, not of the phone', () => {
  expect(sunTurns(tl(move(0, 12, 1, { p: [-0.12, 51.5], tz: 'Europe/London' })))[0].down).toBe(true); // noon in Adelaide, half past one at night in London
  expect(sunTurns(tl(move(0, 23, 1, { p: [-0.12, 51.5], tz: 'Europe/London' })))[0].down).toBe(false);
});
test('no times along it: by when it began, and by day when nobody knows', () => {
  expect(sunTurns(tl(move(0, 22, 1, { timed: false })))[0].down).toBe(true);
  expect(sunTurns(tl(move(0, 22, 1, { timed: false, start: null })))).toEqual([]); expect(darkAt([], 5)).toBe(false);
});
test('a long day out costs next to nothing: the sun is asked once a minute of the trip', () => {
  const asked = jest.fn(() => true); sunTurns(tl(move(0, 8, 10)), asked); expect(asked.mock.calls.length).toBeLessThan(620);
});
