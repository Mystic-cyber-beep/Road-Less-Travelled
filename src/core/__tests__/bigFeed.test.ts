import { clock, leading, minutes, outwards, paced, shortCredit, signFor } from '../bigFeed';
import { driveBetween } from '../driveEstimate';
import { haversine } from '../geo';

const x = (name: string, km: number | null, lead: number, big = true) => ({ name, m: km == null ? null : km * 1000, lead, big });

describe('the Feed’s road', () => {
  it('says how long, to the nearest five, and nothing when it isn’t known', () => {
    expect(minutes(null)).toBeNull(); expect(minutes(700_000)).toBeNull(); expect(minutes(100)).toBe(5);
    expect(clock(20)).toBe('20 min'); expect(clock(60)).toBe('1 h'); expect(clock(75)).toBe('1 h 15');
  });
  it('never takes less time to go further, at home or in Bali', () => {
    for (const at of [undefined, [115.2, -8.4] as [number, number]]) for (let m = 0, last = 0; m <= 600_000; m += 250) { const n = minutes(m, at)!; expect(n).toBeGreaterThanOrEqual(last); last = n; }
    expect(minutes(30_000, [115.2, -8.4])!).toBeGreaterThan(minutes(30_000)!);
  });
  it('only lets the photos picked by eye through, best first, each place once', () => {
    expect(leading([x('B', 1, 2), x('Street', 1, 0, false), x('A', 1, 1), x('A, Somewhere', 1, 5)]).map((p) => p.name)).toEqual(['A', 'B']);
  });
  it('opens on today’s pick, then only ever goes further, and shows every place once', () => {
    const xs = [x('today', 40, 0), x('near', 13, 5), x('Bali', 3800, 1), x('far', 90, 2), x('near2', 5, 7)], out = outwards(xs);
    expect(out[0].name).toBe('today'); expect(out[4].name).toBe('Bali'); expect(new Set(out.map((p) => p.name)).size).toBe(5);
    const mins = out.slice(1, 4).map((p) => minutes(p.m)!); expect(mins).toEqual([...mins].sort((a, b) => a - b));
    expect(outwards([])).toEqual([]);
    expect(outwards([x('A', null, 1), x('C', null, 2), x('B', null, 0)]).map((p) => p.name)).toEqual(['A', 'B', 'C']);
  });
  it('says how far on the sign, and never makes a time up', () => {
    expect(signFor(100)).toBe('5 min away'); expect(signFor(100, true)).toBe('Today, 5 min away');
    expect(signFor(3_800_000)).toBe('One day, far away'); expect(signFor(null)).toBe('One day'); expect(signFor(null, true)).toBe('Today');
  });
  it('shortens a credit only where the licence can be one press away', () => {
    expect(shortCredit('© Ann · CC BY-SA 4.0', 'full')).toEqual({ text: '© Ann', more: true });
    expect(shortCredit('© Ann · All rights reserved', 'full')).toEqual({ text: 'full', more: false });
    expect(shortCredit('Photo: Ann', 'full')).toEqual({ text: 'full', more: false });
  });
});
test('every fourth thing is of another kind, and nothing is lost', () => {
  expect(paced(['a', 'b', 'c', 'd', 'e', 'f', 'g'], ['X', 'Y'])).toEqual(['a', 'b', 'c', 'X', 'd', 'e', 'f', 'Y', 'g']);
  expect(paced(['a', 'b'], ['X', 'Y'])).toEqual(['a', 'b', 'X', 'Y']);
  expect(paced(['a', 'b', 'c', 'd'], [])).toEqual(['a', 'b', 'c', 'd']);
});
test('the time there is the same guess as Discover makes, from the country too', () => {
  const victor: [number, number] = [138.6212, -35.5521], normanville: [number, number] = [138.318, -35.446], adelaide: [number, number] = [138.6007, -34.9285];
  for (const from of [victor, adelaide]) { const m = haversine(from, normanville), d = driveBetween(from, normanville).min; expect(minutes(m, normanville, from)).toBe(Math.max(5, Math.ceil(Math.round(d) / 5) * 5)); }
  expect(minutes(haversine(victor, normanville), normanville, victor)!).toBeLessThan(minutes(haversine(victor, normanville), normanville)!);
});
