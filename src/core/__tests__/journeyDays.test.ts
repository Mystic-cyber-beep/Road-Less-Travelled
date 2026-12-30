import { dayFacts, earnedDays } from '../journeyDays';

const trip = (o: object = {}) => ({ id: 'a', status: 'complete', activity: 'drive', started_at: 1, ended_at: 2, distance_m: 20_000, new_m: 0, photos: '[]', route: null, places: null, title: null, note: null, purpose: null, moving_ms: null, steps: null, ...o }) as any;
const day = (key: string, ...items: any[]) => ({ key, start: 1_790_000_000_000, items });

test('postcards are earned: the newest day, then days with a photo or a lot of new road, never close together', () => {
  const plain = (n: number) => day(`d${n}`, trip());
  const days = [plain(0), day('d1', trip({ new_m: 19_000 })), plain(2), plain(3), plain(4), day('d5', trip({ new_m: 19_000 })), day('d6', trip({ photos: '[{"local":"x"}]' })), plain(7), plain(8), day('d9', trip({ photos: '[{"local":"x"}]' }))];
  expect([...earnedDays(days)]).toEqual(['d0', 'd5', 'd9']);
  expect(earnedDays(Array.from({ length: 30 }, (_, i) => plain(i))).size).toBe(1);
  expect([...earnedDays([plain(0), plain(1), plain(2), plain(3), plain(4), day('x', trip({ new_m: 19_000, status: 'pending' }))])]).toEqual(['d0']);
});

test('a day is named after its longest trip, or where it went, and new road is never more than was driven', () => {
  expect(dayFacts(day('a', trip({ title: 'To the shops', distance_m: 900 }), trip({ title: 'Up to Mount Lofty' }))).name).toBe('Up to Mount Lofty');
  expect(dayFacts(day('a', trip({ places: '["Unley","Stirling"]' }))).name).toBe('Unley to Stirling');
  expect(dayFacts(day('a', trip({ activity: 'walk', distance_m: 30 }))).name).toMatch(/^An? (morning|afternoon|evening|night) walk$/);
  expect(dayFacts(day('a', trip({ activity: 'walk', places: '["Kensington"]' }))).name).toBe('Around Kensington');
  expect(dayFacts(day('a', trip({ new_m: 50_000 }))).newM).toBe(20_000);
  expect(dayFacts(day('a', trip({ route: 'not json', places: '{', photos: '' }))).segs).toEqual([]);
});
