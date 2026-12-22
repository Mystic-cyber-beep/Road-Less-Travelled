import { monthMemories, yearRecap } from '../memories';

const j = (id: string, at: string, km: number, newKm: number, extra: any = {}) => ({
  id, started_at: Date.parse(at), ended_at: null, distance_m: km * 1000, new_m: newKm * 1000, title: id, route: null,
  places: JSON.stringify(extra.places ?? []), purpose: extra.purpose ?? null, activity: extra.activity ?? 'drive',
  photos: JSON.stringify(extra.photos ?? []), note: null,
});

test('months gather drives, walks, places, photos and patches; the year recap adds them up', () => {
  const months = monthMemories(
    [
      j('a', '2026-11-03T10:00:00', 40, 30, { places: ['Hahndorf', 'Stirling'], purpose: 'adventure', photos: [{ local: 'file:///a.jpg' }] }),
      j('b', '2026-11-20T10:00:00', 10, 0, { places: ['Stirling'], purpose: 'work' }),
      j('w', '2026-11-21T10:00:00', 3, 0, { activity: 'walk' }),
      j('c', '2026-12-01T10:00:00', 25, 25),
    ],
    [{ id: 'p', title: 'Falls', category: 'waterfall', visited_at: Date.parse('2026-12-02T10:00:00'), photos: JSON.stringify([{ remote: 'u/p/1.jpg' }]) }],
    { first_journey: Date.parse('2026-11-03T12:00:00') },
  );
  expect(months.map((m) => m.key)).toEqual(['2026-12', '2026-11']);
  const nov = months[1];
  expect(nov.drives.length).toBe(2);
  expect(nov.walks.length).toBe(1);
  expect(nov.drivenM).toBe(50_000);
  expect(nov.walkedM).toBe(3000);
  expect(nov.newM).toBe(30_000);
  expect(nov.towns).toEqual(['Hahndorf', 'Stirling']);
  expect(nov.photos).toEqual([{ uri: 'file:///a.jpg', journeyId: 'a' }]);
  expect(nov.patches).toEqual(['first_journey']);
  expect(nov.purposeM.work).toBe(10_000);
  expect(nov.best?.id).toBe('a');
  expect(months[0].photos[0].placeId).toBe('p');

  const y = yearRecap(months, 2026);
  expect(y.drives).toBe(3);
  expect(y.walks).toBe(1);
  expect(y.newM).toBe(55_000);
  expect(y.places).toBe(1);
  expect(y.photos).toBe(2);
  expect(y.busiest?.key).toBe('2026-11');
  expect(y.best?.id).toBe('a');
});
