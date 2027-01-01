import { MotionEvent } from '../motion';
import { offSpans, plainlyDriving, rides, unrecorded, whyWords } from '../missed';

const M = 60_000, T = 1_700_000_000_000;
const ev = (min: number, a: string, x: 'enter' | 'exit'): MotionEvent => ({ t: T + min * M, e: 'transition', a, x });

test('a ride is a stretch in a vehicle that is over and long enough', () => {
  const now = T + 300 * M;
  expect(rides([ev(0, 'vehicle', 'enter'), ev(20, 'vehicle', 'exit')], now)).toEqual([{ from: T, to: T + 20 * M }]);
  expect(rides([ev(0, 'vehicle', 'enter'), ev(2, 'vehicle', 'exit')], now)).toEqual([]); // moved the car
  expect(rides([ev(0, 'vehicle', 'enter')], now)).toEqual([]); // still going, or never told
  expect(rides([ev(0, 'vehicle', 'enter'), ev(20, 'walking', 'enter')], now)).toHaveLength(1); // no "exit" came: on foot is out of the car
  expect(rides([ev(0, 'vehicle', 'enter'), ev(20, 'vehicle', 'exit'), ev(25, 'vehicle', 'enter'), ev(40, 'vehicle', 'exit')], now)).toEqual([{ from: T, to: T + 40 * M }]); // petrol
  expect(rides([ev(0, 'vehicle', 'enter'), ev(20, 'vehicle', 'exit')], T + 21 * M)).toEqual([]); // just parked: the trip may still be closing
});
test('only a ride that no trip and nothing in the log accounts for', () => {
  const r = { from: T, to: T + 20 * M };
  expect(unrecorded([r], [], [], T - 1)).toEqual(r);
  expect(unrecorded([r], [{ from: T + 3 * M, to: T + 19 * M }], [], T - 1)).toBeNull();
  expect(unrecorded([r], [{ from: T - 90 * M, to: T - 30 * M }], [], T - 1)).toEqual(r);
  expect(unrecorded([r], [], [T + 2 * M], T - 1)).toBeNull(); // it looked, and decided
  expect(unrecorded([r], [], [], T)).toBeNull(); // looked at already, or off then
});
test('with Location off as they set off, only a trip that began well before the end counts', () => {
  const r = { from: T, to: T + 20 * M }, off = [{ from: T - 9 * M, to: T + 19 * M }];
  expect(unrecorded([r], [], [T + 19 * M], T - 1, off)).toEqual(r);
  expect(unrecorded([r], [{ from: T + 19 * M, to: T + 24 * M }], [], T - 1, off)).toEqual(r);
  expect(unrecorded([r], [{ from: T + 5 * M, to: T + 20 * M }], [], T - 1, [{ from: T - 9 * M, to: T + 5 * M }])).toBeNull();
  expect(unrecorded([r], [], [T - 3 * M], T - 1)).toEqual(r); // before it, and about something else
  expect(unrecorded([r], [], [T + 23 * M], T - 1)).toEqual(r);
});
test('when Location was off, also when it still is', () => {
  expect(offSpans([{ t: 5, e: 'location-off' }, { t: 9, e: 'location-on' }, { t: 20, e: 'location-off' }], 30)).toEqual([{ from: 5, to: 9 }, { from: 20, to: 30 }]);
});
test('a paused trip: sure of a drive before saying so', () => {
  const at = (s: number, m: number, speed: number | null = null, acc = 40) => ({ t: T + s * 1000, lat: -35 + m / 111_320, lon: 138.6, speed, acc });
  expect(plainlyDriving([at(0, 0), at(60, 840)])).toBe(false); // it can be a place that jumped
  expect(plainlyDriving([at(0, 0), at(60, 840), at(120, 1680)])).toBe(true);
  expect(plainlyDriving([at(0, 0), at(60, 3000), at(120, 3000)])).toBe(false);
  expect(plainlyDriving([at(0, 0), at(60, 3000), at(120, 0), at(180, 3000)])).toBe(false); // to and fro between two masts
  expect(plainlyDriving([at(0, 0), at(60, 500), at(120, 1000)])).toBe(true); // through a town
  expect(plainlyDriving([at(0, 0, 14), at(10, 140, 14)])).toBe(true);
  expect(plainlyDriving([at(0, 0, 14)])).toBe(false); // one odd reading
  expect(plainlyDriving([at(0, 0), at(600, 800)])).toBe(false); // walked
  expect(plainlyDriving([at(0, 0, null, 2000), at(60, 2500, null, 2000)])).toBe(false); // the phone doesn't know where it is
});
test('why, only when it is known', () => {
  expect(whyWords({ from: 0, to: 1, why: null })).toBe('We don’t know why.');
  expect(whyWords({ from: 0, to: 1, why: 'closed', d: 'the phone needed the memory' })).toBe('Android had closed the app: the phone needed the memory.');
});
