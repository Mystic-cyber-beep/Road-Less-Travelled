import { dayFacts, dayStatus, dayTitle, farWords, nameOf, sameDays, sameTrips, nextJump } from '../journeyDays';
import { groupByDay } from '../lifeMapped';
import { dateWords, deviceLocale, setUnits, wordedFor } from '../units';

const trip = (o: object = {}) => ({ id: 'a', status: 'complete', activity: 'drive', started_at: 1, ended_at: 2, distance_m: 20_000, new_m: 0, photos: '[]', route: null, places: null, title: null, note: null, purpose: null, moving_ms: null, steps: null, ...o }) as any;
const day = (key: string, ...items: any[]) => ({ key, start: 1_790_000_000_000, items });

test('a start that was missed is never named', () => {
  const f = dayFacts(day('a', trip({ places: '["Unley","Stirling"]' })));
  expect(nameOf(f, false)).toBe('Unley to Stirling'); expect(nameOf(f, true)).toBe('To Stirling');
  const own = dayFacts(day('a', trip({ title: 'Up the hill', places: '["Unley","Stirling"]' }))); expect(nameOf(own, true)).toBe('Up the hill');
});

test('a day says today, yesterday or its date, and what it is waiting for', () => {
  const now = new Date(2027, 0, 1, 9).getTime();
  expect(dayTitle(new Date(2027, 0, 1).getTime(), now)).toBe('Today'); expect(dayTitle(new Date(2026, 11, 31).getTime(), now)).toBe('Yesterday');
  expect(dayTitle(new Date(2026, 11, 30).getTime(), now)).not.toMatch(/2026/); expect(dayTitle(new Date(2025, 11, 30).getTime(), now)).toMatch(/2025/);
  expect(dayStatus(day('a', trip()))).toBe(''); expect(dayStatus(day('a', trip(), trip({ status: 'processing' })))).toBe('Working out your roads');
  expect(dayStatus(day('a', trip({ status: 'pending' }), trip({ status: 'recording' })))).toBe('Recording now');
});

test('a day is named after its longest trip, or where it went, and new road is never more than was driven', () => {
  expect(dayFacts(day('a', trip({ title: 'To the shops', distance_m: 900 }), trip({ title: 'Up to Mount Lofty' }))).name).toBe('Up to Mount Lofty');
  expect(dayFacts(day('a', trip({ places: '["Unley","Stirling"]' }))).name).toBe('Unley to Stirling');
  expect(dayFacts(day('a', trip({ activity: 'walk', distance_m: 30 }))).name).toMatch(/^An? (morning|afternoon|evening|night) walk$/);
  expect(dayFacts(day('a', trip({ activity: 'walk', places: '["Kensington"]' }))).name).toBe('Around Kensington');
  expect(dayFacts(day('a', trip({ new_m: 50_000 }))).newM).toBe(20_000);
  expect(dayFacts(day('a', trip({ route: 'not json', places: '{', photos: '' }))).segs).toEqual([]);
});

describe('a long history, opened again', () => {
  const D = 86_400_000, T = Date.UTC(2026, 5, 1, 2), all = (o: Record<number, object> = {}) => Array.from({ length: 120 }, (_, i) => trip({ id: `j${i}`, started_at: T - i * D, ended_at: T - i * D + 900_000, title: `Trip ${i}`, ...o[i] }));
  const asDays = (rows: any[]) => groupByDay(rows) as any[], kept = (ds: any[]) => new Map(ds.map((d) => [d.key, d]));

  test('nothing new: the very same list, so nothing is drawn again', () => { const a = all(); expect(sameTrips(a, all())).toBe(a); });

  test.each([['a new name', { title: 'New name' }], ['a finished trip', { status: 'pending' }], ['a photo', { photos: '[{"local":"x"}]' }], ['a note', { note: 'Rain' }], ['a purpose', { purpose: 'work' }], ['its roads', { new_m: 900, route: '["_p~iF"]' }]])(
    '%s shows at once, and only that day is drawn again', (_, change) => {
      const a = all(), b = sameTrips(a, all({ 7: change })), was = asDays(a), now = sameDays(kept(was), asDays(b));
      expect(b).not.toBe(a); expect(b[7]).toMatchObject(change);
      expect(now.map((d, i) => (d === was[i] ? null : i)).filter((i) => i != null)).toEqual([7]); expect(now[7].items[0]).toMatchObject(change);
    });

  test('a trip just finished, one deleted, and a second trip on an old day all show', () => {
    const a = all(), was = asDays(a), fresh = trip({ id: 'new', started_at: T + D, ended_at: T + D + 1000 }), second = trip({ id: 'two', started_at: T - 5 * D + 3_600_000, ended_at: T - 5 * D + 3_700_000 });
    const rows = sameTrips(a, [fresh, ...all().filter((j) => j.id !== 'j3'), second].sort((x, y) => y.started_at - x.started_at)), now = sameDays(kept(was), asDays(rows));
    expect(now[0].items[0].id).toBe('new'); expect(rows.some((j) => j.id === 'j3')).toBe(false);
    expect(now.find((d) => d.items.length === 2)!.items.map((j: any) => j.id)).toEqual(['j5', 'two']); expect(now.filter((d) => !was.includes(d))).toHaveLength(2);
    expect(sameTrips(a, all().slice(1))).toHaveLength(119);
  });

  test('wording every day asks the phone how it writes dates only a handful of times', () => {
    jest.useFakeTimers({ now: Date.now() + 10 * 60_000 }); // nothing kept from the tests before
    const date = jest.spyOn(Intl, 'DateTimeFormat'), num = jest.spyOn(Intl, 'NumberFormat'), list = jest.spyOn(Date.prototype, 'toLocaleDateString'), n = jest.spyOn(Number.prototype, 'toLocaleString');
    try { for (const d of asDays(all())) farWords(dayFacts(d)); expect(date.mock.calls.length + num.mock.calls.length).toBeLessThan(8); expect(list.mock.calls.length + n.mock.calls.length).toBe(0); }
    finally { [date, num, list, n].forEach((x) => x.mockRestore()); jest.useRealTimers(); }
  });

  test('the words are the ones the phone itself would use', () => {
    for (const o of [{ weekday: 'long', day: 'numeric', month: 'long' }, { month: 'short', year: '2-digit' }, { day: 'numeric', month: 'long' }] as const) for (const at of [T, T - 200 * D]) expect(dateWords(at, o)).toBe(new Date(at).toLocaleDateString(deviceLocale(), o));
  });

  test('another day, other units, another language or another time zone: everything is worded again', () => {
    jest.useFakeTimers({ now: T }); const real = Intl.NumberFormat;
    try {
      setUnits('km'); const a = wordedFor(); expect(wordedFor()).toBe(a);
      setUnits('mi'); expect(wordedFor()).not.toBe(a); setUnits('km'); expect(wordedFor()).toBe(a);
      const zone = jest.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-777); expect(wordedFor()).not.toBe(a); zone.mockRestore(); expect(wordedFor()).toBe(a);
      jest.setSystemTime(T + D); expect(wordedFor()).not.toBe(a); jest.setSystemTime(T);
      jest.spyOn(Intl, 'NumberFormat').mockImplementation(((l: any, o: any) => new real(l ?? 'fr-FR', o)) as any); jest.setSystemTime(T + 61_000);
      expect(deviceLocale()).toBe('fr-FR'); expect(dateWords(T, { month: 'long' })).toBe('juin');
    } finally { jest.restoreAllMocks(); jest.useRealTimers(); setUnits('auto'); }
  });
});

test('going to a far month keeps asking while the list gets further, and gives up when it stops', () => {
  let j: any = { section: 9, reached: -1 };
  for (const n of [20, 45, 70, 70, 70, 96]) { j = nextJump(j, n); expect(j.section).toBe(9); }
  expect(j).toEqual({ section: 9, reached: 96, stuck: 0 });
  let asked = 0; while (j) { j = nextJump(j, 96); asked++; }
  expect(asked).toBe(6);
  expect(nextJump(null, 5)).toBeNull();
});
