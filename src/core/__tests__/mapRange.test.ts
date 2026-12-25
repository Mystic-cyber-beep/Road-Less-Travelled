import { dayRange, daysRange, lineKm, periodMapRange, rangeFor, rangeLines, timeInRange, RangeFix } from '../mapRange';

const at = (y: number, mo: number, d: number, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();
const fix = (journey: string, t: number, x: number, seg = 0): RangeFix => ({ journey, seg, t, lon: 138.6 + x * 0.001, lat: -34.9 });

describe('map by day', () => {
  test('today and yesterday are local calendar days', () => {
    const now = at(2026, 12, 25, 17, 39);
    const r = rangeFor('today', now);
    expect(r).toMatchObject({ kind: 'range', start: at(2026, 12, 25), end: at(2026, 12, 26), label: 'Today' });
    expect(rangeFor('yesterday', now)).toMatchObject({ start: at(2026, 12, 24), end: at(2026, 12, 25), label: 'Yesterday' });
    expect(dayRange(at(2026, 12, 20, 9), now)).toMatchObject({ start: at(2026, 12, 20), end: at(2026, 12, 21) });
    expect(daysRange(at(2026, 12, 25, 8), at(2026, 12, 20, 9))).toMatchObject({ start: at(2026, 12, 20), end: at(2026, 12, 26), period: 'custom' });
    expect(periodMapRange('month', -1, now)).toMatchObject({ start: at(2026, 11, 1), end: at(2026, 12, 1) });
  });

  test('a trip across midnight: each day shows only its own part', () => {
    const fixes = [0, 1, 2, 3, 4, 5].map((i) => fix('j1', at(2026, 12, 24, 23, 57) + i * 60_000, i));
    const before = rangeLines(fixes, at(2026, 12, 24), at(2026, 12, 25));
    const after = rangeLines(fixes, at(2026, 12, 25), at(2026, 12, 26));
    expect(before.flat()).toHaveLength(3);
    expect(after.flat()).toHaveLength(3);
  });

  test('separate journeys, segments and recording gaps are never joined by a straight line', () => {
    const t = at(2026, 12, 25, 11, 36);
    const fixes = [
      fix('a', t, 0), fix('a', t + 60_000, 1), fix('a', t + 120_000, 2),
      fix('a', t + 130 * 60_000, 3), fix('a', t + 131 * 60_000, 4), // 2 hours later, same journey: a gap
      fix('a', t + 132 * 60_000, 5, 1), fix('a', t + 133 * 60_000, 6, 1), // after a pause
      fix('b', t + 134 * 60_000, 7), fix('b', t + 135 * 60_000, 8),
    ];
    expect(rangeLines(fixes, at(2026, 12, 25), at(2026, 12, 26))).toHaveLength(4);
  });

  test('a road driven twice in the day appears twice (both trips), and a single fix draws nothing', () => {
    const t = at(2026, 12, 25, 9);
    const there = [0, 1, 2].map((i) => fix('a', t + i * 60_000, i));
    const back = [2, 1, 0].map((i, k) => fix('b', t + 3600_000 + k * 60_000, i));
    const ls = rangeLines([...there, ...back, fix('c', t + 7200_000, 9)], at(2026, 12, 25), at(2026, 12, 26));
    expect(ls).toHaveLength(2);
    expect(lineKm(ls)).toBeCloseTo(2 * lineKm([ls[0]]), 5);
  });

  test('time in range is clipped to the day; an empty day is zero', () => {
    const js = [{ started_at: at(2026, 12, 24, 23, 30), ended_at: at(2026, 12, 25, 0, 30) }, { started_at: at(2026, 12, 25, 10), ended_at: at(2026, 12, 25, 11) }];
    expect(timeInRange(js, at(2026, 12, 25), at(2026, 12, 26))).toBe(90 * 60_000);
    expect(timeInRange([], at(2026, 12, 25), at(2026, 12, 26))).toBe(0);
  });
});
