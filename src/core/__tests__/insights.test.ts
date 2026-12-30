import { adventureCount, favouriteDay, monthlyBars, newShare, topPlaces } from '../insights';

const day = 86400e3;
const now = new Date(2026, 11, 23, 12).getTime(); // Wednesday
const j = (daysAgo: number, km: number, newKm: number, purpose: string | null = null, places: string[] = []) =>
  ({ started_at: now - daysAgo * day, distance_m: km * 1000, new_m: newKm * 1000, purpose, places: JSON.stringify(places) });

test('monthly bars split by purpose', () => {
  const bars = monthlyBars([j(1, 40, 20), j(2, 10, 0, 'work'), j(40, 5, 0)], now);
  expect(bars).toHaveLength(6);
  const last = bars[5];
  expect(last.adventure).toBeCloseTo(40);
  expect(last.work).toBeCloseTo(10);
  expect(bars[4].everyday).toBeCloseTo(5);
});

test('adventures are a total that is kept, with this month beside it: never a run that a week off can break', () => {
  expect(adventureCount([j(1, 40, 20), j(8, 40, 20), j(15, 40, 20), j(30, 40, 20)], now)).toEqual({ total: 4, month: 3 });
  expect(adventureCount([j(1, 10, 0), j(2, 30, 10, 'work')], now)).toEqual({ total: 0, month: 0 });
  expect(adventureCount([j(200, 40, 20)], now)).toEqual({ total: 1, month: 0 }); // months later it still counts
});

test('favourite day, top places, new share', () => {
  expect(favouriteDay([j(3, 40, 20)])?.day).toBe(new Date(now - 3 * day).getDay());
  expect(topPlaces([j(1, 1, 0, null, ['Norwood', 'Stirling']), j(2, 1, 0, null, ['Stirling', 'Stirling'])])[0]).toEqual({ name: 'Stirling', trips: 2 });
  expect(newShare([j(1, 10, 5), j(2, 10, 0)])).toBeCloseTo(0.25);
  expect(newShare([])).toBeNull();
});

test('new-road share never goes over 100%', () => {
  expect(newShare([{ started_at: 1, distance_m: 1000, new_m: 1050 } as any])).toBe(1);
});
