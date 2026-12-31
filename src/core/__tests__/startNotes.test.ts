import { MotionEvent } from '../motion';
import { StartNote, describeSensor, describeSensorDay, describeStart, firedNear, hintOf, parseSensorLog, plainlyApart, seeHint, vehicleAfter } from '../startNotes';

const enter = (t: number, a: string): MotionEvent => ({ t, e: 'transition', a, x: 'enter' });

test('which hint it was: Android\'s own words at that moment, or the sensor when it said nothing', () => {
  expect(hintOf({ since: 10_000, vehicle: false }, [])).toBe('movement sensor');
  expect(hintOf({ since: 10_000, vehicle: false }, [enter(9_800, 'walking')])).toBe('walking');
  expect(hintOf({ since: 10_000, vehicle: false }, [enter(500_000, 'walking')])).toBe('movement sensor');
  expect(hintOf({ since: 10_000, vehicle: true }, [enter(9_900, 'vehicle')])).toBe('in a vehicle');
  expect(hintOf({ since: 10_000, vehicle: true }, [enter(9_900, 'bicycle')])).toBe('bicycle');
  expect(hintOf({ since: 10_000, vehicle: false, gps: true }, [])).toBe('steps');
});

test('the first hint of a setting-off is kept when a second one follows, with the first look after each', () => {
  let h = seeHint([], { since: 1000, vehicle: false }, [500, 4000], []);
  expect(h).toEqual([{ at: 1000, hint: 'movement sensor', look: 4000 }]);
  h = seeHint(h, { since: 60_000, vehicle: true }, [], []);
  h = seeHint(h, { since: 60_000, vehicle: true }, [66_000], []);
  expect(h).toEqual([{ at: 1000, hint: 'movement sensor', look: 4000 }, { at: 60_000, hint: 'in a vehicle', look: 66_000 }]);
  expect(seeHint(h, null, [70_000], [])).toEqual(h);
  expect(seeHint(h, { since: 900_000, vehicle: false }, [], [])).toHaveLength(1); // another day's
});

test('said plainly, with nothing claimed that is not known', () => {
  const n: StartNote = { t: Date.UTC(2026, 0, 2, 3, 4), by: 'slow look', hint: null, toLook: null, toPoint: null, idle: 2, vehicle: 95, missed: 740, sensor: 'no-sensor', activity: false, unrestricted: false, saver: true };
  expect(describeStart(n)).toBe('2026-01-02 03:04 noticed by slow look; no hint seen; 2 earlier hints came to nothing; Android said “in a vehicle” 95 s after the first point; missed at the start about 740 m; sensor no-sensor; activity not allowed; battery restricted, power saving on');
  expect(describeStart({ ...n, missed: null, hint: 'walking', toLook: null, toPoint: -4, activity: null, unrestricted: null, saver: null, sensor: null, idle: 0, vehicle: null })).toBe('2026-01-02 03:04 noticed by slow look; hint: walking, no look after it, first point 4 s before it; Android hadn’t said “in a vehicle”; missed at the start: not known; sensor not asked; activity unknown; battery unknown');
  expect(plainlyApart(8, 8)).toBe(60);
  expect(plainlyApart(8, 30)).toBeCloseTo(93, 0);
  expect(vehicleAfter([enter(5_000_000, 'vehicle')], 4_900_000)).toBe(100);
  expect(vehicleAfter([enter(1_000, 'vehicle')], 4_900_000)).toBeNull();
});

test('the sensor\'s own log: a hint that brought no look is told from one that never came', () => {
  const log = parseSensorLog(JSON.stringify([{ t: 1_000_000, e: 'resting', u: 1_020_000, n: 3 }, { t: 1_100_000, e: 'fired' }, { t: 1_160_000, e: 'asked-again', late: 95 }, { t: 5, e: 'at home' }, { e: 'fired' }]));
  expect(log).toHaveLength(3); // only the words it knows
  expect(firedNear(log, 1_110_000)).toBe(-110);
  expect(firedNear(log, 9_000_000)).toBeNull();
  expect(log.map(describeSensor)).toEqual(['1970-01-01 00:16:40 felt movement during a rest (3 times)', '1970-01-01 00:18:20 the sensor felt movement', '1970-01-01 00:19:20 asked again after a rest, 95 s late']);
  expect(parseSensorLog('nonsense')).toEqual([]);
  expect(describeSensorDay('{"n":1,"most":1}')).toEqual(['It spoke 1 time in the last 24 hours, at most 1 in one hour']);
  expect(describeSensorDay(null)).toEqual([]); // an older build doesn't count
});
